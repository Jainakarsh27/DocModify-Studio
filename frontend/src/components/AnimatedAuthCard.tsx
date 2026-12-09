"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { authGoogle, authLogin, authRegister } from "@/lib/api";

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string;
            callback: (resp: { credential?: string }) => void;
          }) => void;
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
        };
      };
    };
  }
}

type FocusField = "idle" | "name" | "email" | "password";

function AnimatedMascot({
  focusField,
  showPassword,
  lookProgress,
  mouseOffset,
  hasError,
  busy,
  success,
}: {
  focusField: FocusField;
  showPassword: boolean;
  lookProgress: number; // 0..1 while typing name/email
  mouseOffset: { x: number; y: number }; // -1..1
  hasError: boolean;
  busy: boolean;
  success: boolean;
}) {
  const [blink, setBlink] = useState(false);

  useEffect(() => {
    const id = setInterval(() => {
      setBlink(true);
      setTimeout(() => setBlink(false), 140);
    }, 3600);
    return () => clearInterval(id);
  }, []);

  const handsCovering = focusField === "password" && !showPassword && !success;
  const peeking = focusField === "password" && showPassword && !success;

  // Eye pupil coordinates inside eye socket
  let pupilX = mouseOffset.x * 4.5;
  let pupilY = mouseOffset.y * 2.5;
  if (focusField === "email" || focusField === "name") {
    pupilX = -6 + lookProgress * 12;
    pupilY = 3.5;
  } else if (peeking) {
    pupilX = 2;
    pupilY = 3;
  } else if (success) {
    pupilX = 0;
    pupilY = -1;
  }

  const headRotate =
    focusField === "email" || focusField === "name"
      ? -5 + lookProgress * 10
      : peeking
      ? -6
      : mouseOffset.x * 3;

  const statusText = success
    ? "Welcome back! Opening Vault..."
    : handsCovering
    ? "Privacy mode — eyes covered!"
    : peeking
    ? "Peeking at password..."
    : hasError
    ? "Hmm, double-check details!"
    : focusField === "email" || focusField === "name"
    ? "Reading carefully..."
    : "Ready to edit & save your docs";

  return (
    <div className="relative flex flex-col items-center justify-end pt-5 pb-3 px-4 bg-gradient-to-br from-[#0a0a0c] via-[#13171b] to-[#0a1d1b] text-white overflow-hidden select-none">
      {/* Subtle animated ambient glow */}
      <div className="pointer-events-none absolute -top-12 -left-10 h-36 w-36 rounded-full bg-rose-500/25 blur-2xl" />
      <div className="pointer-events-none absolute -bottom-12 -right-10 h-36 w-36 rounded-full bg-emerald-500/25 blur-2xl" />

      {/* Brand badge + live reaction speech pill */}
      <div className="relative z-10 w-full flex items-center justify-between gap-2 mb-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-[11px] font-bold text-zinc-100">
          <Sparkles className="w-3 h-3 text-rose-400" />
          DocModify Studio
        </span>
        <motion.span
          key={statusText}
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold border ${
            hasError
              ? "bg-rose-500/20 border-rose-400/40 text-rose-200"
              : handsCovering
              ? "bg-amber-500/20 border-amber-400/40 text-amber-200"
              : "bg-emerald-500/20 border-emerald-400/40 text-emerald-200"
          }`}
        >
          {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
          {statusText}
        </motion.span>
      </div>

      {/* Interactive Character SVG */}
      <motion.div
        animate={
          hasError
            ? { x: [0, -9, 9, -6, 6, 0] }
            : success
            ? { y: [0, -8, 0] }
            : { y: [0, -2, 0] }
        }
        transition={
          hasError || success
            ? { duration: 0.45 }
            : { duration: 3.2, repeat: Infinity, ease: "easeInOut" }
        }
        className="relative z-10 w-44 h-36 flex items-end justify-center"
      >
        <svg viewBox="0 0 220 175" className="w-full h-full overflow-visible">
          <defs>
            <linearGradient id="mascotBody" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#f43f5e" />
              <stop offset="55%" stopColor="#ef4444" />
              <stop offset="100%" stopColor="#f97316" />
            </linearGradient>
            <linearGradient id="mascotBelly" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fff1f2" />
              <stop offset="100%" stopColor="#ffe4e6" />
            </linearGradient>
            <linearGradient id="mascotScarf" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#10b981" />
              <stop offset="100%" stopColor="#06b6d4" />
            </linearGradient>
          </defs>

          {/* Subtle platform shadow */}
          <ellipse cx="110" cy="168" rx="64" ry="6" fill="rgba(0,0,0,0.45)" />

          {/* Torso */}
          <path
            d="M48 168 C48 118 68 106 110 106 C152 106 172 118 172 168 Z"
            fill="url(#mascotBody)"
          />
          <path
            d="M74 168 C74 134 86 124 110 124 C134 124 146 134 146 168 Z"
            fill="url(#mascotBelly)"
          />
          {/* Teal Emerald Collar Band */}
          <path
            d="M66 114 Q110 128 154 114 Q158 124 148 128 Q110 140 72 128 Q62 124 66 114 Z"
            fill="url(#mascotScarf)"
          />

          {/* Articulated Head Group */}
          <motion.g
            animate={{ rotate: headRotate, y: handsCovering ? 3 : 0 }}
            transition={{ type: "spring", stiffness: 200, damping: 18 }}
            style={{ originX: "110px", originY: "95px" }}
          >
            {/* Cute Ears / Headphones */}
            <circle cx="52" cy="64" r="16" fill="#0f172a" stroke="#10b981" strokeWidth="3" />
            <circle cx="168" cy="64" r="16" fill="#0f172a" stroke="#10b981" strokeWidth="3" />
            <path
              d="M52 52 C56 16 164 16 168 52"
              fill="none"
              stroke="#10b981"
              strokeWidth="4.5"
              strokeLinecap="round"
            />

            {/* Rounded Head */}
            <rect x="54" y="26" width="112" height="92" rx="44" fill="url(#mascotBody)" />
            {/* Face Mask */}
            <rect x="65" y="42" width="90" height="66" rx="30" fill="#ffffff" />

            {/* Left Eye */}
            <g transform="translate(88, 68)">
              <circle cx="0" cy="0" r="13" fill="#f1f5f9" stroke="#cbd5e1" strokeWidth="1.5" />
              {blink ? (
                <path d="M-9 0 Q0 4 9 0" stroke="#0f172a" strokeWidth="3" fill="none" strokeLinecap="round" />
              ) : success ? (
                <path d="M-8 2 Q0 -7 8 2" stroke="#0f172a" strokeWidth="3" fill="none" strokeLinecap="round" />
              ) : (
                <motion.g
                  animate={{ x: pupilX, y: pupilY }}
                  transition={{ type: "spring", stiffness: 320, damping: 24 }}
                >
                  <circle cx="0" cy="0" r="6.5" fill="#0f172a" />
                  <circle cx="2.2" cy="-2.2" r="2.1" fill="#ffffff" />
                </motion.g>
              )}
            </g>

            {/* Right Eye */}
            <g transform="translate(132, 68)">
              <circle cx="0" cy="0" r="13" fill="#f1f5f9" stroke="#cbd5e1" strokeWidth="1.5" />
              {blink ? (
                <path d="M-9 0 Q0 4 9 0" stroke="#0f172a" strokeWidth="3" fill="none" strokeLinecap="round" />
              ) : success ? (
                <path d="M-8 2 Q0 -7 8 2" stroke="#0f172a" strokeWidth="3" fill="none" strokeLinecap="round" />
              ) : (
                <motion.g
                  animate={{ x: pupilX, y: pupilY }}
                  transition={{ type: "spring", stiffness: 320, damping: 24 }}
                >
                  <circle cx="0" cy="0" r="6.5" fill="#0f172a" />
                  <circle cx="2.2" cy="-2.2" r="2.1" fill="#ffffff" />
                </motion.g>
              )}
            </g>

            {/* Cheeks */}
            <ellipse cx="74" cy="82" rx="6" ry="3.5" fill="#fda4af" opacity="0.7" />
            <ellipse cx="146" cy="82" rx="6" ry="3.5" fill="#fda4af" opacity="0.7" />

            {/* Expressive Mouth */}
            {hasError ? (
              <path
                d="M100 94 Q110 86 120 94"
                stroke="#0f172a"
                strokeWidth="3"
                fill="none"
                strokeLinecap="round"
              />
            ) : peeking ? (
              <circle cx="110" cy="91" r="4.5" fill="#0f172a" />
            ) : (
              <path
                d={
                  success
                    ? "M96 86 Q110 102 124 86 Z"
                    : "M99 88 Q110 97 121 88"
                }
                stroke="#0f172a"
                strokeWidth="3"
                fill={success ? "#fb7185" : "none"}
                strokeLinecap="round"
              />
            )}
          </motion.g>

          {/* Left Hand (raises smoothly to cover left eye on password focus) */}
          <g transform="translate(67, 148)">
            <motion.g
              animate={
                handsCovering
                  ? { x: 20, y: -78, rotate: 14 }
                  : peeking
                  ? { x: 20, y: -78, rotate: 14 }
                  : { x: 0, y: 0, rotate: 0 }
              }
              transition={{ type: "spring", stiffness: 250, damping: 20 }}
            >
              <rect x="-19" y="-16" width="38" height="32" rx="16" fill="#e11d48" stroke="#ffffff" strokeWidth="2.5" />
              <line x1="-8" y1="-10" x2="-8" y2="0" stroke="#fff1f2" strokeWidth="2" strokeLinecap="round" />
              <line x1="0" y1="-12" x2="0" y2="0" stroke="#fff1f2" strokeWidth="2" strokeLinecap="round" />
              <line x1="8" y1="-10" x2="8" y2="0" stroke="#fff1f2" strokeWidth="2" strokeLinecap="round" />
            </motion.g>
          </g>

          {/* Right Hand (covers right eye; lowers when peeking) */}
          <g transform="translate(153, 148)">
            <motion.g
              animate={
                handsCovering
                  ? { x: -20, y: -78, rotate: -14 }
                  : peeking
                  ? { x: -8, y: -26, rotate: -6 }
                  : { x: 0, y: 0, rotate: 0 }
              }
              transition={{ type: "spring", stiffness: 250, damping: 20 }}
            >
              <rect x="-19" y="-16" width="38" height="32" rx="16" fill="#e11d48" stroke="#ffffff" strokeWidth="2.5" />
              <line x1="-8" y1="-10" x2="-8" y2="0" stroke="#fff1f2" strokeWidth="2" strokeLinecap="round" />
              <line x1="0" y1="-12" x2="0" y2="0" stroke="#fff1f2" strokeWidth="2" strokeLinecap="round" />
              <line x1="8" y1="-10" x2="8" y2="0" stroke="#fff1f2" strokeWidth="2" strokeLinecap="round" />
            </motion.g>
          </g>
        </svg>
      </motion.div>
    </div>
  );
}

export default function AnimatedAuthCard({
  mode,
}: {
  mode: "login" | "register";
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, setUser } = useApp();
  const cardRef = useRef<HTMLDivElement>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [focusField, setFocusField] = useState<FocusField>("idle");
  const [mouseOffset, setMouseOffset] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [googleHint, setGoogleHint] = useState(false);

  const rawNext = searchParams.get("next") || "/dashboard";
  const nextUrl =
    rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/dashboard";
  const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "";

  useEffect(() => {
    if (user) {
      router.replace(nextUrl);
    }
  }, [user, nextUrl, router]);

  useEffect(() => {
    if (!googleClientId || typeof window === "undefined") return;
    const renderGoogleBtn = () => {
      const btnEl = document.getElementById("google-signin-btn");
      if (btnEl && window.google?.accounts?.id) {
        btnEl.innerHTML = "";
        window.google.accounts.id.initialize({
          client_id: googleClientId,
          callback: async (resp) => {
            if (!resp.credential) return;
            setBusy(true);
            setError(null);
            try {
              const res = await authGoogle(resp.credential);
              setSuccess(true);
              setUser(res.user, res.token);
              router.push(nextUrl);
            } catch (e) {
              setError(e instanceof Error ? e.message : "Google Sign-In failed");
            } finally {
              setBusy(false);
            }
          },
        });
        window.google.accounts.id.renderButton(btnEl, {
          theme: "outline",
          size: "large",
          width: 360,
        });
      }
    };

    if (window.google?.accounts?.id) {
      renderGoogleBtn();
      return;
    }

    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = renderGoogleBtn;
    script.onerror = () => setGoogleHint(true);
    document.body.appendChild(script);
    return () => {
      script.remove();
    };
  }, [googleClientId, nextUrl, router, setUser, mode]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
    setMouseOffset({
      x: Math.max(-1, Math.min(1, nx)),
      y: Math.max(-1, Math.min(1, ny)),
    });
  };

  const lookProgress =
    focusField === "name"
      ? Math.min(1, name.length / 22)
      : focusField === "email"
      ? Math.min(1, email.length / 28)
      : 0.5;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res =
        mode === "register"
          ? await authRegister({ name, email, password })
          : await authLogin({ email, password });
      setSuccess(true);
      setUser(res.user, res.token);
      router.push(nextUrl);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : mode === "register"
          ? "Registration failed"
          : "Login failed"
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setMouseOffset({ x: 0, y: 0 })}
      className="flex-1 flex items-center justify-center p-4 sm:p-8"
    >
      <div
        ref={cardRef}
        className="w-full max-w-[460px] rounded-3xl overflow-hidden shadow-2xl border border-rose-200/80 dark:border-white/15 bg-white dark:bg-[#14171c]"
      >
        {/* Top Interactive Animated Character Stage */}
        <AnimatedMascot
          focusField={focusField}
          showPassword={showPassword}
          lookProgress={lookProgress}
          mouseOffset={mouseOffset}
          hasError={Boolean(error)}
          busy={busy}
          success={success}
        />

        {/* Bottom Interactive Auth Form */}
        <div className="p-6 sm:p-8 space-y-5">
          {/* Login / Sign Up Mode Switcher Pills */}
          <div className="grid grid-cols-2 rounded-2xl bg-slate-100 dark:bg-[#0d1014] p-1 border border-slate-200/80 dark:border-white/10">
            <Link
              href={`/login?next=${encodeURIComponent(nextUrl)}`}
              className={`text-center rounded-xl py-2 text-xs font-extrabold transition ${
                mode === "login"
                  ? "bg-gradient-to-r from-rose-600 to-orange-500 text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              Sign In
            </Link>
            <Link
              href={`/register?next=${encodeURIComponent(nextUrl)}`}
              className={`text-center rounded-xl py-2 text-xs font-extrabold transition ${
                mode === "register"
                  ? "bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              Create Account
            </Link>
          </div>

          <div className="text-center">
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
              {mode === "login" ? "Welcome back to Studio" : "Create your Vault account"}
            </h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Access exact-format PDF editing, OCR, 115+ fonts &amp; private SQL Vault.
            </p>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-200">
              {error}
            </div>
          )}

          {/* Google Sign-In */}
          {googleClientId ? (
            <div className="space-y-2">
              <div id="google-signin-btn" className="flex justify-center min-h-[42px]" />
              {googleHint && (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 p-2.5 text-[11px] text-amber-900 dark:text-amber-200">
                  Google Sign-In script was blocked by your browser (e.g. Brave Shields or ad-blocker). Allow{" "}
                  <code>accounts.google.com</code> or use Email &amp; Password below.
                </div>
              )}
            </div>
          ) : (
            <div>
              <button
                type="button"
                onClick={() => setGoogleHint((v) => !v)}
                className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-white/5 hover:bg-slate-50 py-2.5 px-4 text-xs sm:text-sm font-bold text-slate-800 dark:text-white flex items-center justify-center gap-2.5 cursor-pointer transition"
              >
                <span className="font-black text-base bg-gradient-to-r from-rose-500 via-amber-500 to-emerald-500 bg-clip-text text-transparent">
                  G
                </span>
                Continue with Google
              </button>
              {googleHint && (
                <div className="mt-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 p-3 text-[11px] text-amber-900 dark:text-amber-200">
                  Set <code>NEXT_PUBLIC_GOOGLE_CLIENT_ID</code> &amp; <code>GOOGLE_CLIENT_ID</code> to enable Google OAuth.
                </div>
              )}
            </div>
          )}

          <div className="flex items-center gap-3 text-xs text-slate-400">
            <div className="flex-1 h-px bg-slate-200 dark:bg-white/10" />
            <span>or continue with email</span>
            <div className="flex-1 h-px bg-slate-200 dark:bg-white/10" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === "register" && (
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Full Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    required
                    value={name}
                    onFocus={() => setFocusField("name")}
                    onBlur={() => setFocusField((f) => (f === "name" ? "idle" : f))}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="John Doe"
                    className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0d1014] pl-9 pr-3 py-2.5 text-sm focus:outline-none focus:border-rose-500"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="email"
                  required
                  value={email}
                  onFocus={() => setFocusField("email")}
                  onBlur={() => setFocusField((f) => (f === "email" ? "idle" : f))}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@university.edu"
                  className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0d1014] pl-9 pr-3 py-2.5 text-sm focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={mode === "register" ? 6 : undefined}
                  value={password}
                  onFocus={() => setFocusField("password")}
                  onBlur={() => setFocusField((f) => (f === "password" ? "idle" : f))}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === "register" ? "At least 6 characters" : "••••••••"}
                  className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0d1014] pl-9 pr-10 py-2.5 text-sm focus:outline-none focus:border-rose-500"
                />
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setShowPassword((v) => !v)}
                  title={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-2.5 p-0.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className={`w-full rounded-xl py-2.5 text-sm font-extrabold shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition ${
                mode === "register"
                  ? "bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950"
                  : "bg-gradient-to-r from-rose-600 via-red-500 to-orange-500 hover:from-rose-500 hover:to-orange-400 text-white"
              }`}
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : success ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <ArrowRight className="w-4 h-4" />
              )}
              {mode === "register" ? "Create Account" : "Sign In to Studio"}
            </button>
          </form>

          <div className="pt-1 flex items-center justify-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              SQL Vault Protected
            </span>
            <span>•</span>
            <span>Exact Font &amp; OCR Ready</span>
          </div>
        </div>
      </div>
    </div>
  );
}
