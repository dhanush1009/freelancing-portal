import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import confetti from 'canvas-confetti';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Monitor,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, formatDateTime, getErrorMessage } from '../lib/api';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_REGEX = /^[a-zA-Z0-9._-]{3,64}$/;

export default function LoginPage() {
  const navigate = useNavigate();
  const { user, login, commitAuthenticatedUser } = useAuth();

  const [role, setRole] = useState('EDITOR');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [emailTouched, setEmailTouched] = useState(false);

  // Interactive dodge state
  const trackRef = useRef(null);
  const buttonRef = useRef(null);
  const [dodgeX, setDodgeX] = useState(0);
  const [dodgeCount, setDodgeCount] = useState(0);
  const [isKeyboardFocused, setIsKeyboardFocused] = useState(false);

  // Submission & auth states
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successData, setSuccessData] = useState(null);
  const [countdown, setCountdown] = useState(3);

  // Password reset modal state
  const [resetOpen, setResetOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetLoading, setResetLoading] = useState(false);
  const [resetFeedback, setResetFeedback] = useState('');

  // If already logged in (and not currently showing State 4 confirmation), route to dashboard
  useEffect(() => {
    if (user && !successData) {
      navigate(user.role === 'ADMIN' ? '/admin' : '/editor', { replace: true });
    }
  }, [user, successData, navigate]);

  const isEmailValid = useMemo(() => {
    const val = email.trim();
    return EMAIL_REGEX.test(val) || USERNAME_REGEX.test(val);
  }, [email]);
  const isPasswordValid = password.length >= 8;
  const isFormValid = isEmailValid && isPasswordValid;

  // Settle button immediately when form becomes valid
  useEffect(() => {
    if (isFormValid || isKeyboardFocused) {
      setDodgeX(0);
    }
  }, [isFormValid, isKeyboardFocused]);

  // State 4 countdown redirect
  useEffect(() => {
    if (!successData) return;
    if (countdown <= 0) {
      commitAuthenticatedUser(successData.user);
      navigate(successData.user.role === 'ADMIN' ? '/admin' : '/editor', { replace: true });
      return;
    }
    const timer = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [successData, countdown, commitAuthenticatedUser, navigate]);

  const statusMessage = useMemo(() => {
    if (submitting) return 'Taking you in…';
    if (isFormValid) return 'Caught it. Click away.';
    if (dodgeCount > 0 || isEmailValid || password.length >= 4) {
      return 'Almost there — it is getting tired.';
    }
    return 'Fill both fields to calm it down.';
  }, [submitting, isFormValid, dodgeCount, isEmailValid, password.length]);

  const triggerDodge = (clientX) => {
    if (isFormValid || submitting || isKeyboardFocused) return;
    const track = trackRef.current;
    const btn = buttonRef.current;
    if (!track || !btn) return;

    const trackRect = track.getBoundingClientRect();
    const btnWidth = btn.offsetWidth;
    const padding = 8;
    const maxOffset = Math.max(40, (trackRect.width - btnWidth) / 2 - padding);

    const trackCenter = trackRect.left + trackRect.width / 2;
    const cursorOffset = clientX - trackCenter;

    // Slide away from cursor inside track bounds
    let nextX;
    if (cursorOffset >= 0) {
      nextX = -maxOffset;
    } else {
      nextX = maxOffset;
    }

    // Add slight variety if already near target side
    if (Math.abs(nextX - dodgeX) < 16) {
      nextX = -nextX;
    }

    setDodgeX(nextX);
    setDodgeCount((c) => c + 1);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    setErrorMsg('');

    if (!isEmailValid) {
      setErrorMsg('Please enter a valid work email or username.');
      return;
    }
    if (!isPasswordValid) {
      setErrorMsg('Password must be at least 8 characters long.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await login({
        email: email.trim(),
        password,
        role,
      });

      setSuccessData(data);
      setCountdown(3);

      confetti({
        particleCount: 90,
        spread: 75,
        origin: { y: 0.6 },
        colors: ['#84cc16', '#a3e635', '#d9f99d', '#ffffff'],
      });
    } catch (err) {
      setErrorMsg(getErrorMessage(err, 'Invalid credentials. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleManualGoDashboard = () => {
    if (!successData) return;
    commitAuthenticatedUser(successData.user);
    navigate(successData.user.role === 'ADMIN' ? '/admin' : '/editor', { replace: true });
  };

  const handleResetRequest = async (e) => {
    e.preventDefault();
    if (resetLoading) return;
    setResetLoading(true);
    setResetFeedback('');
    try {
      const { data } = await api.post('/auth/reset-request', { email: resetEmail.trim() });
      setResetFeedback(data.message);
    } catch (err) {
      setResetFeedback(getErrorMessage(err, 'Could not submit reset request.'));
    } finally {
      setResetLoading(false);
    }
  };

  // Dynamic example greeting per spec
  const emailHintText = useMemo(() => {
    if (isEmailValid) return `Hello, ${email.trim()}`;
    if (emailTouched || email.length > 0) return 'Example: hello@nova.app';
    return 'Try: name@company.com';
  }, [email, emailTouched, isEmailValid]);

  const tetherWidth = Math.abs(dodgeX);
  const tetherLeft = dodgeX >= 0 ? '50%' : `calc(50% - ${tetherWidth}px)`;

  return (
    <div className="min-h-screen nova-grid-bg relative overflow-hidden flex flex-col items-center justify-center px-4 py-10">
      {/* Ambient lime glow orbs */}
      <div className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[560px] h-[360px] rounded-full bg-[#84cc16]/15 blur-[130px]" />
      <div className="pointer-events-none absolute bottom-[-140px] right-[-100px] w-[420px] h-[420px] rounded-full bg-[#a3e635]/10 blur-[140px]" />

      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: -14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45 }}
        className="text-center mb-6 relative z-10"
      >
        <p className="font-mono text-xs tracking-[0.28em] uppercase text-[#a3e635]/85 mb-2">
          NOVA • HTML • CSS • JS
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
          Catch the Button
        </h1>
      </motion.div>

      {/* Sign-In Card */}
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.45 }}
        className="relative z-10 w-full max-w-[440px] rounded-3xl bg-[#142409]/92 backdrop-blur-xl border border-[#84cc16]/35 nova-card-glow overflow-hidden"
      >
        <AnimatePresence mode="wait">
          {!successData ? (
            <motion.div
              key="login-form"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="p-7 sm:p-8"
            >
              {/* NOVA Pill & Heading */}
              <div className="flex items-center justify-between mb-5">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#84cc16]/15 border border-[#84cc16]/40 text-[#a3e635] text-xs font-mono font-semibold tracking-wider">
                  <Sparkles className="w-3.5 h-3.5" />
                  NOVA
                </span>
                <span className="text-[11px] font-mono text-[#a3e635]/60 uppercase tracking-wider">
                  Real-Time Portal
                </span>
              </div>

              <h2 className="font-display text-2xl font-bold text-white mb-1.5">
                Welcome back
              </h2>
              <p className="text-sm text-[#c7dfba]/75 mb-6 leading-relaxed">
                Fill both fields and the button will finally sit still for you.
              </p>

              {/* Role Selector */}
              <div className="mb-5">
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-medium uppercase tracking-wider text-[#a3e635]/80">
                    Workspace Role
                  </label>
                  <span className="text-[11px] text-[#c7dfba]/55 flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3 text-[#84cc16]" />
                    Server-verified
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#070d04]/90 border border-[#84cc16]/20">
                  {[
                    { value: 'EDITOR', label: 'Editor', icon: UserCheck },
                    { value: 'ADMIN', label: 'Admin', icon: ShieldCheck },
                  ].map((item) => {
                    const Icon = item.icon;
                    const active = role === item.value;
                    return (
                      <button
                        key={item.value}
                        type="button"
                        onClick={() => {
                          setRole(item.value);
                          setErrorMsg('');
                        }}
                        className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-sm font-medium transition-all cursor-pointer ${
                          active
                            ? 'bg-[#84cc16] text-[#070d04] shadow-[0_0_20px_rgba(132,204,22,0.35)]'
                            : 'text-[#c7dfba]/70 hover:text-white hover:bg-[#142409]/70'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                {/* Work Email */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="nova-email"
                      className="text-xs font-medium text-[#d9f2c9]"
                    >
                      Work Email or Username
                    </label>
                    <span className="text-[11px] font-mono text-[#a3e635]/80 transition-all">
                      {emailHintText}
                    </span>
                  </div>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#84cc16]/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="nova-email"
                      type="text"
                      inputMode="email"
                      autoComplete="username"
                      value={email}
                      onFocus={() => setEmailTouched(true)}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setEmailTouched(true);
                        if (errorMsg) setErrorMsg('');
                      }}
                      placeholder="name@company.com"
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#070d04]/90 border border-[#84cc16]/25 text-white placeholder-[#7da168]/50 text-sm focus:outline-none focus:border-[#a3e635] focus:ring-2 focus:ring-[#84cc16]/25 transition-all"
                    />
                  </div>
                </div>

                {/* Password */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="nova-password"
                      className="text-xs font-medium text-[#d9f2c9]"
                    >
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setResetEmail(email);
                        setResetFeedback('');
                        setResetOpen(true);
                      }}
                      className="text-xs text-[#a3e635] hover:text-[#d9f99d] hover:underline transition-colors cursor-pointer"
                    >
                      Reset it?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#84cc16]/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="nova-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (errorMsg) setErrorMsg('');
                      }}
                      placeholder="Min. 8 characters."
                      className="w-full pl-10 pr-11 py-2.5 rounded-xl bg-[#070d04]/90 border border-[#84cc16]/25 text-white placeholder-[#7da168]/50 text-sm focus:outline-none focus:border-[#a3e635] focus:ring-2 focus:ring-[#84cc16]/25 transition-all"
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      onClick={() => setShowPassword((s) => !s)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9dc486] hover:text-[#a3e635] p-1 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Error Alert */}
                <AnimatePresence>
                  {errorMsg && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      role="alert"
                      className="flex items-start gap-2.5 rounded-xl bg-red-950/60 border border-red-500/40 px-3.5 py-2.5 text-xs text-red-200"
                    >
                      <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                      <span>{errorMsg}</span>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Interactive Pill Track + Evasive / Settled / Loading Button */}
                <div className="pt-2">
                  <div
                    ref={trackRef}
                    onMouseMove={(e) => {
                      if (!isFormValid && !submitting) {
                        triggerDodge(e.clientX);
                      }
                    }}
                    className={`relative h-14 rounded-full bg-[#070d04] border transition-colors flex items-center justify-center px-2 overflow-hidden ${
                      isFormValid
                        ? 'border-[#a3e635]/60 shadow-[inset_0_0_20px_rgba(132,204,22,0.14)]'
                        : 'border-[#84cc16]/30 shadow-[inset_0_2px_10px_rgba(0,0,0,0.8)]'
                    }`}
                  >
                    {/* Neon-green tether/trail when evading */}
                    {!isFormValid && tetherWidth > 4 && (
                      <div
                        style={{ left: tetherLeft, width: `${tetherWidth}px` }}
                        className="pointer-events-none absolute top-1/2 -translate-y-1/2 h-1.5 rounded-full bg-gradient-to-r from-[#84cc16]/25 via-[#a3e635] to-[#84cc16]/25 shadow-[0_0_16px_#a3e635] transition-all duration-200"
                      />
                    )}

                    {/* Center anchor dot during dodge */}
                    {!isFormValid && (
                      <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-[#84cc16]/35" />
                    )}

                    <motion.button
                      ref={buttonRef}
                      type="submit"
                      disabled={submitting}
                      onMouseEnter={(e) => {
                        if (!isFormValid && !submitting) triggerDodge(e.clientX);
                      }}
                      onFocus={() => setIsKeyboardFocused(true)}
                      onBlur={() => setIsKeyboardFocused(false)}
                      animate={{
                        x: isFormValid || submitting || isKeyboardFocused ? 0 : dodgeX,
                        width: submitting ? 48 : isFormValid ? '100%' : 148,
                      }}
                      transition={{
                        type: 'spring',
                        stiffness: 420,
                        damping: 26,
                      }}
                      className={`relative z-10 h-10 rounded-full font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer select-none ${
                        submitting
                          ? 'bg-[#84cc16] text-[#070d04]'
                          : isFormValid
                          ? 'bg-gradient-to-r from-[#84cc16] to-[#a3e635] text-[#070d04] shadow-[0_0_25px_rgba(163,230,53,0.45)] hover:brightness-105 active:scale-[0.98]'
                          : 'bg-[#1a310b] text-[#a3e635] border border-[#84cc16]/50 shadow-[0_0_18px_rgba(132,204,22,0.28)]'
                      }`}
                    >
                      {submitting ? (
                        <span
                          aria-label="Signing in"
                          className="w-5 h-5 rounded-full border-2 border-[#070d04]/30 border-t-[#070d04] animate-spin"
                        />
                      ) : (
                        <>
                          <span>Sign In</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </motion.button>
                  </div>

                  {/* Playful status caption */}
                  <div className="mt-3 flex items-center justify-between text-xs px-1">
                    <span
                      className={`font-medium transition-colors ${
                        isFormValid ? 'text-[#a3e635]' : 'text-[#9dc486]/80'
                      }`}
                    >
                      {statusMessage}
                    </span>
                    <span className="font-mono text-[11px] text-[#7da168]/70">
                      {isFormValid ? 'LOCKED IN' : 'EVASIVE MODE'}
                    </span>
                  </div>
                </div>
              </form>
            </motion.div>
          ) : (
            /* STATE 4 – Celebratory Success Transition */
            <motion.div
              key="login-success"
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.4 }}
              className="p-8 text-center"
            >
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 320, damping: 18 }}
                className="mx-auto mb-5 w-16 h-16 rounded-2xl bg-[#84cc16]/20 border border-[#a3e635]/60 flex items-center justify-center shadow-[0_0_40px_rgba(163,230,53,0.4)]"
              >
                <CheckCircle2 className="w-9 h-9 text-[#a3e635]" />
              </motion.div>

              <span className="inline-block px-3 py-1 rounded-full bg-[#84cc16]/15 border border-[#84cc16]/35 text-[#a3e635] text-xs font-mono uppercase tracking-wider mb-3">
                {successData.user.role} VERIFIED
              </span>

              <h2 className="font-display text-3xl font-bold text-white mb-2">
                You&apos;re in!
              </h2>
              <p className="text-sm text-[#d9f2c9] mb-6">
                Signed in as{' '}
                <span className="font-semibold text-[#a3e635]">{successData.user.email}</span>
              </p>

              <div className="rounded-2xl bg-[#070d04]/85 border border-[#84cc16]/25 p-4 text-left space-y-2.5 mb-6 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#8cb377]">Last sign in</span>
                  <span className="font-mono text-[#e8f7de]">
                    {formatDateTime(successData.loginMeta?.signedInAt)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#8cb377] flex items-center gap-1.5">
                    <Monitor className="w-3.5 h-3.5 text-[#84cc16]" />
                    Device
                  </span>
                  <span className="font-mono text-[#e8f7de]">
                    {successData.loginMeta?.device || navigator.platform}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleManualGoDashboard}
                className="w-full py-3 px-5 rounded-full bg-gradient-to-r from-[#84cc16] to-[#a3e635] text-[#070d04] font-semibold text-sm flex items-center justify-center gap-2 shadow-[0_0_25px_rgba(163,230,53,0.45)] hover:brightness-105 transition-all cursor-pointer"
              >
                <span>Go to dashboard</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <p className="mt-3 text-xs font-mono text-[#a3e635]/80">
                Redirecting in {countdown}s…
              </p>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Bottom loading progress bar (State 3) */}
        {submitting && (
          <div className="h-1 w-full bg-[#070d04] overflow-hidden">
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: '100%' }}
              transition={{ repeat: Infinity, duration: 1.1, ease: 'easeInOut' }}
              className="h-full w-1/2 bg-gradient-to-r from-transparent via-[#a3e635] to-transparent"
            />
          </div>
        )}
      </motion.div>

      {/* Password Reset Modal */}
      <AnimatePresence>
        {resetOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-md rounded-2xl bg-[#142409] border border-[#84cc16]/40 p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-display text-lg font-semibold text-white">
                  Request Credential Reset
                </h3>
                <button
                  type="button"
                  onClick={() => setResetOpen(false)}
                  className="text-[#9dc486] hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <p className="text-xs text-[#c7dfba]/80 mb-4">
                Enter your NOVA work email. An administrator will be notified immediately to reset
                your password.
              </p>
              <form onSubmit={handleResetRequest} className="space-y-4">
                <input
                  type="email"
                  required
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#070d04] border border-[#84cc16]/30 text-white text-sm focus:outline-none focus:border-[#a3e635]"
                />
                {resetFeedback && (
                  <p className="text-xs text-[#a3e635] bg-[#070d04]/80 border border-[#84cc16]/30 rounded-lg p-2.5">
                    {resetFeedback}
                  </p>
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setResetOpen(false)}
                    className="px-4 py-2 rounded-lg text-xs font-medium text-[#c7dfba] hover:bg-white/5 cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    disabled={resetLoading}
                    className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#84cc16] text-[#070d04] hover:bg-[#a3e635] disabled:opacity-60 cursor-pointer"
                  >
                    {resetLoading ? 'Sending…' : 'Notify Admin'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
