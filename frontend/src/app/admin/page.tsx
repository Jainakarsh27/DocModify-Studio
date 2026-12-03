"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Crown,
  Database,
  Download,
  Eye,
  FileText,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import AuthGuard from "@/components/AuthGuard";
import { useApp } from "@/context/AppContext";
import {
  adminCreateUser,
  adminGetUserDetail,
  adminGetUsers,
  adminUpdateUserRole,
  resolveBackendUrl,
} from "@/lib/api";
import type {
  AdminUserDetailResponse,
  AdminUsersOverview,
} from "@/types/doc";

function AdminRegistryContent() {
  const { user } = useApp();
  const [data, setData] = useState<AdminUsersOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [filterTab, setFilterTab] = useState<"all" | "gmail" | "google" | "manual">("all");

  // Manual user creation modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<"user" | "owner">("user");
  const [busyAction, setBusyAction] = useState(false);

  // Per-user detail inspector
  const [inspectDetail, setInspectDetail] = useState<AdminUserDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const refresh = useCallback(async () => {
    if (!user?.is_admin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErr(null);
    try {
      const res = await adminGetUsers();
      setData(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not load admin registry");
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (!user?.is_admin) {
    return (
      <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-3xl border border-rose-200 dark:border-rose-500/30 bg-white dark:bg-[#161822] p-8 text-center shadow-2xl space-y-3">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-rose-50 dark:bg-rose-500/15 flex items-center justify-center text-rose-600">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white">
            403 • Owner Console Restricted
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            This Admin &amp; Registered User Telemetry Console is strictly locked to the site owner (
            <strong>jainakarsh2805@gmail.com</strong>) and owner-granted accounts.
          </p>
        </div>
      </div>
    );
  }

  const handleInspect = async (userId: string) => {
    setLoadingDetail(true);
    try {
      const res = await adminGetUserDetail(userId);
      setInspectDetail(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not load user activity");
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleToggleRole = async (targetUserId: string, currentRole: "owner" | "user" = "user") => {
    const nextRole = currentRole === "owner" ? "user" : "owner";
    setBusyAction(true);
    setErr(null);
    try {
      await adminUpdateUserRole(targetUserId, nextRole);
      await refresh();
      if (inspectDetail?.user.id === targetUserId) {
        await handleInspect(targetUserId);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not update role");
    } finally {
      setBusyAction(false);
    }
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction(true);
    setErr(null);
    try {
      await adminCreateUser({
        name: newName,
        email: newEmail,
        password: newPassword,
        role: newRole,
      });
      setShowAddModal(false);
      setNewName("");
      setNewEmail("");
      setNewPassword("");
      setNewRole("user");
      await refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to create user record");
    } finally {
      setBusyAction(false);
    }
  };

  const usersList = (data?.users || []).filter((u) => {
    if (filterTab === "gmail" && !u.is_gmail) return false;
    if (filterTab === "google" && u.provider !== "google") return false;
    if (filterTab === "manual" && u.provider !== "local") return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      if (!u.name.toLowerCase().includes(q) && !u.email.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const formatTs = (ts?: number | null) =>
    ts ? new Date(ts * 1000).toLocaleString() : "Never signed in";

  return (
    <div className="mx-auto max-w-[1460px] w-full px-4 sm:px-6 py-8 space-y-7">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-500/30 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300">
            <Crown className="w-3.5 h-3.5" />
            Owner Admin Dashboard • {user.email}
          </div>
          <h1 className="mt-2 text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
            Registered Users &amp; Full SQL Telemetry Registry
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            View every Google OAuth, Gmail, and manual Email account registered on your platform —
            login counts, tools used, saved documents, and owner permissions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-fuchsia-600 hover:from-indigo-500 hover:to-fuchsia-500 px-4 py-2 text-xs font-bold text-white shadow-md cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Add User Manually
          </button>
          <a
            href={resolveBackendUrl("/api/admin/export-csv")}
            download
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#161822] hover:bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800 dark:text-white"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" />
            Export CSV
          </a>
          <button
            type="button"
            onClick={() => void refresh()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#161822] hover:bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {err && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-semibold text-rose-700 flex items-center justify-between">
          <span>{err}</span>
          <button type="button" onClick={() => setErr(null)} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* KPI Metrics */}
      {data && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161822] p-4 shadow-sm">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
              <span>Total Users</span>
              <Users className="w-4 h-4 text-indigo-500" />
            </div>
            <div className="mt-1.5 text-2xl font-black text-slate-900 dark:text-white">
              {data.summary.total_users}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161822] p-4 shadow-sm">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
              <span>Gmail Accounts</span>
              <Mail className="w-4 h-4 text-rose-500" />
            </div>
            <div className="mt-1.5 text-2xl font-black text-slate-900 dark:text-white">
              {data.summary.gmail_users}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161822] p-4 shadow-sm">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
              <span>Google OAuth / Manual</span>
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="mt-1.5 text-2xl font-black text-slate-900 dark:text-white">
              {data.summary.google_users} / {data.summary.manual_users}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161822] p-4 shadow-sm">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
              <span>Total Logins</span>
              <KeyRound className="w-4 h-4 text-sky-500" />
            </div>
            <div className="mt-1.5 text-2xl font-black text-slate-900 dark:text-white">
              {data.summary.total_logins}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161822] p-4 shadow-sm">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
              <span>Saved Docs</span>
              <Database className="w-4 h-4 text-violet-500" />
            </div>
            <div className="mt-1.5 text-2xl font-black text-slate-900 dark:text-white">
              {data.summary.total_documents}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161822] p-4 shadow-sm">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
              <span>Total Edits</span>
              <Activity className="w-4 h-4 text-fuchsia-500" />
            </div>
            <div className="mt-1.5 text-2xl font-black text-slate-900 dark:text-white">
              {data.summary.total_edits}
            </div>
          </div>
        </div>
      )}

      {/* Search & Filter Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search user name or email..."
            className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#161822] pl-9 pr-3 py-2 text-xs focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div className="flex flex-wrap gap-1.5 text-xs">
          {(
            [
              ["all", "All Users"],
              ["gmail", "Gmail Only"],
              ["google", "Google Login"],
              ["manual", "Manual / Email"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilterTab(id)}
              className={`rounded-xl px-3.5 py-1.5 font-bold cursor-pointer transition ${
                filterTab === id
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "bg-white dark:bg-[#161822] border border-slate-200 dark:border-white/15 text-slate-600 dark:text-slate-300"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Registered Users Data Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161822] shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-16 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
            Loading registered user records from SQLite...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Email</th>
                  <th className="py-3 px-4">Auth Mode</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4 text-center">Logins</th>
                  <th className="py-3 px-4 text-center">Docs</th>
                  <th className="py-3 px-4 text-center">Edits</th>
                  <th className="py-3 px-4">Features / Tools Used</th>
                  <th className="py-3 px-4">Last Login</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/10">
                {usersList.map((u) => (
                  <tr
                    key={u.id}
                    className="hover:bg-indigo-50/40 dark:hover:bg-white/5 transition"
                  >
                    <td className="py-3 px-4 font-bold text-slate-900 dark:text-white whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <span className="h-7 w-7 rounded-full bg-gradient-to-br from-indigo-500 to-fuchsia-500 text-white font-black text-xs flex items-center justify-center uppercase shrink-0">
                          {u.name.slice(0, 1)}
                        </span>
                        <span>{u.name}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-1.5 font-mono text-[11px]">
                        <span>{u.email}</span>
                        {u.is_gmail && (
                          <span className="rounded bg-rose-100 dark:bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-sans font-bold text-rose-700 dark:text-rose-300">
                            Gmail
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                          u.provider === "google"
                            ? "bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-300"
                            : "bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-300"
                        }`}
                      >
                        {u.provider === "google" ? "Google OAuth" : "Manual Email"}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {u.is_admin ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-500/20 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-800 dark:text-amber-300">
                          <Crown className="w-3 h-3" />
                          Main Owner
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-100 dark:bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                          User
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center font-black text-indigo-600 dark:text-indigo-400">
                      {u.login_count ?? 0}
                    </td>
                    <td className="py-3 px-4 text-center font-bold">{u.doc_count}</td>
                    <td className="py-3 px-4 text-center font-bold text-emerald-600 dark:text-emerald-400">
                      {u.edit_count}
                    </td>
                    <td className="py-3 px-4 max-w-[260px]">
                      <div className="flex flex-wrap gap-1">
                        {u.tools_used.slice(0, 4).map((t) => (
                          <span
                            key={t.action}
                            className="rounded bg-indigo-50 dark:bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300"
                          >
                            {t.action} ({t.count})
                          </span>
                        ))}
                        {u.tools_used.length === 0 && (
                          <span className="text-[11px] text-slate-400">No actions yet</span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-[11px] text-slate-500 dark:text-slate-400">
                      {formatTs(u.last_login_at)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-right space-x-1.5">
                      <button
                        type="button"
                        onClick={() => void handleInspect(u.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        Inspect
                      </button>
                      {u.email.toLowerCase() !== "jainakarsh2805@gmail.com" && (
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => void handleToggleRole(u.id, u.is_admin ? "owner" : "user")}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/15 px-2.5 py-1 text-[11px] font-bold hover:bg-amber-50 dark:hover:bg-amber-500/15 cursor-pointer"
                        >
                          {u.is_admin ? "Revoke Owner" : "Grant Owner"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {usersList.length === 0 && (
                  <tr>
                    <td colSpan={10} className="py-10 text-center text-slate-400">
                      No matching registered user records found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Selected User Full Record Inspector */}
      {(loadingDetail || inspectDetail) && (
        <div className="rounded-3xl border-2 border-indigo-400/50 bg-white dark:bg-[#161822] p-6 shadow-xl space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-600">
                User Full Record Inspector
              </span>
              <h2 className="text-lg font-black text-slate-900 dark:text-white">
                {inspectDetail
                  ? `${inspectDetail.user.name} (${inspectDetail.user.email})`
                  : "Loading user records..."}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setInspectDetail(null)}
              className="rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {loadingDetail || !inspectDetail ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
              Fetching full documents &amp; audit history...
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="space-y-2.5">
                <h3 className="text-xs font-extrabold uppercase text-slate-500">
                  Saved Documents ({inspectDetail.documents.length})
                </h3>
                <div className="space-y-2 max-h-64 overflow-y-auto light-scroll">
                  {inspectDetail.documents.map((d) => (
                    <div
                      key={d.doc_id}
                      className="rounded-xl border border-slate-200 dark:border-white/10 p-3 flex items-center justify-between text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="w-4 h-4 text-indigo-500 shrink-0" />
                        <span className="font-bold truncate">{d.file_name}</span>
                      </div>
                      <span className="text-[11px] text-slate-500 shrink-0">
                        {d.doc_type.toUpperCase()} • v{d.version}
                      </span>
                    </div>
                  ))}
                  {inspectDetail.documents.length === 0 && (
                    <p className="text-xs text-slate-400">No documents saved by this user.</p>
                  )}
                </div>
              </div>

              <div className="space-y-2.5">
                <h3 className="text-xs font-extrabold uppercase text-slate-500">
                  Every Logged Action ({inspectDetail.activity.length})
                </h3>
                <div className="space-y-2 max-h-64 overflow-y-auto light-scroll">
                  {inspectDetail.activity.map((a) => (
                    <div
                      key={a.id}
                      className="rounded-xl border border-slate-200 dark:border-white/10 p-2.5 text-xs flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <span className="rounded bg-indigo-50 dark:bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-300 mr-2">
                          {a.action}
                        </span>
                        <span className="font-medium truncate">
                          {a.details || a.file_name || a.action}
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-400 shrink-0">
                        {new Date(a.created_at * 1000).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* System-Wide Activity Feed Table */}
      {data && data.recent_activity.length > 0 && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161822] p-6 shadow-sm space-y-4">
          <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-fuchsia-500" />
            Live Platform Activity Stream (Every User &amp; Action)
          </h2>
          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/10 text-[11px] uppercase text-slate-400">
                  <th className="py-2 pr-4">User Email</th>
                  <th className="py-2 pr-4">Action</th>
                  <th className="py-2 pr-4">Details / File</th>
                  <th className="py-2 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/10">
                {data.recent_activity.map((act) => (
                  <tr key={act.id}>
                    <td className="py-2 pr-4 font-mono text-[11px]">
                      {act.user_email || act.user_id}
                    </td>
                    <td className="py-2 pr-4">
                      <span className="rounded bg-indigo-50 dark:bg-indigo-500/15 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                        {act.action}
                      </span>
                    </td>
                    <td className="py-2 pr-4 text-slate-700 dark:text-slate-300">
                      {act.details || act.file_name}
                    </td>
                    <td className="py-2 text-right text-[11px] text-slate-400 whitespace-nowrap">
                      {new Date(act.created_at * 1000).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Manual User Entry Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleAddUser}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#161822] border border-slate-200 dark:border-white/15 p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold flex items-center gap-2">
                <Plus className="w-4 h-4 text-indigo-600" />
                Add Registered User Manually
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="John Doe"
                  className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0f1118] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Email / Gmail Address</label>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="user@gmail.com"
                  className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0f1118] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">
                  Password (optional — auto-generated if left blank)
                </label>
                <input
                  type="text"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0f1118] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Account Role</label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as "user" | "owner")}
                  className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0f1118] px-3 py-2"
                >
                  <option value="user">Standard User</option>
                  <option value="owner">Co-Owner (Can also view Admin Console)</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-500 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyAction}
                className="rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
              >
                Save to SQL Registry
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default function AdminDashboardPage() {
  return (
    <AuthGuard>
      <AdminRegistryContent />
    </AuthGuard>
  );
}
