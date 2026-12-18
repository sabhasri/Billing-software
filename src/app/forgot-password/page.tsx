"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Receipt,
  Mail,
  ArrowRight,
  ArrowLeft,
  CheckCircle,
  RefreshCw,
  KeyRound,
  Sparkles,
  Copy,
  ExternalLink,
  ShieldAlert,
} from "lucide-react";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [message, setMessage] = useState("");
  const [restricted, setRestricted] = useState(false);
  const [devResetLink, setDevResetLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;

    setLoading(true);
    setMessage("");
    setDevResetLink(null);
    setRestricted(false);

    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });

      const data = await res.json();
      setSubmitted(true);
      setRestricted(!!data.restricted);
      setMessage(data.message || "If an eligible account exists with this email, a password reset link has been sent.");
      if (data.resetLink) {
        setDevResetLink(data.resetLink);
      }
    } catch (err: any) {
      setSubmitted(true);
      setMessage("If an eligible account exists with this email, a password reset link has been sent.");
    } finally {
      setLoading(false);
    }
  };

  const copyResetLink = () => {
    if (devResetLink) {
      navigator.clipboard.writeText(devResetLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF7F0] flex flex-col justify-center items-center p-4 relative overflow-hidden font-sans">
      {/* Ambient accents */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-emerald-500/5 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-10 right-10 w-80 h-80 bg-[#D9A93B]/10 rounded-full blur-2xl pointer-events-none" />

      {/* Main Card */}
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-3xl p-8 shadow-xl shadow-slate-900/5 relative z-10">
        {/* Header Branding */}
        <div className="text-center mb-8">
          <div className="w-14 h-14 rounded-2xl bg-[#0B0F0D] mx-auto mb-4 flex items-center justify-center">
            <KeyRound size={26} className="text-[#D9A93B]" />
          </div>
          <h1 className="text-2xl font-black text-[#171E1A] tracking-tight">Reset your password</h1>
          <p className="text-xs text-slate-500 font-medium mt-1.5 leading-relaxed">
            Password self-reset is available for Administrator accounts only. Enter your registered
            admin email to receive a 15-minute secure reset link.
          </p>
        </div>

        {!submitted ? (
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-2">
                Registered admin email
              </label>
              <div className="relative">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="e.g. admin@yourstore.com"
                  className="w-full bg-white border border-slate-200 focus:border-emerald-500 rounded-xl px-4 py-3.5 pl-11 text-sm text-[#171E1A] placeholder-slate-400 outline-none transition-all"
                />
                <Mail size={18} className="absolute left-3.5 top-3.5 text-slate-400" />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 px-4 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white font-bold text-sm rounded-xl shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60"
            >
              {loading ? (
                <>
                  <RefreshCw size={18} className="animate-spin" />
                  <span>Sending…</span>
                </>
              ) : (
                <>
                  <span>Send reset instructions</span>
                  <ArrowRight size={18} />
                </>
              )}
            </button>

            <p className="text-[11px] text-slate-400 text-center font-medium leading-relaxed">
              Not an admin? Ask your store administrator to reset your password from Settings → Users.
            </p>
          </form>
        ) : (
          <div className="space-y-6 text-center animate-in fade-in duration-300">
            {restricted ? (
              <div className="w-12 h-12 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto text-amber-600">
                <ShieldAlert size={24} />
              </div>
            ) : (
              <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center mx-auto text-emerald-600">
                <CheckCircle size={24} />
              </div>
            )}

            <div>
              <h3 className="text-base font-bold text-[#171E1A] mb-2">
                {restricted ? "Restricted to Administrators" : "Request processed"}
              </h3>
              <p className={`text-xs leading-relaxed border p-4 rounded-xl ${
                restricted
                  ? "text-amber-800 bg-amber-50 border-amber-200"
                  : "text-slate-600 bg-slate-50 border-slate-200"
              }`}>
                {message}
              </p>
            </div>

            {/* Dev Helper Link Callout */}
            {devResetLink && (
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-left space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold uppercase text-emerald-700 tracking-wider flex items-center gap-1.5">
                    <Sparkles size={13} /> Dev reset link (15 min expiry)
                  </span>
                  <button
                    onClick={copyResetLink}
                    className="text-[10px] bg-emerald-100 hover:bg-emerald-200 text-emerald-800 px-2 py-1 rounded flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <Copy size={11} />
                    {copied ? "Copied!" : "Copy"}
                  </button>
                </div>
                <p className="text-[11px] font-mono text-emerald-900 break-all bg-white p-2.5 rounded-lg border border-emerald-200">
                  {devResetLink}
                </p>
                <a
                  href={devResetLink}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:text-emerald-800 underline pt-1"
                >
                  Proceed to reset password page <ExternalLink size={12} />
                </a>
              </div>
            )}

            <button
              onClick={() => {
                setSubmitted(false);
                setEmail("");
                setDevResetLink(null);
                setRestricted(false);
              }}
              className="text-xs text-slate-500 hover:text-slate-700 underline font-medium cursor-pointer"
            >
              Try another email address
            </button>
          </div>
        )}

        {/* Back to Login Link */}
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
