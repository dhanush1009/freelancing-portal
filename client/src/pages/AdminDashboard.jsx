import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Briefcase,
  CheckCircle2,
  Clock,
  Edit3,
  FolderOpen,
  History,
  LayoutDashboard,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { DashboardShell } from '../components/DashboardShell';
import { EditorFormModal, EditorHistoryModal } from '../components/EditorManagerModal';
import { PriorityBadge, StatusBadge } from '../components/StatusBadge';
import { TaskDetailModal } from '../components/TaskDetailModal';
import { TaskFormModal } from '../components/TaskFormModal';
import { useSocket } from '../context/SocketContext';
import { api, formatCurrency, formatDateTime, formatRelativeDeadline, getErrorMessage } from '../lib/api';

export default function AdminDashboard() {
  const { socket, pushToast } = useSocket();

  const [section, setSection] = useState('overview');
  const [stats, setStats] = useState(null);
  const [categoryBreakdown, setCategoryBreakdown] = useState([]);
  const [recentActivity, setRecentActivity] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [editors, setEditors] = useState([]);
  const [admins, setAdmins] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [overdueOnly, setOverdueOnly] = useState(false);

  // Modals
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [selectedTaskId, setSelectedTaskId] = useState(null);
  const [editorModal, setEditorModal] = useState(null); // { editor, role }
  const [historyEditorId, setHistoryEditorId] = useState(null);

  const fetchAll = useCallback(async () => {
    try {
      const [statsRes, tasksRes, editorsRes, adminsRes] = await Promise.all([
        api.get('/admin/stats'),
        api.get('/tasks'),
        api.get('/admin/editors'),
        api.get('/admin/admins'),
      ]);
      setStats(statsRes.data.stats);
      setCategoryBreakdown(statsRes.data.categoryBreakdown || []);
      setRecentActivity(statsRes.data.recentActivity || []);
      setTasks(tasksRes.data.tasks || []);
      setEditors(editorsRes.data.editors || []);
      setAdmins(adminsRes.data.admins || []);
    } catch (err) {
      pushToast({ title: 'Sync Error', message: getErrorMessage(err), variant: 'danger' });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  // Real-time Socket.IO handlers
  useEffect(() => {
    if (!socket) return;

    const refreshStatsOnly = () => {
      api.get('/admin/stats').then((res) => {
        setStats(res.data.stats);
        setCategoryBreakdown(res.data.categoryBreakdown || []);
        setRecentActivity(res.data.recentActivity || []);
      }).catch(() => {});
      api.get('/admin/editors').then((res) => {
        setEditors(res.data.editors || []);
      }).catch(() => {});
    };

    const onTaskCreated = (task) => {
      setTasks((prev) => [task, ...prev.filter((t) => t.id !== task.id)]);
      refreshStatsOnly();
    };
    const onTaskUpdated = (task) => {
      setTasks((prev) => {
        const exists = prev.some((t) => t.id === task.id);
        return exists ? prev.map((t) => (t.id === task.id ? task : t)) : [task, ...prev];
      });
      refreshStatsOnly();
    };
    const onTaskDeleted = ({ taskId }) => {
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      refreshStatsOnly();
    };
    const onPresence = ({ userId, online }) => {
      setEditors((prev) =>
        prev.map((ed) => (ed.id === userId ? { ...ed, online } : ed))
      );
    };
    const onEditorMutated = () => refreshStatsOnly();

    socket.on('task:created', onTaskCreated);
    socket.on('task:updated', onTaskUpdated);
    socket.on('task:deleted', onTaskDeleted);
    socket.on('task:activity', refreshStatsOnly);
    socket.on('presence:update', onPresence);
    socket.on('editor:created', onEditorMutated);
    socket.on('editor:updated', onEditorMutated);

    return () => {
      socket.off('task:created', onTaskCreated);
      socket.off('task:updated', onTaskUpdated);
      socket.off('task:deleted', onTaskDeleted);
      socket.off('task:activity', refreshStatsOnly);
      socket.off('presence:update', onPresence);
      socket.off('editor:created', onEditorMutated);
      socket.off('editor:updated', onEditorMutated);
    };
  }, [socket]);

  const filteredTasks = useMemo(() => {
    const now = Date.now();
    return tasks.filter((t) => {
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (overdueOnly) {
        const isOpen = ['AVAILABLE', 'ASSIGNED', 'IN_PROGRESS', 'IN_REVIEW', 'REVISION_REQUIRED'].includes(t.status);
        if (!isOpen || new Date(t.deadline).getTime() >= now) return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = `${t.task_code} ${t.title} ${t.client_name} ${t.category} ${t.assigned_editor_id?.name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tasks, statusFilter, overdueOnly, search]);

  const handlePublishTask = async (taskId) => {
    try {
      await api.post(`/tasks/${taskId}/publish`);
      pushToast({ title: 'Task Published', message: 'Broadcasted to all eligible Editors.', variant: 'success' });
      fetchAll();
    } catch (err) {
      pushToast({ title: 'Publish Failed', message: getErrorMessage(err), variant: 'danger' });
    }
  };

  const handleCancelTask = async (taskId) => {
    try {
      await api.post(`/tasks/${taskId}/cancel`);
      pushToast({ title: 'Task Cancelled', message: 'Task moved to Cancelled.', variant: 'info' });
      fetchAll();
    } catch (err) {
      pushToast({ title: 'Cancel Failed', message: getErrorMessage(err), variant: 'danger' });
    }
  };

  const handleReopenTask = async (taskId) => {
    try {
      await api.post(`/tasks/${taskId}/reopen`);
      pushToast({ title: 'Task Reopened', message: 'Task is now AVAILABLE to all Editors.', variant: 'success' });
      fetchAll();
    } catch (err) {
      pushToast({ title: 'Reopen Failed', message: getErrorMessage(err), variant: 'danger' });
    }
  };

  const handleDeleteTask = async (taskId, code) => {
    if (!window.confirm(`Permanently delete ${code} and all its files?`)) return;
    try {
      await api.delete(`/tasks/${taskId}`);
      pushToast({ title: 'Task Deleted', message: `${code} removed.`, variant: 'info' });
      fetchAll();
    } catch (err) {
      pushToast({ title: 'Delete Failed', message: getErrorMessage(err), variant: 'danger' });
    }
  };

  const toggleEditorActive = async (editor) => {
    try {
      await api.patch(`/admin/editors/${editor.id}`, { is_active: !editor.is_active });
      pushToast({
        title: editor.is_active ? 'Editor Deactivated' : 'Editor Activated',
        message: `${editor.name} account updated.`,
        variant: 'info',
      });
      fetchAll();
    } catch (err) {
      pushToast({ title: 'Update Failed', message: getErrorMessage(err), variant: 'danger' });
    }
  };

  const navItems = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'tasks', label: 'Tasks & Monitor', icon: Briefcase, badge: stats?.inReviewTasks || 0 },
    { id: 'editors', label: 'Editors', icon: Users, badge: stats?.totalEditors || 0 },
    { id: 'admins', label: 'Admin Access', icon: ShieldCheck },
  ];

  const statCards = [
    { label: 'Total Editors', value: stats?.totalEditors ?? 0, icon: Users, accent: 'text-white' },
    { label: 'Available Editors', value: stats?.availableEditors ?? 0, icon: UserCheck, accent: 'text-[#a3e635]' },
    { label: 'Total Tasks', value: stats?.totalTasks ?? 0, icon: Briefcase, accent: 'text-white' },
    { label: 'Available Tasks', value: stats?.availableTasks ?? 0, icon: Send, accent: 'text-[#a3e635]' },
    { label: 'Assigned Tasks', value: stats?.assignedTasks ?? 0, icon: Clock, accent: 'text-sky-300' },
    { label: 'In Progress Tasks', value: stats?.inProgressTasks ?? 0, icon: RefreshCw, accent: 'text-amber-300' },
    { label: 'Completed Tasks', value: stats?.completedTasks ?? 0, icon: CheckCircle2, accent: 'text-emerald-300' },
    { label: 'Overdue Tasks', value: stats?.overdueTasks ?? 0, icon: AlertTriangle, accent: 'text-rose-400' },
  ];

  return (
    <DashboardShell
      title="Admin Command Center"
      subtitle="Publish editing briefs, monitor live ownership, review deliverables, and manage Editors."
      navItems={navItems}
      activeSection={section}
      onSelectSection={setSection}
      headerActions={
        <button
          type="button"
          onClick={() => {
            setEditingTask(null);
            setTaskModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#84cc16] text-[#070d04] text-xs font-semibold hover:bg-[#a3e635] transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>New Task</span>
        </button>
      }
    >
      {loading ? (
        <div className="py-20 text-center text-sm text-[#8cb377]">Loading NOVA command data…</div>
      ) : (
        <>
          {/* OVERVIEW SECTION */}
          {section === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                {statCards.map((card) => {
                  const Icon = card.icon;
                  return (
                    <div
                      key={card.label}
                      className="rounded-2xl bg-[#0e1908] border border-[#84cc16]/15 p-4 hover:border-[#84cc16]/35 transition-colors"
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs text-[#8cb377]">{card.label}</span>
                        <Icon className={`w-4 h-4 ${card.accent}`} />
                      </div>
                      <p className={`font-display text-2xl font-bold ${card.accent}`}>
                        {card.value}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Category Breakdown Chart */}
                <div className="rounded-2xl bg-[#0e1908] border border-[#84cc16]/15 p-5">
                  <div className="flex items-center gap-2 mb-4">
                    <BarChart3 className="w-4 h-4 text-[#a3e635]" />
                    <h2 className="font-display text-sm font-semibold text-white">
                      Tasks by Category
                    </h2>
                  </div>
                  <div className="space-y-3">
                    {categoryBreakdown.length === 0 ? (
                      <p className="text-xs text-[#8cb377]">No tasks yet.</p>
                    ) : (
                      categoryBreakdown.map((item) => {
                        const pct = stats?.totalTasks
                          ? Math.round((item.count / stats.totalTasks) * 100)
                          : 0;
                        return (
                          <div key={item.category} className="space-y-1">
                            <div className="flex justify-between text-xs">
                              <span className="text-[#d9f2c9]">{item.category}</span>
                              <span className="font-mono text-[#a3e635]">
                                {item.count} ({pct}%)
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-[#070d04] overflow-hidden">
                              <div
                                style={{ width: `${pct}%` }}
                                className="h-full bg-[#84cc16] rounded-full"
                              />
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Live Activity Feed */}
                <div className="lg:col-span-2 rounded-2xl bg-[#0e1908] border border-[#84cc16]/15 p-5">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                      <Activity className="w-4 h-4 text-[#a3e635]" />
                      <h2 className="font-display text-sm font-semibold text-white">
                        Real-Time Studio Feed
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSection('tasks')}
                      className="text-xs text-[#a3e635] hover:underline cursor-pointer"
                    >
                      Monitor all tasks →
                    </button>
                  </div>
                  <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                    {recentActivity.length === 0 ? (
                      <p className="text-xs text-[#8cb377]">No activity logged yet.</p>
                    ) : (
                      recentActivity.map((act) => (
                        <div
                          key={act.id}
                          className="p-3 rounded-xl bg-[#070d04]/80 border border-[#84cc16]/10 flex items-start justify-between gap-3"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              {act.task_id?.task_code && (
                                <span className="font-mono text-[11px] text-[#a3e635]">
                                  {act.task_id.task_code}
                                </span>
                              )}
                              <span className="text-xs font-medium text-white">
                                {act.details}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#8cb377] mt-0.5">
                              Actor: {act.user_id?.name || 'System'} ({act.user_id?.role || 'SYS'})
                            </p>
                          </div>
                          <span className="text-[10px] font-mono text-[#7da168] shrink-0">
                            {formatDateTime(act.timestamp)}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Pending Review Queue Highlight */}
              {(stats?.inReviewTasks ?? 0) > 0 && (
                <div className="rounded-2xl bg-[#142409]/70 border border-[#84cc16]/35 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-white">
                      {stats.inReviewTasks} task(s) awaiting Admin review
                    </p>
                    <p className="text-xs text-[#c7dfba]/80">
                      Preview edited deliverables and approve or request revisions.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter('IN_REVIEW');
                      setSection('tasks');
                    }}
                    className="px-4 py-2 rounded-xl bg-[#84cc16] text-[#070d04] text-xs font-semibold hover:bg-[#a3e635] cursor-pointer"
                  >
                    Review Submissions
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TASKS & REAL-TIME MONITORING SECTION */}
          {section === 'tasks' && (
            <div className="space-y-4">
              {/* Toolbar */}
              <div className="rounded-2xl bg-[#0e1908] border border-[#84cc16]/15 p-3.5 flex flex-wrap items-center gap-3">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-[#8cb377] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search task ID, title, client, or editor..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#070d04] border border-[#84cc16]/20 text-xs text-white focus:outline-none focus:border-[#a3e635]"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-[#070d04] border border-[#84cc16]/20 text-xs text-white"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="AVAILABLE">AVAILABLE</option>
                  <option value="ASSIGNED">ASSIGNED</option>
                  <option value="IN_PROGRESS">IN PROGRESS</option>
                  <option value="IN_REVIEW">IN REVIEW</option>
                  <option value="REVISION_REQUIRED">REVISION REQUIRED</option>
                  <option value="COMPLETED">COMPLETED</option>
                  <option value="DRAFT">DRAFT</option>
                  <option value="CANCELLED">CANCELLED</option>
                </select>
                <label className="inline-flex items-center gap-2 text-xs text-[#d9f2c9] px-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={overdueOnly}
                    onChange={(e) => setOverdueOnly(e.target.checked)}
                    className="accent-[#84cc16]"
                  />
                  Overdue only
                </label>
              </div>

              {/* Monitoring Table */}
              <div className="rounded-2xl bg-[#0e1908] border border-[#84cc16]/15 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#84cc16]/15 bg-[#0b1406] text-[11px] font-mono uppercase text-[#8cb377]">
                        <th className="py-3 px-4">Task ID</th>
                        <th className="py-3 px-4">Task & Client</th>
                        <th className="py-3 px-4">Assigned Editor</th>
                        <th className="py-3 px-4">Accepted</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">Deadline</th>
                        <th className="py-3 px-4">Progress</th>
                        <th className="py-3 px-4">Updated</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#84cc16]/10 text-xs">
                      {filteredTasks.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-10 text-center text-[#8cb377]">
                            No tasks match the current filters.
                          </td>
                        </tr>
                      ) : (
                        filteredTasks.map((task) => {
                          const dl = formatRelativeDeadline(task.deadline);
                          return (
                            <tr
                              key={task.id}
                              className="hover:bg-white/[0.02] transition-colors"
                            >
                              <td className="py-3.5 px-4 font-mono font-semibold text-[#a3e635] whitespace-nowrap">
                                {task.task_code}
                              </td>
                              <td className="py-3.5 px-4 min-w-[210px]">
                                <button
                                  type="button"
                                  onClick={() => setSelectedTaskId(task.id)}
                                  className="font-semibold text-white hover:text-[#a3e635] text-left cursor-pointer"
                                >
                                  {task.title}
                                </button>
                                <div className="flex items-center gap-2 text-[11px] text-[#8cb377] mt-0.5">
                                  <span>{task.client_name}</span>
                                  <span>•</span>
                                  <span>{formatCurrency(task.payment, task.currency)}</span>
                                  <span>•</span>
                                  <PriorityBadge priority={task.priority} />
                                </div>
                              </td>
                              <td className="py-3.5 px-4 whitespace-nowrap">
                                {task.assigned_editor_id ? (
                                  <span className="text-white font-medium">
                                    {task.assigned_editor_id.name}
                                  </span>
                                ) : (
                                  <span className="text-[#7da168] italic">Unassigned</span>
                                )}
                              </td>
                              <td className="py-3.5 px-4 whitespace-nowrap text-[#b7d3a7] font-mono text-[11px]">
                                {formatDateTime(task.accepted_at)}
                              </td>
                              <td className="py-3.5 px-4 whitespace-nowrap">
                                <StatusBadge status={task.status} />
                              </td>
                              <td className="py-3.5 px-4 whitespace-nowrap">
                                <span
                                  className={`font-mono text-[11px] ${
                                    task.status !== 'COMPLETED' && dl.isOverdue
                                      ? 'text-rose-400 font-semibold'
                                      : 'text-[#b7d3a7]'
                                  }`}
                                >
                                  {formatDateTime(task.deadline)}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 min-w-[110px]">
                                <div className="flex items-center gap-2">
                                  <div className="flex-1 h-1.5 rounded-full bg-[#070d04] overflow-hidden">
                                    <div
                                      style={{ width: `${task.progress ?? 0}%` }}
                                      className="h-full bg-[#84cc16]"
                                    />
                                  </div>
                                  <span className="font-mono text-[11px] text-[#a3e635]">
                                    {task.progress ?? 0}%
                                  </span>
                                </div>
                              </td>
                              <td className="py-3.5 px-4 whitespace-nowrap font-mono text-[11px] text-[#7da168]">
                                {formatDateTime(task.updated_at)}
                              </td>
                              <td className="py-3.5 px-4 whitespace-nowrap text-right">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    title="Open Workspace"
                                    onClick={() => setSelectedTaskId(task.id)}
                                    className="p-1.5 rounded-lg text-[#a3e635] hover:bg-[#142409] cursor-pointer"
                                  >
                                    <FolderOpen className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    title="Edit Task"
                                    onClick={() => {
                                      setEditingTask(task);
                                      setTaskModalOpen(true);
                                    }}
                                    className="p-1.5 rounded-lg text-[#b7d3a7] hover:bg-white/5 cursor-pointer"
                                  >
                                    <Edit3 className="w-4 h-4" />
                                  </button>
                                  {task.status === 'DRAFT' && (
                                    <button
                                      type="button"
                                      title="Publish Task"
                                      onClick={() => handlePublishTask(task.id)}
                                      className="p-1.5 rounded-lg text-[#a3e635] hover:bg-[#142409] cursor-pointer"
                                    >
                                      <Send className="w-4 h-4" />
                                    </button>
                                  )}
                                  {task.status === 'CANCELLED' && (
                                    <button
                                      type="button"
                                      title="Reopen Cancelled Task"
                                      onClick={() => handleReopenTask(task.id)}
                                      className="p-1.5 rounded-lg text-[#a3e635] hover:bg-[#142409] cursor-pointer"
                                    >
                                      <RotateCcw className="w-4 h-4" />
                                    </button>
                                  )}
                                  {!['COMPLETED', 'CANCELLED'].includes(task.status) && (
                                    <button
                                      type="button"
                                      title="Cancel Task"
                                      onClick={() => handleCancelTask(task.id)}
                                      className="p-1.5 rounded-lg text-amber-300 hover:bg-amber-950/40 cursor-pointer"
                                    >
                                      <XCircle className="w-4 h-4" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    title="Delete Task"
                                    onClick={() => handleDeleteTask(task.id, task.task_code)}
                                    className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-950/40 cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* EDITORS MANAGEMENT SECTION */}
          {section === 'editors' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-white">
                    Registered NOVA Editors ({editors.length})
                  </h2>
                  <p className="text-xs text-[#8cb377]">
                    Provision editor credentials, track real-time workloads, and manage access.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditorModal({ editor: null, role: 'EDITOR' })}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#84cc16] text-[#070d04] text-xs font-semibold hover:bg-[#a3e635] cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  Add Editor
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {editors.map((ed) => (
                  <div
                    key={ed.id}
                    className={`rounded-2xl bg-[#0e1908] border p-5 space-y-4 ${
                      ed.is_active ? 'border-[#84cc16]/20' : 'border-rose-500/30 opacity-75'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="font-semibold text-white truncate">{ed.name}</h3>
                          <span
                            title={ed.online ? 'Connected live' : 'Offline'}
                            className={`w-2 h-2 rounded-full ${
                              ed.online ? 'bg-[#a3e635]' : 'bg-zinc-600'
                            }`}
                          />
                        </div>
                        <p className="text-xs text-[#8cb377] truncate">{ed.email}</p>
                        <p className="text-[11px] text-[#a3e635]/85 mt-1">{ed.specialty}</p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-mono border ${
                          !ed.is_active
                            ? 'bg-rose-950/60 text-rose-300 border-rose-500/30'
                            : ed.availability_status === 'AVAILABLE'
                            ? 'bg-[#84cc16]/15 text-[#a3e635] border-[#84cc16]/40'
                            : ed.availability_status === 'BUSY'
                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                            : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                        }`}
                      >
                        {ed.is_active ? ed.availability_status : 'DEACTIVATED'}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="p-2 rounded-xl bg-[#070d04] border border-[#84cc16]/10">
                        <p className="text-[10px] text-[#8cb377]">Active</p>
                        <p className="font-mono text-sm font-bold text-amber-300">
                          {ed.workload?.activeTasks ?? 0}
                        </p>
                      </div>
                      <div className="p-2 rounded-xl bg-[#070d04] border border-[#84cc16]/10">
                        <p className="text-[10px] text-[#8cb377]">Completed</p>
                        <p className="font-mono text-sm font-bold text-[#a3e635]">
                          {ed.workload?.completedTasks ?? 0}
                        </p>
                      </div>
                      <div className="p-2 rounded-xl bg-[#070d04] border border-[#84cc16]/10">
                        <p className="text-[10px] text-[#8cb377]">Total</p>
                        <p className="font-mono text-sm font-bold text-white">
                          {ed.workload?.totalAssigned ?? 0}
                        </p>
                      </div>
                    </div>

                    {ed.reset_requested_at && (
                      <p className="text-[11px] text-amber-300 bg-amber-950/35 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                        Password reset requested ({formatDateTime(ed.reset_requested_at)})
                      </p>
                    )}

                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setEditorModal({ editor: ed, role: 'EDITOR' })}
                        className="flex-1 py-1.5 px-3 rounded-lg bg-[#142409] border border-[#84cc16]/30 text-xs text-[#a3e635] hover:bg-[#1c330d] cursor-pointer"
                      >
                        Edit Profile
                      </button>
                      <button
                        type="button"
                        onClick={() => setHistoryEditorId(ed.id)}
                        className="inline-flex items-center gap-1 py-1.5 px-3 rounded-lg bg-white/5 text-xs text-white hover:bg-white/10 cursor-pointer"
                      >
                        <History className="w-3.5 h-3.5" />
                        History
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleEditorActive(ed)}
                        className={`py-1.5 px-3 rounded-lg text-xs cursor-pointer ${
                          ed.is_active
                            ? 'bg-rose-950/40 text-rose-300 border border-rose-500/25 hover:bg-rose-950/60'
                            : 'bg-[#84cc16] text-[#070d04] font-semibold'
                        }`}
                      >
                        {ed.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ADMIN ACCESS MANAGEMENT */}
          {section === 'admins' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display text-base font-bold text-white">
                    Authorized Administrators ({admins.length})
                  </h2>
                  <p className="text-xs text-[#8cb377]">
                    Admin privileges can only be provisioned by an existing verified Admin.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditorModal({ editor: null, role: 'ADMIN' })}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#84cc16] text-[#070d04] text-xs font-semibold hover:bg-[#a3e635] cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  Add Admin
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {admins.map((a) => (
                  <div
                    key={a.id}
                    className="rounded-2xl bg-[#0e1908] border border-[#84cc16]/20 p-4 flex items-center justify-between"
                  >
                    <div>
                      <p className="font-semibold text-white text-sm">{a.name}</p>
                      <p className="text-xs text-[#8cb377]">{a.email}</p>
                      <p className="text-[11px] font-mono text-[#a3e635]/80 mt-1">
                        Last login: {formatDateTime(a.last_login_at)}
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-[#84cc16]/15 border border-[#84cc16]/40 text-[#a3e635] text-[11px] font-mono">
                      ADMIN
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* Modals */}
      {taskModalOpen && (
        <TaskFormModal
          existingTask={editingTask}
          onClose={() => {
            setTaskModalOpen(false);
            setEditingTask(null);
          }}
          onSaved={() => fetchAll()}
        />
      )}

      {selectedTaskId && (
        <TaskDetailModal
          taskId={selectedTaskId}
          onClose={() => setSelectedTaskId(null)}
          onTaskMutated={() => fetchAll()}
        />
      )}

      {editorModal && (
        <EditorFormModal
          existingEditor={editorModal.editor}
          accountRole={editorModal.role}
          onClose={() => setEditorModal(null)}
          onSaved={() => fetchAll()}
        />
      )}

      {historyEditorId && (
        <EditorHistoryModal
          editorId={historyEditorId}
          onClose={() => setHistoryEditorId(null)}
        />
      )}
    </DashboardShell>
  );
}
