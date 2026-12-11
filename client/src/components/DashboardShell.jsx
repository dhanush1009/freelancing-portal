import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, CheckCheck, LogOut, Menu, Radio, Sparkles, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { formatDateTime } from '../lib/api';

export function DashboardShell({
  title,
  subtitle,
  navItems,
  activeSection,
  onSelectSection,
  headerActions,
  children,
}) {
  const { user, logout } = useAuth();
  const { connected, notifications, unreadCount, markAsRead, markAllRead } = useSocket();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const SidebarContent = (
    <div className="flex flex-col h-full bg-[#0b1406] border-r border-[#84cc16]/15 w-64">
      <div className="p-5 border-b border-[#84cc16]/15 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#84cc16]/15 border border-[#84cc16]/40 flex items-center justify-center text-[#a3e635]">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <p className="font-display font-bold text-white tracking-tight leading-none">Befhue</p>
            <p className="text-[10px] font-mono uppercase tracking-widest text-[#a3e635]/70 mt-1">
              {user?.role} PORTAL
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden text-[#9dc486] hover:text-white cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                setSidebarOpen(false);
              }}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                active
                  ? 'bg-[#142409] text-[#a3e635] border border-[#84cc16]/35'
                  : 'text-[#b7d3a7]/75 hover:text-white hover:bg-white/[0.03] border border-transparent'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon className={`w-4 h-4 ${active ? 'text-[#a3e635]' : 'text-[#8cb377]'}`} />
                {item.label}
              </span>
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-mono ${
                    active
                      ? 'bg-[#84cc16] text-[#070d04] font-semibold'
                      : 'bg-[#1a2f0c] text-[#a3e635]'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-[#84cc16]/15 space-y-3">
        <div className="flex items-center gap-3 px-2">
          <div className="w-9 h-9 rounded-full bg-[#142409] border border-[#84cc16]/40 flex items-center justify-center text-xs font-bold text-[#a3e635] shrink-0">
            {user?.name
              ?.split(' ')
              .map((w) => w[0])
              .join('')
              .slice(0, 2)
              .toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-white truncate">{user?.name}</p>
            <p className="text-[11px] text-[#8cb377] truncate">{user?.email}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={logout}
          className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-medium text-rose-300 bg-rose-950/30 border border-rose-500/20 hover:bg-rose-950/50 transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#070d04] text-[#f3f9ee] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block shrink-0 sticky top-0 h-screen">{SidebarContent}</aside>

      {/* Mobile Sidebar */}
      <AnimatePresence>
        {sidebarOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 lg:hidden flex bg-black/70 backdrop-blur-xs"
            onClick={() => setSidebarOpen(false)}
          >
            <motion.div
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ type: 'tween', duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
            >
              {SidebarContent}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-[#070d04]/90 backdrop-blur-md border-b border-[#84cc16]/15 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg bg-[#142409] border border-[#84cc16]/25 text-[#a3e635] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-lg sm:text-xl font-bold text-white truncate">
                {title}
              </h1>
              {subtitle && (
                <p className="text-xs text-[#8cb377] truncate hidden sm:block">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            {/* Live Socket Indicator */}
            <div
              className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-mono ${
                connected
                  ? 'bg-[#142409] border-[#84cc16]/35 text-[#a3e635]'
                  : 'bg-zinc-900 border-zinc-700 text-zinc-400'
              }`}
            >
              <Radio className={`w-3 h-3 ${connected ? 'animate-pulse text-[#a3e635]' : ''}`} />
              <span>{connected ? 'LIVE SYNC' : 'CONNECTING'}</span>
            </div>

            {headerActions}

            {/* Notification Bell */}
            <div className="relative">
              <button
                type="button"
                aria-label="Notifications"
                onClick={() => setNotifOpen((o) => !o)}
                className="relative p-2 rounded-xl bg-[#0e1908] border border-[#84cc16]/25 text-[#d9f2c9] hover:border-[#84cc16]/50 transition-colors cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#84cc16] text-[#070d04] text-[10px] font-bold flex items-center justify-center">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              <AnimatePresence>
                {notifOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 8 }}
                    className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-[#0e1908] border border-[#84cc16]/30 shadow-2xl overflow-hidden z-50"
                  >
                    <div className="px-4 py-3 border-b border-[#84cc16]/15 flex items-center justify-between">
                      <span className="text-xs font-semibold text-white">
                        Live Notifications ({unreadCount} unread)
                      </span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={markAllRead}
                          className="text-[11px] text-[#a3e635] hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCheck className="w-3.5 h-3.5" />
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div className="max-h-80 overflow-y-auto divide-y divide-[#84cc16]/10">
                      {notifications.length === 0 ? (
                        <p className="p-6 text-center text-xs text-[#8cb377]">
                          No notifications yet. Real-time updates appear here automatically.
                        </p>
                      ) : (
                        notifications.slice(0, 15).map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => !n.is_read && markAsRead(n.id)}
                            className={`w-full text-left px-4 py-3 hover:bg-white/[0.03] transition-colors cursor-pointer ${
                              !n.is_read ? 'bg-[#142409]/55' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-white">{n.title}</span>
                              {!n.is_read && (
                                <span className="w-2 h-2 rounded-full bg-[#a3e635] shrink-0" />
                              )}
                            </div>
                            <p className="text-xs text-[#b7d3a7]/80 mt-0.5 leading-snug">
                              {n.message}
                            </p>
                            <p className="text-[10px] font-mono text-[#7da168] mt-1">
                              {formatDateTime(n.created_at)}
                            </p>
                          </button>
                        ))
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
