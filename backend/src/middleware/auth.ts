import { NextFunction, Request, Response } from 'express';
import { forbiddenError, unauthorizedError } from '../common/errors/AppError';
import { verifyAccessToken } from '../common/security/jwt';
import { prisma } from '../lib/prisma';
import { recordAudit } from '../modules/audit/audit.service';
import { isRouteAllowed, ROUTE_DEFINITIONS, type RouteId } from '../shared';

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
}

export function extractRequestId(req: Request): string | null {
  const raw = req.headers['x-idempotency-key'] ?? req.headers['x-request-id'];
  if (typeof raw === 'string' && raw.trim().length > 0) {
    return raw.trim();
  }
  return null;
}

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      next(unauthorizedError('auth.tokenRequired'));
      return;
    }

    let claims;
    try {
      claims = verifyAccessToken(token);
    } catch {
      next(unauthorizedError('auth.invalidOrExpiredToken'));
      return;
    }

    const session = await prisma.authSession.findUnique({
      where: { id: claims.jti },
      include: {
        user: {
          include: {
            permissions: {
              select: { routeId: true },
            },
          },
        },
      },
    });

    if (!session || session.userId !== claims.sub) {
      next(unauthorizedError('auth.invalidOrExpiredToken'));
      return;
    }

    if (!session.user.active) {
      next(forbiddenError('login.inactiveUser'));
      return;
    }

    if (session.revokedAt !== null || session.expiresAt.getTime() <= Date.now()) {
      next(unauthorizedError('auth.sessionExpired'));
      return;
    }

    if (
      session.tokenVersion !== session.user.tokenVersion ||
      claims.tv !== session.user.tokenVersion
    ) {
      next(unauthorizedError('auth.sessionInvalidated'));
      return;
    }

    const privileges = session.user.permissions
      .map((p) => p.routeId)
      .filter((id): id is RouteId => id in ROUTE_DEFINITIONS);

    req.auth = {
      userId: session.user.id,
      sessionId: session.id,
      username: session.user.username,
      displayName: session.user.displayName,
      isProtectedOwner: session.user.isProtectedOwner,
      privileges,
      expiresAt: session.expiresAt.toISOString(),
    };

    next();
  } catch (err) {
    next(err);
  }
}

export async function requireProtectedOwner(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.auth) {
      next(unauthorizedError('auth.tokenRequired'));
      return;
    }

    if (!req.auth.isProtectedOwner) {
      await recordAudit(prisma, {
        actorUserId: req.auth.userId,
        actorUsername: req.auth.username,
        actorDisplayName: req.auth.displayName,
        action: 'AUTHZ_DENIED',
        entityType: 'Security',
        entityId: `${req.method} ${req.originalUrl}`,
        outcome: 'DENIED',
        metadata: { reason: 'PROTECTED_OWNER_REQUIRED', method: req.method, path: req.originalUrl },
        ipAddress: req.ip ?? null,
        requestId: extractRequestId(req),
      });
      next(forbiddenError('common.accessDenied'));
      return;
    }

    next();
  } catch (err) {
    next(err);
  }
}

export function requireRoutePermission(routeId: RouteId) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        next(unauthorizedError('auth.tokenRequired'));
        return;
      }

      if (!isRouteAllowed(req.auth, routeId)) {
        await recordAudit(prisma, {
          actorUserId: req.auth.userId,
          actorUsername: req.auth.username,
          actorDisplayName: req.auth.displayName,
          action: 'AUTHZ_DENIED',
          entityType: 'RoutePermission',
          entityId: routeId,
          outcome: 'DENIED',
          metadata: {
            requiredRoute: routeId,
            method: req.method,
            path: req.originalUrl,
          },
          ipAddress: req.ip ?? null,
          requestId: extractRequestId(req),
        });
        next(forbiddenError('common.accessDenied'));
        return;
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}


export function requireAnyRoutePermission(routeIds: ReadonlyArray<RouteId>) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        next(unauthorizedError('auth.tokenRequired'));
        return;
      }

      const allowed = routeIds.some((id) => isRouteAllowed(req.auth!, id));
      if (!allowed) {
        await recordAudit(prisma, {
          actorUserId: req.auth.userId,
          actorUsername: req.auth.username,
          actorDisplayName: req.auth.displayName,
          action: 'AUTHZ_DENIED',
          entityType: 'RoutePermission',
          entityId: routeIds.join(','),
          outcome: 'DENIED',
          metadata: {
            requiredAnyRoute: routeIds,
            method: req.method,
            path: req.originalUrl,
          },
          ipAddress: req.ip ?? null,
          requestId: extractRequestId(req),
        });
        next(forbiddenError('common.accessDenied'));
        return;
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}
