"use client";

import React, { useState, useEffect, useMemo } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import EmployeeModuleTabs from "@/components/EmployeeModuleTabs";
import AttendanceViewSwitch from "@/components/AttendanceViewSwitch";
import {
  CalendarCheck,
  Calendar as CalendarIcon,
  Search,
  Save,
  Edit,
  Plus,
  RefreshCw,
  AlertCircle,
  X,
  FileSpreadsheet,
} from "lucide-react";
import { ATTENDANCE_STATUSES, AttendanceStatus, hasNoTimes } from "@/lib/attendanceStatus";

// Local (browser) calendar date as YYYY-MM-DD. toISOString() would give the UTC date,
// which is "yesterday" in India between 00:00 and 05:30.
function todayLocal(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const FULL_DAY_TIMES = { checkInTime: "09:00", checkOutTime: "18:00" };
const HALF_DAY_TIMES = { checkInTime: "09:00", checkOutTime: "13:30" }; // 4.5 hours

// Times to use after a status change. Default times follow the status (full day vs half day);
// times the user typed by hand are kept.
function timesForStatus(status: AttendanceStatus, checkInTime: string, checkOutTime: string) {
  if (hasNoTimes(status)) return { checkInTime: "", checkOutTime: "" };
  const isUntouched =
    (!checkInTime && !checkOutTime) ||
    [FULL_DAY_TIMES, HALF_DAY_TIMES].some((t) => t.checkInTime === checkInTime && t.checkOutTime === checkOutTime);
  if (!isUntouched) return { checkInTime, checkOutTime };
  return status === "Half Day" ? HALF_DAY_TIMES : FULL_DAY_TIMES;
}

const STATUS_BUTTON_STYLES: Record<AttendanceStatus, { active: string; hover: string }> = {
  Present: { active: "bg-violet-600 text-white", hover: "hover:bg-emerald-50 hover:text-emerald-700" },
  Absent: { active: "bg-rose-600 text-white", hover: "hover:bg-rose-50 hover:text-rose-700" },
  "Half Day": { active: "bg-amber-500 text-white", hover: "hover:bg-amber-50 hover:text-amber-700" },
  Leave: { active: "bg-violet-600 text-white", hover: "hover:bg-violet-50 hover:text-violet-700" },
  "Week Off": { active: "bg-slate-600 text-white", hover: "hover:bg-slate-100 hover:text-slate-700" },
  Holiday: { active: "bg-sky-600 text-white", hover: "hover:bg-sky-50 hover:text-sky-700" },
};

interface EmployeeOption {
  id: string;
  name: string;
  employeeCode: string;
  department: string;
  designation: string;
}

interface AttendanceRecord {
  id: string;
  date: string;
  userId: string;
  employeeCode: string;
  employeeName: string;
  department: string;
  designation: string;
  status: AttendanceStatus;
  checkInTime?: string;
  checkOutTime?: string;
  workingHours?: number;
  notes?: string;
}

interface BulkRowState {
  userId: string;
  status: AttendanceStatus | ""; // "" = not marked yet

  checkInTime: string;
  checkOutTime: string;
  notes: string;
}

export default function EmployeeAttendancePage() {
  const [selectedDate, setSelectedDate] = useState<string>(todayLocal());
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [summary, setSummary] = useState({
    totalRecords: 0,
    present: 0,
    absent: 0,
    halfDay: 0,
    leave: 0,
    weekOff: 0,
    holiday: 0,
  });
  const [loading, setLoading] = useState(true);
  const [savingBulk, setSavingBulk] = useState(false);

  // Filters
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedEmployeeFilter, setSelectedEmployeeFilter] = useState("All");
  const [selectedStatusFilter, setSelectedStatusFilter] = useState("All");
  const [viewMode, setViewMode] = useState<"bulk" | "list">("bulk");

  // Bulk Attendance State
  const [bulkRows, setBulkRows] = useState<Record<string, BulkRowState>>({});

  // Single Modal State
  const [showSingleModal, setShowSingleModal] = useState(false);
  const [editingRecord, setEditingRecord] = useState<AttendanceRecord | null>(null);
  const [singleForm, setSingleForm] = useState({
    userId: "",
    date: todayLocal(),
    status: "Present" as AttendanceStatus,
    checkInTime: "09:00",
    checkOutTime: "18:00",
    notes: "",
  });
  const [formError, setFormError] = useState("");
  const [submittingSingle, setSubmittingSingle] = useState(false);

  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    fetchAttendance();
  }, [selectedDate, selectedEmployeeFilter, selectedStatusFilter]);

  const fetchAttendance = async () => {
    setLoading(true);
    setErrorMessage("");
    try {
      const query = new URLSearchParams();
      if (selectedDate) query.set("date", selectedDate);
      if (selectedEmployeeFilter !== "All") query.set("userId", selectedEmployeeFilter);
      if (selectedStatusFilter !== "All") query.set("status", selectedStatusFilter);

      const res = await fetch(`/api/attendance?${query.toString()}`);
      const data = await res.json();

      if (!res.ok) {
        setErrorMessage(data.error || data.message || "Failed to load attendance data");
        setRecords([]);
        return;
      }

      setRecords(data.records || []);
      setSummary(data.summary || { totalRecords: 0, present: 0, absent: 0, halfDay: 0, leave: 0, weekOff: 0, holiday: 0 });
      setEmployees(data.employees || []);

      // Initialize Bulk Rows map based on employees and existing records
      const initialBulkMap: Record<string, BulkRowState> = {};
      const existingMap = new Map<string, AttendanceRecord>(
        (data.records || []).map((r: AttendanceRecord) => [r.userId, r])
      );

      (data.employees || []).forEach((emp: EmployeeOption) => {
        const rec = existingMap.get(emp.id);
        initialBulkMap[emp.id] = {
          userId: emp.id,
          status: rec ? rec.status : "",
          checkInTime: rec?.checkInTime || "09:00",
          checkOutTime: rec?.checkOutTime || "18:00",
          notes: rec?.notes || "",
        };
      });

      setBulkRows(initialBulkMap);
    } catch (err: any) {
      console.error("Error fetching attendance:", err);
      setErrorMessage("An unexpected error occurred while loading attendance records.");
    } finally {
      setLoading(false);
    }
  };

  const applyStatus = (row: BulkRowState | undefined, userId: string, status: AttendanceStatus): BulkRowState => ({
    userId,
    notes: row?.notes || "",
    status,
    ...timesForStatus(status, row?.checkInTime || "", row?.checkOutTime || ""),
  });

  const handleBulkStatusChange = (userId: string, status: AttendanceStatus) => {
    setBulkRows((prev) => ({ ...prev, [userId]: applyStatus(prev[userId], userId, status) }));
  };

  // Set a status for every employee that is not marked yet (e.g. a Sunday or public holiday).
  const handleMarkAllUnmarked = (status: AttendanceStatus) => {
    setBulkRows((prev) => {
      const next = { ...prev };
      for (const emp of employees) {
        if (!next[emp.id] || next[emp.id].status === "") {
          next[emp.id] = applyStatus(next[emp.id], emp.id, status);
        }
      }
      return next;
    });
  };

  const markedCount = Object.values(bulkRows).filter((r) => r.status !== "").length;
  const unmarkedCount = Object.values(bulkRows).length - markedCount;

  const handleSaveBulkAttendance = async () => {
    if (markedCount === 0) {
      alert("Mark at least one employee before saving.");
      return;
    }
    setSavingBulk(true);
    try {
      // Only rows that were actually marked are saved; "Not marked" rows are left untouched.
      const items = Object.values(bulkRows)
        .filter((row) => row.status !== "")
        .map((row) => ({
          userId: row.userId,
          status: row.status,
          checkInTime: row.checkInTime || null,
          checkOutTime: row.checkOutTime || null,
          notes: row.notes || null,
        }));

      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: selectedDate,
          items,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save daily attendance");

      await fetchAttendance();
      alert(
        `Attendance for ${selectedDate} saved for ${items.length} employee(s).` +
          (unmarkedCount > 0
            ? `\n${unmarkedCount} employee(s) were left unmarked and NOT saved. Payroll treats unmarked days as unpaid absence.`
            : "")
      );
    } catch (err: any) {
      alert(err.message || "Failed to save bulk attendance");
    } finally {
      setSavingBulk(false);
    }
  };

  const openAddSingleModal = () => {
    setEditingRecord(null);
    setSingleForm({
      userId: employees.length > 0 ? employees[0].id : "",
      date: selectedDate,
      status: "Present",
      checkInTime: "09:00",
      checkOutTime: "18:00",
      notes: "",
    });
    setFormError("");
    setShowSingleModal(true);
  };

  const openEditSingleModal = (rec: AttendanceRecord) => {
    setEditingRecord(rec);
    setSingleForm({
      userId: rec.userId,
      date: rec.date,
      status: rec.status,
      checkInTime: rec.checkInTime || "09:00",
      checkOutTime: rec.checkOutTime || "18:00",
      notes: rec.notes || "",
    });
    setFormError("");
    setShowSingleModal(true);
  };

  const handleSubmitSingleForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");

    if (!singleForm.userId) {
      setFormError("Please select an employee.");
      return;
    }

    if (singleForm.checkInTime && singleForm.checkOutTime) {
      if (singleForm.checkOutTime < singleForm.checkInTime) {
        setFormError("Check-out time cannot be earlier than check-in time.");
        return;
      }
    }

    setSubmittingSingle(true);
    try {
      const url = editingRecord ? `/api/attendance/${editingRecord.id}` : "/api/attendance";
      const method = editingRecord ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(singleForm),
      });

      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || "Failed to save attendance");

      setShowSingleModal(false);
      await fetchAttendance();
    } catch (err: any) {
      setFormError(err.message || "Failed to save attendance record.");
    } finally {
      setSubmittingSingle(false);
    }
  };

  // Filtered employees for bulk table search
  const filteredEmployeesList = useMemo(() => {
    return employees.filter((emp) => {
      const matchesSearch =
        !searchTerm ||
        emp.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        emp.employeeCode.toLowerCase().includes(searchTerm.toLowerCase()) ||
        emp.department.toLowerCase().includes(searchTerm.toLowerCase());

      const matchesEmployee =
        selectedEmployeeFilter === "All" || emp.id === selectedEmployeeFilter;

      return matchesSearch && matchesEmployee;
    });
  }, [employees, searchTerm, selectedEmployeeFilter]);

  return (
    <SidebarLayout title="Employee Attendance">
      <div className="bm-page">
        <PageHeader title="Daily Employee Attendance" subtitle="Mark and track daily staff check-ins, check-outs, working hours, and leave status">
          <AttendanceViewSwitch /><button
              onClick={openAddSingleModal}
              className="h-8 px-3 rounded-lg border border-slate-200 text-[11.5px] font-bold text-slate-600 hover:bg-slate-50 flex items-center gap-1.5 bg-white"
            >
              <Plus size={12} className="text-slate-400" /> Mark Individual
            </button><button
              onClick={handleSaveBulkAttendance}
              disabled={savingBulk}
              className="h-8 px-3.5 rounded-lg text-white text-[11.5px] font-bold flex items-center gap-1.5 transition-all bg-violet-600 hover:bg-violet-700 active:scale-95"
            >
              <Save size={12} />
              {savingBulk ? "Saving..." : `Save Daily Attendance (${markedCount} marked)`}
            </button>
        </PageHeader>
        <EmployeeModuleTabs />
        <div className="bm-page-body">
        


        {errorMessage && (
          <div className="p-4 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center justify-between shadow-sm">
            <div className="flex items-center gap-2 font-bold">
              <AlertCircle size={16} className="shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <button onClick={() => fetchAttendance()} className="underline font-extrabold hover:text-rose-900 cursor-pointer">
              Retry
            </button>
          </div>
        )}

        {/* Aggregate Stat Bar */}
        <div className="bm-stats">
          <span><b className="text-[13px] text-slate-900">{employees.length}</b> total staff</span>
          <span className="w-px h-4 bg-slate-200" />
          <span className="text-emerald-700"><b className="text-[13px]">{summary.present}</b> present</span>
          <span className="w-px h-4 bg-slate-200" />
          <span className="text-rose-600"><b className="text-[13px]">{summary.absent}</b> absent</span>
          <span className="w-px h-4 bg-slate-200" />
          <span className="text-amber-700"><b className="text-[13px]">{summary.halfDay}</b> half day</span>
          <span className="w-px h-4 bg-slate-200" />
          <span><b className="text-[13px] text-slate-900">{summary.leave}</b> on leave</span>
          <span className="w-px h-4 bg-slate-200" />
          <span><b className="text-[13px] text-slate-900">{summary.weekOff}</b> week off</span>
          <span className="w-px h-4 bg-slate-200" />
          <span className="text-sky-700"><b className="text-[13px]">{summary.holiday}</b> holiday</span>
          {unmarkedCount > 0 && (
            <>
              <span className="w-px h-4 bg-slate-200" />
              <span className="text-orange-600"><b className="text-[13px]">{unmarkedCount}</b> not marked</span>
            </>
          )}
        </div>

        {/* Filter toolbar */}
        <div className="flex flex-wrap gap-2 items-center">
          <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 h-9">
            <CalendarIcon size={13} className="text-violet-600" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="bg-transparent text-[11.5px] font-bold text-slate-800 focus:outline-none cursor-pointer"
            />
          </div>

          <button
            onClick={() => setSelectedDate(todayLocal())}
            className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 text-[11.5px] font-bold transition-colors"
          >
            Today
          </button>

          <select
            value={selectedStatusFilter}
            onChange={(e) => setSelectedStatusFilter(e.target.value)}
            className="h-9 bg-white border border-slate-200 rounded-lg px-3 text-[11.5px] font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
          >
            <option value="All">All Statuses</option>
            <option value="Present">Present Only</option>
            <option value="Absent">Absent Only</option>
            <option value="Half Day">Half Day Only</option>
            <option value="Leave">Leave Only</option>
            <option value="Week Off">Week Off Only</option>
            <option value="Holiday">Holiday Only</option>
          </select>

          <div className="relative flex-1 min-w-52">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search staff..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-lg text-[11.5px] font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
          </div>

          <button
            onClick={fetchAttendance}
            title="Refresh Records"
            className="h-9 w-9 rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 flex items-center justify-center transition-colors"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          </button>

          <span className="ml-auto text-[11px] text-slate-400 font-semibold">
            {filteredEmployeesList.length} / {employees.length} staff
          </span>
        </div>

        {/* Bulk Attendance Table */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex justify-between items-center flex-wrap gap-2">
            <div className="flex items-center gap-1.5">
              <FileSpreadsheet size={13} className="text-violet-600" />
              <h3 className="text-[11px] font-black text-slate-900 uppercase tracking-wider">Daily Attendance Sheet ({selectedDate})</h3>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Set all unmarked:</span>
              {(["Present", "Week Off", "Holiday"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => handleMarkAllUnmarked(s)}
                  className="px-2 py-1 rounded-md border border-slate-200 bg-white text-[10px] font-black text-slate-600 hover:bg-slate-50"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-[11.5px] border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[9px] font-extrabold uppercase text-slate-400 tracking-wider bg-slate-50/70">
                  <th className="py-2.5 px-3 text-left">Employee</th>
                  <th className="py-2.5 text-left">Department &amp; Job Title</th>
                  <th className="py-2.5 text-left">Attendance Status</th>
                  <th className="py-2.5 text-left">Check-In</th>
                  <th className="py-2.5 text-left">Check-Out</th>
                  <th className="py-2.5 text-left">Notes</th>
                  <th className="py-2.5 text-center px-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50 font-semibold text-slate-700">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400 font-medium">
                      Loading attendance records...
                    </td>
                  </tr>
                ) : filteredEmployeesList.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400 font-medium">
                      No employees found for the selected date/filter.
                    </td>
                  </tr>
                ) : (
                  filteredEmployeesList.map((emp) => {
                    const rowState: BulkRowState = bulkRows[emp.id] || {
                      userId: emp.id,
                      status: "",
                      checkInTime: "09:00",
                      checkOutTime: "18:00",
                      notes: "",
                    };

                    const existingRec = records.find((r) => r.userId === emp.id);

                    return (
                      <tr key={emp.id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="py-2 px-3">
                          <div className="flex items-center gap-2">
                            <div className="w-6 h-6 rounded-md bg-violet-100 text-violet-700 font-extrabold text-[10px] flex items-center justify-center flex-shrink-0">
                              {emp.name?.charAt(0) || "?"}
                            </div>
                            <div>
                              <p className="font-bold text-slate-900">{emp.name}</p>
                              <p className="text-[10px] text-slate-400 font-mono">{emp.employeeCode}</p>
                            </div>
                          </div>
                        </td>

                        <td className="py-2">
                          <span className="font-bold text-violet-700">{emp.department}</span>
                          <p className="text-[10.5px] text-slate-500 font-semibold mt-0.5">{emp.designation}</p>
                        </td>

                        <td className="py-2">
                          <div className="flex items-center gap-1 flex-wrap">
                            {ATTENDANCE_STATUSES.map((s) => (
                              <button
                                key={s}
                                type="button"
                                onClick={() => handleBulkStatusChange(emp.id, s)}
                                className={`px-2 py-1 rounded-md text-[9px] font-black transition-all whitespace-nowrap ${
                                  rowState.status === s
                                    ? STATUS_BUTTON_STYLES[s].active
                                    : `bg-white border border-slate-200 text-slate-500 ${STATUS_BUTTON_STYLES[s].hover}`
                                }`}
                              >
                                {s}
                              </button>
                            ))}
                            {rowState.status === "" && (
                              <span className="ml-1 text-[9px] font-black text-orange-500 uppercase">Not marked</span>
                            )}
                          </div>
                        </td>

                        <td className="py-2">
                          <input
                            type="time"
                            disabled={rowState.status === "" || hasNoTimes(rowState.status)}
                            value={rowState.checkInTime}
                            onChange={(e) =>
                              setBulkRows((prev) => ({
                                ...prev,
                                [emp.id]: { ...prev[emp.id], checkInTime: e.target.value },
                              }))
                            }
                            className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-[11px] font-mono font-bold disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-violet-500"
                          />
                        </td>

                        <td className="py-2">
                          <input
                            type="time"
                            disabled={rowState.status === "" || hasNoTimes(rowState.status)}
                            value={rowState.checkOutTime}
                            onChange={(e) =>
                              setBulkRows((prev) => ({
                                ...prev,
                                [emp.id]: { ...prev[emp.id], checkOutTime: e.target.value },
                              }))
                            }
                            className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-[11px] font-mono font-bold disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-violet-500"
                          />
                        </td>

                        <td className="py-2">
                          <input
                            type="text"
                            placeholder="Optional notes..."
                            value={rowState.notes}
                            onChange={(e) =>
                              setBulkRows((prev) => ({
                                ...prev,
                                [emp.id]: { ...prev[emp.id], notes: e.target.value },
                              }))
                            }
                            className="px-2 py-1 w-full bg-white border border-slate-200 rounded-lg text-[11px] font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500"
                          />
                        </td>

                        <td className="py-2 text-center px-3">
                          {existingRec ? (
                            <button
                              onClick={() => openEditSingleModal(existingRec)}
                              title="Edit Saved Attendance Entry"
                              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors"
                            >
                              <Edit size={12} />
                            </button>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-black border bg-slate-100 text-slate-500">
                              Pending
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* MODAL: SINGLE MARK / EDIT ATTENDANCE */}
        {showSingleModal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full border border-slate-200 overflow-hidden flex flex-col animate-in zoom-in-95 duration-150">
              <div className="px-6 py-4 bg-slate-900 text-white flex justify-between items-center">
                <div>
                  <h3 className="font-extrabold text-base flex items-center gap-2">
                    <CalendarCheck size={18} className="text-emerald-400" />
                    {editingRecord ? "Edit Attendance Record" : "Mark Individual Attendance"}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Record staff status, working hours, and check-in times
                  </p>
                </div>
                <button
                  onClick={() => setShowSingleModal(false)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSubmitSingleForm} className="p-6 space-y-4">
                {formError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
                    <AlertCircle size={16} className="shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                <div>
                  <label className="text-[11px] font-bold text-slate-700 uppercase">Employee *</label>
                  <select
                    disabled={!!editingRecord}
                    value={singleForm.userId}
                    onChange={(e) => setSingleForm({ ...singleForm, userId: e.target.value })}
                    className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-bold bg-white focus:outline-none focus:border-violet-500 cursor-pointer disabled:bg-slate-100"
                    required
                  >
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.employeeCode} - {emp.name} ({emp.department})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-700 uppercase">Date *</label>
                  <input
                    type="date"
                    disabled={!!editingRecord}
                    value={singleForm.date}
                    onChange={(e) => setSingleForm({ ...singleForm, date: e.target.value })}
                    className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-bold focus:outline-none focus:border-violet-500 disabled:bg-slate-100"
                    required
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-700 uppercase">Attendance Status *</label>
                  <select
                    value={singleForm.status}
                    onChange={(e) => {
                      const status = e.target.value as AttendanceStatus;
                      setSingleForm({
                        ...singleForm,
                        status,
                        ...timesForStatus(status, singleForm.checkInTime, singleForm.checkOutTime),
                      });
                    }}
                    className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-bold bg-white focus:outline-none focus:border-violet-500 cursor-pointer"
                  >
                    {ATTENDANCE_STATUSES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>

                {!hasNoTimes(singleForm.status) && (
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="text-[11px] font-bold text-slate-700 uppercase">Check-In Time</label>
                      <input
                        type="time"
                        value={singleForm.checkInTime}
                        onChange={(e) => setSingleForm({ ...singleForm, checkInTime: e.target.value })}
                        className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-mono font-bold focus:outline-none focus:border-violet-500"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-slate-700 uppercase">Check-Out Time</label>
                      <input
                        type="time"
                        value={singleForm.checkOutTime}
                        onChange={(e) => setSingleForm({ ...singleForm, checkOutTime: e.target.value })}
                        className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-mono font-bold focus:outline-none focus:border-violet-500"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="text-[11px] font-bold text-slate-700 uppercase">Notes / Reason</label>
                  <textarea
                    rows={2}
                    value={singleForm.notes}
                    onChange={(e) => setSingleForm({ ...singleForm, notes: e.target.value })}
                    placeholder="e.g. Approved sick leave or half-day permission"
                    className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-semibold focus:outline-none focus:border-violet-500"
                  />
                </div>

                <div className="pt-4 border-t border-slate-100 flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setShowSingleModal(false)}
                    className="px-4 py-2 border border-slate-200 text-xs font-bold rounded-xl text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingSingle}
                    className="px-5 py-2 bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold rounded-xl shadow-md shadow-violet-600/20 cursor-pointer flex items-center gap-2"
                  >
                    {submittingSingle ? "Saving..." : editingRecord ? "Update Record" : "Save Attendance"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
        </div>
      </div>
    </SidebarLayout>
  );
}
