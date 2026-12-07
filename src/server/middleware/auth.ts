import type { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { sessions } from '../../db/schema.ts';
import { adminAuth } from '../../lib/firebase-admin.ts';
import { getClientIp, verifyAccessToken } from '../security.ts';
import { recordAudit } from '../services/audit.ts';
import { loadHydratedUserById, loadHydratedUserByUid, type HydratedUser } from '../services/userHydrator.ts';

export interface AuthRequest extends Request {
  authUser?: HydratedUser;
  sessionTokenId?: string;
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Authentication token is required.' },
    });
  }

  const token = authHeader.slice('Bearer '.length).trim();

  // 1. Try custom LifeLine Access JWT first
  const payload = verifyAccessToken(token);
  if (payload) {
    try {
      const sessionRows = await db
        .select()
        .from(sessions)
        .where(eq(sessions.sessionTokenId, payload.sid));
      const session = sessionRows[0];
      if (!session || session.isRevoked || session.expiresAt < new Date()) {
        return res.status(401).json({
          success: false,
          error: { code: 'SESSION_EXPIRED', message: 'Session is invalid or revoked.' },
        });
      }

      const user = await loadHydratedUserById(payload.sub);
      if (!user) {
        return res.status(401).json({
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'User account not found.' },
        });
      }
      if (user.status === 'SUSPENDED') {
        return res.status(403).json({
          success: false,
          error: {
            code: 'ACCOUNT_SUSPENDED',
            message: user.suspendedReason || 'This account has been suspended by an administrator.',
          },
        });
      }

      req.authUser = user;
      req.sessionTokenId = payload.sid;
      return next();
    } catch (error) {
      console.error('Auth verification error:', error);
      return res.status(500).json({
        success: false,
        error: { code: 'AUTH_ERROR', message: 'Authentication verification failed.' },
      });
    }
  }

  // 2. Fallback: verify Firebase ID Token (Google Sign-In)
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const user = await loadHydratedUserByUid(decoded.uid);
    if (!user) {
      return res.status(401).json({
        success: false,
        error: { code: 'USER_NOT_SYNCED', message: 'Complete sign-in sync first.' },
      });
    }
    if (user.status === 'SUSPENDED') {
      return res.status(403).json({
        success: false,
        error: {
          code: 'ACCOUNT_SUSPENDED',
          message: user.suspendedReason || 'This account has been suspended by an administrator.',
        },
      });
    }
    req.authUser = user;
    return next();
  } catch {
    return res.status(401).json({
      success: false,
      error: { code: 'INVALID_TOKEN', message: 'Invalid or expired authentication token.' },
    });
  }
}

export function requireActiveAccount(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.authUser) {
    return res.status(401).json({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Authentication required.' },
    });
  }
  if (req.authUser.status !== 'ACTIVE') {
    return res.status(403).json({
      success: false,
      error: {
        code: 'ACCOUNT_NOT_ACTIVE',
        message: `Account status is ${req.authUser.status}. Verification or admin approval is required.`,
      },
    });
  }
  return next();
}

export function requirePermission(permissionKey: string) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    const user = req.authUser;
    if (!user) {
      return res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Authentication required.' },
      });
    }
    if (user.status !== 'ACTIVE') {
      return res.status(403).json({
        success: false,
        error: {
          code: 'ACCOUNT_NOT_ACTIVE',
          message: 'Account verification or approval is required before accessing this resource.',
        },
      });
    }
    if (!user.permissions.includes(permissionKey)) {
      await recordAudit({
        actorUserId: user.id,
        action: `PERMISSION_DENIED:${permissionKey}`,
        resourceType: 'RBAC_GUARD',
        resourceId: req.originalUrl,
        status: 'DENIED',
        ipAddress: getClientIp(req),
        userAgent: req.headers['user-agent'] ?? null,
      });
      return res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: `Missing required permission: ${permissionKey}`,
        },
      });
    }
    return next();
  };
}
