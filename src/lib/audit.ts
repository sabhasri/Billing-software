import { prisma } from "@/lib/prisma";

export interface AuditLogParams {
  userId: string;
  module: string;
  action: string;
  description: string;
  referenceId?: string;
  metadata?: any;
  ipAddress?: string;
  tx?: any;
}

/**
 * Creates an audit log in the database.
 * Never throws an unhandled error to prevent breaking the caller's execution.
 */
export async function createAuditLog({
  userId,
  module,
  action,
  description,
  referenceId,
  metadata,
  ipAddress,
  tx,
}: AuditLogParams) {
  try {
    const db = tx || prisma;

    // Fetch the user to obtain user details (userName and roleName)
    const user = await db.user.findUnique({
      where: { id: userId },
      include: { role: true },
    });

    if (!user) {
      console.warn(`User with ID "${userId}" not found for audit logging.`);
      return null;
    }

    const metadataStr = metadata
      ? typeof metadata === "string"
        ? metadata
        : JSON.stringify(metadata)
      : null;

    // We store details in the format "[Module] Description" for backward compatibility
    const details = `[${module}] ${description}${referenceId ? ` (Ref: ${referenceId})` : ""}`;

    const log = await db.auditLog.create({
      data: {
        storeId: user.storeId,
        userId: user.id,
        userName: user.name,
        roleName: user.role.name,
        module,
        action,
        description,
        referenceId: referenceId || null,
        metadata: metadataStr,
        ipAddress: ipAddress || null,
        details,
        timestamp: new Date(),
      },
    });

    return log;
  } catch (error) {
    // Gracefully handle errors and never throw them to prevent breaking business operations
    console.error("Failed to create audit log:", error);
    return null;
  }
}
