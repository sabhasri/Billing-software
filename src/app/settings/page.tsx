"use client";

import React, { useState, useEffect } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import { PermissionGuard } from "@/components/PermissionGuard";
import { store, AuditLog } from "@/lib/store";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useStore } from "@/hooks/useStore";
import {
  Settings,
  Save,
  Check,
  Building,
  Users,
  Shield,
  Key,
  Database,
  Bell,
  Upload,
  Download,
  Plus,
  Trash2,
  Edit2,
  Mail,
  Phone,
  MapPin,
  Printer,
  Receipt,
  FileText,
  AlertTriangle,
  Clock,
  X,
  Info,
  DollarSign,
  Briefcase,
  Eye,
  EyeOff,
  Lock,
  UserCheck,
  UserX,
  BadgeCheck,
  UserPlus,
  Laptop,
  Smartphone,
  ShieldCheck,
  LogOut
} from "lucide-react";
import { clearUserCache } from "@/hooks/useCurrentUser";

type ActiveTab =
  | "store-info"
  | "invoice"
  | "warehouses"
  | "users"
  | "permissions"
  | "sessions"
  | "backup"
  | "notifications"
  | "payroll";

interface WarehouseItem {
  id: string;
  name: string;
  location: string;
  status: "Active" | "Inactive";
  manager: string;
  phone: string;
  capacity: number;
  isDefault: boolean;
}

interface RoleOption {
  id: string;
  name: string;
}

interface UserItem {
  id: string;
  name: string;
  email: string;
  phone: string;
  employeeCode: string;
  roleId: string;
  role: string;
  status: "Active" | "Inactive";
  lastLogin: string | null;
  createdAt: string;
}

const tabsList = [
  { id: "store-info", label: "Store Information", icon: Building },
  { id: "invoice", label: "Invoice Settings", icon: Receipt },
  { id: "warehouses", label: "Warehouse Settings", icon: Building },
  { id: "users", label: "User Management", icon: Users },
  { id: "permissions", label: "Roles & Permissions", icon: Shield },
  { id: "sessions", label: "Security & Sessions", icon: ShieldCheck },
  { id: "backup", label: "Backup & Restore", icon: Database },
  { id: "notifications", label: "Notification Settings", icon: Bell },
  { id: "payroll", label: "Payroll Settings", icon: DollarSign },
] as const;

export default function SettingsPage() {
  return (
    <PermissionGuard permission="settings.manage">
      <SettingsPageContent />
    </PermissionGuard>
  );
}

function SettingsPageContent() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("store-info");
  const { user: currentUser } = useCurrentUser();
  const { store: storeData, updateStore: updateStoreContext, refreshStore } = useStore();
  const [mounted, setMounted] = useState(false);

  // Active Sessions State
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
  const [sessionsList, setSessionsList] = useState<ActiveSessionItem[]>([]);

  // 2FA Setup & Disable State
  const [show2FAModal, setShow2FAModal] = useState(false);
  const [twoFactorSetupData, setTwoFactorSetupData] = useState<{ secret: string; qrCodeUrl: string; backupCodes: string[] } | null>(null);
  const [twoFactorVerifyToken, setTwoFactorVerifyToken] = useState("");
  const [twoFactorLoading, setTwoFactorLoading] = useState(false);
  const [twoFactorErrorMsg, setTwoFactorErrorMsg] = useState<string | null>(null);
  const [twoFactorSuccessMsg, setTwoFactorSuccessMsg] = useState<string | null>(null);

  const [showDisable2FAModal, setShowDisable2FAModal] = useState(false);
  const [disablePassword, setDisablePassword] = useState("");
  const [disableToken, setDisableToken] = useState("");
  const [disableLoading, setDisableLoading] = useState(false);
  const [disableErrorMsg, setDisableErrorMsg] = useState<string | null>(null);

  const [sessionTimeoutVal, setSessionTimeoutVal] = useState<number>(currentUser?.sessionTimeoutMins || 30);

  const handleStart2FASetup = async () => {
    setTwoFactorErrorMsg(null);
    setTwoFactorSuccessMsg(null);
    setTwoFactorLoading(true);
    try {
      const res = await fetch("/api/auth/2fa/setup", { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        setTwoFactorSetupData(data);
        setShow2FAModal(true);
      } else {
        alert("Failed to initialize 2FA setup");
      }
    } catch (e) {
      alert("Error initializing 2FA setup");
    } finally {
      setTwoFactorLoading(false);
    }
  };

  const handleConfirm2FAVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!twoFactorSetupData || !twoFactorVerifyToken.trim()) return;

    setTwoFactorLoading(true);
    setTwoFactorErrorMsg(null);

    try {
      const res = await fetch("/api/auth/2fa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          secret: twoFactorSetupData.secret,
          token: twoFactorVerifyToken.trim(),
          backupCodes: twoFactorSetupData.backupCodes,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setTwoFactorErrorMsg(data.error || "Verification failed");
      } else {
        setTwoFactorSuccessMsg("2FA Enabled Successfully!");
        setTimeout(() => {
          setShow2FAModal(false);
          window.location.reload();
        }, 1500);
      }
    } catch (e) {
      setTwoFactorErrorMsg("Error verifying 2FA code");
    } finally {
      setTwoFactorLoading(false);
    }
  };

  const handleDisable2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disablePassword || !disableToken.trim()) return;

    setDisableLoading(true);
    setDisableErrorMsg(null);

    try {
      const res = await fetch("/api/auth/2fa/disable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password: disablePassword,
          token: disableToken.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setDisableErrorMsg(data.error || "Failed to disable 2FA");
      } else {
        alert("Two-Factor Authentication has been disabled.");
        setShowDisable2FAModal(false);
        window.location.reload();
      }
    } catch (e) {
      setDisableErrorMsg("Error disabling 2FA");
    } finally {
      setDisableLoading(false);
    }
  };

  const handleUpdateSessionTimeout = async (newMins: number) => {
    setSessionTimeoutVal(newMins);
    if (!currentUser?.id) return;
    try {
      await fetch(`/api/users/${currentUser.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionTimeoutMins: newMins }),
      });
    } catch (e) {
      console.error("Failed to update session timeout:", e);
    }
  };

  const fetchSessionsList = async () => {
    try {
      const res = await fetch("/api/auth/sessions");
      if (res.ok) {
        const data = await res.json();
        setSessionsList(data);
      }
    } catch (err) {
      console.error("Failed to fetch active sessions:", err);
    }
  };

  useEffect(() => {
    if (activeTab === "sessions") {
      fetchSessionsList();
    }
  }, [activeTab]);

  const handleRevokeSession = async (sessionId: string) => {
    if (confirm("Are you sure you want to log out this device?")) {
      try {
        const res = await fetch(`/api/auth/sessions/${sessionId}`, { method: "DELETE" });
        if (res.ok) {
          fetchSessionsList();
        }
      } catch (err) {
        console.error("Failed to revoke session:", err);
      }
    }
  };

  const handleRevokeOtherSessions = async () => {
    if (confirm("Are you sure you want to log out all other active devices?")) {
      try {
        const res = await fetch("/api/auth/sessions?otherOnly=true", { method: "DELETE" });
        if (res.ok) {
          fetchSessionsList();
        }
      } catch (err) {
        console.error("Failed to revoke other sessions:", err);
      }
    }
  };

  const handleLogoutAllDevices = async () => {
    if (confirm("Are you sure you want to log out from ALL devices, including this one?")) {
      try {
        await fetch("/api/auth/logout-all", { method: "POST" });
      } catch (err) {
        console.error("Logout all error:", err);
      } finally {
        clearUserCache();
        window.location.href = "/login";
      }
    }
  };

  const getInitials = (name: string) => {
    if (!name) return "";
    if (name.toLowerCase() === "unknown user") return "U";
    return name
      .split(" ")
      .filter(Boolean)
      .map(n => n[0])
      .join("")
      .toUpperCase();
  };

  // Tab 1: Store Info State
  const [storeName, setStoreName] = useState("BillMaster Enterprise POS");
  const [storeAddress, setStoreAddress] = useState("Sector 5, Rohini, New Delhi, India");
  const [storePhone, setStorePhone] = useState("+91 98765 43210");
  const [storeEmail, setStoreEmail] = useState("billing@billmaster.com");
  const [gstNumber, setGstNumber] = useState("07AAAAA1111A1Z1");
  const [storeLogo, setStoreLogo] = useState<string | null>(null);
  
  // Enhancements
  const [businessType, setBusinessType] = useState("Retail");
  const [panNumber, setPanNumber] = useState("ABCDE1234F");
  const [currency, setCurrency] = useState("INR");
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [financialYear, setFinancialYear] = useState("2025-2026");
  const [website, setWebsite] = useState("https://billmaster.com");

  // Tab 2: Invoice Settings State
  const [invoicePrefix, setInvoicePrefix] = useState("BM-2026");
  const [invoiceFormat, setInvoiceFormat] = useState("Standard Tax Invoice");
  const [thermalPrinter, setThermalPrinter] = useState("POS-80 Thermal Printer");
  const [gstEnabled, setGstEnabled] = useState(true);
  const [gstDisplayItemized, setGstDisplayItemized] = useState(true);
  
  // Enhancements
  const [invoiceStartingNum, setInvoiceStartingNum] = useState(1001);
  const [thermalSize, setThermalSize] = useState("80mm");
  const [footerMessage, setFooterMessage] = useState("Thank you for shopping with us! Visit again.");
  const [qrCodeOnInvoice, setQrCodeOnInvoice] = useState(true);

  // Tab 3: Warehouses State
  const [warehouses, setWarehouses] = useState<WarehouseItem[]>([]);
  const [showWhModal, setShowWhModal] = useState(false);
  const [editingWhId, setEditingWhId] = useState<string | null>(null);
  const [whName, setWhName] = useState("");
  const [whLocation, setWhLocation] = useState("");
  const [whStatus, setWhStatus] = useState<"Active" | "Inactive">("Active");
  const [whManager, setWhManager] = useState("");
  const [whPhone, setWhPhone] = useState("");
  const [whCapacity, setWhCapacity] = useState(5000);
  const [whIsDefault, setWhIsDefault] = useState(false);

  // Tab 4: User Management State
  const [users, setUsers] = useState<UserItem[]>([]);
  const [rolesList, setRolesList] = useState<RoleOption[]>([]);
  const [showUsrModal, setShowUsrModal] = useState(false);
  const [editingUsrId, setEditingUsrId] = useState<string | null>(null);
  
  // User Form Inputs
  const [usrName, setUsrName] = useState("");
  const [usrEmail, setUsrEmail] = useState("");
  const [usrPhone, setUsrPhone] = useState("");
  const [usrEmployeeCode, setUsrEmployeeCode] = useState("");
  const [usrRoleId, setUsrRoleId] = useState("");
  const [usrRoleName, setUsrRoleName] = useState("Cashier");
  const [usrStatus, setUsrStatus] = useState<"Active" | "Inactive">("Active");
  const [usrPassword, setUsrPassword] = useState("");
  const [usrConfirmPassword, setUsrConfirmPassword] = useState("");
  
  // Visibility toggles & UI state
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [usrFormError, setUsrFormError] = useState<string | null>(null);
  const [isSubmittingUsr, setIsSubmittingUsr] = useState(false);
  
  // Reset Password Modal
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetTargetUser, setResetTargetUser] = useState<UserItem | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [resetConfirmPassword, setResetConfirmPassword] = useState("");
  const [showResetNewPassword, setShowResetNewPassword] = useState(false);
  const [showResetConfirmPassword, setShowResetConfirmPassword] = useState(false);
  const [resetFormError, setResetFormError] = useState<string | null>(null);
  const [isSubmittingReset, setIsSubmittingReset] = useState(false);

  // Audit Logs (User Activity Feed)
  const [activityLogs, setActivityLogs] = useState<AuditLog[]>([]);

  // Tab 5: Roles & Permissions State (expanded)
  const [permissions, setPermissions] = useState<Record<string, Record<string, boolean>>>({
    Admin: { Billing: true, Inventory: true, Purchases: true, Reports: true, Settings: true, Customers: true, Suppliers: true },
    Manager: { Billing: true, Inventory: true, Purchases: true, Reports: true, Settings: false, Customers: true, Suppliers: true },
    Cashier: { Billing: true, Inventory: false, Purchases: false, Reports: false, Settings: false, Customers: true, Suppliers: false },
    "Inventory Staff": { Billing: false, Inventory: true, Purchases: true, Reports: false, Settings: false, Customers: false, Suppliers: true },
    Accountant: { Billing: false, Inventory: false, Purchases: false, Reports: true, Settings: false, Customers: true, Suppliers: true },
  });

  // Tab 6: Backup & Restore State (expanded)
  const [autoDailyBackup, setAutoDailyBackup] = useState(true);
  const [autoWeeklyBackup, setAutoWeeklyBackup] = useState(false);
  const [cloudBackupStatus, setCloudBackupStatus] = useState("Synced: Today, 11:30 AM");

  // Tab 7: Notification Settings State (expanded)
  const [lowStockAlert, setLowStockAlert] = useState(15);
  const [expiryAlertWindow, setExpiryAlertWindow] = useState(30);
  const [creditLimitThreshold, setCreditLimitThreshold] = useState(80);
  const [dailySalesSummary, setDailySalesSummary] = useState(true);
  const [purchaseApprovalAlert, setPurchaseApprovalAlert] = useState(true);

  // Tab 8: Payroll Settings State
  const [payrollLoading, setPayrollLoading] = useState(false);
  const [payrollSaving, setPayrollSaving] = useState(false);
  const [payrollError, setPayrollError] = useState("");
  const [pfEnabled, setPfEnabled] = useState(true);
  const [pfEmployeeRate, setPfEmployeeRate] = useState(12);
  const [pfEmployerRate, setPfEmployerRate] = useState(12);
  const [esiEnabled, setEsiEnabled] = useState(false);
  const [esiEmployeeRate, setEsiEmployeeRate] = useState(0.75);
  const [esiThreshold, setEsiThreshold] = useState(21000);
  const [tdsEnabled, setTdsEnabled] = useState(false);
  const [tdsDefaultRate, setTdsDefaultRate] = useState(0);
  const [professionalTaxSlabs, setProfessionalTaxSlabs] = useState<Array<{ upTo: number | null; tax: number }>>([]);

  const fetchPayrollSettings = async () => {
    setPayrollLoading(true);
    setPayrollError("");
    try {
      const res = await fetch("/api/payroll/settings");
      const data = await res.json();
      if (!res.ok) {
        setPayrollError(data.error || "Failed to load payroll settings");
        return;
      }
      setPfEnabled(data.pfEnabled);
      setPfEmployeeRate(data.pfEmployeeRate);
      setPfEmployerRate(data.pfEmployerRate);
      setEsiEnabled(data.esiEnabled);
      setEsiEmployeeRate(data.esiEmployeeRate);
      setEsiThreshold(data.esiThreshold);
      setTdsEnabled(data.tdsEnabled);
      setTdsDefaultRate(data.tdsDefaultRate);
      setProfessionalTaxSlabs(data.professionalTaxSlabs || []);
    } catch (err) {
      console.error("Failed to fetch payroll settings:", err);
      setPayrollError("An unexpected error occurred while loading payroll settings.");
    } finally {
      setPayrollLoading(false);
    }
  };

  const handleSavePayrollSettings = async () => {
    setPayrollSaving(true);
    setPayrollError("");
    try {
      const res = await fetch("/api/payroll/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pfEnabled,
          pfEmployeeRate: Number(pfEmployeeRate),
          pfEmployerRate: Number(pfEmployerRate),
          esiEnabled,
          esiEmployeeRate: Number(esiEmployeeRate),
          esiThreshold: Number(esiThreshold),
          professionalTaxSlabs,
          tdsEnabled,
          tdsDefaultRate: Number(tdsDefaultRate),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save payroll settings");
      setShowSuccessToast(true);
      setTimeout(() => setShowSuccessToast(false), 3000);
    } catch (err: any) {
      setPayrollError(err.message || "Failed to save payroll settings.");
    } finally {
      setPayrollSaving(false);
    }
  };

  const addTaxSlab = () => {
    setProfessionalTaxSlabs([...professionalTaxSlabs, { upTo: null, tax: 0 }]);
  };

  const updateTaxSlab = (index: number, field: "upTo" | "tax", value: number | null) => {
    const next = [...professionalTaxSlabs];
    next[index] = { ...next[index], [field]: value };
    setProfessionalTaxSlabs(next);
  };

  const removeTaxSlab = (index: number) => {
    setProfessionalTaxSlabs(professionalTaxSlabs.filter((_, i) => i !== index));
  };

  useEffect(() => {
    if (activeTab === "payroll") {
      fetchPayrollSettings();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  // Success Notification banner
  const [showSuccessToast, setShowSuccessToast] = useState(false);
  const [showErrorToast, setShowErrorToast] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const fetchAuditLogs = async () => {
    try {
      const res = await fetch("/api/audit-logs");
      if (res.ok) {
        const data = await res.json();
        setActivityLogs(data);
      }
    } catch (err) {
      console.error("Failed to fetch audit logs:", err);
    }
  };

  // Sync with StoreContext when storeData changes
  useEffect(() => {
    if (storeData) {
      if (storeData.name) setStoreName(storeData.name);
      if (storeData.address) setStoreAddress(storeData.address);
      if (storeData.phone) setStorePhone(storeData.phone);
      if (storeData.email) setStoreEmail(storeData.email);
      if (storeData.gstNumber) setGstNumber(storeData.gstNumber);
      if (storeData.panNumber) setPanNumber(storeData.panNumber);
      if (storeData.businessType) setBusinessType(storeData.businessType);
      if (storeData.currency) setCurrency(storeData.currency);
      if (storeData.timezone) setTimezone(storeData.timezone);
      if (storeData.financialYear) setFinancialYear(storeData.financialYear);
      if (storeData.website) setWebsite(storeData.website);
      if (storeData.logo) setStoreLogo(storeData.logo);
    }
  }, [storeData]);

  // Load settings on mount
  useEffect(() => {
    // Load warehouses & users & auxiliary settings from DB
    const fetchStoreSettings = async () => {
      try {
        const res = await fetch("/api/settings");
        if (res.ok) {
          const data = await res.json();
          const s = data.settings || {};
          if (s.invoicePrefix) setInvoicePrefix(s.invoicePrefix);
          if (s.invoiceFormat) setInvoiceFormat(s.invoiceFormat);
          if (s.thermalPrinter) setThermalPrinter(s.thermalPrinter);
          if (s.gstEnabled !== undefined) setGstEnabled(s.gstEnabled === "true");
          if (s.gstDisplayItemized !== undefined) setGstDisplayItemized(s.gstDisplayItemized !== "false");
          if (s.invoiceStartingNum) setInvoiceStartingNum(parseInt(s.invoiceStartingNum) || 1001);
          if (s.thermalSize) setThermalSize(s.thermalSize);
          if (s.footerMessage) setFooterMessage(s.footerMessage);
          if (s.qrCodeOnInvoice !== undefined) setQrCodeOnInvoice(s.qrCodeOnInvoice !== "false");
          if (data.warehouses) {
            setWarehouses(data.warehouses.map((w: any) => ({
              id: w.id,
              name: w.name,
              location: w.location || "",
              status: w.status as "Active" | "Inactive",
              manager: w.managerName || "",
              phone: w.phone || "",
              capacity: w.capacity || 10000,
              isDefault: w.isDefault,
            })));
          }
          if (data.users) {
            setUsers(data.users.map((u: any) => ({
              id: u.id,
              name: u.name,
              role: u.role || "Cashier",
              email: u.email,
              status: u.status,
              lastLogin: "—",
            })));
          }
        }
      } catch (err) {
        console.error("Failed to load auxiliary settings from DB:", err);
      }
    };
    fetchStoreSettings();
    fetchUsersList();
    fetchRolesList();
    fetchAuditLogs();
    setMounted(true);
    const savedPerms = localStorage.getItem("bm_permissions");
    if (savedPerms) setPermissions(JSON.parse(savedPerms));
    setAutoDailyBackup(localStorage.getItem("bm_settings_auto_daily") !== "false");
    setAutoWeeklyBackup(localStorage.getItem("bm_settings_auto_weekly") === "true");
    setCloudBackupStatus(localStorage.getItem("bm_settings_cloud_status") || "Synced: Today, 11:30 AM");
    setLowStockAlert(parseInt(localStorage.getItem("bm_settings_alert_lowstock") || "15"));
    setExpiryAlertWindow(parseInt(localStorage.getItem("bm_settings_alert_expiry") || "30"));
    setCreditLimitThreshold(parseInt(localStorage.getItem("bm_settings_alert_credit") || "80"));
    setDailySalesSummary(localStorage.getItem("bm_settings_alert_daily_sales") !== "false");
    setPurchaseApprovalAlert(localStorage.getItem("bm_settings_alert_purch_approval") !== "false");
  }, []);

  // Save configurations
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      // 1. Update store configuration in PostgreSQL via StoreContext & PUT /api/store
      await updateStoreContext({
        name: storeName,
        businessType,
        address: storeAddress,
        phone: storePhone,
        email: storeEmail,
        gstNumber,
        panNumber,
        currency,
        timezone,
        financialYear,
        website,
        logo: storeLogo,
      });

      // 2. Save app settings key-values
      await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          settings: {
            invoicePrefix,
            invoiceFormat,
            thermalPrinter,
            gstEnabled: String(gstEnabled),
            gstDisplayItemized: String(gstDisplayItemized),
            invoiceStartingNum: String(invoiceStartingNum),
            thermalSize,
            footerMessage,
            qrCodeOnInvoice: String(qrCodeOnInvoice),
          },
        }),
      });

      await fetchAuditLogs();
      store.saveSettings({ storeName, gstNumber, invoicePrefix, gstEnabled });

      // Tab 6 enhancements
      localStorage.setItem("bm_settings_auto_daily", String(autoDailyBackup));
      localStorage.setItem("bm_settings_auto_weekly", String(autoWeeklyBackup));

      // Tab 7 enhancements
      localStorage.setItem("bm_settings_alert_lowstock", String(lowStockAlert));
      localStorage.setItem("bm_settings_alert_expiry", String(expiryAlertWindow));
      localStorage.setItem("bm_settings_alert_credit", String(creditLimitThreshold));
      localStorage.setItem("bm_settings_alert_daily_sales", String(dailySalesSummary));
      localStorage.setItem("bm_settings_alert_purch_approval", String(purchaseApprovalAlert));

      setShowSuccessToast(true);
      setTimeout(() => setShowSuccessToast(false), 3000);
      window.dispatchEvent(new Event("storage"));
    } catch (err: any) {
      console.error("Failed to save store settings to DB:", err);

      // Rollback UI if update fails
      if (storeData) {
        setStoreName(storeData.name || "");
        setStoreAddress(storeData.address || "");
        setStorePhone(storeData.phone || "");
        setStoreEmail(storeData.email || "");
        setGstNumber(storeData.gstNumber || "");
        setPanNumber(storeData.panNumber || "");
        setBusinessType(storeData.businessType || "Retail");
        setCurrency(storeData.currency || "INR");
        setTimezone(storeData.timezone || "Asia/Kolkata");
        setFinancialYear(storeData.financialYear || "2025-2026");
        setWebsite(storeData.website || "");
        setStoreLogo(storeData.logo || null);
      }

      setErrorMessage(err.message || "Failed to save settings.");
      setShowErrorToast(true);
      setTimeout(() => setShowErrorToast(false), 4000);
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      setStoreLogo(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  // Warehouse Save
  const handleSaveWarehouse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!whName.trim()) return;

    try {
      const url = editingWhId ? `/api/warehouses/${editingWhId}` : `/api/warehouses`;
      const method = editingWhId ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: whName.trim(),
          location: whLocation.trim(),
          managerName: whManager.trim(),
          phone: whPhone.trim(),
          capacity: whCapacity,
          isDefault: whIsDefault,
          status: whStatus
        })
      });

      if (!res.ok) {
        const data = await res.json();
        alert(data.error || "Failed to save warehouse");
        return;
      }

      // Refresh list
      const listRes = await fetch("/api/warehouses");
      if (listRes.ok) {
        const data = await listRes.json();
        setWarehouses(data.map((w: any) => ({
          id: w.id,
          name: w.name,
          location: w.location || "",
          status: w.status as "Active" | "Inactive",
          manager: w.managerName || "",
          phone: w.phone || "",
          capacity: w.capacity || 10000,
          isDefault: w.isDefault
        })));
      }

      setEditingWhId(null);
      setWhName("");
      setWhLocation("");
      setWhManager("");
      setWhPhone("");
      setWhCapacity(5000);
      setWhIsDefault(false);
      setShowWhModal(false);
    } catch (err) {
      console.error("Error saving warehouse", err);
      alert("Error saving warehouse to database.");
    }
  };

  const handleEditWarehouseClick = (wh: WarehouseItem) => {
    setEditingWhId(wh.id);
    setWhName(wh.name);
    setWhLocation(wh.location);
    setWhStatus(wh.status);
    setWhManager(wh.manager || "");
    setWhPhone(wh.phone || "");
    setWhCapacity(wh.capacity || 5000);
    setWhIsDefault(wh.isDefault || false);
    setShowWhModal(true);
  };

  const handleDeleteWarehouse = async (id: string) => {
    const wh = warehouses.find(w => w.id === id);
    if (wh?.isDefault) {
      alert("Cannot delete the Default warehouse. Please set another default warehouse first.");
      return;
    }
    if (confirm("Are you sure you want to delete this warehouse?")) {
      try {
        const res = await fetch(`/api/warehouses/${id}`, {
          method: "DELETE"
        });
        if (!res.ok) {
          const data = await res.json();
          alert(data.error || "Failed to delete warehouse");
          return;
        }

        // Refresh list
        const listRes = await fetch("/api/warehouses");
        if (listRes.ok) {
          const data = await listRes.json();
          setWarehouses(data.map((w: any) => ({
            id: w.id,
            name: w.name,
            location: w.location || "",
            status: w.status as "Active" | "Inactive",
            manager: w.managerName || "",
            phone: w.phone || "",
            capacity: w.capacity || 10000,
            isDefault: w.isDefault
          })));
        }
      } catch (err) {
        console.error("Error deleting warehouse", err);
        alert("Error deleting warehouse.");
      }
    }
  };

  const fetchRolesList = async () => {
    try {
      const res = await fetch("/api/roles");
      if (res.ok) {
        const data = await res.json();
        const roles = data.map((r: any) => ({ id: r.id, name: r.name }));
        setRolesList(roles);
        if (roles.length > 0 && !usrRoleId) {
          setUsrRoleId(roles[0].id);
          setUsrRoleName(roles[0].name);
        }
      }
    } catch (e) {
      console.error("Failed to fetch roles:", e);
    }
  };

  const fetchUsersList = async () => {
    try {
      const res = await fetch("/api/users");
      if (res.ok) {
        const data = await res.json();
        setUsers(data.map((u: any) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          phone: u.phone || "",
          employeeCode: u.employeeCode || `EMP-${u.id.substring(0, 4).toUpperCase()}`,
          roleId: u.roleId || "",
          role: u.role || "Cashier",
          status: u.status || "Active",
          lastLogin: u.lastLogin ? new Date(u.lastLogin).toLocaleString() : "Never",
          createdAt: u.createdAt ? new Date(u.createdAt).toLocaleDateString() : "",
        })));
      }
    } catch (e) {
      console.error("Failed to fetch users:", e);
    }
  };

  const resetUsrForm = () => {
    setEditingUsrId(null);
    setUsrName("");
    setUsrEmail("");
    setUsrPhone("");
    setUsrEmployeeCode("");
    if (rolesList.length > 0) {
      setUsrRoleId(rolesList[0].id);
      setUsrRoleName(rolesList[0].name);
    } else {
      setUsrRoleId("");
      setUsrRoleName("Cashier");
    }
    setUsrStatus("Active");
    setUsrPassword("");
    setUsrConfirmPassword("");
    setShowPassword(false);
    setShowConfirmPassword(false);
    setUsrFormError(null);
  };

  const handleOpenCreateUser = () => {
    resetUsrForm();
    setShowUsrModal(true);
  };

  // User Save Handler
  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUsrFormError(null);

    if (!usrName.trim()) {
      setUsrFormError("Full Name is required.");
      return;
    }
    if (!usrEmail.trim() || !usrEmail.includes("@")) {
      setUsrFormError("Valid Email Address is required.");
      return;
    }

    if (!editingUsrId) {
      if (!usrPassword || usrPassword.length < 8) {
        setUsrFormError("Password must be at least 8 characters long.");
        return;
      }
      if (usrPassword !== usrConfirmPassword) {
        setUsrFormError("Password and Confirm Password do not match.");
        return;
      }
    }

    setIsSubmittingUsr(true);

    try {
      if (editingUsrId) {
        const res = await fetch(`/api/users/${editingUsrId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: usrName.trim(),
            email: usrEmail.trim().toLowerCase(),
            phone: usrPhone.trim(),
            employeeCode: usrEmployeeCode.trim(),
            roleId: usrRoleId || undefined,
            role: usrRoleName,
            status: usrStatus
          })
        });
        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error || "Failed to update user");
        }
      } else {
        const res = await fetch("/api/users", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: usrName.trim(),
            email: usrEmail.trim().toLowerCase(),
            phone: usrPhone.trim(),
            employeeCode: usrEmployeeCode.trim(),
            roleId: usrRoleId || undefined,
            role: usrRoleName,
            status: usrStatus,
            password: usrPassword,
            confirmPassword: usrConfirmPassword
          })
        });
        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error || "Failed to create user");
        }
      }

      await fetchUsersList();
      await fetchAuditLogs();
      resetUsrForm();
      setShowUsrModal(false);
      setShowSuccessToast(true);
      setTimeout(() => setShowSuccessToast(false), 3000);
    } catch (err: any) {
      setUsrFormError(err.message || "Failed to save user");
    } finally {
      setIsSubmittingUsr(false);
    }
  };

  const handleEditUserClick = (u: UserItem) => {
    setUsrFormError(null);
    setEditingUsrId(u.id);
    setUsrName(u.name);
    setUsrEmail(u.email);
    setUsrPhone(u.phone || "");
    setUsrEmployeeCode(u.employeeCode || "");
    setUsrRoleId(u.roleId || "");
    setUsrRoleName(u.role || "Cashier");
    setUsrStatus(u.status);
    setUsrPassword("");
    setUsrConfirmPassword("");
    setShowUsrModal(true);
  };

  const handleDeleteUser = async (id: string) => {
    if (confirm("Are you sure you want to disable this employee account?")) {
      try {
        const res = await fetch(`/api/users/${id}`, {
          method: "DELETE"
        });
        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error || "Failed to disable user");
        }
        await fetchUsersList();
        await fetchAuditLogs();
        setShowSuccessToast(true);
        setTimeout(() => setShowSuccessToast(false), 3000);
      } catch (err: any) {
        setErrorMessage(err.message || "Failed to disable user");
        setShowErrorToast(true);
        setTimeout(() => setShowErrorToast(false), 4000);
      }
    }
  };

  const handleActivateUser = async (id: string) => {
    try {
      const res = await fetch(`/api/users/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "Active"
        })
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to activate user");
      }
      await fetchUsersList();
      await fetchAuditLogs();
      setShowSuccessToast(true);
      setTimeout(() => setShowSuccessToast(false), 3000);
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to activate user");
      setShowErrorToast(true);
      setTimeout(() => setShowErrorToast(false), 4000);
    }
  };

  const handleResetPasswordClick = (u: UserItem) => {
    setResetTargetUser(u);
    setNewPassword("");
    setResetConfirmPassword("");
    setShowResetNewPassword(false);
    setShowResetConfirmPassword(false);
    setResetFormError(null);
    setShowResetModal(true);
  };

  const handleSavePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetFormError(null);

    if (!resetTargetUser) return;
    if (!newPassword || newPassword.length < 8) {
      setResetFormError("New Password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== resetConfirmPassword) {
      setResetFormError("New Password and Confirm Password do not match.");
      return;
    }

    setIsSubmittingReset(true);

    try {
      const res = await fetch(`/api/users/${resetTargetUser.id}/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          newPassword: newPassword.trim(),
          confirmPassword: resetConfirmPassword.trim()
        })
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to reset password");
      }

      setShowResetModal(false);
      setResetTargetUser(null);
      setNewPassword("");
      setResetConfirmPassword("");
      await fetchAuditLogs();
      setShowSuccessToast(true);
      setTimeout(() => setShowSuccessToast(false), 3000);
    } catch (err: any) {
      setResetFormError(err.message || "Failed to reset password");
    } finally {
      setIsSubmittingReset(false);
    }
  };

  // Toggle Permissions
  const handlePermissionToggle = (role: string, perm: string) => {
    const updated = {
      ...permissions,
      [role]: {
        ...permissions[role],
        [perm]: !permissions[role][perm],
      },
    };
    setPermissions(updated);
    localStorage.setItem("bm_permissions", JSON.stringify(updated));
  };

  // Backups
  const handleExportBackup = () => {
    const backupKeys = [
      "bm_products",
      "bm_customers",
      "bm_invoices",
      "bm_settings",
      "bm_warehouses",
      "bm_users",
      "bm_permissions",
      "bm_settings_address",
      "bm_settings_phone",
      "bm_settings_email",
      "bm_settings_logo",
      "bm_settings_format",
      "bm_settings_printer",
      "bm_settings_gst_itemized",
      "bm_settings_invoice_starting",
      "bm_settings_thermal_size",
      "bm_settings_footer_msg",
      "bm_settings_qr_enabled",
      "bm_settings_auto_daily",
      "bm_settings_auto_weekly",
      "bm_settings_alert_lowstock",
      "bm_settings_alert_expiry",
      "bm_settings_alert_credit",
      "bm_settings_alert_daily_sales",
      "bm_settings_alert_purch_approval",
    ];

    const data: Record<string, string | null> = {};
    backupKeys.forEach(key => {
      data[key] = localStorage.getItem(key);
    });

    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `billmaster_backup_${new Date().toISOString().substring(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!confirm("Importing this backup will overwrite all current system data and refresh the page. Proceed?")) {
      return;
    }

    const reader = new FileReader();
    reader.onload = event => {
      try {
        const data = JSON.parse(event.target?.result as string);
        Object.entries(data).forEach(([key, val]) => {
          if (val !== null) {
            localStorage.setItem(key, val as string);
          } else {
            localStorage.removeItem(key);
          }
        });
        alert("Database restored successfully!");
        window.location.reload();
      } catch (err) {
        alert("Invalid backup file format. Restore failed.");
      }
    };
    reader.readAsText(file);
  };

  return (
    <SidebarLayout>
      <div className="bm-page">
        <PageHeader title={<>Settings &amp; Configuration</>} subtitle="Control company profiles, warehouses, users, backups, and configurations">
          {mounted && currentUser && (
              <div className="h-8 px-3 rounded-lg border border-slate-200 bg-white flex items-center gap-2">
                <div className="w-5 h-5 rounded-full bg-violet-100 text-violet-700 flex items-center justify-center font-extrabold text-[9px] shrink-0">
                  {getInitials(currentUser.name)}
                </div>
                <span className="text-[11px] font-bold text-slate-700 whitespace-nowrap">{currentUser.name}</span>
              </div>
            )}<button
              onClick={handleSaveSettings}
              className="h-8 px-3.5 rounded-lg text-white text-[11.5px] font-bold flex items-center gap-1.5 transition-all bg-violet-600 hover:bg-violet-700 active:scale-95"
            >
              <Save size={12} />
              <span>Save All Configurations</span>
            </button>
        </PageHeader>
        <div className="flex-1 min-h-0 flex">
        <nav aria-label="Settings sections" className="w-[104px] shrink-0 overflow-y-auto border-r border-slate-200 p-2 space-y-2 print:hidden">
          {tabsList.map(tab => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                aria-pressed={isActive}
                className={`w-full flex flex-col items-center gap-1 rounded-lg border px-1 py-2.5 text-[10px] font-semibold leading-tight text-center transition-colors ${
                  isActive ? "border-violet-600 bg-violet-50 text-violet-700" : "border-slate-100 bg-white text-slate-600 hover:border-slate-300"
                }`}
              >
                <Icon size={18} />
                {tab.label}
              </button>
            );
          })}
        </nav>
        <div className="bm-page-body min-w-0">
        

        {/* Aggregate Stat Bar */}
        <div className="bm-stats">
          <span><b className="text-[13px] text-slate-900">{warehouses.length}</b> warehouses</span>
          <span className="w-px h-4 bg-slate-200" />
          <span><b className="text-[13px] text-slate-900">{users.length}</b> total users</span>
          <span className="w-px h-4 bg-slate-200" />
          <span className="text-emerald-700"><b className="text-[13px]">{users.filter(u => u.status === "Active").length}</b> active</span>
          <span className="w-px h-4 bg-slate-200" />
          <span><b className="text-[13px] text-slate-900">{sessionsList.length}</b> active sessions</span>
        </div>



        {/* Tab content panel */}
        <div className="flex flex-col lg:flex-row gap-6 items-start">
          {/* Active Tab Panel */}
          <div className="flex-1 w-full bg-white rounded-xl border border-slate-200 shadow-xs p-6 relative">

            {/* Success toast */}
            {showSuccessToast && (
              <div className="absolute top-4 right-4 bg-emerald-500 text-white text-xs font-bold px-3.5 py-2 rounded-lg flex items-center gap-1.5 shadow-lg animate-in fade-in slide-in-from-top-2 duration-300 z-10">
                <Check size={14} className="stroke-[3]" /> Settings saved and synchronized!
              </div>
            )}

            {/* Error toast */}
            {showErrorToast && (
              <div className="absolute top-4 right-4 bg-rose-500 text-white text-xs font-bold px-3.5 py-2 rounded-lg flex items-center gap-1.5 shadow-lg animate-in fade-in slide-in-from-top-2 duration-300 z-10">
                <AlertTriangle size={14} className="stroke-[3]" /> {errorMessage || "Failed to save settings."}
              </div>
            )}

            {/* TAB 1: STORE INFORMATION */}
            {activeTab === "store-info" && (
              <div className="space-y-6">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-950 uppercase tracking-wider">Store Information</h3>
                  <p className="text-xs text-slate-400">Manage store branding, contact details, currency, and tax IDs</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-6 items-start">
                  
                  {/* Logo uploader */}
                  <div className="flex flex-col items-center gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl md:col-span-1">
                    <p className="text-[10px] font-extrabold uppercase text-slate-400">Store Logo</p>
                    <div className="w-24 h-24 rounded-xl bg-slate-200 border-2 border-dashed border-slate-300 flex items-center justify-center overflow-hidden relative shadow-inner">
                      {storeLogo ? (
                        <img src={storeLogo} alt="Logo" className="w-full h-full object-contain" />
                      ) : (
                        <Building size={32} className="text-slate-400" />
                      )}
                    </div>
                    
                    <label className="bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[10px] font-bold py-1.5 px-3 rounded-lg shadow-xs cursor-pointer text-center w-full">
                      Upload Logo
                      <input type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
                    </label>
                    {storeLogo && (
                      <button onClick={() => setStoreLogo(null)} className="text-rose-500 text-[9px] font-bold hover:underline">
                        Remove Logo
                      </button>
                    )}
                  </div>

                  {/* Form fields */}
                  <div className="space-y-4 md:col-span-3 text-xs font-semibold text-slate-800">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <label className="text-slate-600">Store / Outlet Name *</label>
                        <input
                          type="text"
                          required
                          value={storeName}
                          onChange={e => setStoreName(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-violet-500 font-bold text-slate-900"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-slate-600">Business Sector Type</label>
                        <select
                          value={businessType}
                          onChange={e => setBusinessType(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 focus:outline-none"
                        >
                          <option>Retail</option>
                          <option>Wholesale</option>
                          <option>Manufacturing</option>
                          <option>Services</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="space-y-1">
                        <label className="text-slate-600">GST Registration (GSTIN)</label>
                        <input
                          type="text"
                          value={gstNumber}
                          onChange={e => setGstNumber(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 font-mono focus:outline-none"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-slate-600">Income Tax PAN Number</label>
                        <input
                          type="text"
                          value={panNumber}
                          onChange={e => setPanNumber(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 font-mono focus:outline-none"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-slate-600">Outlet Contact Phone *</label>
                        <input
                          type="text"
                          required
                          value={storePhone}
                          onChange={e => setStorePhone(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <label className="text-slate-600">Store Email Address *</label>
                        <input
                          type="email"
                          required
                          value={storeEmail}
                          onChange={e => setStoreEmail(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 focus:outline-none"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-slate-600">Physical Address *</label>
                        <input
                          type="text"
                          required
                          value={storeAddress}
                          onChange={e => setStoreAddress(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 border-t border-slate-100 pt-4">
                      <div className="space-y-1">
                        <label className="text-slate-600">Store Currency</label>
                        <select
                          value={currency}
                          onChange={e => setCurrency(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 focus:outline-none"
                        >
                          <option>INR (₹)</option>
                          <option>USD ($)</option>
                          <option>EUR (€)</option>
                          <option>GBP (£)</option>
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="text-slate-600">Standard Time Zone</label>
                        <select
                          value={timezone}
                          onChange={e => setTimezone(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 focus:outline-none"
                        >
                          <option>IST (UTC+5:30)</option>
                          <option>GMT (UTC+0)</option>
                          <option>EST (UTC-5)</option>
                          <option>PST (UTC-8)</option>
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="text-slate-600">Financial Cycle Year</label>
                        <select
                          value={financialYear}
                          onChange={e => setFinancialYear(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 focus:outline-none"
                        >
                          <option>April - March</option>
                          <option>January - December</option>
                        </select>
                      </div>
                    </div>

                  </div>

                </div>

              </div>
            )}

            {/* TAB 2: INVOICE SETTINGS */}
            {activeTab === "invoice" && (
              <div className="space-y-6">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-950 uppercase tracking-wider">Invoice Settings</h3>
                  <p className="text-xs text-slate-400">Configure formatting templates, numbering sequences, and QR outputs</p>
                </div>

                <div className="space-y-4 text-xs font-semibold text-slate-800">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div className="space-y-1">
                      <label className="text-slate-600">Invoice Number Prefix *</label>
                      <input
                        type="text"
                        required
                        value={invoicePrefix}
                        onChange={e => setInvoicePrefix(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 font-mono focus:outline-none focus:ring-1 focus:ring-violet-500"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-slate-600">Starting Serial Number *</label>
                      <input
                        type="number"
                        required
                        value={invoiceStartingNum}
                        onChange={e => setInvoiceStartingNum(parseInt(e.target.value) || 1)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-slate-600">Thermal Roll Size</label>
                      <select
                        value={thermalSize}
                        onChange={e => setThermalSize(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 focus:outline-none"
                      >
                        <option>80mm (Standard Width)</option>
                        <option>58mm (Receipt Width)</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-1">
                      <label className="text-slate-600">Invoice Format Template</label>
                      <select
                        value={invoiceFormat}
                        onChange={e => setInvoiceFormat(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 focus:outline-none"
                      >
                        <option>Standard Tax Invoice</option>
                        <option>Thermal Receipt Format (3-inch / 80mm)</option>
                        <option>Detailed GST Ledger format</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-slate-600">Print Spooler Device</label>
                      <select
                        value={thermalPrinter}
                        onChange={e => setThermalPrinter(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 focus:outline-none"
                      >
                        <option>POS-80 Thermal Printer</option>
                        <option>EPSON TM-T82 Receipt Printer</option>
                        <option>PDF Virtual Printer</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-slate-600">Invoice Footer Note / Message</label>
                    <textarea
                      rows={2}
                      value={footerMessage}
                      onChange={e => setFooterMessage(e.target.value)}
                      placeholder="Footer memo"
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 focus:outline-none text-xs font-semibold"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-slate-100 pt-4">
                    <div className="flex items-center justify-between p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                      <div>
                        <p className="font-bold text-slate-900 text-xs">Enable Tax Calculations (GST)</p>
                        <p className="text-[10px] text-slate-400 mt-0.5">Toggle to zero out tax calculations globally across POS checkouts</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setGstEnabled(!gstEnabled)}
                        className={`w-11 h-6 rounded-full p-1 transition-all ${gstEnabled ? "bg-emerald-500" : "bg-slate-300"}`}
                      >
                        <div className={`w-4 h-4 rounded-full bg-white transition-all ${gstEnabled ? "translate-x-5" : "translate-x-0"}`}></div>
                      </button>
                    </div>

                    <div className="flex items-center justify-between p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                      <div>
                        <p className="font-bold text-slate-900 text-xs">Print QR Code on Invoice</p>
                        <p className="text-[10px] text-slate-400 mt-0.5">Prints UPI payment QR codes on receipts for quick customer checkouts</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setQrCodeOnInvoice(!qrCodeOnInvoice)}
                        className={`w-11 h-6 rounded-full p-1 transition-all ${qrCodeOnInvoice ? "bg-emerald-500" : "bg-slate-300"}`}
                      >
                        <div className={`w-4 h-4 rounded-full bg-white transition-all ${qrCodeOnInvoice ? "translate-x-5" : "translate-x-0"}`}></div>
                      </button>
                    </div>
                  </div>

                </div>
              </div>
            )}

            {/* TAB 3: WAREHOUSE SETTINGS */}
            {activeTab === "warehouses" && (
              <div className="space-y-6">
                <div className="flex justify-between items-center">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-950 uppercase tracking-wider">Warehouse Settings</h3>
                    <p className="text-xs text-slate-400">Configure inventory storage hubs, manager contacts, and default storage</p>
                  </div>
                  <button
                    onClick={() => {
                      setEditingWhId(null);
                      setWhName("");
                      setWhLocation("");
                      setWhManager("");
                      setWhPhone("");
                      setWhCapacity(5000);
                      setWhIsDefault(false);
                      setWhStatus("Active");
                      setShowWhModal(true);
                    }}
                    className="h-8 px-3.5 rounded-lg text-white text-[11.5px] font-bold flex items-center gap-1.5 transition-all bg-violet-600 hover:bg-violet-700 active:scale-95"
                  >
                    <Plus size={12} /> Add Warehouse
                  </button>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-[11.5px] border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-[9px] font-extrabold uppercase text-slate-400 tracking-wider bg-slate-50/70">
                          <th className="py-2.5 px-3 text-left">Warehouse</th>
                          <th className="py-2.5 text-left">Manager</th>
                          <th className="py-2.5 text-left">Capacity</th>
                          <th className="py-2.5 text-center">Status</th>
                          <th className="py-2.5 text-center">Default</th>
                          <th className="py-2.5 text-center px-3">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50 font-semibold text-slate-700">
                        {warehouses.map(wh => (
                          <tr key={wh.id} className="hover:bg-slate-50/50 transition-colors">
                            <td className="py-2 px-3">
                              <div className="flex items-center gap-2">
                                <div className="w-6 h-6 rounded-md bg-violet-100 text-violet-700 font-extrabold text-[10px] flex items-center justify-center flex-shrink-0">
                                  {wh.name?.charAt(0) || "?"}
                                </div>
                                <div>
                                  <p className="font-bold text-slate-900">{wh.name}</p>
                                  <p className="text-[10px] text-slate-400 font-medium">{wh.location || "N/A"}</p>
                                </div>
                              </div>
                            </td>
                            <td className="py-2">
                              <p className="font-bold text-slate-800">{wh.manager || "N/A"}</p>
                              <p className="text-[10px] text-slate-400 font-mono">{wh.phone || "—"}</p>
                            </td>
                            <td className="py-2 font-bold text-slate-700">{wh.capacity ? `${wh.capacity.toLocaleString()} Units` : "N/A"}</td>
                            <td className="py-2 text-center">
                              <span className={`px-2 py-0.5 rounded-full text-[9px] font-black border ${
                                wh.status === "Active" ? "bg-emerald-50 border-emerald-200 text-emerald-700" : "bg-slate-100 text-slate-500"
                              }`}>
                                {wh.status}
                              </span>
                            </td>
                            <td className="py-2 text-center">
                              {wh.isDefault ? (
                                <span className="bg-violet-50 border border-violet-200 text-violet-700 text-[9px] px-2 py-0.5 rounded-full font-black">
                                  Default
                                </span>
                              ) : (
                                <span className="text-slate-300">—</span>
                              )}
                            </td>
                            <td className="py-2 text-center px-3">
                              <div className="flex justify-center gap-1">
                                <button onClick={() => handleEditWarehouseClick(wh)} title="Edit" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors">
                                  <Edit2 size={12} />
                                </button>
                                <button onClick={() => handleDeleteWarehouse(wh.id)} title="Delete" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-rose-600 transition-colors">
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: USER MANAGEMENT */}
            {activeTab === "users" && (
              <div className="space-y-8">
                
                {/* User Directory */}
                <div className="space-y-4">
                  <div className="flex justify-between items-center">
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-950 uppercase tracking-wider">Employee User Directory</h3>
                      <p className="text-xs text-slate-400">Manage employee accounts, assign roles, reset credentials, and track login activity</p>
                    </div>
                    <button
                      onClick={handleOpenCreateUser}
                      className="h-8 px-3.5 rounded-lg text-white text-[11.5px] font-bold flex items-center gap-1.5 transition-all bg-violet-600 hover:bg-violet-700 active:scale-95"
                    >
                      <UserPlus size={12} /> Create User Account
                    </button>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-[11.5px] border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 text-[9px] font-extrabold uppercase text-slate-400 tracking-wider bg-slate-50/70">
                            <th className="py-2.5 px-3 text-left">Employee</th>
                            <th className="py-2.5 text-left">Employee ID</th>
                            <th className="py-2.5 text-left">Contact</th>
                            <th className="py-2.5 text-left">Role</th>
                            <th className="py-2.5 text-left">Last Login</th>
                            <th className="py-2.5 text-center">Status</th>
                            <th className="py-2.5 text-center px-3">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50 font-semibold text-slate-700">
                          {users.length === 0 ? (
                            <tr>
                              <td colSpan={7} className="py-12 text-center text-slate-400 font-medium">
                                No employee accounts found. Click "Create User Account" to add your first employee.
                              </td>
                            </tr>
                          ) : (
                            users.map(u => {
                              const initials = getInitials(u.name);
                              const isSuperAdmin = u.email === "admin@pos.com" || u.name.toLowerCase() === "admin user";

                              // Role badge styling
                              let roleBadgeStyle = "bg-slate-100 text-slate-700 border-slate-200";
                              if (u.role === "Admin") roleBadgeStyle = "bg-violet-50 text-violet-700 border-violet-200";
                              else if (u.role === "Manager") roleBadgeStyle = "bg-blue-50 text-blue-700 border-blue-200";
                              else if (u.role === "Cashier") roleBadgeStyle = "bg-emerald-50 text-emerald-700 border-emerald-200";
                              else if (u.role === "Inventory Staff") roleBadgeStyle = "bg-amber-50 text-amber-700 border-amber-200";
                              else if (u.role === "Accountant") roleBadgeStyle = "bg-teal-50 text-teal-700 border-teal-200";

                              return (
                                <tr key={u.id} className="hover:bg-slate-50/50 transition-colors">
                                  <td className="py-2 px-3">
                                    <div className="flex items-center gap-2">
                                      <div className="w-6 h-6 rounded-md bg-violet-100 text-violet-700 font-extrabold text-[10px] flex items-center justify-center flex-shrink-0">
                                        {initials}
                                      </div>
                                      <div>
                                        <p className="font-bold text-slate-900 flex items-center gap-1.5">
                                          {u.name}
                                          {isSuperAdmin && (
                                            <span className="text-[8px] bg-violet-100 text-violet-800 font-black px-1.5 py-0.2 rounded border border-violet-200 uppercase">
                                              Primary Admin
                                            </span>
                                          )}
                                        </p>
                                        <p className="text-[10px] text-slate-400 font-mono">{u.email}</p>
                                      </div>
                                    </div>
                                  </td>

                                  <td className="py-2">
                                    <span className="font-mono text-[10.5px] font-bold text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md">
                                      {u.employeeCode}
                                    </span>
                                  </td>

                                  <td className="py-2 text-slate-600 font-semibold">{u.phone || "—"}</td>

                                  <td className="py-2">
                                    <span className={`px-2 py-0.5 rounded-full text-[9px] font-black border ${roleBadgeStyle}`}>
                                      {u.role}
                                    </span>
                                  </td>

                                  <td className="py-2">
                                    <p className="text-slate-500 font-semibold">{u.lastLogin || "Never"}</p>
                                    {u.createdAt && (
                                      <p className="text-[9px] text-slate-400">Created: {u.createdAt}</p>
                                    )}
                                  </td>

                                  <td className="py-2 text-center">
                                    <span className={`px-2 py-0.5 rounded-full text-[9px] font-black border ${
                                      u.status === "Active" ? "bg-emerald-50 border-emerald-200 text-emerald-700" : "bg-rose-50 border-rose-200 text-rose-700"
                                    }`}>
                                      {u.status}
                                    </span>
                                  </td>

                                  <td className="py-2 text-center px-3">
                                    <div className="flex justify-center gap-1 items-center">
                                      <button
                                        onClick={() => handleResetPasswordClick(u)}
                                        className="px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-[9px] font-bold text-slate-700 flex items-center gap-1 transition-colors"
                                        title="Reset Employee Password"
                                      >
                                        <Key size={10} className="text-slate-500" /> Reset
                                      </button>

                                      <button
                                        onClick={() => handleEditUserClick(u)}
                                        className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors"
                                        title="Edit Employee Account"
                                      >
                                        <Edit2 size={12} />
                                      </button>

                                      {u.status === "Inactive" ? (
                                        <button
                                          onClick={() => handleActivateUser(u.id)}
                                          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-emerald-600 transition-colors"
                                          title="Re-activate Employee Account"
                                        >
                                          <UserCheck size={12} />
                                        </button>
                                      ) : (
                                        <button
                                          onClick={() => handleDeleteUser(u.id)}
                                          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-rose-600 transition-colors"
                                          title="Disable Employee Account"
                                        >
                                          <UserX size={12} />
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>

                {/* Audit log user activity feed */}
                <div className="space-y-4 border-t border-slate-200 pt-6">
                  <div>
                    <h3 className="text-xs font-extrabold text-slate-950 uppercase tracking-wider">User Activity Audit Logs</h3>
                    <p className="text-[10px] text-slate-400 mt-0.5">Fulfillment log of all employee checkouts and adjustments</p>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
                    <div className="overflow-x-auto max-h-60 overflow-y-auto">
                      <table className="w-full text-[11.5px] border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 text-[9px] font-extrabold uppercase text-slate-400 tracking-wider bg-slate-50/70">
                            <th className="py-2 px-3 text-left">Timestamp</th>
                            <th className="py-2 text-left">User</th>
                            <th className="py-2 text-left">Role</th>
                            <th className="py-2 text-left">Action</th>
                            <th className="py-2 px-3 text-left">Details</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50 font-semibold text-slate-700">
                          {activityLogs.map(log => (
                            <tr key={log.id} className="hover:bg-slate-50/50 transition-colors">
                              <td className="py-2 px-3 font-mono text-[10px] text-slate-400">{log.timestamp}</td>
                              <td className="py-2 font-bold text-slate-800">{log.user}</td>
                              <td className="py-2 text-[10px] text-slate-500 font-bold">{log.role}</td>
                              <td className="py-2">
                                <span className="px-2 py-0.5 rounded-full text-[9px] font-black border bg-violet-50 border-violet-200 text-violet-700">
                                  {log.action}
                                </span>
                              </td>
                              <td className="py-2 px-3 text-slate-600 truncate max-w-xs font-medium" title={log.details}>
                                {log.details}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>

              </div>
            )}

            {/* TAB 5: ROLES & PERMISSIONS */}
            {activeTab === "permissions" && (
              <div className="space-y-6">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-950 uppercase tracking-wider">Roles & Permissions Matrix</h3>
                  <p className="text-xs text-slate-400">Configure permission grids mapping modules to standard retail roles</p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
                  <div className="overflow-x-auto">
                  <table className="w-full text-[11.5px] border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-[9px] font-extrabold uppercase text-slate-400 tracking-wider bg-slate-50/70">
                        <th className="py-2.5 px-3 w-1/3 text-left">Module Permissions</th>
                        {Object.keys(permissions).map(role => (
                          <th key={role} className="py-2.5 text-center">{role}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50 font-bold text-slate-700">
                      {["Billing", "Inventory", "Purchases", "Reports", "Settings", "Customers", "Suppliers"].map(perm => (
                        <tr key={perm} className="hover:bg-slate-50/50 transition-colors">
                          <td className="py-3 px-3 text-slate-800 font-extrabold">{perm} Module Access</td>
                          {Object.keys(permissions).map(role => (
                            <td key={role} className="py-3 text-center">
                              <input
                                type="checkbox"
                                checked={permissions[role][perm] || false}
                                onChange={() => handlePermissionToggle(role, perm)}
                                className="w-4 h-4 cursor-pointer accent-violet-600 border-slate-300 rounded focus:ring-violet-500"
                              />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 6: SECURITY & ACTIVE SESSIONS */}
            {activeTab === "sessions" && (
              <div className="space-y-6">
                {/* 2FA & Session Timeout Security Settings Cards */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-slate-50 border border-slate-200 p-5 rounded-2xl">
                  {/* Two-Factor Authentication Card */}
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-slate-900 font-extrabold text-xs">
                      <ShieldCheck className="text-emerald-500" size={18} />
                      <span>Two-Factor Authentication (2FA)</span>
                      {currentUser?.twoFactorEnabled ? (
                        <span className="bg-emerald-100 text-emerald-800 text-[9px] font-black px-2 py-0.5 rounded-full border border-emerald-200">
                          Enabled
                        </span>
                      ) : (
                        <span className="bg-slate-200 text-slate-700 text-[9px] font-bold px-2 py-0.5 rounded-full">
                          Disabled
                        </span>
                      )}
                    </div>

                    <p className="text-[11px] text-slate-500 font-medium">
                      Protect your POS account with Google Authenticator, Microsoft Authenticator, or 1Password TOTP.
                    </p>

                    {currentUser?.twoFactorEnabled ? (
                      <button
                        onClick={() => { setShowDisable2FAModal(true); setDisableErrorMsg(null); }}
                        className="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold rounded-xl border border-rose-200 transition-colors"
                      >
                        Disable 2FA Security
                      </button>
                    ) : (
                      <button
                        onClick={handleStart2FASetup}
                        disabled={twoFactorLoading}
                        className="px-3.5 py-2 bg-violet-600 hover:bg-violet-700 text-white text-xs font-extrabold rounded-xl shadow-xs transition-colors flex items-center gap-1.5"
                      >
                        <ShieldCheck size={14} />
                        <span>{twoFactorLoading ? "Generating Setup..." : "Enable 2FA Security"}</span>
                      </button>
                    )}
                  </div>

                  {/* Inactivity Session Timeout Config */}
                  <div className="space-y-3 border-t md:border-t-0 md:border-l border-slate-200 pt-4 md:pt-0 md:pl-6">
                    <div className="flex items-center gap-2 text-slate-900 font-extrabold text-xs">
                      <Clock className="text-amber-500" size={18} />
                      <span>Automatic Session Timeout</span>
                    </div>

                    <p className="text-[11px] text-slate-500 font-medium">
                      Automatically show a 60-second warning popup and log out after inactivity.
                    </p>

                    <div className="flex items-center gap-3">
                      <select
                        value={sessionTimeoutVal}
                        onChange={(e) => handleUpdateSessionTimeout(parseInt(e.target.value) || 30)}
                        className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-violet-500"
                      >
                        <option value={15}>15 Minutes Inactivity</option>
                        <option value={30}>30 Minutes Inactivity (Default)</option>
                        <option value={60}>60 Minutes Inactivity</option>
                        <option value={120}>120 Minutes Inactivity</option>
                      </select>
                      <span className="text-[10px] text-slate-400 font-semibold">Saved in Prisma</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-950 uppercase tracking-wider flex items-center gap-2">
                      <Laptop size={18} className="text-emerald-600" /> Active Devices & Sessions
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Monitor logged-in devices, active sessions, and multi-device authentication status
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={handleRevokeOtherSessions}
                      className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold px-3 py-2 rounded-lg border border-slate-200 flex items-center gap-1.5 transition-all cursor-pointer"
                    >
                      <LogOut size={13} />
                      Logout Other Devices
                    </button>

                    <button
                      onClick={handleLogoutAllDevices}
                      className="bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold px-3 py-2 rounded-lg border border-rose-200 flex items-center gap-1.5 transition-all cursor-pointer"
                    >
                      <LogOut size={13} />
                      Logout All Devices
                    </button>
                  </div>
                </div>

                {/* Sessions Cards List */}
                <div className="space-y-3">
                  {sessionsList.map(s => (
                    <div
                      key={s.id}
                      className={`p-4 rounded-xl border flex flex-col md:flex-row md:items-center justify-between gap-4 transition-all ${
                        s.isCurrentSession
                          ? "bg-emerald-50/40 border-emerald-200 ring-1 ring-emerald-200/60"
                          : "bg-white border-slate-200 hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-center gap-4">
                        <div
                          className={`w-11 h-11 rounded-xl flex items-center justify-center font-bold shrink-0 ${
                            s.isCurrentSession
                              ? "bg-emerald-500 text-white shadow-md shadow-emerald-500/20"
                              : "bg-slate-100 text-slate-600 border border-slate-200"
                          }`}
                        >
                          {s.device.toLowerCase().includes("phone") || s.device.toLowerCase().includes("iphone") ? (
                            <Smartphone size={20} />
                          ) : (
                            <Laptop size={20} />
                          )}
                        </div>

                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="font-bold text-slate-900 text-xs">{s.device}</h4>
                            {s.isCurrentSession && (
                              <span className="bg-emerald-100 text-emerald-800 text-[9px] font-black px-2 py-0.5 rounded-full border border-emerald-200 uppercase">
                                Current Device
                              </span>
                            )}
                            {s.rememberMe && (
                              <span className="bg-blue-50 text-blue-700 text-[9px] font-bold px-2 py-0.5 rounded-full border border-blue-200">
                                30-Day Session
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 mt-1">
                            <span>{s.browser}</span>
                            <span>•</span>
                            <span>IP: {s.ipAddress}</span>
                            <span>•</span>
                            <span>Last active: {new Date(s.lastActivity).toLocaleString()}</span>
                          </div>
                        </div>
                      </div>

                      {!s.isCurrentSession && (
                        <button
                          onClick={() => handleRevokeSession(s.id)}
                          className="px-3 py-1.5 bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-600 border border-slate-200 hover:border-rose-200 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 self-start md:self-auto cursor-pointer"
                        >
                          <LogOut size={13} />
                          Revoke Session
                        </button>
                      )}
                    </div>
                  ))}

                  {sessionsList.length === 0 && (
                    <div className="text-center py-8 text-slate-400 text-xs font-medium">
                      No active device sessions found.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 6: BACKUP & RESTORE */}
            {activeTab === "backup" && (
              <div className="space-y-6">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-950 uppercase tracking-wider">Database Backup & Restore</h3>
                  <p className="text-xs text-slate-400">Control cache snapshots, automated daily backups, and cloud sync status</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 font-semibold text-xs">
                  
                  {/* Manual export */}
                  <div className="p-5 border border-slate-200 rounded-xl bg-slate-50/40 flex flex-col justify-between h-44">
                    <div>
                      <h4 className="font-bold text-slate-900 text-xs">Download Database Backup</h4>
                      <p className="text-[10px] text-slate-400 mt-1 leading-normal">
                        Generates a local backup file containing all products, invoices, customers, and configurations. Save this safely.
                      </p>
                    </div>
                    
                    <button
                      onClick={handleExportBackup}
                      className="bg-violet-600 hover:bg-violet-700 text-white font-bold py-2 rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Download size={14} /> Export Backup File
                    </button>
                  </div>

                  {/* Manual Restore */}
                  <div className="p-5 border border-slate-200 rounded-xl bg-slate-50/40 flex flex-col justify-between h-44">
                    <div>
                      <h4 className="font-bold text-slate-900 text-xs">Upload & Restore Database</h4>
                      <p className="text-[10px] text-slate-400 mt-1 leading-normal">
                        Select a previously exported JSON backup file to restore. All current database records will be overwritten.
                      </p>
                    </div>
                    
                    <label className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-bold py-2 rounded-lg flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer text-center">
                      <Upload size={14} className="text-emerald-600" /> Upload JSON Backup
                      <input type="file" accept=".json" className="hidden" onChange={handleImportBackup} />
                    </label>
                  </div>

                </div>

                {/* Auto backing options */}
                <div className="space-y-4 border-t border-slate-100 pt-6">
                  <h4 className="font-bold text-slate-950 text-xs">Backup Schedules & Automation</h4>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    
                    {/* Auto Daily */}
                    <div className="flex items-center justify-between p-4 bg-slate-50 border border-slate-200 rounded-xl">
                      <div className="space-y-0.5">
                        <p className="font-bold text-slate-900 text-xs">Auto Daily Backups</p>
                        <p className="text-[10px] text-slate-400">Save cache snapshot backups daily</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAutoDailyBackup(!autoDailyBackup)}
                        className={`w-11 h-6 rounded-full p-1 transition-all ${autoDailyBackup ? "bg-emerald-500" : "bg-slate-300"}`}
                      >
                        <div className={`w-4 h-4 rounded-full bg-white transition-all ${autoDailyBackup ? "translate-x-5" : "translate-x-0"}`}></div>
                      </button>
                    </div>

                    {/* Auto Weekly */}
                    <div className="flex items-center justify-between p-4 bg-slate-50 border border-slate-200 rounded-xl">
                      <div className="space-y-0.5">
                        <p className="font-bold text-slate-900 text-xs">Auto Weekly Backups</p>
                        <p className="text-[10px] text-slate-400">Save cache snapshot backups weekly</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAutoWeeklyBackup(!autoWeeklyBackup)}
                        className={`w-11 h-6 rounded-full p-1 transition-all ${autoWeeklyBackup ? "bg-emerald-500" : "bg-slate-300"}`}
                      >
                        <div className={`w-4 h-4 rounded-full bg-white transition-all ${autoWeeklyBackup ? "translate-x-5" : "translate-x-0"}`}></div>
                      </button>
                    </div>

                  </div>

                  {/* Cloud status banner */}
                  <div className="flex items-center gap-3 p-3.5 bg-emerald-50 border border-emerald-100 rounded-xl text-emerald-800 text-xs font-bold">
                    <CloudBackupIcon className="text-emerald-600 animate-pulse shrink-0" />
                    <div>
                      <p>Cloud Server Synchronization Status</p>
                      <p className="text-[10px] text-emerald-600 font-semibold mt-0.5">{cloudBackupStatus}</p>
                    </div>
                  </div>
                </div>

              </div>
            )}

            {/* TAB 7: NOTIFICATION SETTINGS */}
            {activeTab === "notifications" && (
              <div className="space-y-6">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-950 uppercase tracking-wider">Alerts & Notification Triggers</h3>
                  <p className="text-xs text-slate-400">Configure stock thresholds and credit limit warnings parameters</p>
                </div>

                <div className="space-y-5 text-xs font-semibold text-slate-800">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                    
                    {/* Low stock */}
                    <div className="space-y-1">
                      <label className="text-slate-700 block font-bold">Low Stock Warning Threshold</label>
                      <p className="text-[10px] text-slate-400 leading-normal mb-1.5">
                        Trigger low stock alerts when quantity is less than or equal to this limit.
                      </p>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          value={lowStockAlert}
                          onChange={e => setLowStockAlert(parseInt(e.target.value) || 0)}
                          className="w-24 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-xs focus:outline-none"
                        />
                        <span className="text-slate-400 text-[10px]">units minimum</span>
                      </div>
                    </div>

                    {/* Expiry warnings */}
                    <div className="space-y-1">
                      <label className="text-slate-700 block font-bold">Product Expiry Notification Window</label>
                      <p className="text-[10px] text-slate-400 leading-normal mb-1.5">
                        Number of days before batch expiry to trigger warning alerts.
                      </p>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          value={expiryAlertWindow}
                          onChange={e => setExpiryAlertWindow(parseInt(e.target.value) || 0)}
                          className="w-24 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-xs focus:outline-none"
                        />
                        <span className="text-slate-400 text-[10px]">days before expiry</span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center border-t border-slate-100 pt-4">
                    
                    {/* Credit alerts */}
                    <div className="space-y-1">
                      <label className="text-slate-700 block font-bold">Credit Limit Warning Threshold</label>
                      <p className="text-[10px] text-slate-400 leading-normal mb-1.5">
                        Warning triggered when customer's outstanding balance reaches this percentage of their limit.
                      </p>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          value={creditLimitThreshold}
                          onChange={e => setCreditLimitThreshold(parseInt(e.target.value) || 0)}
                          className="w-24 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-xs focus:outline-none"
                        />
                        <span className="text-slate-400 text-[10px]">% utilization</span>
                      </div>
                    </div>
                  </div>

                  {/* Summary updates alerts toggles */}
                  <div className="space-y-3.5 border-t border-slate-100 pt-6">
                    <h4 className="font-bold text-slate-950 text-xs">Sales digests & Purchases approvals alerts</h4>
                    
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      
                      {/* Daily Sales update */}
                      <div className="flex items-center justify-between p-4 bg-slate-50 border border-slate-200 rounded-xl">
                        <div className="space-y-0.5">
                          <p className="font-bold text-slate-900 text-xs">Daily Sales Summary</p>
                          <p className="text-[10px] text-slate-400 font-sans">Receive daily emails detailing checkout totals</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setDailySalesSummary(!dailySalesSummary)}
                          className={`w-11 h-6 rounded-full p-1 transition-all ${dailySalesSummary ? "bg-emerald-500" : "bg-slate-300"}`}
                        >
                          <div className={`w-4 h-4 rounded-full bg-white transition-all ${dailySalesSummary ? "translate-x-5" : "translate-x-0"}`}></div>
                        </button>
                      </div>

                      {/* Purchase Approval update */}
                      <div className="flex items-center justify-between p-4 bg-slate-50 border border-slate-200 rounded-xl">
                        <div className="space-y-0.5">
                          <p className="font-bold text-slate-900 text-xs">Purchase Approval Alerts</p>
                          <p className="text-[10px] text-slate-400 font-sans">Alerts managers when purchase orders require budget releases</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPurchaseApprovalAlert(!purchaseApprovalAlert)}
                          className={`w-11 h-6 rounded-full p-1 transition-all ${purchaseApprovalAlert ? "bg-emerald-500" : "bg-slate-300"}`}
                        >
                          <div className={`w-4 h-4 rounded-full bg-white transition-all ${purchaseApprovalAlert ? "translate-x-5" : "translate-x-0"}`}></div>
                        </button>
                      </div>

                    </div>
                  </div>

                </div>
              </div>
            )}

            {/* TAB 8: PAYROLL SETTINGS */}
            {activeTab === "payroll" && (
              <div className="space-y-6">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-950 uppercase tracking-wider">Payroll Settings</h3>
                    <p className="text-xs text-slate-400">Statutory PF / ESI / Professional Tax / TDS rates applied when running payroll</p>
                  </div>
                  <button
                    type="button"
                    onClick={handleSavePayrollSettings}
                    disabled={payrollSaving || payrollLoading}
                    className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold rounded-xl shadow-md shadow-violet-600/20 cursor-pointer flex items-center gap-2 disabled:opacity-60"
                  >
                    <Save size={14} /> {payrollSaving ? "Saving..." : "Save Payroll Settings"}
                  </button>
                </div>

                {payrollError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2 font-semibold">
                    <AlertTriangle size={16} className="shrink-0" />
                    <span>{payrollError}</span>
                  </div>
                )}

                {payrollLoading ? (
                  <p className="text-xs text-slate-400 text-center py-8">Loading payroll settings...</p>
                ) : (
                  <div className="space-y-5 text-xs font-semibold text-slate-800">
                    {/* Provident Fund */}
                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-bold text-slate-900 text-xs">Provident Fund (PF)</p>
                          <p className="text-[10px] text-slate-400 mt-0.5">Deducted from Basic Salary; employer contributes separately as a company cost</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPfEnabled(!pfEnabled)}
                          className={`w-11 h-6 rounded-full p-1 transition-all shrink-0 ${pfEnabled ? "bg-emerald-500" : "bg-slate-300"}`}
                        >
                          <div className={`w-4 h-4 rounded-full bg-white transition-all ${pfEnabled ? "translate-x-5" : "translate-x-0"}`}></div>
                        </button>
                      </div>
                      {pfEnabled && (
                        <div className="grid grid-cols-2 gap-4 pt-1">
                          <div className="space-y-1">
                            <label className="text-slate-600">Employee Rate (%)</label>
                            <input
                              type="number" step="0.01" min="0" max="100"
                              value={pfEmployeeRate}
                              onChange={e => setPfEmployeeRate(parseFloat(e.target.value) || 0)}
                              className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 font-mono focus:outline-none"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-slate-600">Employer Rate (%)</label>
                            <input
                              type="number" step="0.01" min="0" max="100"
                              value={pfEmployerRate}
                              onChange={e => setPfEmployerRate(parseFloat(e.target.value) || 0)}
                              className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 font-mono focus:outline-none"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* ESI */}
                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-bold text-slate-900 text-xs">Employee State Insurance (ESI)</p>
                          <p className="text-[10px] text-slate-400 mt-0.5">Applies only when Gross Earnings is at or below the wage threshold</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEsiEnabled(!esiEnabled)}
                          className={`w-11 h-6 rounded-full p-1 transition-all shrink-0 ${esiEnabled ? "bg-emerald-500" : "bg-slate-300"}`}
                        >
                          <div className={`w-4 h-4 rounded-full bg-white transition-all ${esiEnabled ? "translate-x-5" : "translate-x-0"}`}></div>
                        </button>
                      </div>
                      {esiEnabled && (
                        <div className="grid grid-cols-2 gap-4 pt-1">
                          <div className="space-y-1">
                            <label className="text-slate-600">Employee Rate (%)</label>
                            <input
                              type="number" step="0.01" min="0" max="100"
                              value={esiEmployeeRate}
                              onChange={e => setEsiEmployeeRate(parseFloat(e.target.value) || 0)}
                              className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 font-mono focus:outline-none"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-slate-600">Gross Wage Threshold (₹)</label>
                            <input
                              type="number" min="0"
                              value={esiThreshold}
                              onChange={e => setEsiThreshold(parseFloat(e.target.value) || 0)}
                              className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 font-mono focus:outline-none"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* TDS */}
                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-bold text-slate-900 text-xs">TDS on Salaries</p>
                          <p className="text-[10px] text-slate-400 mt-0.5">Flat rate applied to Gross Earnings (simplified MVP calculation, not annual slab-based)</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setTdsEnabled(!tdsEnabled)}
                          className={`w-11 h-6 rounded-full p-1 transition-all shrink-0 ${tdsEnabled ? "bg-emerald-500" : "bg-slate-300"}`}
                        >
                          <div className={`w-4 h-4 rounded-full bg-white transition-all ${tdsEnabled ? "translate-x-5" : "translate-x-0"}`}></div>
                        </button>
                      </div>
                      {tdsEnabled && (
                        <div className="grid grid-cols-2 gap-4 pt-1">
                          <div className="space-y-1">
                            <label className="text-slate-600">Default Rate (%)</label>
                            <input
                              type="number" step="0.01" min="0" max="100"
                              value={tdsDefaultRate}
                              onChange={e => setTdsDefaultRate(parseFloat(e.target.value) || 0)}
                              className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 font-mono focus:outline-none"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Professional Tax Slabs */}
                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-bold text-slate-900 text-xs">Professional Tax Slabs</p>
                          <p className="text-[10px] text-slate-400 mt-0.5">Ordered by "Gross Up To" - leave the last slab's amount blank for "and above"</p>
                        </div>
                        <button
                          type="button"
                          onClick={addTaxSlab}
                          className="px-3 py-1.5 bg-violet-600 hover:bg-violet-700 text-white text-[10px] font-bold rounded-lg cursor-pointer flex items-center gap-1"
                        >
                          <Plus size={12} /> Add Slab
                        </button>
                      </div>

                      {professionalTaxSlabs.length === 0 ? (
                        <p className="text-[11px] text-slate-400 py-2">No slabs configured - Professional Tax will be ₹0 for all employees.</p>
                      ) : (
                        <div className="space-y-2 pt-1">
                          {professionalTaxSlabs.map((slab, idx) => (
                            <div key={idx} className="flex items-center gap-2">
                              <div className="flex-1 space-y-1">
                                <label className="text-[10px] text-slate-500">Gross Up To (₹, blank = no limit)</label>
                                <input
                                  type="number" min="0"
                                  value={slab.upTo ?? ""}
                                  onChange={e => updateTaxSlab(idx, "upTo", e.target.value === "" ? null : parseFloat(e.target.value))}
                                  placeholder="No limit"
                                  className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 font-mono focus:outline-none"
                                />
                              </div>
                              <div className="flex-1 space-y-1">
                                <label className="text-[10px] text-slate-500">Tax Amount (₹)</label>
                                <input
                                  type="number" min="0"
                                  value={slab.tax}
                                  onChange={e => updateTaxSlab(idx, "tax", parseFloat(e.target.value) || 0)}
                                  className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 font-mono focus:outline-none"
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => removeTaxSlab(idx)}
                                className="mt-4 p-2 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

          </div>

        </div>

        </div>
        </div>
      </div>

      {/* MODAL: WAREHOUSE ADD/EDIT */}
      {showWhModal && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-slate-100 animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50 rounded-t-2xl">
              <h3 className="font-black text-sm text-slate-900">{editingWhId ? "Edit Warehouse Outlet" : "Register Warehouse Outlet"}</h3>
              <button onClick={() => setShowWhModal(false)} className="p-1 hover:bg-slate-200 rounded-lg text-slate-400">
                <X size={15} />
              </button>
            </div>
            
            <form onSubmit={handleSaveWarehouse} className="p-6 space-y-4 text-xs font-sans">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-extrabold uppercase text-slate-400">Warehouse Name *</label>
                  <input
                    required
                    type="text"
                    value={whName}
                    onChange={e => setWhName(e.target.value)}
                    placeholder="e.g. Warehouse C"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-extrabold uppercase text-slate-400">Fulfillment Manager</label>
                  <input
                    type="text"
                    value={whManager}
                    onChange={e => setWhManager(e.target.value)}
                    placeholder="Manager name"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-extrabold uppercase text-slate-400">Contact Phone</label>
                  <input
                    type="text"
                    value={whPhone}
                    onChange={e => setWhPhone(e.target.value)}
                    placeholder="Phone number"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-extrabold uppercase text-slate-400">Storage Capacity (Units)</label>
                  <input
                    type="number"
                    value={whCapacity}
                    onChange={e => setWhCapacity(parseInt(e.target.value) || 0)}
                    placeholder="e.g. 50000"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-extrabold uppercase text-slate-400">Physical Location</label>
                <input
                  type="text"
                  value={whLocation}
                  onChange={e => setWhLocation(e.target.value)}
                  placeholder="e.g. Industrial Area Phase 2"
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-4 items-center">
                <div className="space-y-1">
                  <label className="text-[10px] font-extrabold uppercase text-slate-400">Operational Status</label>
                  <select
                    value={whStatus}
                    onChange={e => setWhStatus(e.target.value as WarehouseItem["status"])}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-semibold focus:outline-none"
                  >
                    <option>Active</option>
                    <option>Inactive</option>
                  </select>
                </div>

                <div className="flex items-center gap-2 mt-4">
                  <input
                    type="checkbox"
                    id="wh-default-chk"
                    checked={whIsDefault}
                    onChange={e => setWhIsDefault(e.target.checked)}
                    className="w-4 h-4 cursor-pointer accent-slate-900"
                  />
                  <label htmlFor="wh-default-chk" className="font-bold text-slate-700 cursor-pointer select-none">
                    Set as Default Hub
                  </label>
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowWhModal(false)}
                  className="flex-1 border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs py-2.5 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 bg-violet-600 hover:bg-violet-700 text-white font-bold text-xs py-2.5 rounded-xl"
                >
                  Save Warehouse
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: USER ADD/EDIT */}
      {showUsrModal && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg border border-slate-100 animate-in zoom-in-95 duration-200 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
              <div>
                <h3 className="font-black text-sm text-slate-900 flex items-center gap-2">
                  <UserPlus size={16} className="text-emerald-600" />
                  {editingUsrId ? "Edit Employee Account" : "Create New Employee Account"}
                </h3>
                <p className="text-[10px] text-slate-400 font-medium mt-0.5">
                  {editingUsrId ? "Update employee contact, employee ID, and access role" : "Fill details to generate a new employee credential account"}
                </p>
              </div>
              <button onClick={() => setShowUsrModal(false)} className="p-1.5 hover:bg-slate-200 rounded-lg text-slate-400 transition-colors">
                <X size={16} />
              </button>
            </div>
            
            <form onSubmit={handleSaveUser} className="p-6 space-y-4 text-xs font-sans max-h-[85vh] overflow-y-auto">
              {usrFormError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs font-bold flex items-center gap-2 animate-in fade-in duration-200">
                  <AlertTriangle size={15} className="shrink-0 text-rose-600" />
                  <span>{usrFormError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-extrabold uppercase text-slate-500">Full Name *</label>
                  <input
                    required
                    type="text"
                    value={usrName}
                    onChange={e => setUsrName(e.target.value)}
                    placeholder="e.g. S. Sharma"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-extrabold uppercase text-slate-500">Email Address *</label>
                  <input
                    required
                    type="email"
                    value={usrEmail}
                    onChange={e => setUsrEmail(e.target.value)}
                    placeholder="e.g. sharma@billmaster.com"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-extrabold uppercase text-slate-500">Phone Number</label>
                  <input
                    type="text"
                    value={usrPhone}
                    onChange={e => setUsrPhone(e.target.value)}
                    placeholder="e.g. +91 98765 43210"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-extrabold uppercase text-slate-500">Employee ID</label>
                  <input
                    type="text"
                    value={usrEmployeeCode}
                    onChange={e => setUsrEmployeeCode(e.target.value)}
                    placeholder="Auto-generated if empty (EMP-00x)"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-extrabold uppercase text-slate-500">System Access Role *</label>
                  <select
                    value={usrRoleId}
                    onChange={e => {
                      const selectedId = e.target.value;
                      setUsrRoleId(selectedId);
                      const found = rolesList.find(r => r.id === selectedId);
                      if (found) setUsrRoleName(found.name);
                    }}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500"
                  >
                    {rolesList.length > 0 ? (
                      rolesList.map(r => (
                        <option key={r.id} value={r.id}>{r.name}</option>
                      ))
                    ) : (
                      <>
                        <option value="">Admin</option>
                        <option value="">Manager</option>
                        <option value="">Cashier</option>
                        <option value="">Inventory Staff</option>
                        <option value="">Accountant</option>
                      </>
                    )}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-extrabold uppercase text-slate-500">Account Status</label>
                  <select
                    value={usrStatus}
                    onChange={e => setUsrStatus(e.target.value as "Active" | "Inactive")}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500"
                  >
                    <option value="Active">Active (Permit Login)</option>
                    <option value="Inactive">Inactive (Disabled)</option>
                  </select>
                </div>
              </div>

              {!editingUsrId && (
                <div className="space-y-4 pt-2 border-t border-slate-100">
                  <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-[10px] text-slate-500 font-medium">
                    <p className="font-bold text-slate-800 flex items-center gap-1.5 mb-0.5">
                      <Lock size={12} className="text-emerald-600" /> Password Credentials
                    </p>
                    Set a initial password (minimum 8 characters). Passwords are encrypted with bcrypt (10 rounds).
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-[10px] font-extrabold uppercase text-slate-500">Password *</label>
                      <div className="relative">
                        <input
                          required
                          type={showPassword ? "text" : "password"}
                          value={usrPassword}
                          onChange={e => setUsrPassword(e.target.value)}
                          placeholder="Min. 8 characters"
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500 pr-9"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                        >
                          {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-extrabold uppercase text-slate-500">Confirm Password *</label>
                      <div className="relative">
                        <input
                          required
                          type={showConfirmPassword ? "text" : "password"}
                          value={usrConfirmPassword}
                          onChange={e => setUsrConfirmPassword(e.target.value)}
                          placeholder="Re-enter password"
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500 pr-9"
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                        >
                          {showConfirmPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowUsrModal(false)}
                  className="flex-1 border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs py-2.5 rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingUsr}
                  className="flex-1 bg-violet-600 hover:bg-violet-700 text-white font-bold text-xs py-2.5 rounded-xl shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {isSubmittingUsr ? (
                    <span>Saving Account...</span>
                  ) : (
                    <>
                      <Check size={15} />
                      <span>{editingUsrId ? "Save Account Details" : "Create Account"}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: RESET PASSWORD */}
      {showResetModal && resetTargetUser && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-slate-100 animate-in zoom-in-95 duration-200 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
              <h3 className="font-black text-sm text-slate-900 flex items-center gap-2">
                <Key size={16} className="text-amber-600" />
                Reset Employee Password
              </h3>
              <button onClick={() => setShowResetModal(false)} className="p-1.5 hover:bg-slate-200 rounded-lg text-slate-400 transition-colors">
                <X size={15} />
              </button>
            </div>
            
            <form onSubmit={handleSavePasswordReset} className="p-6 space-y-4 text-xs font-sans">
              {resetFormError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs font-bold flex items-center gap-2 animate-in fade-in duration-200">
                  <AlertTriangle size={15} className="shrink-0 text-rose-600" />
                  <span>{resetFormError}</span>
                </div>
              )}

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-slate-600 text-xs font-medium space-y-1">
                <p>Employee Account: <b className="text-slate-900 font-bold">{resetTargetUser.name}</b></p>
                <p className="text-[10px] text-slate-400 font-mono">Email: {resetTargetUser.email} • ID: {resetTargetUser.employeeCode}</p>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-extrabold uppercase text-slate-500">New Password *</label>
                <div className="relative">
                  <input
                    required
                    type={showResetNewPassword ? "text" : "password"}
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                    placeholder="Enter new strong password (min 8 chars)"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500 pr-9"
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetNewPassword(!showResetNewPassword)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showResetNewPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-extrabold uppercase text-slate-500">Confirm New Password *</label>
                <div className="relative">
                  <input
                    required
                    type={showResetConfirmPassword ? "text" : "password"}
                    value={resetConfirmPassword}
                    onChange={e => setResetConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500 pr-9"
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetConfirmPassword(!showResetConfirmPassword)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showResetConfirmPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </div>

              <div className="flex gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowResetModal(false)}
                  className="flex-1 border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs py-2.5 rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingReset}
                  className="flex-1 bg-violet-600 hover:bg-violet-700 text-white font-bold text-xs py-2.5 rounded-xl shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {isSubmittingReset ? (
                    <span>Updating Password...</span>
                  ) : (
                    <>
                      <Check size={15} />
                      <span>Save New Password</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ENABLE 2FA SETUP */}
      {show2FAModal && twoFactorSetupData && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-slate-100 p-6 space-y-4 animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                <ShieldCheck size={18} className="text-emerald-500" /> Enable Two-Factor Authentication
              </h3>
              <button onClick={() => setShow2FAModal(false)} className="text-slate-400 hover:text-slate-600">
                <X size={16} />
              </button>
            </div>

            <p className="text-xs text-slate-500">
              1. Scan this QR code with <strong>Google Authenticator</strong> or <strong>Microsoft Authenticator</strong>:
            </p>

            <div className="flex justify-center py-2 bg-slate-50 border border-slate-200 rounded-xl">
              <img src={twoFactorSetupData.qrCodeUrl} alt="2FA QR Code" className="w-44 h-44 rounded-lg shadow-sm" />
            </div>

            <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 text-center">
              <span className="text-[10px] text-slate-400 font-bold uppercase block">Secret Key (Manual Entry)</span>
              <span className="font-mono text-xs font-bold text-slate-800 tracking-wider select-all">{twoFactorSetupData.secret}</span>
            </div>

            <div className="space-y-1">
              <span className="text-[10px] text-slate-400 font-bold uppercase block">Recovery Backup Codes (Save Somewhere Safe)</span>
              <div className="grid grid-cols-4 gap-1 font-mono text-[10px] font-bold text-slate-700 bg-slate-100 p-2 rounded-xl text-center">
                {twoFactorSetupData.backupCodes.map((code, idx) => (
                  <span key={idx} className="bg-white px-1 py-0.5 rounded border border-slate-200">{code}</span>
                ))}
              </div>
            </div>

            {twoFactorErrorMsg && (
              <p className="text-xs font-bold text-rose-600 bg-rose-50 border border-rose-200 p-2 rounded-xl">{twoFactorErrorMsg}</p>
            )}

            {twoFactorSuccessMsg && (
              <p className="text-xs font-bold text-emerald-600 bg-emerald-50 border border-emerald-200 p-2 rounded-xl">{twoFactorSuccessMsg}</p>
            )}

            <form onSubmit={handleConfirm2FAVerify} className="space-y-3 pt-2 border-t border-slate-100">
              <label className="block text-xs font-bold text-slate-700">
                2. Enter 6-digit Code from Authenticator App to Activate:
              </label>
              <input
                type="text"
                required
                maxLength={6}
                value={twoFactorVerifyToken}
                onChange={(e) => setTwoFactorVerifyToken(e.target.value)}
                placeholder="123456"
                className="w-full text-center tracking-widest font-mono font-bold text-lg py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-violet-500"
              />

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShow2FAModal(false)}
                  className="flex-1 py-2 text-xs font-bold text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={twoFactorLoading}
                  className="flex-1 py-2 text-xs font-extrabold text-white bg-violet-600 hover:bg-violet-700 rounded-xl shadow-sm flex items-center justify-center gap-1.5"
                >
                  {twoFactorLoading ? "Activating..." : "Activate 2FA"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: DISABLE 2FA */}
      {showDisable2FAModal && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-slate-100 p-6 space-y-4 animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2 text-rose-600">
                <ShieldCheck size={18} /> Disable Two-Factor Authentication
              </h3>
              <button onClick={() => setShowDisable2FAModal(false)} className="text-slate-400 hover:text-slate-600">
                <X size={16} />
              </button>
            </div>

            {disableErrorMsg && (
              <p className="text-xs font-bold text-rose-600 bg-rose-50 border border-rose-200 p-2 rounded-xl">{disableErrorMsg}</p>
            )}

            <form onSubmit={handleDisable2FA} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Current Password</label>
                <input
                  type="password"
                  required
                  value={disablePassword}
                  onChange={(e) => setDisablePassword(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">6-digit Authenticator 2FA Code</label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={disableToken}
                  onChange={(e) => setDisableToken(e.target.value)}
                  placeholder="123456"
                  className="w-full font-mono font-bold text-center tracking-widest bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none"
                />
              </div>

              <div className="flex gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowDisable2FAModal(false)}
                  className="flex-1 py-2 text-xs font-bold text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={disableLoading}
                  className="flex-1 py-2 text-xs font-extrabold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-sm"
                >
                  {disableLoading ? "Disabling..." : "Confirm Disable"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </SidebarLayout>
  );
}

// Simple custom component to replace missing cloud icon
function CloudBackupIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M17.5 19A3.5 3.5 0 0 0 21 15.5c0-2.79-2.54-4.5-5-4.5-.47 0-.89.09-1.3.26A7 7 0 0 0 1 11.5C1 15.09 3.91 18 7.5 18H17" />
      <polyline points="16 16 12 12 8 16" />
      <line x1="12" y1="12" x2="12" y2="21" />
    </svg>
  );
}
