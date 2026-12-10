import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileArchive,
  FileAudio,
  FileText,
  Film,
  Image as ImageIcon,
  MessageSquarePlus,
  Play,
  RotateCcw,
  Send,
  Trash2,
  UploadCloud,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import {
  api,
  formatCurrency,
  formatDateTime,
  formatRelativeDeadline,
  getErrorMessage,
  resolveFileUrl,
} from '../lib/api';
import { PriorityBadge, StatusBadge } from './StatusBadge';

const FILE_CATEGORIES_ADMIN = [
  { value: 'RAW_FOOTAGE', label: 'Raw Footage' },
  { value: 'IMAGE', label: 'Reference Image' },
  { value: 'PDF', label: 'Brief / PDF' },
  { value: 'AUDIO', label: 'Audio / Music' },
  { value: 'ARCHIVE', label: 'ZIP Assets' },
];

const FILE_CATEGORIES_EDITOR = [
  { value: 'PREVIEW_VERSION', label: 'Preview Version' },
  { value: 'EDITED_VIDEO', label: 'Edited Video' },
  { value: 'FINAL_OUTPUT', label: 'Final Output' },
  { value: 'IMAGE', label: 'Thumbnail / Still' },
  { value: 'AUDIO', label: 'Audio Stem' },
  { value: 'ARCHIVE', label: 'Project ZIP' },
];

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
}

function getFileIcon(mime = '') {
  if (mime.startsWith('video/')) return Film;
  if (mime.startsWith('image/')) return ImageIcon;
  if (mime.startsWith('audio/')) return FileAudio;
  if (mime === 'application/pdf') return FileText;
  return FileArchive;
}

function isPreviewable(mime = '') {
  return (
    mime.startsWith('video/') ||
    mime.startsWith('image/') ||
    mime.startsWith('audio/') ||
    mime === 'application/pdf'
  );
}

export function TaskDetailModal({ taskId, onClose, onTaskMutated, onAcceptTask }) {
  const { user } = useAuth();
  const { socket, pushToast } = useSocket();

  const [task, setTask] = useState(null);
  const [files, setFiles] = useState([]);
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Upload state
  const [fileCategory, setFileCategory] = useState(
    user?.role === 'ADMIN' ? 'RAW_FOOTAGE' : 'PREVIEW_VERSION'
  );
  const [uploadNotes, setUploadNotes] = useState('');
  const [uploadProgress, setUploadProgress] = useState(null);
  const [previewFile, setPreviewFile] = useState(null);

  // Progress & Notes state
  const [progressDraft, setProgressDraft] = useState(0);
  const [noteInput, setNoteInput] = useState('');
  const [revisionOpen, setRevisionOpen] = useState(false);
  const [revisionText, setRevisionText] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  const loadDetails = async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get(`/tasks/${taskId}`);
      setTask(data.task);
      setFiles(data.files || []);
      setActivities(data.activities || []);
      setProgressDraft(data.task.progress ?? 0);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load task workspace.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (taskId) loadDetails();
  }, [taskId]);

  // Real-time task workspace sync
  useEffect(() => {
    if (!socket || !taskId) return;

    const handleTaskUpdate = (updated) => {
      if (updated.id === taskId) {
        setTask(updated);
        setProgressDraft(updated.progress ?? 0);
      }
    };
    const handleFileUploaded = ({ taskId: tid, files: added, activity }) => {
      if (tid === taskId) {
        setFiles((prev) => [...added, ...prev]);
        if (activity) setActivities((prev) => [activity, ...prev]);
      }
    };
    const handleFileDeleted = ({ taskId: tid, fileId }) => {
      if (tid === taskId) {
        setFiles((prev) => prev.filter((f) => f.id !== fileId));
      }
    };
    const handleActivity = ({ taskId: tid, activity }) => {
      if (tid === taskId && activity) {
        setActivities((prev) => [activity, ...prev]);
      }
    };

    socket.on('task:updated', handleTaskUpdate);
    socket.on('task:file_uploaded', handleFileUploaded);
    socket.on('task:file_deleted', handleFileDeleted);
    socket.on('task:activity', handleActivity);

    return () => {
      socket.off('task:updated', handleTaskUpdate);
      socket.off('task:file_uploaded', handleFileUploaded);
      socket.off('task:file_deleted', handleFileDeleted);
      socket.off('task:activity', handleActivity);
    };
  }, [socket, taskId]);

  const isAdmin = user?.role === 'ADMIN';
  const assignedEditorId = task?.assigned_editor_id?.id || task?.assigned_editor_id?._id;
  const isAssignedEditor = user?.role === 'EDITOR' && assignedEditorId === user?.id;
  const canAccessPrivateFiles = isAdmin || isAssignedEditor;

  const handleFileUpload = async (e) => {
    const selected = Array.from(e.target.files || []);
    if (!selected.length) return;

    const formData = new FormData();
    formData.append('file_category', fileCategory);
    if (uploadNotes.trim()) formData.append('notes', uploadNotes.trim());
    for (const file of selected) {
      formData.append('files', file);
    }

    setUploadProgress(0);
    try {
      const { data } = await api.post(`/tasks/${taskId}/files`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (evt) => {
          if (evt.total) {
            setUploadProgress(Math.round((evt.loaded * 100) / evt.total));
          }
        },
      });
      setFiles((prev) => {
        const existingIds = new Set(prev.map((f) => f.id));
        const fresh = (data.files || []).filter((f) => !existingIds.has(f.id));
        return [...fresh, ...prev];
      });
      setUploadNotes('');
      pushToast({
        title: 'Files Uploaded',
        message: `${selected.length} file(s) attached to ${task.task_code}.`,
        variant: 'success',
      });
      onTaskMutated?.();
    } catch (err) {
      pushToast({
        title: 'Upload Failed',
        message: getErrorMessage(err),
        variant: 'danger',
      });
    } finally {
      setUploadProgress(null);
      e.target.value = '';
    }
  };

  const handleDeleteFile = async (fileId) => {
    try {
      await api.delete(`/files/${fileId}`);
      setFiles((prev) => prev.filter((f) => f.id !== fileId));
      pushToast({ title: 'File Removed', message: 'Attachment deleted.', variant: 'info' });
    } catch (err) {
      pushToast({ title: 'Delete Failed', message: getErrorMessage(err), variant: 'danger' });
    }
  };

  const handleStatusChange = async (nextStatus, notes = '') => {
    setActionBusy(true);
    try {
      const { data } = await api.patch(`/tasks/${taskId}/status`, {
        status: nextStatus,
        notes,
      });
      setTask(data.task);
      setRevisionOpen(false);
      setRevisionText('');
      loadDetails();
      onTaskMutated?.(data.task);
      pushToast({
        title: 'Status Updated',
        message: `${data.task.task_code} is now ${nextStatus.replace(/_/g, ' ')}.`,
        variant: 'success',
      });
    } catch (err) {
      pushToast({ title: 'Action Failed', message: getErrorMessage(err), variant: 'danger' });
    } finally {
      setActionBusy(false);
    }
  };

  const handleSaveProgress = async () => {
    setActionBusy(true);
    try {
      const { data } = await api.patch(`/tasks/${taskId}/progress`, {
        progress: Number(progressDraft),
      });
      setTask(data.task);
      loadDetails();
      onTaskMutated?.(data.task);
      pushToast({
        title: 'Progress Saved',
        message: `${data.task.task_code} updated to ${data.task.progress}%.`,
        variant: 'success',
      });
    } catch (err) {
      pushToast({ title: 'Error', message: getErrorMessage(err), variant: 'danger' });
    } finally {
      setActionBusy(false);
    }
  };

  const handleSendNote = async (e) => {
    e.preventDefault();
    if (!noteInput.trim()) return;
    setActionBusy(true);
    try {
      const { data } = await api.post(`/tasks/${taskId}/notes`, { note: noteInput.trim() });
      setActivities((prev) => {
        if (prev.some((a) => a.id === data.activity.id)) return prev;
        return [data.activity, ...prev];
      });
      setNoteInput('');
    } catch (err) {
      pushToast({ title: 'Note Failed', message: getErrorMessage(err), variant: 'danger' });
    } finally {
      setActionBusy(false);
    }
  };

  const deadlineInfo = formatRelativeDeadline(task?.deadline);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[92vh] rounded-2xl bg-[#0b1406] border border-[#84cc16]/30 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#84cc16]/15 flex items-center justify-between gap-4 bg-[#0e1908]">
          {loading ? (
            <span className="text-sm text-[#8cb377]">Loading task workspace…</span>
          ) : task ? (
            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
              <span className="font-mono text-xs font-semibold px-2.5 py-1 rounded-md bg-[#142409] text-[#a3e635] border border-[#84cc16]/35">
                {task.task_code}
              </span>
              <h2 className="font-display text-base sm:text-lg font-bold text-white truncate">
                {task.title}
              </h2>
              <StatusBadge status={task.status} />
              <PriorityBadge priority={task.priority} />
            </div>
          ) : (
            <span className="text-sm text-rose-300">{error}</span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#8cb377] hover:text-white hover:bg-white/5 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        {!loading && task && (
          <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left 2 columns: Brief, Workflow Controls, Files */}
            <div className="lg:col-span-2 space-y-6">
              {/* Metadata Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-[#0e1908] border border-[#84cc16]/15">
                  <p className="text-[11px] text-[#8cb377]">Client</p>
                  <p className="text-sm font-semibold text-white mt-0.5 truncate">
                    {task.client_name}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-[#0e1908] border border-[#84cc16]/15">
                  <p className="text-[11px] text-[#8cb377]">Category</p>
                  <p className="text-sm font-semibold text-white mt-0.5 truncate">
                    {task.category}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-[#0e1908] border border-[#84cc16]/15">
                  <p className="text-[11px] text-[#8cb377]">Payout</p>
                  <p className="text-sm font-semibold text-[#a3e635] mt-0.5">
                    {formatCurrency(task.payment, task.currency)}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-[#0e1908] border border-[#84cc16]/15">
                  <p className="text-[11px] text-[#8cb377]">Deadline</p>
                  <p
                    className={`text-xs font-semibold mt-0.5 ${
                      deadlineInfo.isOverdue
                        ? 'text-rose-400'
                        : deadlineInfo.isUrgent
                        ? 'text-amber-300'
                        : 'text-white'
                    }`}
                  >
                    {formatDateTime(task.deadline)} ({deadlineInfo.text})
                  </p>
                </div>
              </div>

              {/* Description & Instructions */}
              <div className="rounded-2xl bg-[#0e1908] border border-[#84cc16]/15 p-4 space-y-4">
                <div>
                  <h3 className="text-xs font-mono uppercase tracking-wider text-[#a3e635]/80 mb-1.5">
                    Project Description
                  </h3>
                  <p className="text-sm text-[#e2f2d8] leading-relaxed whitespace-pre-wrap">
                    {task.description}
                  </p>
                </div>
                {task.instructions && (
                  <div className="pt-3 border-t border-[#84cc16]/10">
                    <h3 className="text-xs font-mono uppercase tracking-wider text-[#a3e635]/80 mb-1.5">
                      Editing Instructions
                    </h3>
                    <p className="text-sm text-[#c7dfba] leading-relaxed whitespace-pre-wrap">
                      {task.instructions}
                    </p>
                  </div>
                )}
                {task.revision_notes && (
                  <div className="p-3 rounded-xl bg-rose-950/35 border border-rose-500/35">
                    <p className="text-xs font-semibold text-rose-300 mb-1">
                      Latest Revision Feedback
                    </p>
                    <p className="text-xs text-rose-100 whitespace-pre-wrap">
                      {task.revision_notes}
                    </p>
                  </div>
                )}
                {task.reference_links?.length > 0 && (
                  <div className="pt-3 border-t border-[#84cc16]/10">
                    <h3 className="text-xs font-mono uppercase tracking-wider text-[#a3e635]/80 mb-2">
                      Reference Links
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {task.reference_links.map((link, idx) => (
                        <a
                          key={idx}
                          href={link.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#142409] border border-[#84cc16]/30 text-xs text-[#a3e635] hover:bg-[#1b310c] transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>{link.label || link.url}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Workflow & Status Actions */}
              <div className="rounded-2xl bg-[#0e1908] border border-[#84cc16]/20 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-xs font-mono uppercase tracking-wider text-[#a3e635]/80">
                      Workflow & Progress
                    </h3>
                    <p className="text-xs text-[#8cb377] mt-0.5">
                      {task.assigned_editor_id
                        ? `Assigned Editor: ${task.assigned_editor_id.name}`
                        : 'Awaiting Editor acceptance'}
                    </p>
                  </div>
                  <span className="font-mono text-sm font-bold text-[#a3e635]">
                    {task.progress ?? 0}%
                  </span>
                </div>

                {/* Progress bar */}
                <div className="h-2 rounded-full bg-[#070d04] overflow-hidden border border-[#84cc16]/15">
                  <div
                    style={{ width: `${task.progress ?? 0}%` }}
                    className="h-full bg-gradient-to-r from-[#84cc16] to-[#a3e635] transition-all duration-300"
                  />
                </div>

                {/* Editor accept button if still AVAILABLE */}
                {user?.role === 'EDITOR' && task.status === 'AVAILABLE' && (
                  <button
                    type="button"
                    onClick={() => onAcceptTask?.(task.id)}
                    className="w-full py-2.5 px-4 rounded-xl bg-[#84cc16] text-[#070d04] font-semibold text-sm hover:bg-[#a3e635] transition-colors cursor-pointer"
                  >
                    Accept Task Now
                  </button>
                )}

                {/* Assigned Editor Controls */}
                {isAssignedEditor && (
                  <div className="space-y-3 pt-2 border-t border-[#84cc16]/10">
                    {['ASSIGNED', 'IN_PROGRESS', 'REVISION_REQUIRED'].includes(task.status) && (
                      <div className="flex flex-wrap items-center gap-3">
                        <input
                          type="range"
                          min="0"
                          max="100"
                          step="5"
                          value={progressDraft}
                          onChange={(e) => setProgressDraft(Number(e.target.value))}
                          className="flex-1 accent-[#84cc16]"
                        />
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={handleSaveProgress}
                          className="px-3.5 py-1.5 rounded-lg bg-[#142409] border border-[#84cc16]/40 text-xs font-medium text-[#a3e635] hover:bg-[#1c330d] cursor-pointer"
                        >
                          Save {progressDraft}%
                        </button>
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2">
                      {task.status === 'ASSIGNED' && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => handleStatusChange('IN_PROGRESS')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#84cc16] text-[#070d04] text-xs font-semibold hover:bg-[#a3e635] cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5" />
                          Start Editing
                        </button>
                      )}
                      {task.status === 'REVISION_REQUIRED' && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => handleStatusChange('IN_PROGRESS')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 text-[#070d04] text-xs font-semibold hover:bg-amber-300 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Resume Revision
                        </button>
                      )}
                      {['IN_PROGRESS', 'REVISION_REQUIRED'].includes(task.status) && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => handleStatusChange('IN_REVIEW')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#84cc16] text-[#070d04] text-xs font-semibold hover:bg-[#a3e635] cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Submit for Review
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Admin Controls */}
                {isAdmin && (
                  <div className="space-y-3 pt-2 border-t border-[#84cc16]/10">
                    <div className="flex flex-wrap gap-2">
                      {task.status === 'DRAFT' && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => handleStatusChange('AVAILABLE')}
                          className="px-4 py-2 rounded-xl bg-[#84cc16] text-[#070d04] text-xs font-semibold hover:bg-[#a3e635] cursor-pointer"
                        >
                          Publish Task
                        </button>
                      )}
                      {task.status === 'IN_REVIEW' && (
                        <>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => handleStatusChange('COMPLETED', 'Approved by Admin.')}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#84cc16] text-[#070d04] text-xs font-semibold hover:bg-[#a3e635] cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Approve & Complete
                          </button>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => setRevisionOpen((v) => !v)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-200 text-xs font-semibold hover:bg-rose-500/30 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Request Revision
                          </button>
                        </>
                      )}
                      {['AVAILABLE', 'ASSIGNED', 'IN_PROGRESS', 'IN_REVIEW', 'REVISION_REQUIRED'].includes(
                        task.status
                      ) && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={async () => {
                            setActionBusy(true);
                            try {
                              const { data } = await api.post(`/tasks/${taskId}/cancel`);
                              setTask(data.task);
                              loadDetails();
                              onTaskMutated?.(data.task);
                            } finally {
                              setActionBusy(false);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-zinc-300 text-xs font-medium hover:bg-zinc-700 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Cancel Task
                        </button>
                      )}
                      {task.status === 'CANCELLED' && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={async () => {
                            setActionBusy(true);
                            try {
                              const { data } = await api.post(`/tasks/${taskId}/reopen`);
                              setTask(data.task);
                              loadDetails();
                              onTaskMutated?.(data.task);
                            } finally {
                              setActionBusy(false);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#84cc16] text-[#070d04] text-xs font-semibold hover:bg-[#a3e635] cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Reopen to Available
                        </button>
                      )}
                    </div>

                    {revisionOpen && (
                      <div className="p-3 rounded-xl bg-[#070d04] border border-rose-500/30 space-y-2">
                        <textarea
                          rows={3}
                          value={revisionText}
                          onChange={(e) => setRevisionText(e.target.value)}
                          placeholder="Specify exact timecodes, pacing, audio, or color revision notes..."
                          className="w-full rounded-lg bg-[#0e1908] border border-rose-500/30 p-2.5 text-xs text-white focus:outline-none focus:border-rose-400"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setRevisionOpen(false)}
                            className="px-3 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-white cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={!revisionText.trim() || actionBusy}
                            onClick={() =>
                              handleStatusChange('REVISION_REQUIRED', revisionText.trim())
                            }
                            className="px-3.5 py-1.5 rounded-lg bg-rose-500 text-white text-xs font-semibold hover:bg-rose-400 disabled:opacity-50 cursor-pointer"
                          >
                            Send Revision Request
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Task File Management */}
              <div className="rounded-2xl bg-[#0e1908] border border-[#84cc16]/15 p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-mono uppercase tracking-wider text-[#a3e635]/80">
                    Task Files & Footage ({files.length})
                  </h3>
                  <span className="text-[11px] text-[#8cb377]">
                    Video, Image, PDF, Audio, ZIP (max 250MB)
                  </span>
                </div>

                {!canAccessPrivateFiles ? (
                  <div className="rounded-xl bg-[#070d04] border border-[#84cc16]/20 p-4 text-xs text-[#b7d3a7]">
                    Private task files are protected. Accept this task to unlock raw footage
                    downloads and upload edited deliverables.
                  </div>
                ) : (
                  <>
                    {/* Upload Controls */}
                    <div className="rounded-xl bg-[#070d04] border border-dashed border-[#84cc16]/35 p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={fileCategory}
                          onChange={(e) => setFileCategory(e.target.value)}
                          className="px-3 py-1.5 rounded-lg bg-[#142409] border border-[#84cc16]/30 text-xs text-white focus:outline-none"
                        >
                          {(isAdmin ? FILE_CATEGORIES_ADMIN : FILE_CATEGORIES_EDITOR).map((c) => (
                            <option key={c.value} value={c.value}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={uploadNotes}
                          onChange={(e) => setUploadNotes(e.target.value)}
                          placeholder="Optional version note (e.g. v2 color pass)"
                          className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg bg-[#0e1908] border border-[#84cc16]/20 text-xs text-white placeholder-[#7da168]/60 focus:outline-none"
                        />
                        <label className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#84cc16] text-[#070d04] text-xs font-semibold hover:bg-[#a3e635] cursor-pointer">
                          <UploadCloud className="w-3.5 h-3.5" />
                          <span>Upload Files</span>
                          <input
                            type="file"
                            multiple
                            onChange={handleFileUpload}
                            className="hidden"
                          />
                        </label>
                      </div>

                      {uploadProgress !== null && (
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px] font-mono text-[#a3e635]">
                            <span>Uploading…</span>
                            <span>{uploadProgress}%</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-[#142409] overflow-hidden">
                            <div
                              style={{ width: `${uploadProgress}%` }}
                              className="h-full bg-[#a3e635] transition-all"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* File List */}
                    <div className="space-y-2">
                      {files.length === 0 ? (
                        <p className="text-xs text-[#8cb377] py-3 text-center">
                          No files uploaded yet.
                        </p>
                      ) : (
                        files.map((file) => {
                          const Icon = getFileIcon(file.file_type);
                          const canPreview = isPreviewable(file.file_type);
                          return (
                            <div
                              key={file.id}
                              className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-[#070d04]/90 border border-[#84cc16]/15"
                            >
                              <div className="flex items-center gap-3 min-w-0 flex-1">
                                <div className="w-9 h-9 rounded-lg bg-[#142409] border border-[#84cc16]/25 flex items-center justify-center text-[#a3e635] shrink-0">
                                  <Icon className="w-4 h-4" />
                                </div>
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-white truncate">
                                    {file.file_name}
                                  </p>
                                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#8cb377] mt-0.5">
                                    <span className="font-mono text-[#a3e635]/90">
                                      {file.file_category.replace(/_/g, ' ')}
                                    </span>
                                    <span>•</span>
                                    <span>{formatBytes(file.file_size)}</span>
                                    {file.uploaded_by?.name && (
                                      <>
                                        <span>•</span>
                                        <span>by {file.uploaded_by.name}</span>
                                      </>
                                    )}
                                  </div>
                                  {file.notes && (
                                    <p className="text-[11px] text-[#c7dfba]/75 mt-0.5">
                                      {file.notes}
                                    </p>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5">
                                {canPreview && (
                                  <button
                                    type="button"
                                    onClick={() => setPreviewFile(file)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#142409] text-[#a3e635] text-xs hover:bg-[#1c330d] cursor-pointer"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    Preview
                                  </button>
                                )}
                                <a
                                  href={resolveFileUrl(file.file_url)}
                                  download={file.file_name}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 text-white text-xs hover:bg-white/10"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  Download
                                </a>
                                {(isAdmin ||
                                  (file.uploaded_by?.id === user?.id &&
                                    task.status !== 'COMPLETED')) && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteFile(file.id)}
                                    className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-950/50 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Right column: Notes & Live Audit Activity */}
            <div className="rounded-2xl bg-[#0e1908] border border-[#84cc16]/15 p-4 flex flex-col max-h-[650px]">
              <div className="flex items-center gap-2 mb-3">
                <Activity className="w-4 h-4 text-[#a3e635]" />
                <h3 className="text-xs font-mono uppercase tracking-wider text-[#a3e635]/80">
                  Activity & Notes
                </h3>
              </div>

              {canAccessPrivateFiles && (
                <form onSubmit={handleSendNote} className="mb-4 flex gap-2">
                  <input
                    type="text"
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="Post a note or update..."
                    className="flex-1 px-3 py-2 rounded-xl bg-[#070d04] border border-[#84cc16]/25 text-xs text-white placeholder-[#7da168]/60 focus:outline-none focus:border-[#a3e635]"
                  />
                  <button
                    type="submit"
                    disabled={actionBusy || !noteInput.trim()}
                    className="px-3 py-2 rounded-xl bg-[#84cc16] text-[#070d04] hover:bg-[#a3e635] disabled:opacity-50 cursor-pointer"
                  >
                    <MessageSquarePlus className="w-4 h-4" />
                  </button>
                </form>
              )}

              <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                {activities.map((act) => (
                  <div
                    key={act.id}
                    className="p-3 rounded-xl bg-[#070d04]/80 border border-[#84cc16]/10 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#a3e635]">
                        {act.user_id?.name || 'System'}
                      </span>
                      <span className="text-[10px] font-mono text-[#7da168]">
                        {formatDateTime(act.timestamp)}
                      </span>
                    </div>
                    <p className="text-xs text-[#d9f2c9] leading-snug">{act.details}</p>
                    {act.new_status && act.previous_status !== act.new_status && (
                      <p className="text-[10px] font-mono text-[#8cb377]">
                        {act.previous_status || 'NEW'} → {act.new_status}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </motion.div>

      {/* Media Preview Sub-Modal */}
      {previewFile && (
        <div
          className="fixed inset-0 z-[70] bg-black/85 flex items-center justify-center p-4"
          onClick={() => setPreviewFile(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl rounded-2xl bg-[#0b1406] border border-[#84cc16]/40 overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-[#84cc16]/20 flex items-center justify-between">
              <span className="text-xs font-semibold text-white truncate">
                {previewFile.file_name}
              </span>
              <button
                type="button"
                onClick={() => setPreviewFile(null)}
                className="text-[#9dc486] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 flex items-center justify-center bg-black max-h-[78vh]">
              {previewFile.file_type.startsWith('video/') && (
                <video
                  src={resolveFileUrl(previewFile.file_url, true)}
                  controls
                  autoPlay
                  className="max-h-[72vh] w-full rounded-lg"
                />
              )}
              {previewFile.file_type.startsWith('image/') && (
                <img
                  src={resolveFileUrl(previewFile.file_url, true)}
                  alt={previewFile.file_name}
                  className="max-h-[72vh] object-contain rounded-lg"
                />
              )}
              {previewFile.file_type.startsWith('audio/') && (
                <audio src={resolveFileUrl(previewFile.file_url, true)} controls className="w-full" />
              )}
              {previewFile.file_type === 'application/pdf' && (
                <iframe
                  title={previewFile.file_name}
                  src={resolveFileUrl(previewFile.file_url, true)}
                  className="w-full h-[72vh] rounded-lg bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
