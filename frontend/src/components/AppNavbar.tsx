"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  FileEdit,
  FolderKanban,
  Home,
  LogIn,
  LogOut,
  Moon,
  ShieldCheck,
  Sun,
  Type,
  UserPlus,
  Wrench,
} from "lucide-react";
import { useApp } from "@/context/AppContext";

export default function AppNavbar() {
  const pathname = usePathname();
  const { user, logout, theme, toggleTheme, backendOnline } = useApp();

  const navItems = [
    { href: "/", label: "Home", icon: <Home className="w-3.5 h-3.5" /> },
    { href: user ? "/studio" : "/login?next=/studio", label: "Studio", icon: <FileEdit className="w-3.5 h-3.5" /> },
    { href: user ? "/dashboard" : "/login?next=/dashboard", label: "Vault", icon: <FolderKanban className="w-3.5 h-3.5" /> },
    { href: user ? "/tools" : "/login?next=/tools", label: "PDF Tools", icon: <Wrench className="w-3.5 h-3.5" /> },
    { href: user ? "/fonts" : "/login?next=/fonts", label: "Fonts", icon: <Type className="w-3.5 h-3.5" /> },
    ...(user?.is_admin
      ? [{ href: "/admin", label: "Admin", icon: <ShieldCheck className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" /> }]
      : []),
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 dark:border-white/10 bg-white/95 dark:bg-[#111318]/95 text-slate-900 dark:text-white backdrop-blur-md">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 h-15 flex items-center justify-between gap-4">
        <div className="flex items-center gap-7 min-w-0">
          <Link href="/" className="flex items-center gap-2.5 shrink-0 group">
            <div className="h-8 w-8 rounded-lg bg-[#e5322d] flex items-center justify-center shadow-xs group-hover:bg-[#cf2520] transition">
              <FileEdit className="w-4 h-4 text-white" />
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-[15px] font-extrabold tracking-tight text-slate-900 dark:text-white">
                DocModify
              </span>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Studio
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-1">
            {navItems.map((item) => {
              const targetPath = item.href.split("?")[0];
              const active =
                item.label !== "Admin" && targetPath !== "/login"
                  ? targetPath === "/"
                    ? pathname === "/"
                    : pathname?.startsWith(targetPath)
                  : pathname === "/admin";
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-slate-100 dark:bg-white/10 text-slate-950 dark:text-white"
                      : "text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-white/5"
                  }`}
                >
                  {item.icon}
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-zinc-300"
            title="Document processing engine status"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                backendOnline === true
                  ? "bg-emerald-500"
                  : backendOnline === false
                  ? "bg-rose-500"
                  : "bg-amber-400 animate-pulse"
              }`}
            />
            {backendOnline === true
              ? "Online"
              : backendOnline === false
              ? "Offline"
              : "Connecting"}
          </span>

          <button
            type="button"
            onClick={toggleTheme}
            title={`Switch to ${theme === "light" ? "Dark" : "Light"} mode`}
            className="h-8 w-8 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center text-slate-600 dark:text-zinc-200 transition cursor-pointer"
          >
            {theme === "light" ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>

          {user ? (
            <div className="flex items-center gap-2">
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-white transition"
              >
                <span className="h-5 w-5 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-bold text-[10px] flex items-center justify-center uppercase">
                  {user.name.slice(0, 1)}
                </span>
                <span className="hidden sm:inline max-w-[110px] truncate">{user.name}</span>
              </Link>
              <button
                type="button"
                onClick={logout}
                title="Log out"
                className="h-8 w-8 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 hover:bg-red-50 dark:hover:bg-red-500/20 hover:text-[#e5322d] flex items-center justify-center text-slate-500 dark:text-zinc-300 transition cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/register"
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-white/5 hover:bg-slate-50 dark:hover:bg-white/10 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-white transition"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Sign Up
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#e5322d] hover:bg-[#cf2520] px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign In
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Nav Strip */}
      <div className="flex md:hidden items-center gap-1 px-3 pb-2 overflow-x-auto border-t border-slate-100 dark:border-white/5 pt-1.5">
        {navItems.map((item) => {
          const targetPath = item.href.split("?")[0];
          const active =
            targetPath === "/" ? pathname === "/" : pathname?.startsWith(targetPath);
          return (
            <Link
              key={item.label}
              href={item.href}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold shrink-0 ${
                active
                  ? "bg-slate-100 dark:bg-white/15 text-slate-900 dark:text-white"
                  : "text-slate-600 dark:text-zinc-400"
              }`}
            >
              {item.icon}
              {item.label}
            </Link>
          );
        })}
      </div>
    </header>
  );
}
