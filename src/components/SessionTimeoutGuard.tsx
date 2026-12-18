"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { ShieldAlert, Clock, LogOut, RefreshCw } from "lucide-react";

interface SessionTimeoutGuardProps {
  children: React.ReactNode;
}

export function SessionTimeoutGuard({ children }: SessionTimeoutGuardProps) {
  const { user } = useCurrentUser();
  const [showWarningModal, setShowWarningModal] = useState(false);
  const [secondsRemaining, setSecondsRemaining] = useState(60);

  const timeoutMinutes = user?.sessionTimeoutMins || 30;
  const timeoutMs = timeoutMinutes * 60 * 1000;
  const warningLeadMs = 60 * 1000; // 60 seconds warning lead

  const lastActivityRef = useRef<number>(Date.now());
  const warningTimerRef = useRef<NodeJS.Timeout | null>(null);
  const countdownTimerRef = useRef<NodeJS.Timeout | null>(null);
  const touchThrottleRef = useRef<number>(0);

  const handleLogout = useCallback(async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch (e) {
      console.error("Session timeout logout failed:", e);
    } finally {
      window.location.href = "/login?timeout=true";
    }
  }, []);

  const touchSessionOnServer = useCallback(async () => {
    try {
      await fetch("/api/auth/touch", { method: "POST" });
    } catch (e) {
      // Ignore background touch errors
    }
  }, []);

  const resetActivityTimer = useCallback(() => {
    if (showWarningModal) return; // Don't reset automatically while warning modal is open

    const now = Date.now();
    lastActivityRef.current = now;

    // Throttle server touch calls to at most once per 60 seconds
    if (now - touchThrottleRef.current > 60000) {
      touchThrottleRef.current = now;
      touchSessionOnServer();
    }

    if (warningTimerRef.current) clearTimeout(warningTimerRef.current);
    if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);

    const timeUntilWarning = Math.max(1000, timeoutMs - warningLeadMs);

    warningTimerRef.current = setTimeout(() => {
      setShowWarningModal(true);
      setSecondsRemaining(60);

      const countdownStart = Date.now();
      countdownTimerRef.current = setInterval(() => {
        const elapsedSecs = Math.floor((Date.now() - countdownStart) / 1000);
        const remaining = Math.max(0, 60 - elapsedSecs);
        setSecondsRemaining(remaining);

        if (remaining <= 0) {
          if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
          handleLogout();
        }
      }, 1000);
    }, timeUntilWarning);
  }, [showWarningModal, timeoutMs, warningLeadMs, touchSessionOnServer, handleLogout]);

  const handleContinueSession = () => {
    setShowWarningModal(false);
    if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
    touchSessionOnServer();
    resetActivityTimer();
  };

  useEffect(() => {
    if (!user) return;

    const activityEvents = ["mousemove", "keydown", "touchstart", "scroll", "click"];
    
    const onUserActivity = () => {
      resetActivityTimer();
    };

    activityEvents.forEach((evt) => {
      window.addEventListener(evt, onUserActivity, { passive: true });
    });

    resetActivityTimer();

    return () => {
      activityEvents.forEach((evt) => {
        window.removeEventListener(evt, onUserActivity);
      });
      if (warningTimerRef.current) clearTimeout(warningTimerRef.current);
      if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
    };
  }, [user, resetActivityTimer]);

  return (
    <>
      {children}

      {/* Inactivity Warning Modal */}
      {showWarningModal && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center z-[9999] p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 border border-amber-200 animate-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3 text-amber-600 border-b border-slate-100 pb-3">
              <div className="w-10 h-10 rounded-full bg-amber-100 flex items-center justify-center shrink-0">
                <Clock size={22} className="text-amber-600 animate-pulse" />
              </div>
              <div>
                <h3 className="font-extrabold text-base text-slate-900">Session Expiring Soon</h3>
                <p className="text-xs text-slate-500">Inactivity detection warning</p>
              </div>
            </div>

            <div className="bg-amber-50/80 border border-amber-200 rounded-xl p-4 text-center space-y-2">
              <p className="text-xs font-medium text-amber-900">
                You have been inactive for {timeoutMinutes} minutes. Your session will automatically expire in:
              </p>
              <div className="text-3xl font-black text-amber-700 font-mono tracking-wider">
                00:{String(secondsRemaining).padStart(2, "0")}
              </div>
            </div>

            <p className="text-xs text-slate-500 text-center font-medium">
              Click <strong className="text-slate-800">Continue Session</strong> to stay logged in, or you will be automatically signed out.
            </p>

            <div className="flex gap-2 pt-1">
              <button
                onClick={handleLogout}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
              >
                <LogOut size={14} />
                <span>Logout Now</span>
              </button>
              <button
                onClick={handleContinueSession}
                className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-sm transition-colors"
              >
                <RefreshCw size={14} />
                <span>Continue Session</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
