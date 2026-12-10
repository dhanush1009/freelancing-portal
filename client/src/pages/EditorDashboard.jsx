import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  Briefcase,
  CheckCheck,
  CheckCircle2,
  Clock,
  ExternalLink,
  FolderOpen,
  LayoutDashboard,
  Play,
  Radio,
  Sparkles,
  User,
  Zap,
} from 'lucide-react';
import { DashboardShell } from '../components/DashboardShell';
import { PriorityBadge, StatusBadge } from '../components/StatusBadge';
import { TaskDetailModal } from '../components/TaskDetailModal';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import {
  api,
  formatCurrency,
  formatDateTime,
  formatRelativeDeadline,
  getErrorMessage,
} from '../lib/api';

export default function EditorDashboard() {
  const { user, updateProfile } = useAuth();
  const {
    socket,
    connected,
    notifications,
    unreadCount,
    markAsRead,
    markAllRead,
    pushToast,
  } = useSocket();

  const [section, setSection] = useState('available');
  const [availableTasks, setAvailableTasks] = useState([]);
  const [myTasks, setMyTasks] = useState([]);
  const [loading, setLoading] = useState(true);

  // Rapido-style acceptance state tracking
  const [acceptingId, setAcceptingId] = useState(null);
  const [takenOverlays, setTakenOverlays] = useState({}); // { [taskId]: { byName } }
  const [selectedTaskId, setSelectedTaskId] = useState(null);

  // Profile form state
  const [profileName, setProfileName] = useState(user?.name || '');
  const [profileSpecialty, setProfileSpecialty] = useState(user?.specialty || '');
  const [profileBio, setProfileBio] = useState(user?.bio || '');
  const [profileAvailability, setProfileAvailability] = useState(
    user?.availability_status || 'AVAILABLE'
  );
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const fetchTasks = useCallback(async () => {
    try {
      const [availRes, mineRes] = await Promise.all([
        api.get('/tasks?scope=available'),
        api.get('/tasks?scope=mine'),
      ]);
      setAvailableTasks(availRes.data.tasks || []);
      setMyTasks(mineRes.data.tasks || []);
    } catch (err) {
      pushToast({ title: 'Load Failed', message: getErrorMessage(err), variant: 'danger' });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  useEffect(() => {
    if (user) {
      setProfileName(user.name || '');
      setProfileSpecialty(user.specialty || '');
      setProfileBio(user.bio || '');
      setProfileAvailability(user.availability_status || 'AVAILABLE');
    }
  }, [user]);

  // Real-time Socket.IO sync for Available Tasks & My Tasks
  useEffect(() => {
    if (!socket || !user) return;

    const onPublished = (task) => {
      setTakenOverlays((prev) => {
        const copy = { ...prev };
        delete copy[task.id];
        return copy;
      });
      setAvailableTasks((prev) => {
        if (prev.some((t) => t.id === task.id)) {
          return prev.map((t) => (t.id === task.id ? task : t));
        }
        return [task, ...prev];
      });
    };

    const onTaken = ({ taskId, title, task_code, assigned_editor_id, assigned_editor_name }) => {
      if (assigned_editor_id === user.id) {
        // I won! Remove immediately from available list
        setAvailableTasks((prev) => prev.filter((t) => t.id !== taskId));
        return;
      }

      // Another Editor accepted it first -> immediately flag "Task Already Taken", then remove
      setTakenOverlays((prev) => ({
        ...prev,
        [taskId]: { byName: assigned_editor_name },
      }));
      pushToast({
        title: 'Task Already Taken',
        message: `${task_code} "${title}" was just claimed by ${assigned_editor_name}.`,
        variant: 'warning',
      });

      setTimeout(() => {
        setAvailableTasks((prev) => prev.filter((t) => t.id !== taskId));
        setTakenOverlays((prev) => {
          const copy = { ...prev };
          delete copy[taskId];
          return copy;
        });
      }, 2400);
    };

    const onAssigned = (task) => {
      setAvailableTasks((prev) => prev.filter((t) => t.id !== task.id));
      setMyTasks((prev) => [task, ...prev.filter((t) => t.id !== task.id)]);
    };

    const onUpdated = (task) => {
      if (task.status === 'AVAILABLE') {
        setAvailableTasks((prev) =>
          prev.some((t) => t.id === task.id)
            ? prev.map((t) => (t.id === task.id ? task : t))
            : [task, ...prev]
        );
      } else {
        setAvailableTasks((prev) => prev.filter((t) => t.id !== task.id));
      }

      const assignedId = task.assigned_editor_id?.id || task.assigned_editor_id?._id;
      if (assignedId === user.id) {
        setMyTasks((prev) =>
          prev.some((t) => t.id === task.id)
            ? prev.map((t) => (t.id === task.id ? task : t))
            : [task, ...prev]
        );
      }
    };

    const onRemoved = ({ taskId }) => {
      setAvailableTasks((prev) => prev.filter((t) => t.id !== taskId));
    };

    const onDeleted = ({ taskId }) => {
      setAvailableTasks((prev) => prev.filter((t) => t.id !== taskId));
      setMyTasks((prev) => prev.filter((t) => t.id !== taskId));
    };

    socket.on('task:published', onPublished);
    socket.on('task:taken', onTaken);
    socket.on('task:assigned', onAssigned);
    socket.on('task:updated', onUpdated);
    socket.on('task:removed', onRemoved);
    socket.on('task:deleted', onDeleted);

    return () => {
      socket.off('task:published', onPublished);
      socket.off('task:taken', onTaken);
      socket.off('task:assigned', onAssigned);
      socket.off('task:updated', onUpdated);
      socket.off('task:removed', onRemoved);
      socket.off('task:deleted', onDeleted);
    };
  }, [socket, user, pushToast]);

  const handleAcceptTask = async (taskId) => {
    if (acceptingId) return;
    setAcceptingId(taskId);
    try {
      const { data } = await api.post(`/tasks/${taskId}/accept`);
      setAvailableTasks((prev) => prev.filter((t) => t.id !== taskId));
      setMyTasks((prev) => [data.task, ...prev.filter((t) => t.id !== data.task.id)]);
      setSelectedTaskId(data.task.id);
      setSection('mine');
    } catch (err) {
      const code = err?.response?.data?.code;
      if (code === 'TASK_ALREADY_TAKEN') {
        setTakenOverlays((prev) => ({ ...prev, [taskId]: { byName: 'another Editor' } }));
        pushToast({
          title: 'Task Already Taken',
          message: getErrorMessage(err),
          variant: 'warning',
        });
        setTimeout(() => {
          setAvailableTasks((prev) => prev.filter((t) => t.id !== taskId));
        }, 2000);
      } else {
        pushToast({
          title: 'Could Not Accept Task',
          message: getErrorMessage(err),
          variant: 'danger',
        });
      }
    } finally {
      setAcceptingId(null);
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const payload = {
        name: profileName.trim(),
        specialty: profileSpecialty.trim(),
        bio: profileBio.trim(),
        availability_status: profileAvailability,
      };
      if (newPassword) {
        payload.currentPassword = currentPassword;
        payload.newPassword = newPassword;
      }
      await updateProfile(payload);
      setCurrentPassword('');
      setNewPassword('');
      pushToast({ title: 'Profile Updated', message: 'Your Editor settings are saved.', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Update Failed', message: getErrorMessage(err), variant: 'danger' });
    } finally {
      setSavingProfile(false);
    }
  };

  const inProgressTasks = useMemo(
    () =>
      myTasks.filter((t) =>
        ['ASSIGNED', 'IN_PROGRESS', 'IN_REVIEW', 'REVISION_REQUIRED'].includes(t.status)
      ),
    [myTasks]
  );

  const completedTasks = useMemo(
    () => myTasks.filter((t) => t.status === 'COMPLETED'),
    [myTasks]
  );

  const navItems = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'available', label: 'Available Tasks', icon: Zap, badge: availableTasks.length },
    { id: 'mine', label: 'My Tasks', icon: Briefcase, badge: myTasks.length },
    { id: 'in_progress', label: 'In Progress', icon: Play, badge: inProgressTasks.length },
    { id: 'completed', label: 'Completed Tasks', icon: CheckCircle2, badge: completedTasks.length },
    { id: 'notifications', label: 'Notifications', icon: Bell, badge: unreadCount },
    { id: 'profile', label: 'My Profile', icon: User },
  ];

  const renderAvailableCard = (task) => {
    const dl = formatRelativeDeadline(task.deadline);
    const takenInfo = takenOverlays[task.id];
    const isAccepting = acceptingId === task.id;

    return (
      <motion.div
        layout
        key={task.id}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94 }}
        className={`relative rounded-2xl bg-[#0e1908] border p-5 flex flex-col justify-between gap-4 transition-all overflow-hidden ${
          takenInfo
            ? 'border-rose-500/50 opacity-75'
            : 'border-[#84cc16]/25 hover:border-[#a3e635]/50'
        }`}
      >
        {/* Immediate "Task Already Taken" overlay when claimed by a competitor */}
        {takenInfo && (
          <div className="absolute inset-0 z-10 bg-[#070d04]/85 backdrop-blur-xs flex flex-col items-center justify-center p-4 text-center">
            <span className="px-3.5 py-1.5 rounded-full bg-rose-500/20 border border-rose-500/50 text-rose-200 text-xs font-mono font-bold uppercase tracking-wider">
              Task Already Taken
            </span>
            <p className="text-xs text-zinc-300 mt-2">
              Claimed first by {takenInfo.byName}
            </p>
          </div>
        )}

        <div className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-[#142409] text-[#a3e635] border border-[#84cc16]/35">
                {task.task_code}
              </span>
              <PriorityBadge priority={task.priority} />
            </div>
            <span className="font-mono text-sm font-bold text-[#a3e635]">
              {formatCurrency(task.payment, task.currency)}
            </span>
          </div>

          <div>
            <h3 className="font-display text-base font-bold text-white leading-snug">
              {task.title}
            </h3>
            <p className="text-xs text-[#8cb377] mt-0.5">
              {task.client_name} • <span className="text-[#c7dfba]">{task.category}</span>
            </p>
          </div>

          <p className="text-xs text-[#c7dfba]/80 line-clamp-3 leading-relaxed">
            {task.description}
          </p>

          {task.reference_links?.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {task.reference_links.slice(0, 2).map((l, idx) => (
                <a
                  key={idx}
                  href={l.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#070d04] border border-[#84cc16]/20 text-[11px] text-[#a3e635] hover:border-[#a3e635]/50"
                >
                  <ExternalLink className="w-3 h-3" />
                  {l.label || 'Reference'}
                </a>
              ))}
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-[#84cc16]/10 space-y-3">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[#8cb377] flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              {formatDateTime(task.deadline)}
            </span>
            <span
              className={`font-mono font-semibold ${
                dl.isOverdue ? 'text-rose-400' : dl.isUrgent ? 'text-amber-300' : 'text-[#a3e635]'
              }`}
            >
              {dl.text}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isAccepting || Boolean(takenInfo)}
              onClick={() => handleAcceptTask(task.id)}
              className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#84cc16] to-[#a3e635] text-[#070d04] font-semibold text-xs flex items-center justify-center gap-1.5 hover:brightness-105 disabled:opacity-60 transition-all cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>{isAccepting ? 'Claiming…' : 'Accept Task'}</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedTaskId(task.id)}
              className="py-2.5 px-3 rounded-xl bg-[#142409] border border-[#84cc16]/30 text-xs text-[#d9f2c9] hover:text-white cursor-pointer"
            >
              Brief
            </button>
          </div>
        </div>
      </motion.div>
    );
  };

  const renderMyTaskRow = (task) => {
    const dl = formatRelativeDeadline(task.deadline);
    return (
      <div
        key={task.id}
        className="rounded-2xl bg-[#0e1908] border border-[#84cc16]/20 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-[#84cc16]/40 transition-colors"
      >
        <div className="space-y-1.5 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-semibold text-[#a3e635]">
              {task.task_code}
            </span>
            <StatusBadge status={task.status} />
            <PriorityBadge priority={task.priority} />
            <span className="text-xs text-[#8cb377]">{task.category}</span>
          </div>
          <h3 className="font-display text-base font-bold text-white truncate">{task.title}</h3>
          <p className="text-xs text-[#8cb377]">
            Client: <span className="text-[#d9f2c9]">{task.client_name}</span> • Payout:{' '}
            <span className="text-[#a3e635] font-semibold">
              {formatCurrency(task.payment, task.currency)}
            </span>{' '}
            • Deadline:{' '}
            <span className={dl.isOverdue && task.status !== 'COMPLETED' ? 'text-rose-400' : ''}>
              {formatDateTime(task.deadline)}
            </span>
          </p>
          {task.revision_notes && task.status === 'REVISION_REQUIRED' && (
            <p className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-lg px-2.5 py-1.5 mt-1">
              Revision Note: {task.revision_notes}
            </p>
          )}
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <div className="w-28">
            <div className="flex justify-between text-[11px] font-mono mb-1">
              <span className="text-[#8cb377]">Progress</span>
              <span className="text-[#a3e635]">{task.progress ?? 0}%</span>
            </div>
            <div className="h-1.5 rounded-full bg-[#070d04] overflow-hidden">
              <div
                style={{ width: `${task.progress ?? 0}%` }}
                className="h-full bg-[#84cc16]"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSelectedTaskId(task.id)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#142409] border border-[#84cc16]/35 text-xs font-semibold text-[#a3e635] hover:bg-[#1c330d] cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Open Workspace
          </button>
        </div>
      </div>
    );
  };

  return (
    <DashboardShell
      title="Editor Workspace"
      subtitle="Claim open briefs first-come-first-served and deliver high-craft edits in real time."
      navItems={navItems}
      activeSection={section}
      onSelectSection={setSection}
      headerActions={
        <select
          aria-label="Availability status"
          value={user?.availability_status || 'AVAILABLE'}
          onChange={async (e) => {
            try {
              await updateProfile({ availability_status: e.target.value });
              pushToast({
                title: 'Availability Updated',
                message: `Status set to ${e.target.value}.`,
                variant: 'info',
              });
            } catch (err) {
              pushToast({ title: 'Error', message: getErrorMessage(err), variant: 'danger' });
            }
          }}
          className="px-3 py-1.5 rounded-xl bg-[#142409] border border-[#84cc16]/35 text-xs font-mono text-[#a3e635] focus:outline-none cursor-pointer"
        >
          <option value="AVAILABLE">STATUS: AVAILABLE</option>
          <option value="BUSY">STATUS: BUSY</option>
          <option value="OFFLINE">STATUS: OFFLINE</option>
        </select>
      }
    >
      {loading ? (
        <div className="py-20 text-center text-sm text-[#8cb377]">Loading Editor workspace…</div>
      ) : (
        <>
          {/* OVERVIEW */}
          {section === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                <div className="rounded-2xl bg-[#0e1908] border border-[#84cc16]/20 p-4">
                  <p className="text-xs text-[#8cb377]">Open Tasks Feed</p>
                  <p className="font-display text-2xl font-bold text-[#a3e635] mt-1">
                    {availableTasks.length}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#0e1908] border border-[#84cc16]/20 p-4">
                  <p className="text-xs text-[#8cb377]">Active Assigned</p>
                  <p className="font-display text-2xl font-bold text-amber-300 mt-1">
                    {inProgressTasks.length}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#0e1908] border border-[#84cc16]/20 p-4">
                  <p className="text-xs text-[#8cb377]">Completed</p>
                  <p className="font-display text-2xl font-bold text-emerald-300 mt-1">
                    {completedTasks.length}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#0e1908] border border-[#84cc16]/20 p-4">
                  <p className="text-xs text-[#8cb377]">Unread Alerts</p>
                  <p className="font-display text-2xl font-bold text-white mt-1">{unreadCount}</p>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#a3e635]" />
                    Latest Available Tasks
                  </h2>
                  <button
                    type="button"
                    onClick={() => setSection('available')}
                    className="text-xs text-[#a3e635] hover:underline cursor-pointer"
                  >
                    View live feed ({availableTasks.length}) →
                  </button>
                </div>
                {availableTasks.length === 0 ? (
                  <div className="rounded-2xl bg-[#0e1908] border border-[#84cc16]/15 p-8 text-center text-xs text-[#8cb377]">
                    No open tasks right now. Keep this tab open — new tasks pop in automatically!
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {availableTasks.slice(0, 3).map(renderAvailableCard)}
                  </div>
                )}
              </div>

              {inProgressTasks.length > 0 && (
                <div className="space-y-3">
                  <h2 className="font-display text-base font-bold text-white">
                    Your Active Tasks
                  </h2>
                  <div className="space-y-3">{inProgressTasks.slice(0, 3).map(renderMyTaskRow)}</div>
                </div>
              )}
            </div>
          )}

          {/* AVAILABLE TASKS (RAPIDO LIVE FEED) */}
          {section === 'available' && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-[#0e1908] border border-[#84cc16]/25 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#142409] border border-[#84cc16]/40 flex items-center justify-center text-[#a3e635]">
                    <Radio className={`w-5 h-5 ${connected ? 'animate-pulse' : ''}`} />
                  </div>
                  <div>
                    <h2 className="font-display text-base font-bold text-white">
                      Live Available Task Pool ({availableTasks.length})
                    </h2>
                    <p className="text-xs text-[#8cb377]">
                      First Editor to click Accept Task receives instant atomic ownership.
                    </p>
                  </div>
                </div>
                <span
                  className={`px-3 py-1 rounded-full text-xs font-mono border ${
                    connected
                      ? 'bg-[#84cc16]/15 border-[#84cc16]/40 text-[#a3e635]'
                      : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                  }`}
                >
                  {connected ? '● LIVE DISPATCH ACTIVE' : '○ RECONNECTING…'}
                </span>
              </div>

              {availableTasks.length === 0 ? (
                <div className="rounded-2xl bg-[#0e1908] border border-[#84cc16]/15 p-12 text-center space-y-2">
                  <p className="text-sm font-semibold text-white">All caught up!</p>
                  <p className="text-xs text-[#8cb377]">
                    No unassigned tasks are available right now. New briefs appear in real time.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  <AnimatePresence>{availableTasks.map(renderAvailableCard)}</AnimatePresence>
                </div>
              )}
            </div>
          )}

          {/* MY TASKS / IN PROGRESS / COMPLETED */}
          {['mine', 'in_progress', 'completed'].includes(section) && (
            <div className="space-y-3">
              {(() => {
                const list =
                  section === 'mine'
                    ? myTasks
                    : section === 'in_progress'
                    ? inProgressTasks
                    : completedTasks;
                if (list.length === 0) {
                  return (
                    <div className="rounded-2xl bg-[#0e1908] border border-[#84cc16]/15 p-12 text-center text-xs text-[#8cb377]">
                      No tasks in this view yet.
                    </div>
                  );
                }
                return list.map(renderMyTaskRow);
              })()}
            </div>
          )}

          {/* NOTIFICATIONS */}
          {section === 'notifications' && (
            <div className="rounded-2xl bg-[#0e1908] border border-[#84cc16]/20 overflow-hidden">
              <div className="px-5 py-4 border-b border-[#84cc16]/15 flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-white">
                  Notification History ({unreadCount} unread)
                </h2>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllRead}
                    className="inline-flex items-center gap-1.5 text-xs text-[#a3e635] hover:underline cursor-pointer"
                  >
                    <CheckCheck className="w-4 h-4" />
                    Mark all read
                  </button>
                )}
              </div>
              <div className="divide-y divide-[#84cc16]/10">
                {notifications.length === 0 ? (
                  <p className="p-10 text-center text-xs text-[#8cb377]">
                    No notifications yet.
                  </p>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`p-4 flex items-start justify-between gap-4 ${
                        !n.is_read ? 'bg-[#142409]/45' : ''
                      }`}
                    >
                      <div>
                        <p className="text-sm font-semibold text-white">{n.title}</p>
                        <p className="text-xs text-[#c7dfba]/85 mt-0.5">{n.message}</p>
                        <p className="text-[11px] font-mono text-[#7da168] mt-1">
                          {formatDateTime(n.created_at)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {n.task_id && (
                          <button
                            type="button"
                            onClick={() => setSelectedTaskId(n.task_id)}
                            className="px-2.5 py-1 rounded-lg bg-[#142409] border border-[#84cc16]/30 text-[11px] text-[#a3e635] cursor-pointer"
                          >
                            View Task
                          </button>
                        )}
                        {!n.is_read && (
                          <button
                            type="button"
                            onClick={() => markAsRead(n.id)}
                            className="px-2.5 py-1 rounded-lg bg-white/5 text-[11px] text-white cursor-pointer"
                          >
                            Mark Read
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* MY PROFILE */}
          {section === 'profile' && (
            <form
              onSubmit={handleSaveProfile}
              className="max-w-2xl rounded-2xl bg-[#0e1908] border border-[#84cc16]/20 p-6 space-y-4"
            >
              <h2 className="font-display text-base font-bold text-white">Editor Profile</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#d9f2c9] mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-[#070d04] border border-[#84cc16]/25 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#d9f2c9] mb-1">Availability</label>
                  <select
                    value={profileAvailability}
                    onChange={(e) => setProfileAvailability(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-[#070d04] border border-[#84cc16]/25 text-sm text-white"
                  >
                    <option value="AVAILABLE">AVAILABLE</option>
                    <option value="BUSY">BUSY</option>
                    <option value="OFFLINE">OFFLINE</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs text-[#d9f2c9] mb-1">Editing Specialty</label>
                <input
                  type="text"
                  value={profileSpecialty}
                  onChange={(e) => setProfileSpecialty(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-[#070d04] border border-[#84cc16]/25 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-[#d9f2c9] mb-1">Bio</label>
                <textarea
                  rows={3}
                  value={profileBio}
                  onChange={(e) => setProfileBio(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-[#070d04] border border-[#84cc16]/25 text-sm text-white"
                />
              </div>
              <div className="pt-3 border-t border-[#84cc16]/15 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#d9f2c9] mb-1">
                    Current Password (optional)
                  </label>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-[#070d04] border border-[#84cc16]/25 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#d9f2c9] mb-1">
                    New Password (min 8 chars)
                  </label>
                  <input
                    type="password"
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-[#070d04] border border-[#84cc16]/25 text-sm text-white"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-5 py-2 rounded-xl bg-[#84cc16] text-[#070d04] text-xs font-semibold hover:bg-[#a3e635] cursor-pointer"
                >
                  {savingProfile ? 'Saving…' : 'Save Profile'}
                </button>
              </div>
            </form>
          )}
        </>
      )}

      {selectedTaskId && (
        <TaskDetailModal
          taskId={selectedTaskId}
          onClose={() => setSelectedTaskId(null)}
          onTaskMutated={() => fetchTasks()}
          onAcceptTask={handleAcceptTask}
        />
      )}
    </DashboardShell>
  );
}
