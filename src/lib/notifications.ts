import { prisma } from "@/lib/prisma";

export interface NotificationInput {
  storeId: string;
  userId?: string | null;
  title: string;
  message: string;
  type?: "info" | "warning" | "success" | "error" | "urgent";
  module?: string;
  referenceId?: string | null;
}

/**
 * Enterprise Notification Dispatcher.
 * Persists in-app notifications for workflow events (Purchase Requisitions, Approval Alerts, Low Stock, etc.).
 */
export async function createNotification(input: NotificationInput) {
  try {
    console.log(`[NOTIFICATION] [${input.type || "info"}] ${input.title}: ${input.message}`);

    // If an in-app auditLog / notification table or log is available, store it safely
    if (prisma.auditLog) {
      let userName = "System Notification";
      let roleName = "System";
      if (input.userId) {
        const u = await prisma.user.findUnique({ where: { id: input.userId }, select: { name: true, role: { select: { name: true } } } });
        if (u) {
          userName = u.name;
          roleName = u.role?.name || "System";
        }
      }

      await prisma.auditLog.create({
        data: {
          storeId: input.storeId,
          userId: input.userId || null,
          userName,
          roleName,
          module: input.module || "System Notification",
          action: input.type ? input.type.toUpperCase() : "INFO",
          description: `${input.title} - ${input.message}`,
          referenceId: input.referenceId || null,
        },
      });
    }

    return { success: true };
  } catch (err: any) {
    console.warn("[NOTIFICATION] Error recording notification:", err.message);
    return { success: false, error: err.message };
  }
}
