import { useState } from 'react';
import { motion } from 'framer-motion';
import { Plus, Trash2, UploadCloud, X } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';

const CATEGORIES = [
  'Commercial / Ad',
  'YouTube Long-Form',
  'Reels / TikTok / Shorts',
  'Documentary',
  'Corporate / Brand',
  'Music Video',
  'Podcast / Interview',
  'Motion Graphics',
  'Event / Wedding',
  'Other',
];

function toDatetimeLocalValue(iso) {
  if (!iso) {
    const d = new Date(Date.now() + 48 * 60 * 60 * 1000);
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  }
  const d = new Date(iso);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

export function TaskFormModal({ existingTask, onClose, onSaved }) {
  const isEditing = Boolean(existingTask);

  const [title, setTitle] = useState(existingTask?.title || '');
  const [clientName, setClientName] = useState(existingTask?.client_name || '');
  const [description, setDescription] = useState(existingTask?.description || '');
  const [category, setCategory] = useState(existingTask?.category || CATEGORIES[0]);
  const [instructions, setInstructions] = useState(existingTask?.instructions || '');
  const [priority, setPriority] = useState(existingTask?.priority || 'MEDIUM');
  const [payment, setPayment] = useState(
    existingTask?.payment !== null && existingTask?.payment !== undefined
      ? String(existingTask.payment)
      : ''
  );
  const [currency, setCurrency] = useState(existingTask?.currency || 'USD');
  const [deadline, setDeadline] = useState(toDatetimeLocalValue(existingTask?.deadline));
  const [referenceLinks, setReferenceLinks] = useState(
    existingTask?.reference_links?.length ? existingTask.reference_links : []
  );

  // Queued files for upload upon creation
  const [rawFiles, setRawFiles] = useState([]);
  const [extraFiles, setExtraFiles] = useState([]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const addRefLink = () => {
    setReferenceLinks((prev) => [...prev, { label: '', url: '' }]);
  };

  const updateRefLink = (idx, field, val) => {
    setReferenceLinks((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: val } : item))
    );
  };

  const removeRefLink = (idx) => {
    setReferenceLinks((prev) => prev.filter((_, i) => i !== idx));
  };

  const uploadBatch = async (taskId, files, fileCategory) => {
    if (!files.length) return;
    const fd = new FormData();
    fd.append('file_category', fileCategory);
    for (const f of files) fd.append('files', f);
    await api.post(`/tasks/${taskId}/files`, fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  };

  const handleSubmit = async (publishFlag) => {
    setError('');
    if (!title.trim() || !clientName.trim() || !description.trim()) {
      setError('Please fill in Title, Client Name, and Description.');
      return;
    }

    const cleanedLinks = referenceLinks
      .filter((l) => l.url.trim())
      .map((l) => ({
        label: l.label.trim() || 'Reference Video',
        url: l.url.trim(),
      }));

    const payload = {
      title: title.trim(),
      client_name: clientName.trim(),
      description: description.trim(),
      category,
      instructions: instructions.trim(),
      reference_links: cleanedLinks,
      priority,
      payment: payment === '' ? null : Number(payment),
      currency,
      deadline: new Date(deadline).toISOString(),
      publish: publishFlag,
    };

    setSubmitting(true);
    try {
      let savedTask;
      if (isEditing) {
        const { data } = await api.patch(`/tasks/${existingTask.id}`, payload);
        savedTask = data.task;
      } else {
        const { data } = await api.post('/tasks', payload);
        savedTask = data.task;
      }

      if (rawFiles.length) {
        await uploadBatch(savedTask.id, rawFiles, 'RAW_FOOTAGE');
      }
      if (extraFiles.length) {
        await uploadBatch(savedTask.id, extraFiles, 'IMAGE');
      }

      onSaved?.(savedTask);
      onClose();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to save task.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[92vh] rounded-2xl bg-[#0b1406] border border-[#84cc16]/35 shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[#84cc16]/15 flex items-center justify-between bg-[#0e1908]">
          <div>
            <h2 className="font-display text-lg font-bold text-white">
              {isEditing ? `Edit ${existingTask.task_code}` : 'Create & Publish Editing Task'}
            </h2>
            <p className="text-xs text-[#8cb377]">
              Published tasks broadcast instantaneously to all eligible NOVA Editors.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#8cb377] hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#d9f2c9] mb-1">
                Task Title *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Nike Run Club Summer Reel"
                className="w-full px-3.5 py-2 rounded-xl bg-[#070d04] border border-[#84cc16]/25 text-sm text-white focus:outline-none focus:border-[#a3e635]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#d9f2c9] mb-1">
                Client Name *
              </label>
              <input
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="e.g. Apex Athletics"
                className="w-full px-3.5 py-2 rounded-xl bg-[#070d04] border border-[#84cc16]/25 text-sm text-white focus:outline-none focus:border-[#a3e635]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#d9f2c9] mb-1">
                Video Editing Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-[#070d04] border border-[#84cc16]/25 text-sm text-white focus:outline-none focus:border-[#a3e635]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#d9f2c9] mb-1">
                Task Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-[#070d04] border border-[#84cc16]/25 text-sm text-white focus:outline-none focus:border-[#a3e635]"
              >
                <option value="LOW">LOW</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
                <option value="URGENT">URGENT</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#d9f2c9] mb-1">
                Expected Delivery Date *
              </label>
              <input
                type="datetime-local"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-[#070d04] border border-[#84cc16]/25 text-sm text-white focus:outline-none focus:border-[#a3e635]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#d9f2c9] mb-1">
                Payment / Task Amount (Optional)
              </label>
              <div className="flex gap-2">
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-[#070d04] border border-[#84cc16]/25 text-sm text-white"
                >
                  <option value="USD">USD</option>
                  <option value="INR">INR</option>
                  <option value="EUR">EUR</option>
                  <option value="GBP">GBP</option>
                </select>
                <input
                  type="number"
                  min="0"
                  value={payment}
                  onChange={(e) => setPayment(e.target.value)}
                  placeholder="e.g. 500"
                  className="flex-1 px-3.5 py-2 rounded-xl bg-[#070d04] border border-[#84cc16]/25 text-sm text-white focus:outline-none focus:border-[#a3e635]"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#d9f2c9] mb-1">
              Project Description *
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Summarize deliverables, aspect ratios, runtime, and creative goal..."
              className="w-full px-3.5 py-2 rounded-xl bg-[#070d04] border border-[#84cc16]/25 text-sm text-white focus:outline-none focus:border-[#a3e635]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#d9f2c9] mb-1">
              Editing Instructions
            </label>
            <textarea
              rows={3}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="LUTs, frame rate, music sync cues, captions, lower-thirds, export specs..."
              className="w-full px-3.5 py-2 rounded-xl bg-[#070d04] border border-[#84cc16]/25 text-sm text-white focus:outline-none focus:border-[#a3e635]"
            />
          </div>

          {/* Reference Video Links */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-[#d9f2c9]">
                Reference Video Links
              </label>
              <button
                type="button"
                onClick={addRefLink}
                className="inline-flex items-center gap-1 text-xs text-[#a3e635] hover:underline cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Link
              </button>
            </div>
            <div className="space-y-2">
              {referenceLinks.map((link, idx) => (
                <div key={idx} className="flex gap-2">
                  <input
                    type="text"
                    value={link.label}
                    onChange={(e) => updateRefLink(idx, 'label', e.target.value)}
                    placeholder="Label (e.g. Style Ref)"
                    className="w-40 px-3 py-1.5 rounded-lg bg-[#070d04] border border-[#84cc16]/25 text-xs text-white"
                  />
                  <input
                    type="url"
                    value={link.url}
                    onChange={(e) => updateRefLink(idx, 'url', e.target.value)}
                    placeholder="https://..."
                    className="flex-1 px-3 py-1.5 rounded-lg bg-[#070d04] border border-[#84cc16]/25 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => removeRefLink(idx)}
                    className="p-1.5 text-rose-400 hover:bg-rose-950/40 rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Raw Footage & Images/Additional Files */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <label className="p-3.5 rounded-xl bg-[#070d04] border border-dashed border-[#84cc16]/35 hover:border-[#a3e635] transition-colors cursor-pointer block">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#a3e635]">
                <UploadCloud className="w-4 h-4" />
                <span>Raw Footage Upload</span>
              </div>
              <p className="text-[11px] text-[#8cb377] mt-1">
                {rawFiles.length
                  ? `${rawFiles.length} file(s) selected`
                  : 'Select MP4, MOV, MKV, or ZIP clips'}
              </p>
              <input
                type="file"
                multiple
                onChange={(e) => setRawFiles(Array.from(e.target.files || []))}
                className="hidden"
              />
            </label>

            <label className="p-3.5 rounded-xl bg-[#070d04] border border-dashed border-[#84cc16]/35 hover:border-[#a3e635] transition-colors cursor-pointer block">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#a3e635]">
                <UploadCloud className="w-4 h-4" />
                <span>Images & Additional Files</span>
              </div>
              <p className="text-[11px] text-[#8cb377] mt-1">
                {extraFiles.length
                  ? `${extraFiles.length} file(s) selected`
                  : 'Logos, PDF briefs, audio stems, stills'}
              </p>
              <input
                type="file"
                multiple
                onChange={(e) => setExtraFiles(Array.from(e.target.files || []))}
                className="hidden"
              />
            </label>
          </div>
        </div>

        <div className="px-5 py-4 border-t border-[#84cc16]/15 bg-[#0e1908] flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-medium text-[#b7d3a7] hover:bg-white/5 cursor-pointer"
          >
            Cancel
          </button>
          {(!isEditing || existingTask?.status === 'DRAFT') && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSubmit(false)}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#142409] border border-[#84cc16]/35 text-[#a3e635] hover:bg-[#1c330d] cursor-pointer"
            >
              Save as Draft
            </button>
          )}
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleSubmit(true)}
            className="px-5 py-2 rounded-xl text-xs font-semibold bg-[#84cc16] text-[#070d04] hover:bg-[#a3e635] disabled:opacity-60 cursor-pointer"
          >
            {submitting
              ? 'Saving…'
              : isEditing
              ? existingTask.status === 'DRAFT'
                ? 'Save & Publish Task'
                : 'Save Changes'
              : 'Publish Task'}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
