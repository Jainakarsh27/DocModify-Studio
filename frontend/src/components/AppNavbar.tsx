"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  FolderKanban,
  Home,
  Lock,
  LogIn,
  LogOut,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  Type,
  UserPlus,
  Wand2,
  Wrench,
} from "lucide-react";
import { useApp } from "@/context/AppContext";

export default function AppNavbar() {
  const pathname = usePathname();
  const { user, logout, theme, toggleTheme, backendOnline } = useApp();

  const navItems = user
    ? [
        { href: "/", label: "Home", icon: <Home className="w-3.5 h-3.5" /> },
        { href: "/studio", label: "Studio", icon: <Sparkles className="w-3.5 h-3.5" /> },
        { href: "/dashboard", label: "Vault", icon: <FolderKanban className="w-3.5 h-3.5" /> },
        { href: "/tools", label: "PDF Tools", icon: <Wrench className="w-3.5 h-3.5" /> },
        { href: "/fonts", label: "Fonts (115+)", icon: <Type className="w-3.5 h-3.5" /> },
        ...(user.is_admin
          ? [{ href: "/admin", label: "Owner Console", icon: <ShieldCheck className="w-3.5 h-3.5 text-amber-300" /> }]
          : []),
      ]
    : [{ href: "/", label: "Home", icon: <Home className="w-3.5 h-3.5" /> }];

  return (
    <header className="sticky top-0 z-40 border-b border-white/15 bg-gradient-to-r from-slate-950 via-indigo-950 to-violet-950 text-white shadow-lg backdrop-blur-md">
      <div className="mx-auto max-w-[1480px] px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-6 min-w-0">
          <Link href="/" className="flex items-center gap-2.5 shrink-0 group">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 flex items-center justify-center shadow-md group-hover:scale-105 transition">
              <Wand2 className="w-5 h-5 text-white" />
            </div>
            <div>
              <span className="text-base font-extrabold tracking-tight text-white">
                DocModify
              </span>
              <span className="ml-1.5 rounded-md bg-fuchsia-500/25 border border-fuchsia-400/30 px-1.5 py-0.5 text-[10px] font-bold uppercase text-fuchsia-200">
                Studio
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-1">
            {navItems.map((item) => {
              const active =
                item.href === "/" ? pathname === "/" : pathname?.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    active
                      ? "bg-white/15 text-white border border-white/20 shadow-sm"
                      : "text-indigo-200/80 hover:text-white hover:bg-white/10"
                  }`}
                >
                  {item.icon}
                  {item.label}
                </Link>
              );
            })}
            {!user && (
              <Link
                href="/login?next=/studio"
                className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-indigo-300/75 hover:text-white hover:bg-white/10 transition"
                title="Sign in to unlock Studio, Vault, PDF Tools, and 115+ Fonts"
              >
                <Lock className="w-3 h-3" />
                Studio • Vault • Tools (Locked)
              </Link>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-[11px] font-semibold text-indigo-100">
            <span
              className={`h-2 w-2 rounded-full ${
                backendOnline === true
                  ? "bg-emerald-400"
                  : backendOnline === false
                  ? "bg-rose-400"
                  : "bg-amber-300 animate-pulse"
              }`}
            />
            {backendOnline === true
              ? "Engine Ready"
              : backendOnline === false
              ? "Engine Offline"
              : "Waking Engine..."}
          </span>

          <button
            type="button"
            onClick={toggleTheme}
            title={`Switch to ${theme === "light" ? "Dark" : "Light"} mode`}
            className="h-9 w-9 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center text-indigo-100 transition cursor-pointer"
          >
            {theme === "light" ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>

          {user ? (
            <div className="flex items-center gap-2">
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 px-3 py-1.5 text-xs font-bold text-white transition"
              >
                <span className="h-5 w-5 rounded-full bg-gradient-to-br from-emerald-400 to-cyan-500 text-slate-950 font-black text-[10px] flex items-center justify-center uppercase">
                  {user.name.slice(0, 1)}
                </span>
                <span className="hidden sm:inline max-w-[110px] truncate">{user.name}</span>
              </Link>
              <button
                type="button"
                onClick={logout}
                title="Log out"
                className="h-9 w-9 rounded-xl bg-white/10 hover:bg-rose-500/30 border border-white/15 flex items-center justify-center text-indigo-100 hover:text-white transition cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/register"
                className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 px-3 py-2 text-xs font-bold text-white transition"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Sign Up
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-fuchsia-500 hover:from-indigo-400 hover:to-fuchsia-400 px-3.5 py-2 text-xs font-bold text-white shadow-md transition"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign In
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Nav Strip */}
      <div className="flex md:hidden items-center gap-1 px-3 pb-2.5 overflow-x-auto">
        {navItems.map((item) => {
          const active =
            item.href === "/" ? pathname === "/" : pathname?.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold shrink-0 ${
                active ? "bg-white/20 text-white" : "text-indigo-200"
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
