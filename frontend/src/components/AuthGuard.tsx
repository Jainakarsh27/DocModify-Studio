"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Loader2, Lock, ShieldCheck } from "lucide-react";
import { useApp } from "@/context/AppContext";

export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const { user, authLoaded } = useApp();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (authLoaded && !user) {
      const target = pathname ? `?next=${encodeURIComponent(pathname)}` : "";
      router.replace(`/login${target}`);
    }
  }, [authLoaded, user, pathname, router]);

  if (!authLoaded) {
    return (
      <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center bg-gradient-to-br from-slate-50 via-indigo-50/40 to-fuchsia-50/30 dark:from-slate-950 dark:via-slate-900 dark:to-indigo-950/30 px-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 px-8 py-6 shadow-xl flex items-center gap-3 text-sm font-bold text-slate-700 dark:text-slate-200">
          <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
          Verifying your DocModify account session...
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center bg-gradient-to-br from-slate-50 via-indigo-50/40 to-fuchsia-50/30 dark:from-slate-950 dark:via-slate-900 dark:to-indigo-950/30 px-4">
        <div className="max-w-md w-full rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center shadow-2xl">
          <div className="mx-auto mb-4 h-12 w-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center text-indigo-600">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-black text-slate-900 dark:text-white">
            Sign In Required
          </h2>
          <p className="mt-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            DocModify Studio, your Vault, PDF Tools, and your Saved Edit History are private and protected. Please sign in or create an account to continue.
          </p>
          <div className="mt-6 flex flex-col sm:flex-row gap-2.5 justify-center">
            <Link
              href={`/login?next=${encodeURIComponent(pathname || "/dashboard")}`}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-fuchsia-600 px-5 py-2.5 text-xs font-bold text-white shadow-md hover:opacity-95"
            >
              <ShieldCheck className="w-4 h-4" />
              Sign In
            </Link>
            <Link
              href={`/register?next=${encodeURIComponent(pathname || "/dashboard")}`}
              className="inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-5 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100"
            >
              Create Account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
