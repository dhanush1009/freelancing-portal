import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { connectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { Task } from '../src/models/Task.js';
import { User } from '../src/models/User.js';
import { ensureAdminSeeded } from '../src/services/seedService.js';
import { initSocket } from '../src/services/socketService.js';

const TEST_MONGO_URI = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/nova_portal_test';

let server;
let baseUrl;
let adminAgent;
let editor1Agent;
let editor2Agent;
let editor3Agent;
let editor1Id;
let editor2Id;
let editor3Id;
let publishedTaskId;
let uploadedFileId;

describe('NOVA Portal End-to-End Integration & Concurrency Suite', () => {
  before(async () => {
    await connectDB(TEST_MONGO_URI);
    await mongoose.connection.dropDatabase();
    await ensureAdminSeeded();

    const app = createApp();
    server = http.createServer(app);
    initSocket(server);

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;

    adminAgent = request.agent(baseUrl);
    editor1Agent = request.agent(baseUrl);
    editor2Agent = request.agent(baseUrl);
    editor3Agent = request.agent(baseUrl);
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('rejects invalid credentials and prevents role escalation on login', async () => {
    const adminLoginId = env.adminSeed.username || env.adminSeed.email;
    const badRes = await request(baseUrl)
      .post('/api/auth/login')
      .send({ email: adminLoginId, password: 'WrongPassword123', role: 'ADMIN' });
    assert.equal(badRes.status, 401);

    const adminRes = await adminAgent
      .post('/api/auth/login')
      .send({ email: adminLoginId, password: env.adminSeed.password, role: 'ADMIN' });
    assert.equal(adminRes.status, 200);
    assert.equal(adminRes.body.user.role, 'ADMIN');
    assert.equal(adminRes.body.user.username, env.adminSeed.username);
    assert.ok(adminRes.body.loginMeta.signedInAt);

    // Admin provisions 3 Editors
    const editorsToCreate = [
      { name: 'Editor One', email: 'ed1@nova.app', password: 'Password123!' },
      { name: 'Editor Two', email: 'ed2@nova.app', password: 'Password123!' },
      { name: 'Editor Three', email: 'ed3@nova.app', password: 'Password123!' },
    ];
    const created = [];
    for (const ed of editorsToCreate) {
      const r = await adminAgent.post('/api/admin/editors').send(ed);
      assert.equal(r.status, 201);
      created.push(r.body.editor);
    }
    editor1Id = created[0].id;
    editor2Id = created[1].id;
    editor3Id = created[2].id;

    // Editor cannot sign in with ADMIN role selected
    const mismatchRes = await request(baseUrl)
      .post('/api/auth/login')
      .send({ email: 'ed1@nova.app', password: 'Password123!', role: 'ADMIN' });
    assert.equal(mismatchRes.status, 403);
    assert.equal(mismatchRes.body.code, 'ROLE_MISMATCH');

    // Editors sign in properly
    const r1 = await editor1Agent
      .post('/api/auth/login')
      .send({ email: 'ed1@nova.app', password: 'Password123!', role: 'EDITOR' });
    const r2 = await editor2Agent
      .post('/api/auth/login')
      .send({ email: 'ed2@nova.app', password: 'Password123!', role: 'EDITOR' });
    const r3 = await editor3Agent
      .post('/api/auth/login')
      .send({ email: 'ed3@nova.app', password: 'Password123!', role: 'EDITOR' });

    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
    assert.equal(r3.status, 200);
  });

  it('enforces RBAC on Admin endpoints and unauthenticated requests', async () => {
    const unauth = await request(baseUrl).get('/api/tasks');
    assert.equal(unauth.status, 401);

    const edStats = await editor1Agent.get('/api/admin/stats');
    assert.equal(edStats.status, 403);

    const edCreateTask = await editor1Agent.post('/api/tasks').send({
      title: 'Unauthorized Task',
      client_name: 'Hacker',
      description: 'Should fail',
      category: 'Commercial / Ad',
      deadline: new Date(Date.now() + 86400000).toISOString(),
    });
    assert.equal(edCreateTask.status, 403);
  });

  it('publishes a task and guarantees ONLY ONE Editor wins under simultaneous acceptance', async () => {
    const createRes = await adminAgent.post('/api/tasks').send({
      title: 'Rapido Race Condition Test Cut',
      client_name: 'Nova Labs',
      description: 'Simultaneous accept concurrency test task.',
      category: 'Commercial / Ad',
      instructions: 'Cut tightly on beat.',
      priority: 'URGENT',
      payment: 500,
      deadline: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
      publish: true,
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.body.task.status, 'AVAILABLE');
    publishedTaskId = createRes.body.task.id;

    // Upload a private raw footage file as Admin
    const tmpFile = path.join(os.tmpdir(), 'nova-test-raw.mp4');
    await fs.writeFile(tmpFile, Buffer.from('fake-mp4-binary-stream'));
    const upRes = await adminAgent
      .post(`/api/tasks/${publishedTaskId}/files`)
      .field('file_category', 'RAW_FOOTAGE')
      .attach('files', tmpFile);
    await fs.rm(tmpFile, { force: true });
    assert.equal(upRes.status, 201);
    uploadedFileId = upRes.body.files[0].id;

    // Fire 9 simultaneous accept requests across 3 Editors!
    const agents = [
      editor1Agent,
      editor2Agent,
      editor3Agent,
      editor1Agent,
      editor2Agent,
      editor3Agent,
      editor1Agent,
      editor2Agent,
      editor3Agent,
    ];

    const responses = await Promise.all(
      agents.map((ag) => ag.post(`/api/tasks/${publishedTaskId}/accept`))
    );

    const successes = responses.filter((r) => r.status === 200);
    const conflicts = responses.filter((r) => r.status === 409);

    assert.equal(successes.length, 1, 'Exactly ONE concurrent accept request must succeed');
    assert.equal(conflicts.length, 8, 'All remaining concurrent accept requests must fail with 409');
    for (const c of conflicts) {
      assert.equal(c.body.code, 'TASK_ALREADY_TAKEN');
    }

    const dbTask = await Task.findById(publishedTaskId);
    assert.equal(dbTask.status, 'ASSIGNED');
    assert.ok(dbTask.assigned_editor_id);
  });

  it('enforces private file access, status transitions, revision loop, and reopen', async () => {
    const dbTask = await Task.findById(publishedTaskId);
    const winnerId = dbTask.assigned_editor_id.toString();

    const editorMap = new Map([
      [editor1Id, editor1Agent],
      [editor2Id, editor2Agent],
      [editor3Id, editor3Agent],
    ]);
    const winnerAgent = editorMap.get(winnerId);
    const loserEntry = [...editorMap.entries()].find(([id]) => id !== winnerId);
    const loserAgent = loserEntry[1];

    // Loser cannot download private task files or view assigned task
    const loserDownload = await loserAgent.get(`/api/files/${uploadedFileId}/download`);
    assert.equal(loserDownload.status, 403);

    const loserView = await loserAgent.get(`/api/tasks/${publishedTaskId}`);
    assert.equal(loserView.status, 403);

    // Winner can download raw file
    const winnerDownload = await winnerAgent.get(`/api/files/${uploadedFileId}/download`);
    assert.equal(winnerDownload.status, 200);

    // Winner moves ASSIGNED -> IN_PROGRESS -> IN_REVIEW
    const startRes = await winnerAgent
      .patch(`/api/tasks/${publishedTaskId}/status`)
      .send({ status: 'IN_PROGRESS' });
    assert.equal(startRes.status, 200);

    // Winner CANNOT approve own task directly to COMPLETED
    const cheatComplete = await winnerAgent
      .patch(`/api/tasks/${publishedTaskId}/status`)
      .send({ status: 'COMPLETED' });
    assert.equal(cheatComplete.status, 403);

    const reviewRes = await winnerAgent
      .patch(`/api/tasks/${publishedTaskId}/status`)
      .send({ status: 'IN_REVIEW' });
    assert.equal(reviewRes.status, 200);

    // Admin requests revision -> Editor resumes -> submits -> Admin approves
    const revRes = await adminAgent
      .patch(`/api/tasks/${publishedTaskId}/status`)
      .send({ status: 'REVISION_REQUIRED', notes: 'Tighten intro cut by 2 seconds.' });
    assert.equal(revRes.status, 200);

    const resumeRes = await winnerAgent
      .patch(`/api/tasks/${publishedTaskId}/status`)
      .send({ status: 'IN_PROGRESS' });
    assert.equal(resumeRes.status, 200);

    const resubmitRes = await winnerAgent
      .patch(`/api/tasks/${publishedTaskId}/status`)
      .send({ status: 'IN_REVIEW' });
    assert.equal(resubmitRes.status, 200);

    const approveRes = await adminAgent
      .patch(`/api/tasks/${publishedTaskId}/status`)
      .send({ status: 'COMPLETED' });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.body.task.status, 'COMPLETED');

    // Admin creates, cancels, and reopens a task
    const task2 = await adminAgent.post('/api/tasks').send({
      title: 'Reopenable Task',
      client_name: 'Client X',
      description: 'Will be cancelled and reopened.',
      category: 'Documentary',
      deadline: new Date(Date.now() + 72 * 3600 * 1000).toISOString(),
      publish: true,
    });
    const t2Id = task2.body.task.id;

    const cancelRes = await adminAgent.post(`/api/tasks/${t2Id}/cancel`);
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.task.status, 'CANCELLED');

    const reopenRes = await adminAgent.post(`/api/tasks/${t2Id}/reopen`);
    assert.equal(reopenRes.status, 200);
    assert.equal(reopenRes.body.task.status, 'AVAILABLE');
    assert.equal(reopenRes.body.task.assigned_editor_id, null);

    // Deactivating Editor blocks access immediately
    const deactRes = await adminAgent
      .patch(`/api/admin/editors/${winnerId}`)
      .send({ is_active: false });
    assert.equal(deactRes.status, 200);

    const blockedMe = await winnerAgent.get('/api/auth/me');
    assert.equal(blockedMe.status, 403);
    const inactiveUser = await User.findById(winnerId);
    assert.equal(inactiveUser.is_active, false);
  });

  it('allows CORS preflight from project Vercel origins and blocks unrelated origins', async () => {
    const allowedOrigin = 'https://freelancing-portal-f8mq.vercel.app';
    const preflight = await request(baseUrl)
      .options('/api/auth/login')
      .set('Origin', allowedOrigin)
      .set('Access-Control-Request-Method', 'POST');

    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers['access-control-allow-origin'], allowedOrigin);
    assert.equal(preflight.headers['access-control-allow-credentials'], 'true');

    const health = await request(baseUrl)
      .get('/api/health')
      .set('Origin', allowedOrigin);
    assert.equal(health.status, 200);
    assert.equal(health.headers['access-control-allow-origin'], allowedOrigin);

    const blocked = await request(baseUrl)
      .options('/api/auth/login')
      .set('Origin', 'https://evil-site.example.com')
      .set('Access-Control-Request-Method', 'POST');
    assert.equal(blocked.headers['access-control-allow-origin'], undefined);
  });
});
