"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { clearUserCache } from "@/hooks/useCurrentUser";
import {
  Lock,
  Mail,
  Eye,
  EyeOff,
  ArrowRight,
  AlertCircle,
  Receipt,
  ShieldCheck,
  Zap,
  FileCheck2,
  Boxes,
  RefreshCw,
  KeyRound,
} from "lucide-react";

/**
 * Decorative receipt + barcode illustration used on the brand showcase panel.
 * Purely presentational — reinforces the billing/ledger identity instead of a
 * generic dashboard/shield motif.
 */
function ReceiptIllustration() {
  return (
    <svg viewBox="0 0 220 280" className="w-44 h-56 xl:w-52 xl:h-64 drop-shadow-2xl">
      <defs>
        <linearGradient id="paperGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FBF8F1" />
          <stop offset="100%" stopColor="#EFE9DA" />
        </linearGradient>
      </defs>
      {/* Receipt body with torn bottom edge */}
      <path
        d="M14 6 H206 V232 L196 242 L186 232 L176 242 L166 232 L156 242 L146 232 L136 242 L126 232 L116 242 L106 232 L96 242 L86 232 L76 242 L66 232 L56 242 L46 232 L36 242 L26 232 L14 242 Z"
        fill="url(#paperGrad)"
        stroke="#D9CDB0"
        strokeWidth="1.5"
      />
      {/* Store mark */}
      <circle cx="110" cy="34" r="12" fill="#0B0F0D" />
      <path d="M104 34 l4 5 l9 -11" stroke="#D9A93B" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      {/* Text lines */}
      <rect x="40" y="60" width="140" height="5" rx="2.5" fill="#0B0F0D" opacity="0.55" />
      <rect x="55" y="72" width="110" height="4" rx="2" fill="#0B0F0D" opacity="0.28" />
      <rect x="34" y="94" width="80" height="4.5" rx="2" fill="#0B0F0D" opacity="0.4" />
      <rect x="150" y="94" width="36" height="4.5" rx="2" fill="#0B0F0D" opacity="0.4" />
      <rect x="34" y="108" width="70" height="4.5" rx="2" fill="#0B0F0D" opacity="0.4" />
      <rect x="150" y="108" width="36" height="4.5" rx="2" fill="#0B0F0D" opacity="0.4" />
      <rect x="34" y="122" width="90" height="4.5" rx="2" fill="#0B0F0D" opacity="0.4" />
      <rect x="150" y="122" width="36" height="4.5" rx="2" fill="#0B0F0D" opacity="0.4" />
      <rect x="34" y="140" width="152" height="1.5" fill="#0B0F0D" opacity="0.2" strokeDasharray="4 3" />
      {/* Total row */}
      <rect x="34" y="152" width="60" height="6" rx="3" fill="#0B0F0D" opacity="0.6" />
      <rect x="130" y="152" width="56" height="6" rx="3" fill="#D9A93B" />
      {/* Barcode */}
      {[0, 4, 7, 9, 13, 16, 18, 22, 25, 29, 32, 36, 39, 43, 46, 50, 53, 57].map((x, i) => (
        <rect key={i} x={34 + x} y={186} width={i % 3 === 0 ? 3 : 2} height={30} fill="#0B0F0D" opacity="0.75" />
      ))}
    </svg>
  );
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl") || "/";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [storeName, setStoreName] = useState("BillMaster");

  useEffect(() => {
    const fetchStoreInfo = async () => {
      try {
        const res = await fetch("/api/store");
        if (res.ok) {
          const data = await res.json();
          if (data?.name) setStoreName(data.name);
        }
      } catch (err) {
        console.error("Failed to fetch store info:", err);
      }
    };
    fetchStoreInfo();
  }, []);

  const [twoFactorPending, setTwoFactorPending] = useState(false);
  const [tempToken, setTempToken] = useState<string | null>(null);
  const [twoFactorCode, setTwoFactorCode] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (twoFactorPending) {
      if (!twoFactorCode.trim()) {
        setErrorMessage("Please enter your 6-digit 2FA code or Backup Code.");
        return;
      }

      setLoading(true);
      try {
        const res = await fetch("/api/auth/2fa/challenge", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tempToken, code: twoFactorCode.trim() }),
        });

        const data = await res.json();
        if (!res.ok) {
          setErrorMessage(data.error || "2FA verification failed.");
          setLoading(false);
          return;
        }

        clearUserCache();
        router.push(callbackUrl);
        router.refresh();
      } catch (err) {
        setErrorMessage("Connection error during 2FA verification.");
        setLoading(false);
      }
      return;
    }

    if (!email.trim() || !password) {
      setErrorMessage("Please enter both email and password.");
      return;
    }

    setLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password, rememberMe }),
      });

      let data: any = {};
      try {
        data = await res.json();
      } catch (jsonErr) {
        console.error("Failed to parse login response JSON:", jsonErr);
      }

      if (!res.ok) {
        setErrorMessage(data.error || `Authentication failed (Server HTTP ${res.status}). Please check your credentials.`);
        setLoading(false);
        return;
      }

      if (data.require2FA) {
        setTwoFactorPending(true);
        setTempToken(data.tempToken);
        setLoading(false);
        return;
      }

      clearUserCache();
      router.push(callbackUrl);
      router.refresh();
    } catch (err: any) {
      console.error("Login submission network/client error:", err);
      setErrorMessage("Authentication server is unavailable. Please check your network connection.");
      setLoading(false);
    }
  };

  const FEATURES = [
    { icon: Zap, label: "Scan-to-bill in seconds", sub: "Keyboard-first POS built for a busy counter" },
    { icon: FileCheck2, label: "GST-ready invoicing", sub: "Tax slabs, CGST/SGST, and compliant reports" },
    { icon: Boxes, label: "Live stock & Khata ledger", sub: "Real-time inventory with customer credit tracking" },
  ];

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row bg-[#FAF7F0] font-sans">
      {/* ============ LEFT: BRAND SHOWCASE PANEL ============ */}
      <div className="hidden lg:flex lg:w-[52%] xl:w-[50%] relative flex-col justify-between p-12 xl:p-16 overflow-hidden bg-gradient-to-br from-[#0B0F0D] via-[#121815] to-[#0B0F0D] border-r border-dashed border-[#2C3630]">
        {/* Ambient glows */}
        <div className="absolute -top-24 -left-24 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 right-0 w-80 h-80 bg-[#D9A93B]/10 rounded-full blur-3xl pointer-events-none" />

        {/* Brand mark */}
        <div className="relative z-10 flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#D9A93B] flex items-center justify-center shadow-lg shadow-[#D9A93B]/20">
            <Receipt className="w-5.5 h-5.5 text-[#0B0F0D]" size={22} />
          </div>
          <div>
            <h1 className="text-white font-black text-lg tracking-tight leading-none">{storeName}</h1>
            <p className="text-[10px] text-[#D9A93B] font-bold uppercase tracking-[0.15em] mt-1">Retail Billing &amp; Inventory</p>
          </div>
        </div>

        {/* Illustration + headline */}
        <div className="relative z-10 flex items-center gap-8 xl:gap-10">
          <ReceiptIllustration />
          <div className="max-w-[220px]">
            <h2 className="text-white text-2xl xl:text-[28px] font-black leading-tight tracking-tight">
              Billing that keeps up with your counter.
            </h2>
            <p className="text-slate-400 text-xs font-medium mt-3 leading-relaxed">
              One ledger for every sale, every stock movement, and every customer — built for shops that can't afford downtime.
            </p>
          </div>
        </div>

        {/* Feature checklist */}
        <div className="relative z-10 space-y-4 pt-6 border-t border-dashed border-[#2C3630]">
          {FEATURES.map((f) => {
            const Icon = f.icon;
            return (
              <div key={f.label} className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-[#D9A93B] shrink-0">
                  <Icon size={15} />
                </div>
                <div>
                  <p className="text-slate-100 text-xs font-bold">{f.label}</p>
                  <p className="text-slate-500 text-[11px] mt-0.5">{f.sub}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ============ RIGHT: FORM PANEL ============ */}
      <div className="flex-1 flex items-center justify-center p-5 sm:p-10">
        <div className="w-full max-w-sm">
          {/* Mobile-only compact brand header */}
          <div className="flex lg:hidden items-center gap-3 mb-8 justify-center">
            <div className="w-10 h-10 rounded-xl bg-[#0B0F0D] flex items-center justify-center">
              <Receipt className="text-[#D9A93B]" size={18} />
            </div>
            <h1 className="text-[#171E1A] font-black text-lg tracking-tight">{storeName}</h1>
          </div>

          {twoFactorPending ? (
            <div className="space-y-5">
              <div className="pb-4">
                <div className="w-10 h-10 rounded-xl bg-[#0B0F0D] text-[#D9A93B] flex items-center justify-center mb-3">
                  <ShieldCheck size={20} />
                </div>
                <h2 className="text-xl font-black text-[#171E1A] tracking-tight">Two-factor verification</h2>
                <p className="text-xs text-slate-500 mt-1 font-medium">
                  Enter the 6-digit code from your authenticator app, or an 8-character backup code.
                </p>
              </div>

              {errorMessage && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-3 text-rose-700">
                  <AlertCircle size={18} className="flex-shrink-0 mt-0.5" />
                  <p className="text-xs font-semibold leading-relaxed">{errorMessage}</p>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-2">
                    Security code
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={twoFactorCode}
                    onChange={(e) => setTwoFactorCode(e.target.value)}
                    placeholder="e.g. 123456 or ABCD-EFGH"
                    className="w-full text-center tracking-widest font-mono text-lg py-3 bg-white border border-slate-200 rounded-xl font-bold text-[#171E1A] placeholder-slate-400 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3.5 px-4 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white font-bold text-sm rounded-xl shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  {loading ? (
                    <>
                      <RefreshCw size={18} className="animate-spin" />
                      <span>Verifying…</span>
                    </>
                  ) : (
                    <>
                      <span>Verify &amp; continue</span>
                      <ArrowRight size={18} />
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => { setTwoFactorPending(false); setErrorMessage(null); }}
                  className="w-full text-center text-xs font-semibold text-slate-500 hover:text-slate-700 transition-colors pt-1 cursor-pointer"
                >
                  ← Back to sign in
                </button>
              </form>
            </div>
          ) : (
            <>
              <div className="mb-7">
                <h2 className="text-2xl font-black text-[#171E1A] tracking-tight flex items-center gap-2">
                  <KeyRound className="w-5 h-5 text-[#D9A93B]" /> Sign in
                </h2>
                <p className="text-xs text-slate-500 mt-1.5 font-medium">Use your staff email and password to access the counter.</p>
              </div>

              {errorMessage && (
                <div className="mb-5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-3 text-rose-700 animate-in fade-in slide-in-from-top-2 duration-200">
                  <AlertCircle size={18} className="flex-shrink-0 mt-0.5" />
                  <p className="text-xs font-semibold leading-relaxed">{errorMessage}</p>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-5">
                {/* Email */}
                <div>
                  <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-2">
                    Email address
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <Mail size={17} />
                    </div>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@yourstore.com"
                      className="w-full pl-10 pr-4 py-3 bg-white border border-slate-200 rounded-xl text-sm font-medium text-[#171E1A] placeholder-slate-400 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all"
                    />
                  </div>
                </div>

                {/* Password */}
                <div>
                  <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-2">
                    Password
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <Lock size={17} />
                    </div>
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-10 pr-11 py-3 bg-white border border-slate-200 rounded-xl text-sm font-medium text-[#171E1A] placeholder-slate-400 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                      tabIndex={-1}
                    >
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                </div>

                {/* Remember + single Forgot Password entry point */}
                <div className="flex items-center justify-between pt-1">
                  <label className="flex items-center gap-2 cursor-pointer group">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-emerald-500 focus:ring-emerald-500/20 focus:ring-offset-0 cursor-pointer"
                    />
                    <span className="text-xs font-semibold text-slate-500 group-hover:text-slate-700 transition-colors">
                      Remember me (30 days)
                    </span>
                  </label>

                  <Link
                    href="/forgot-password"
                    className="text-xs font-bold text-emerald-700 hover:text-emerald-800 hover:underline transition-colors"
                  >
                    Forgot password?
                  </Link>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3.5 px-4 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white font-bold text-sm rounded-xl shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2 transition-all active:scale-[0.99] disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer"
                >
                  {loading ? (
                    <>
                      <RefreshCw size={18} className="animate-spin" />
                      <span>Signing in…</span>
                    </>
                  ) : (
                    <>
                      <span>Sign in</span>
                      <ArrowRight size={18} />
                    </>
                  )}
                </button>
              </form>

              <p className="text-[10.5px] text-slate-400 font-medium text-center mt-6 leading-relaxed">
                Password self-reset is limited to Administrator accounts. Staff should ask their store admin for a reset.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FAF7F0] flex items-center justify-center text-slate-500 text-sm font-semibold">
          Loading sign in…
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
