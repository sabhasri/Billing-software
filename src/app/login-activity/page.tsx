"use client";

import React, { useState, useEffect, useMemo } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import { PermissionGuard } from "@/components/PermissionGuard";
import {
  Trash2,
  LogOut,
  Laptop,
  Smartphone,
  RefreshCw,
  Shield,
  ShieldCheck,
  Download
} from "lucide-react";

interface LoginActivityItem {
  id: string;
  userId: string | null;
  userName: string;
  userEmail: string;
  role: string;
  status: "Success" | "Failed";
  reason: string;
  ipAddress: string;
  device: string;
  browser: string;
  os: string;
  location: string;
  loginTime: string;
  logoutTime: string | null;
  sessionDuration: string;
  sessionId: string | null;
}

interface ActiveSessionItem {
  id: string;
  device: string;
  browser: string;
  ipAddress: string;
  rememberMe: boolean;
  loginTime: string;
  lastActivity: string;
  expiresAt: string;
  isCurrentSession: boolean;
}

export default function LoginActivityPage() {
  return (
    <PermissionGuard permission="settings.manage">
      <LoginActivityContent />
    </PermissionGuard>
  );
}

function LoginActivityContent() {
  const [activeSubTab, setActiveSubTab] = useState<"history" | "active-sessions">("history");
  
  // Login Activity History State
  const [activities, setActivities] = useState<LoginActivityItem[]>([]);
  const [stats, setStats] = useState({ totalCount: 0, successCount: 0, failedCount: 0, activeNowCount: 0 });
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  // Active Sessions State
  const [activeSessions, setActiveSessions] = useState<ActiveSessionItem[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);

  const fetchLoginActivity = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set("search", searchQuery.trim());
      if (statusFilter !== "All") params.set("status", statusFilter);
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);

      const res = await fetch(`/api/auth/login-activity?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setActivities(data.activities);
        setStats(data.stats);
      }
    } catch (err) {
      console.error("Failed to fetch login activity:", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchActiveSessions = async () => {
    setSessionsLoading(true);
    try {
      const res = await fetch("/api/auth/sessions");
      if (res.ok) {
        const data = await res.json();
        setActiveSessions(data);
      }
    } catch (err) {
      console.error("Failed to fetch active sessions:", err);
    } finally {
      setSessionsLoading(false);
    }
  };

  useEffect(() => {
    fetchLoginActivity();
  }, [statusFilter, startDate, endDate]);

  useEffect(() => {
    if (activeSubTab === "active-sessions") {
      fetchActiveSessions();
    }
  }, [activeSubTab]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchLoginActivity();
  };

  const handleExportCSV = () => {
    const params = new URLSearchParams();
    if (searchQuery.trim()) params.set("search", searchQuery.trim());
    if (statusFilter !== "All") params.set("status", statusFilter);
    if (startDate) params.set("startDate", startDate);
    if (endDate) params.set("endDate", endDate);
    params.set("export", "csv");

    window.open(`/api/auth/login-activity?${params.toString()}`, "_blank");
  };

  const handleRevokeSession = async (sessionId: string) => {
    if (confirm("Are you sure you want to terminate this active session? The user will be logged out.")) {
      try {
        const res = await fetch(`/api/auth/sessions/${sessionId}`, { method: "DELETE" });
        if (res.ok) {
          fetchActiveSessions();
          fetchLoginActivity();
        } else {
          alert("Failed to terminate session.");
        }
      } catch (err) {
        alert("Error terminating session.");
      }
    }
  };

  const handleLogoutAllDevices = async () => {
    if (confirm("Are you sure you want to logout from ALL active devices? You will be redirected to login.")) {
      try {
        const res = await fetch("/api/auth/logout-all", { method: "POST" });
        if (res.ok) {
          window.location.href = "/login";
        }
      } catch (err) {
        alert("Failed to logout all devices.");
      }
    }
  };

  // Group the (already filtered) activity log into day buckets for the timeline view
  const groupedActivities = useMemo(() => {
    const todayKey = new Date().toDateString();
    const yesterdayKey = new Date(Date.now() - 86400000).toDateString();
    const groups: { label: string; items: LoginActivityItem[] }[] = [];
    const indexByKey = new Map<string, number>();

    activities.forEach((a) => {
      const d = new Date(a.loginTime);
      const key = d.toDateString();
      let label: string;
      if (key === todayKey) label = "Today";
      else if (key === yesterdayKey) label = "Yesterday";
      else label = d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

      if (!indexByKey.has(key)) {
        indexByKey.set(key, groups.length);
        groups.push({ label, items: [] });
      }
      groups[indexByKey.get(key)!].items.push(a);
    });

    return groups;
  }, [activities]);

  return (
    <SidebarLayout>
      <div className="bm-page">
        <PageHeader title={<>Login Activity &amp; Security Logs</>} subtitle="Enterprise security audit, real-time active device sessions, and login attempt logs.">
          <button
              onClick={() => { fetchLoginActivity(); if (activeSubTab === "active-sessions") fetchActiveSessions(); }}
              className="h-8 px-3 rounded-lg border border-slate-200 text-[11.5px] font-bold text-slate-600 hover:bg-slate-50 flex items-center gap-1.5 bg-white"
            >
              <RefreshCw size={12} className={loading || sessionsLoading ? "animate-spin text-violet-600" : "text-slate-400"} />
              Refresh
            </button><button
              onClick={handleExportCSV}
              className="h-8 px-3.5 rounded-lg text-white text-[11.5px] font-bold flex items-center gap-1.5 transition-all bg-violet-600 hover:bg-violet-700 active:scale-95"
            >
              <Download size={12} /> Export CSV
            </button>
        </PageHeader>
        <div className="bm-page-body">
        

        {/* Aggregate Stat Bar */}
        <div className="bm-stats">
          <span className="text-emerald-700"><b className="text-[13px]">{stats.activeNowCount}</b> active sessions</span>
          <span className="w-px h-4 bg-slate-200" />
          <span><b className="text-[13px] text-slate-900">{stats.successCount}</b> successful logins</span>
          <span className="w-px h-4 bg-slate-200" />
          <span className="text-rose-600"><b className="text-[13px]">{stats.failedCount}</b> failed attempts</span>
          <span className="w-px h-4 bg-slate-200" />
          <span><b className="text-[13px] text-slate-900">{stats.totalCount}</b> total tracked</span>
        </div>

        {/* Switch Section Tab */}
        <div className="flex gap-1.5 flex-wrap">
          <button
            onClick={() => setActiveSubTab("history")}
            className={`px-3.5 py-1.5 rounded-lg text-[11.5px] font-bold transition-all ${
              activeSubTab === "history"
                ? "bg-violet-600 text-white"
                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            Login History &amp; Security Logs
          </button>

          <button
            onClick={() => setActiveSubTab("active-sessions")}
            className={`px-3.5 py-1.5 rounded-lg text-[11.5px] font-bold transition-all ${
              activeSubTab === "active-sessions"
                ? "bg-violet-600 text-white"
                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            Active Sessions ({activeSessions.length})
          </button>
        </div>

        {/* TAB 1: LOGIN HISTORY & SECURITY LOGS — timeline */}
        {activeSubTab === "history" && (
          <div className="space-y-5">

            {/* Filter Bar */}
            <form onSubmit={handleSearchSubmit} className="flex items-end gap-2.5 flex-wrap">
              <div className="flex-1 min-w-[220px]">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search user, email, IP, browser, location..."
                  className="w-full h-9 bg-white border border-slate-200 rounded-lg px-3 text-[12px] font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
                />
              </div>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-9 bg-white border border-slate-200 rounded-lg px-2.5 text-[12px] font-medium text-slate-600 focus:outline-none focus:ring-2 focus:ring-violet-500"
              >
                <option value="All">All Statuses</option>
                <option value="Success">Success Logins Only</option>
                <option value="Failed">Failed Attempts Only</option>
              </select>

              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="h-9 bg-white border border-slate-200 rounded-lg px-2.5 text-[12px] font-medium text-slate-600 focus:outline-none focus:ring-2 focus:ring-violet-500"
              />

              <button
                type="submit"
                className="h-9 px-4 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[12px] font-bold transition-colors"
              >
                Apply Filters
              </button>
            </form>

            {/* Activity Timeline */}
            {groupedActivities.length === 0 && !loading ? (
              <div className="py-16 text-center text-slate-400">
                <Shield className="mx-auto mb-2 text-slate-300" size={28} />
                <p className="text-[12px] font-semibold">No login activity records found matching criteria.</p>
              </div>
            ) : (
              groupedActivities.map((group) => (
                <div key={group.label}>
                  <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-3 mt-2">{group.label}</div>
                  <div className="relative pl-5 space-y-1">
                    <div className="absolute left-1 top-1 bottom-1 w-px bg-slate-200" />
                    {group.items.map((a) => (
                      <div key={a.id} className="relative py-3">
                        <span className={`absolute -left-5 top-[19px] w-1.5 h-1.5 rounded-full ${
                          a.status === "Success" ? "bg-violet-600" : "bg-rose-600"
                        }`} />
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="font-bold text-slate-900 text-[13px]">{a.userName}</span>
                          <span className="font-mono text-[11px] text-slate-400 whitespace-nowrap">
                            {new Date(a.loginTime).toLocaleString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true })}
                          </span>
                        </div>
                        <p className="text-[11.5px] text-slate-500 mt-0.5">
                          {a.device} · {a.browser} · <b className="text-slate-700 font-semibold">{a.location}</b> ({a.ipAddress})
                        </p>
                        <span className={`text-[10.5px] font-semibold mt-1 inline-block ${
                          a.status === "Success" ? "text-emerald-600" : "text-rose-600"
                        }`}>
                          {a.status === "Success"
                            ? (a.sessionDuration === "Active Now" ? "● Active Now" : `Signed in · session ${a.sessionDuration}`)
                            : `Failed attempt (${a.reason})`}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}

          </div>
        )}

        {/* TAB 2: ACTIVE SESSIONS */}
        {activeSubTab === "active-sessions" && (
          <div className="space-y-4">
            <div className="flex justify-between items-center bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
              <div>
                <h3 className="font-extrabold text-sm text-slate-900">Active Device Sessions</h3>
                <p className="text-xs text-slate-500">
                  Manage all currently active logged-in sessions across your devices.
                </p>
              </div>

              <button
                onClick={handleLogoutAllDevices}
                className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold rounded-xl shadow-sm transition-colors flex items-center gap-1.5"
              >
                <LogOut size={14} />
                <span>Logout All Devices</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {activeSessions.map((s) => (
                <div
                  key={s.id}
                  className={`p-4 rounded-2xl border bg-white shadow-xs space-y-3 transition-all ${
                    s.isCurrentSession ? "border-emerald-300 ring-1 ring-emerald-200" : "border-slate-200"
                  }`}
                >
                  <div className="flex justify-between items-start">
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold ${
                        s.isCurrentSession ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"
                      }`}>
                        {s.device.toLowerCase().includes("iphone") || s.device.toLowerCase().includes("android") ? (
                          <Smartphone size={20} />
                        ) : (
                          <Laptop size={20} />
                        )}
                      </div>
                      <div>
                        <h4 className="font-extrabold text-slate-900 text-xs flex items-center gap-2">
                          <span>{s.device}</span>
                          {s.isCurrentSession && (
                            <span className="bg-emerald-100 text-emerald-800 text-[9px] font-black px-2 py-0.5 rounded-full">
                              This Device
                            </span>
                          )}
                        </h4>
                        <p className="text-[11px] text-slate-500 font-semibold">{s.browser}</p>
                      </div>
                    </div>

                    {!s.isCurrentSession && (
                      <button
                        onClick={() => handleRevokeSession(s.id)}
                        className="text-rose-500 hover:text-rose-700 text-xs font-bold flex items-center gap-1 bg-rose-50 hover:bg-rose-100 border border-rose-100 px-2.5 py-1 rounded-lg transition-colors"
                      >
                        <Trash2 size={12} />
                        <span>Revoke</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-[11px]">
                    <div>
                      <span className="text-slate-400 font-semibold block text-[9px] uppercase">IP Address</span>
                      <span className="font-mono font-bold text-slate-800">{s.ipAddress}</span>
                    </div>

                    <div>
                      <span className="text-slate-400 font-semibold block text-[9px] uppercase">Logged In</span>
                      <span className="font-semibold text-slate-700">
                        {new Date(s.loginTime).toLocaleDateString("en-IN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        </div>
      </div>
    </SidebarLayout>
  );
}
