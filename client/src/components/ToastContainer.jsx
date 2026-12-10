import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useSocket } from '../context/SocketContext';

const VARIANT_CONFIG = {
  success: {
    icon: CheckCircle2,
    border: 'border-[#84cc16]/50',
    iconColor: 'text-[#a3e635]',
  },
  warning: {
    icon: AlertTriangle,
    border: 'border-amber-500/50',
    iconColor: 'text-amber-400',
  },
  danger: {
    icon: XCircle,
    border: 'border-rose-500/50',
    iconColor: 'text-rose-400',
  },
  info: {
    icon: Info,
    border: 'border-sky-500/40',
    iconColor: 'text-sky-400',
  },
};

export function ToastContainer() {
  const { toasts, dismissToast } = useSocket();

  return (
    <div className="fixed bottom-4 right-4 z-[80] flex flex-col gap-2.5 w-[calc(100%-2rem)] max-w-sm pointer-events-none">
      <AnimatePresence>
        {toasts.map((toast) => {
          const cfg = VARIANT_CONFIG[toast.variant] || VARIANT_CONFIG.info;
          const Icon = cfg.icon;
          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 40 }}
              className={`pointer-events-auto rounded-xl bg-[#0e1908]/95 backdrop-blur-lg border ${cfg.border} p-3.5 shadow-2xl flex items-start gap-3`}
            >
              <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${cfg.iconColor}`} />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-white">{toast.title}</p>
                <p className="text-xs text-[#c7dfba]/80 mt-0.5 leading-relaxed">{toast.message}</p>
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="text-[#8cb377] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
