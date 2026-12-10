import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { X } from 'lucide-react';
import { api, formatDateTime, getErrorMessage } from '../lib/api';
import { PriorityBadge, StatusBadge } from './StatusBadge';

export function EditorFormModal({ existingEditor, accountRole = 'EDITOR', onClose, onSaved }) {
  const isEditing = Boolean(existingEditor);
  const [name, setName] = useState(existingEditor?.name || '');
  const [email, setEmail] = useState(existingEditor?.email || '');
  const [password, setPassword] = useState('');
  const [specialty, setSpecialty] = useState(existingEditor?.specialty || '');
  const [bio, setBio] = useState(existingEditor?.bio || '');
  const [availabilityStatus, setAvailabilityStatus] = useState(
    existingEditor?.availability_status || 'AVAILABLE'
  );
  const [isActive, setIsActive] = useState(existingEditor?.is_active ?? true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (isEditing) {
        const payload = {
          name: name.trim(),
          email: email.trim(),
          specialty: specialty.trim(),
          bio: bio.trim(),
          availability_status: availabilityStatus,
          is_active: isActive,
        };
        if (password.trim()) payload.newPassword = password.trim();
        const { data } = await api.patch(`/admin/editors/${existingEditor.id}`, payload);
        onSaved?.(data.editor);
      } else {
        const endpoint = accountRole === 'ADMIN' ? '/admin/admins' : '/admin/editors';
        const { data } = await api.post(endpoint, {
          name: name.trim(),
          email: email.trim(),
          password,
          specialty: specialty.trim(),
          bio: bio.trim(),
          availability_status: availabilityStatus,
        });
        onSaved?.(data.editor || data.admin);
      }
      onClose();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl bg-[#0b1406] border border-[#84cc16]/35 overflow-hidden shadow-2xl"
      >
        <div className="px-5 py-4 border-b border-[#84cc16]/15 bg-[#0e1908] flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-white">
            {isEditing
              ? `Edit Editor: ${existingEditor.name}`
              : accountRole === 'ADMIN'
              ? 'Provision Admin Account'
              : 'Add New NOVA Editor'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-[#8cb377] hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#d9f2c9] mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#070d04] border border-[#84cc16]/25 text-sm text-white focus:outline-none focus:border-[#a3e635]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#d9f2c9] mb-1">Work Email *</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#070d04] border border-[#84cc16]/25 text-sm text-white focus:outline-none focus:border-[#a3e635]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#d9f2c9] mb-1">
              {isEditing ? 'Reset Password (leave blank to keep current)' : 'Initial Password * (min 8 chars)'}
            </label>
            <input
              type="password"
              required={!isEditing}
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min. 8 characters"
              className="w-full px-3 py-2 rounded-xl bg-[#070d04] border border-[#84cc16]/25 text-sm text-white focus:outline-none focus:border-[#a3e635]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#d9f2c9] mb-1">Specialty</label>
              <input
                type="text"
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                placeholder="e.g. Color Grading & Commercials"
                className="w-full px-3 py-2 rounded-xl bg-[#070d04] border border-[#84cc16]/25 text-sm text-white focus:outline-none focus:border-[#a3e635]"
              />
            </div>
            {accountRole === 'EDITOR' && (
              <div>
                <label className="block text-xs text-[#d9f2c9] mb-1">Availability</label>
                <select
                  value={availabilityStatus}
                  onChange={(e) => setAvailabilityStatus(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#070d04] border border-[#84cc16]/25 text-sm text-white focus:outline-none"
                >
                  <option value="AVAILABLE">AVAILABLE</option>
                  <option value="BUSY">BUSY</option>
                  <option value="OFFLINE">OFFLINE</option>
                </select>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs text-[#d9f2c9] mb-1">Bio / Notes</label>
            <textarea
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#070d04] border border-[#84cc16]/25 text-sm text-white focus:outline-none"
            />
          </div>

          {isEditing && (
            <label className="flex items-center gap-2.5 text-xs text-[#d9f2c9] cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="accent-[#84cc16] w-4 h-4"
              />
              Account is active (unchecking immediately revokes active sessions)
            </label>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs text-[#b7d3a7] hover:bg-white/5 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-xl bg-[#84cc16] text-[#070d04] text-xs font-semibold hover:bg-[#a3e635] disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Saving…' : isEditing ? 'Save Editor' : 'Create Account'}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}

export function EditorHistoryModal({ editorId, onClose }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get(`/admin/editors/${editorId}/history`)
      .then((res) => setData(res.data))
      .finally(() => setLoading(false));
  }, [editorId]);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[85vh] rounded-2xl bg-[#0b1406] border border-[#84cc16]/35 flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[#84cc16]/15 bg-[#0e1908] flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-white">
              {data?.editor?.name || 'Editor'} — Task History
            </h2>
            <p className="text-xs text-[#8cb377]">{data?.editor?.specialty}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#8cb377] hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
          {loading ? (
            <p className="text-xs text-[#8cb377]">Loading task history…</p>
          ) : !data?.tasks?.length ? (
            <p className="text-xs text-[#8cb377] py-8 text-center">
              This Editor has not accepted any tasks yet.
            </p>
          ) : (
            data.tasks.map((t) => (
              <div
                key={t.id}
                className="p-3.5 rounded-xl bg-[#0e1908] border border-[#84cc16]/15 flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-[#a3e635]">{t.task_code}</span>
                    <span className="text-sm font-semibold text-white">{t.title}</span>
                  </div>
                  <p className="text-xs text-[#8cb377] mt-0.5">
                    {t.client_name} • Accepted {formatDateTime(t.accepted_at)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <PriorityBadge priority={t.priority} />
                  <StatusBadge status={t.status} />
                </div>
              </div>
            ))
          )}
        </div>
      </motion.div>
    </div>
  );
}
