import { prisma } from "@/lib/prisma";
import {
  getSessionCookie,
  getRefreshTokenCookie,
  verifySessionToken,
  signSessionToken,
  setSessionCookies,
  generateRefreshToken,
  hashPassword,
  verifyPassword,
} from "@/lib/auth";

export async function getCurrentUser() {
  // 1. Read access token from HTTP-only cookie
  const token = await getSessionCookie();
  if (token) {
    const payload = await verifySessionToken(token);
    if (payload?.userId && payload?.sessionId) {
      // Validate session in database
      const dbSession = await prisma.session.findUnique({
        where: { id: payload.sessionId },
      });

      if (dbSession && !dbSession.isRevoked && dbSession.expiresAt > new Date()) {
        const authUser = await prisma.user.findUnique({
          where: { id: payload.userId },
          include: {
            role: {
              include: {
                permissions: true,
              },
            },
            store: true,
            defaultWarehouse: true,
          },
        });

        if (authUser && authUser.status === "Active") {
          // Touch lastActivity timestamp asynchronously
          prisma.session
            .update({
              where: { id: dbSession.id },
              data: { updatedAt: new Date() },
            })
            .catch(() => {});

          return {
            id: authUser.id,
            name: authUser.name,
            email: authUser.email,
            status: authUser.status,
            role: authUser.role,
            store: authUser.store,
            storeId: authUser.storeId,
            defaultWarehouseId: authUser.defaultWarehouseId,
            defaultWarehouse: authUser.defaultWarehouse,
            sessionId: dbSession.id,
            permissions: authUser.role?.permissions || [],
          };
        }
      }
    }
  }

  // 2. Try Refresh Token rotation if access token is expired or missing
  const refreshToken = await getRefreshTokenCookie();
  if (refreshToken) {
    // Find active non-revoked sessions that have a refresh token
    const activeSessions = await prisma.session.findMany({
      where: {
        isRevoked: false,
        expiresAt: { gt: new Date() },
        refreshTokenHash: { not: null },
      },
      include: {
        user: {
          include: {
            role: {
              include: {
                permissions: true,
              },
            },
            store: true,
          },
        },
      },
    });

    for (const session of activeSessions) {
      if (session.refreshTokenHash) {
        const matches = await verifyPassword(refreshToken, session.refreshTokenHash);
        if (matches && session.user && session.user.status === "Active") {
          // Rotate refresh token
          const newRefreshToken = generateRefreshToken();
          const newRefreshTokenHash = await hashPassword(newRefreshToken);

          // Extend session duration if rememberMe
          const newExpiresAt = session.rememberMe
            ? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
            : new Date(Date.now() + 24 * 60 * 60 * 1000);

          await prisma.session.update({
            where: { id: session.id },
            data: {
              refreshTokenHash: newRefreshTokenHash,
              expiresAt: newExpiresAt,
              updatedAt: new Date(),
            },
          });

          // Re-issue JWT session token & refresh token cookie
          const newToken = await signSessionToken(
            {
              userId: session.user.id,
              roleId: session.user.roleId,
              sessionId: session.id,
            },
            session.rememberMe
          );

          await setSessionCookies(newToken, newRefreshToken, session.rememberMe);

          return {
            id: session.user.id,
            name: session.user.name,
            email: session.user.email,
            status: session.user.status,
            role: session.user.role,
            store: session.user.store,
            storeId: session.user.storeId,
            sessionId: session.id,
            permissions: session.user.role?.permissions || [],
          };
        }
      }
    }
  }

  // No valid session: the caller is signed out.
  return null;
}
