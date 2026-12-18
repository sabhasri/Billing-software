export const ATTENDANCE_STATUSES = ["Present", "Absent", "Half Day", "Leave", "Week Off", "Holiday"] as const;

export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

// Statuses where no check-in/check-out times apply.
export const STATUSES_WITHOUT_TIMES: readonly AttendanceStatus[] = ["Absent", "Leave", "Week Off", "Holiday"];

// Statuses payroll pays in full (not treated as loss of pay).
export const PAID_OFF_STATUSES: readonly AttendanceStatus[] = ["Leave", "Week Off", "Holiday"];

export function hasNoTimes(status: string): boolean {
  return (STATUSES_WITHOUT_TIMES as readonly string[]).includes(status);
}
