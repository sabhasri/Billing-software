"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  Lock,
  Eye,
  EyeOff,
  CheckCircle,
  XCircle,
  ArrowRight,
  ShieldCheck,
  RefreshCw,
  AlertTriangle,
  ArrowLeft,
  Receipt,
} from "lucide-react";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const token = searchParams.get("token") || "";
  const email = searchParams.get("email") || "";

  const [verifying, setVerifying] = useState(true);
  const [tokenValid, setTokenValid] = useState(false);
  const [tokenError, setTokenError] = useState("");

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  // Validate Token on Page Load
  useEffect(() => {
    if (!token || !email) {
      setVerifying(false);
      setTokenValid(false);
      setTokenError("Missing reset token or email parameter.");
      return;
    }

    const checkToken = async () => {
      try {
        const res = await fetch(`/api/auth/reset-password?token=${encodeURIComponent(token)}&email=${encodeURIComponent(email)}`);
        const data = await res.json();
        if (res.ok && data.valid) {
          setTokenValid(true);
        } else {
          setTokenValid(false);
          setTokenError(data.message || "Invalid or expired password reset link.");
        }
      } catch (err) {
        setTokenValid(false);
        setTokenError("Failed to validate reset link.");
      } finally {
        setVerifying(false);
      }
    };

    checkToken();
  }, [token, email]);

  // Live Policy Checklist Requirements
  const policyRules = [
    { label: "At least 8 characters long", met: password.length >= 8 },
    { label: "At least 1 uppercase letter (A-Z)", met: /[A-Z]/.test(password) },
    { label: "At least 1 lowercase letter (a-z)", met: /[a-z]/.test(password) },
    { label: "At least 1 number (0-9)", met: /[0-9]/.test(password) },
    { label: "At least 1 special symbol (!@#$%^&*)", met: /[^A-Za-z0-9]/.test(password) },
    { label: "Passwords match", met: password.length > 0 && password === confirmPassword },
  ];

  const allRulesMet = policyRules.every((r) => r.met);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allRulesMet) {
      setErrorMessage("Please ensure all password policy requirements are met.");
      return;
    }

    setSubmitting(true);
    setErrorMessage("");

    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          email,
          password,
          confirmPassword,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to reset password.");
      }

      setSuccessMessage(data.message || "Password reset successfully! All active sessions invalidated.");

      setTimeout(() => {
        router.push("/login?reset=success");
      }, 2500);
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to reset password.");
    } finally {
      setSubmitting(false);
    }
  };

  if (verifying) {
    return (
      <div className="text-center py-12 text-slate-500 font-semibold text-sm flex items-center justify-center gap-2">
        <RefreshCw size={18} className="animate-spin text-emerald-500" />
        <span>Validating security token…</span>
      </div>
    );
  }

  if (!tokenValid) {
    return (
      <div className="text-center space-y-4 animate-in fade-in duration-300">
        <div className="w-14 h-14 rounded-full bg-rose-50 border border-rose-200 flex items-center justify-center mx-auto text-rose-600">
          <AlertTriangle size={28} />
        </div>
        <div>
          <h3 className="text-lg font-bold text-[#171E1A] mb-1">Invalid or expired link</h3>
          <p className="text-xs text-slate-500 leading-relaxed max-w-xs mx-auto">
            {tokenError || "This password reset token has expired or is invalid."}
          </p>
        </div>
        <Link
          href="/forgot-password"
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0B0F0D] hover:bg-[#171E1A] text-white font-bold text-xs rounded-xl transition-all"
        >
          Request new reset link
        </Link>
      </div>
    );
  }

  if (successMessage) {
    return (
      <div className="text-center space-y-4 animate-in fade-in duration-300">
        <div className="w-14 h-14 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center mx-auto text-emerald-600">
          <CheckCircle size={30} />
        </div>
        <div>
          <h3 className="text-lg font-extrabold text-[#171E1A] mb-2">Password changed</h3>
          <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 p-3.5 rounded-xl leading-relaxed">
            {successMessage}
          </p>
        </div>
        <p className="text-[11px] text-slate-500">Redirecting to sign in…</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {errorMessage && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs p-3 rounded-xl flex items-center gap-2">
          <AlertTriangle size={16} className="shrink-0 text-rose-600" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* New Password */}
      <div>
        <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-2">
          New password
        </label>
        <div className="relative">
          <input
            type={showPassword ? "text" : "password"}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter new password"
            className="w-full bg-white border border-slate-200 focus:border-emerald-500 rounded-xl px-4 py-3.5 pl-11 pr-11 text-sm text-[#171E1A] placeholder-slate-400 outline-none transition-all"
          />
          <Lock size={18} className="absolute left-3.5 top-3.5 text-slate-400" />
          <button
            type="button"
            onClick={() => setShowPassword(!showPassword)}
            className="absolute right-3.5 top-3.5 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
          >
            {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
      </div>

      {/* Confirm New Password */}
      <div>
        <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-2">
          Confirm new password
        </label>
        <div className="relative">
          <input
            type={showConfirmPassword ? "text" : "password"}
            required
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Confirm new password"
            className="w-full bg-white border border-slate-200 focus:border-emerald-500 rounded-xl px-4 py-3.5 pl-11 pr-11 text-sm text-[#171E1A] placeholder-slate-400 outline-none transition-all"
          />
          <Lock size={18} className="absolute left-3.5 top-3.5 text-slate-400" />
          <button
            type="button"
            onClick={() => setShowConfirmPassword(!showConfirmPassword)}
            className="absolute right-3.5 top-3.5 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
          >
            {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
      </div>

      {/* Interactive Policy Checklist */}
      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
        <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1 flex items-center gap-1.5">
          <ShieldCheck size={13} className="text-emerald-600" /> Password security policy
        </p>
        <div className="grid grid-cols-1 gap-1.5 text-xs font-medium">
          {policyRules.map((rule, idx) => (
            <div key={idx} className="flex items-center gap-2">
              {rule.met ? (
                <CheckCircle size={14} className="text-emerald-600 shrink-0" />
              ) : (
                <XCircle size={14} className="text-slate-300 shrink-0" />
              )}
              <span className={rule.met ? "text-emerald-700 font-bold" : "text-slate-400"}>
                {rule.label}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Submit Button */}
      <button
        type="submit"
        disabled={submitting || !allRulesMet}
        className="w-full py-3.5 px-4 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white font-bold text-sm rounded-xl shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {submitting ? (
          <>
            <RefreshCw size={18} className="animate-spin" />
            <span>Resetting password…</span>
          </>
        ) : (
          <>
            <span>Reset password &amp; end all sessions</span>
            <ArrowRight size={18} />
          </>
        )}
      </button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="min-h-screen bg-[#FAF7F0] flex flex-col justify-center items-center p-4 relative overflow-hidden font-sans">
      {/* Ambient accents */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-emerald-500/5 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-10 right-10 w-80 h-80 bg-[#D9A93B]/10 rounded-full blur-2xl pointer-events-none" />

      <div className="w-full max-w-md bg-white border border-slate-200 rounded-3xl p-8 shadow-xl shadow-slate-900/5 relative z-10">
        <div className="text-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-[#0B0F0D] mx-auto mb-4 flex items-center justify-center">
            <ShieldCheck size={28} className="text-[#D9A93B]" />
          </div>
          <h1 className="text-2xl font-black text-[#171E1A] tracking-tight">Set a new password</h1>
          <p className="text-xs text-slate-500 font-medium mt-1">
            Choose a strong password that meets BillMaster's security policy.
          </p>
        </div>

        <Suspense
          fallback={
            <div className="text-center py-8 text-slate-500 font-semibold text-xs">
              Loading reset portal…
            </div>
          }
        >
          <ResetPasswordForm />
        </Suspense>

        <div className="mt-8 pt-6 border-t border-slate-100 text-center">
          <Link
            href="/login"
            className="inline-flex items-center gap-2 text-xs font-bold text-slate-500 hover:text-[#171E1A] transition-colors"
          >
            <ArrowLeft size={14} /> Back to sign in
          </Link>
        </div>
      </div>

      <p className="text-center text-[11px] font-semibold text-slate-400 mt-6 flex items-center gap-1.5">
        <Receipt size={12} /> BillMaster &copy; 2026. Secure password reset engine.
      </p>
    </div>
  );
}
