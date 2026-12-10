const STATUS_STYLES = {
  DRAFT: 'bg-zinc-800/80 text-zinc-300 border-zinc-700',
  AVAILABLE: 'bg-[#84cc16]/15 text-[#a3e635] border-[#84cc16]/40',
  ASSIGNED: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
  IN_PROGRESS: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  IN_REVIEW: 'bg-violet-500/15 text-violet-300 border-violet-500/35',
  REVISION_REQUIRED: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
  COMPLETED: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  CANCELLED: 'bg-zinc-900 text-zinc-500 border-zinc-800',
};

const PRIORITY_STYLES = {
  LOW: 'bg-zinc-800/70 text-zinc-300 border-zinc-700/80',
  MEDIUM: 'bg-sky-500/10 text-sky-300 border-sky-500/30',
  HIGH: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  URGENT: 'bg-red-500/15 text-red-300 border-red-500/40',
};

export function StatusBadge({ status }) {
  const cls = STATUS_STYLES[status] || STATUS_STYLES.DRAFT;
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-mono font-medium border ${cls}`}
    >
      {String(status || '').replace(/_/g, ' ')}
    </span>
  );
}

export function PriorityBadge({ priority }) {
  const cls = PRIORITY_STYLES[priority] || PRIORITY_STYLES.MEDIUM;
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold border ${cls}`}
    >
      {priority}
    </span>
  );
}
