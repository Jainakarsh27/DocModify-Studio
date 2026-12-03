"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, CheckCircle2, Loader2, Lock, Mail, Sparkles } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { authGoogle, authLogin } from "@/lib/api";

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

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, setUser } = useApp();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [googleHint, setGoogleHint] = useState(false);

  const rawNext = searchParams.get("next") || "/dashboard";
  const nextUrl = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/dashboard";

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
          width: 340,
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
    script.onerror = () => {
      setGoogleHint(true);
    };
    document.body.appendChild(script);
    return () => {
      script.remove();
    };
  }, [googleClientId, nextUrl, router, setUser]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await authLogin({ email, password });
      setUser(res.user, res.token);
      router.push(nextUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex-1 flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-12 rounded-3xl overflow-hidden shadow-2xl border border-indigo-200/70 dark:border-white/15 bg-white dark:bg-[#161822]">
        {/* Left Colorful Graphic Panel */}
        <div className="md:col-span-5 bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-600 p-8 text-white flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-xs font-bold">
              <Sparkles className="w-3.5 h-3.5" />
              DocModify Account
            </div>
            <h1 className="mt-5 text-2xl sm:text-3xl font-black leading-tight">
              Your Documents, Fonts &amp; Edit History in One Vault.
            </h1>
            <p className="mt-3 text-xs sm:text-sm text-indigo-100 leading-relaxed">
              Every document, Undo/Redo history, custom brand `.ttf` font, and activity record is
              saved to your private SQL account across logins.
            </p>
          </div>

          <ul className="mt-8 space-y-2.5 text-xs font-semibold text-indigo-50">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-300" />
              Private SQL-backed Document Vault &amp; Audit Log
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-300" />
              115+ built-in Google &amp; Office fonts
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-300" />
              Exact format preservation + PDF Tools
            </li>
          </ul>
        </div>

        {/* Right Form Panel */}
        <div className="md:col-span-7 p-7 sm:p-10 space-y-6">
          <div>
            <h2 className="text-2xl font-black text-slate-900 dark:text-white">Sign in required</h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              Sign in with your registered account or Google to unlock Studio, Vault, and PDF Tools.
            </p>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}

          {/* Google Sign-In */}
          {googleClientId ? (
            <div className="space-y-2">
              <div id="google-signin-btn" className="flex justify-center" />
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
                <span className="font-black text-base bg-gradient-to-r from-blue-500 via-rose-500 to-amber-500 bg-clip-text text-transparent">
                  G
                </span>
                Continue with Google
              </button>
              {googleHint && (
                <div className="mt-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 p-3 text-[11px] text-amber-900 dark:text-amber-200 space-y-1.5">
                  <div className="font-bold">Google OAuth is not configured yet in your env files:</div>
                  <ol className="list-decimal pl-4 space-y-0.5">
                    <li>
                      Create an OAuth 2.0 Web Client ID in Google Cloud Console with{" "}
                      <code>http://localhost:3000</code> &amp; <code>http://127.0.0.1:3000</code>.
                    </li>
                    <li>
                      Put <code>NEXT_PUBLIC_GOOGLE_CLIENT_ID=...</code> in{" "}
                      <code>frontend/.env.local</code> and <code>GOOGLE_CLIENT_ID=...</code> in{" "}
                      <code>backend/.env</code>, then rebuild &amp; restart.
                    </li>
                  </ol>
                  <div>Until then, use Email &amp; Password registration/sign-in below.</div>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center gap-3 text-xs text-slate-400">
            <div className="flex-1 h-px bg-slate-200 dark:bg-white/10" />
            <span>or sign in with email</span>
            <div className="flex-1 h-px bg-slate-200 dark:bg-white/10" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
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
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0f1118] pl-9 pr-3 py-2.5 text-sm focus:outline-none focus:border-indigo-500"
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
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0f1118] pl-9 pr-3 py-2.5 text-sm focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-gradient-to-r from-indigo-600 to-fuchsia-600 hover:from-indigo-500 hover:to-fuchsia-500 py-2.5 text-sm font-bold text-white shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
              Sign In
            </button>
          </form>

          <div className="pt-2 flex items-center justify-center text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              Don&apos;t have an account?{" "}
              <Link
                href={`/register?next=${encodeURIComponent(nextUrl)}`}
                className="font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                Create Account
              </Link>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center p-8 text-sm font-bold text-slate-500">
          Loading sign-in...
        </div>
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}
