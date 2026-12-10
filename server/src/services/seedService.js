import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { getNextSequence } from '../models/Counter.js';
import { Task } from '../models/Task.js';
import { TaskActivity } from '../models/TaskActivity.js';
import { User } from '../models/User.js';

export async function ensureAdminSeeded() {
  const existingAdmin = await User.findOne({ role: 'ADMIN' });
  if (existingAdmin) return existingAdmin;

  const password_hash = await bcrypt.hash(env.adminSeed.password, 12);
  const admin = await User.create({
    name: env.adminSeed.name,
    email: env.adminSeed.email.toLowerCase(),
    password_hash,
    role: 'ADMIN',
    is_active: true,
    availability_status: 'AVAILABLE',
    specialty: 'Creative Director & Lead Producer',
  });
  return admin;
}

export async function seedDemoWorkspace() {
  const admin = await ensureAdminSeeded();

  const demoEditors = [
    {
      name: 'Alex Rivera',
      email: 'alex@nova.app',
      password: 'Editor@Nova2026!',
      specialty: 'Commercials & Color Grading',
      bio: 'Senior DaVinci Resolve & Premiere editor specializing in high-energy brand spots.',
      availability_status: 'AVAILABLE',
    },
    {
      name: 'Maya Chen',
      email: 'maya@nova.app',
      password: 'Editor@Nova2026!',
      specialty: 'YouTube & Retention Storytelling',
      bio: 'Narrative pacing, sound design, and motion graphics for creator channels.',
      availability_status: 'AVAILABLE',
    },
    {
      name: 'Jordan Patel',
      email: 'jordan@nova.app',
      password: 'Editor@Nova2026!',
      specialty: 'Reels, Shorts & Motion GFX',
      bio: 'Fast-turnaround vertical edits with custom After Effects kinetic typography.',
      availability_status: 'BUSY',
    },
  ];

  const createdEditors = [];
  for (const ed of demoEditors) {
    let existing = await User.findOne({ email: ed.email });
    if (!existing) {
      const password_hash = await bcrypt.hash(ed.password, 12);
      existing = await User.create({
        name: ed.name,
        email: ed.email,
        password_hash,
        role: 'EDITOR',
        specialty: ed.specialty,
        bio: ed.bio,
        availability_status: ed.availability_status,
        is_active: true,
      });
    }
    createdEditors.push(existing);
  }

  const existingTaskCount = await Task.countDocuments();
  if (existingTaskCount === 0) {
    const now = Date.now();
    const sampleTasks = [
      {
        title: 'Apex Athletics Q1 Launch Spot (45s Hero Cut)',
        client_name: 'Apex Athletics',
        description:
          'High-impact 45-second product launch commercial featuring dynamic speed ramps, rhythmic sound design, and clean product callouts.',
        category: 'Commercial / Ad',
        instructions:
          '1. Use 23.976fps 4K ProRes export.\n2. Sync transitions to the 128 BPM percussion track.\n3. Apply punchy teal/lime brand grade matching lookbook.\n4. Deliver 16:9 master + 9:16 social cutdown.',
        reference_links: [
          { label: 'Brand Style Guide', url: 'https://vimeo.com' },
          { label: 'Pacing Reference', url: 'https://youtube.com' },
        ],
        priority: 'URGENT',
        payment: 850,
        currency: 'USD',
        deadline: new Date(now + 18 * 60 * 60 * 1000),
        status: 'AVAILABLE',
      },
      {
        title: 'Founders Uncut Episode 14 — Studio Documentary',
        client_name: 'Linear Studio',
        description:
          '18-minute founder documentary cut from multi-cam A/B roll interviews with subtle lower thirds and ambient score.',
        category: 'YouTube Long-Form',
        instructions:
          'Keep dialogue crisp (-14 LUFS). Include subtle animated chapter markers and B-roll overlays during technical explanations.',
        reference_links: [{ label: 'Channel Tone Reference', url: 'https://youtube.com' }],
        priority: 'HIGH',
        payment: 620,
        currency: 'USD',
        deadline: new Date(now + 48 * 60 * 60 * 1000),
        status: 'AVAILABLE',
      },
      {
        title: 'Solstice Skincare — 5x Viral UGC Reels Bundle',
        client_name: 'Solstice Beauty',
        description:
          'Five 25-second vertical Reels/TikToks with snappy hook captions, macro texture cutaways, and clean end-card CTA.',
        category: 'Reels / TikTok / Shorts',
        instructions:
          'First 2 seconds must have animated hook text. Keep safe zones clear of TikTok/IG UI overlays.',
        reference_links: [],
        priority: 'MEDIUM',
        payment: 400,
        currency: 'USD',
        deadline: new Date(now + 72 * 60 * 60 * 1000),
        status: 'AVAILABLE',
      },
      {
        title: 'Veloce EV Dashboard Motion Teaser',
        client_name: 'Veloce Mobility',
        description:
          '20-second sleek dark-mode UI motion graphics teaser highlighting HUD telemetry animations and neon accents.',
        category: 'Motion Graphics',
        instructions:
          'Deliver with alpha-channel overlays and H.264 preview. Match 60fps silky easing.',
        reference_links: [],
        priority: 'HIGH',
        payment: 750,
        currency: 'USD',
        deadline: new Date(now + 36 * 60 * 60 * 1000),
        status: 'IN_PROGRESS',
        assigned_editor_id: createdEditors[0]._id,
        accepted_at: new Date(now - 6 * 60 * 60 * 1000),
        started_at: new Date(now - 5 * 60 * 60 * 1000),
        progress: 65,
      },
    ];

    for (const item of sampleTasks) {
      const seq = await getNextSequence('task_code');
      const task = await Task.create({
        ...item,
        task_code: `NOVA-${seq}`,
        created_by: admin._id,
      });
      await TaskActivity.create({
        task_id: task._id,
        user_id: admin._id,
        action: 'TASK_PUBLISHED',
        details: `Task ${task.task_code} published to NOVA portal.`,
        previous_status: null,
        new_status: task.status,
      });
    }
  }

  return { admin, editors: createdEditors };
}
