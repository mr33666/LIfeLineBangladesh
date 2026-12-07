import crypto from 'crypto';
import { Router, type Request, type Response } from 'express';
import { and, desc, eq, gt, isNull, or } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { ensureRbacSeeded } from '../../db/seed.ts';
import {
  devices,
  roles,
  sessions,
  userProfiles,
  userRoles,
  users,
  verificationTokens,
} from '../../db/schema.ts';
import { adminAuth } from '../../lib/firebase-admin.ts';
import { AccountStatus, RoleSlug } from '../../shared/rbac.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import {
  createRateLimiter,
  deriveDeviceName,
  generateNumericOtp,
  generateRandomToken,
  getClientIp,
  hashPassword,
  isHttpsRequest,
  parseCookieHeader,
  sha256,
  signAccessToken,
  verifyPassword,
  verifySameOriginRequest,
} from '../security.ts';
import {
  createNotification,
  getDevOutboxForTarget,
  pushDevOutbox,
  recordAudit,
} from '../services/audit.ts';
import { hasSuperAdmin, loadHydratedUserById } from '../services/userHydrator.ts';

const router = Router();

const REFRESH_COOKIE_NAME = 'lifeline_refresh';
const REFRESH_TTL_MS = 14 * 24 * 60 * 60 * 1000;

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 30,
  keyPrefix: 'auth',
});

const strictLoginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 25,
  keyPrefix: 'login',
});

function setRefreshCookie(req: Request, res: Response, rawRefreshToken: string) {
  const isHttps = isHttpsRequest(req);
  res.cookie(REFRESH_COOKIE_NAME, rawRefreshToken, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    ...(isHttps ? { partitioned: true } : {}),
    maxAge: REFRESH_TTL_MS,
    path: '/api/v1/auth',
  });
}

function clearRefreshCookie(req: Request, res: Response) {
  const isHttps = isHttpsRequest(req);
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    ...(isHttps ? { partitioned: true } : {}),
    path: '/api/v1/auth',
  });
}

async function issueUserSession(params: {
  userId: number;
  uid: string;
  ipAddress: string;
  userAgent: string;
  req: Request;
  res: Response;
}) {
  const fpHash = sha256(`${params.userAgent}|${params.ipAddress.split('.').slice(0, 3).join('.')}`);
  const existingDevices = await db
    .select()
    .from(devices)
    .where(and(eq(devices.userId, params.userId), eq(devices.fingerprintHash, fpHash)));

  let deviceId: number;
  let isNewDevice = false;

  if (existingDevices.length === 0) {
    isNewDevice = true;
    const insertedDevice = await db
      .insert(devices)
      .values({
        userId: params.userId,
        fingerprintHash: fpHash,
        deviceName: deriveDeviceName(params.userAgent),
        userAgent: params.userAgent.slice(0, 250),
        lastIp: params.ipAddress,
        isTrusted: false,
      })
      .returning();
    deviceId = insertedDevice[0].id;
  } else {
    deviceId = existingDevices[0].id;
    await db
      .update(devices)
      .set({ lastIp: params.ipAddress, lastSeenAt: new Date() })
      .where(eq(devices.id, deviceId));
  }

  const sessionTokenId = crypto.randomUUID();
  const rawRefreshToken = `${sessionTokenId}.${generateRandomToken(32)}`;
  const refreshHash = sha256(rawRefreshToken);

  await db.insert(sessions).values({
    sessionTokenId,
    userId: params.userId,
    deviceId,
    refreshTokenHash: refreshHash,
    ipAddress: params.ipAddress,
    userAgent: params.userAgent.slice(0, 250),
    expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
  });

  if (isNewDevice) {
    await createNotification({
      userId: params.userId,
      category: 'SECURITY',
      title: 'New device sign-in detected',
      message: `Signed in from ${deriveDeviceName(params.userAgent)} (${params.ipAddress}). If this was not you, revoke the session immediately.`,
    });
  }

  setRefreshCookie(params.req, params.res, rawRefreshToken);

  const accessToken = signAccessToken({
    sub: params.userId,
    uid: params.uid,
    sid: sessionTokenId,
  });

  return { accessToken, sessionTokenId, isNewDevice };
}

router.get('/bootstrap-status', async (_req, res) => {
  try {
    await ensureRbacSeeded();
    const exists = await hasSuperAdmin();
    return res.json({
      success: true,
      data: {
        needsSuperAdminSetup: !exists,
      },
    });
  } catch (error) {
    console.error('Bootstrap status failed:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'DB_ERROR', message: 'Unable to check system bootstrap status.' },
    });
  }
});

const bootstrapSchema = z.object({
  fullName: z.string().min(2).max(100),
  email: z.string().email(),
  phone: z.string().min(8).max(20),
  password: z
    .string()
    .min(10, 'Password must be at least 10 characters')
    .regex(/[A-Z]/, 'Password needs an uppercase letter')
    .regex(/[0-9]/, 'Password needs a number'),
});

router.post('/bootstrap-super-admin', authRateLimiter, async (req, res) => {
  try {
    await ensureRbacSeeded();
    if (await hasSuperAdmin()) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'ALREADY_INITIALIZED',
          message: 'Super Admin already exists. Bootstrap endpoint is locked.',
        },
      });
    }

    const parsed = bootstrapSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid input' },
      });
    }

    const email = parsed.data.email.trim().toLowerCase();
    const existingByEmail = await db.select().from(users).where(eq(users.email, email));
    if (existingByEmail.length > 0) {
      return res.status(409).json({
        success: false,
        error: { code: 'EMAIL_EXISTS', message: 'An account with this email already exists.' },
      });
    }

    const superAdminRole = await db
      .select()
      .from(roles)
      .where(eq(roles.slug, RoleSlug.SUPER_ADMIN));
    if (superAdminRole.length === 0) {
      return res.status(500).json({
        success: false,
        error: { code: 'ROLE_MISSING', message: 'Super Admin role missing.' },
      });
    }

    const inserted = await db
      .insert(users)
      .values({
        uid: `local-${crypto.randomUUID()}`,
        email,
        phone: parsed.data.phone.trim(),
        fullName: parsed.data.fullName.trim(),
        passwordHash: hashPassword(parsed.data.password),
        status: AccountStatus.ACTIVE,
        emailVerified: true,
        phoneVerified: true,
        termsAcceptedAt: new Date(),
      })
      .returning();

    const user = inserted[0];

    await db.insert(userProfiles).values({ userId: user.id }).onConflictDoNothing();
    await db.insert(userRoles).values({
      userId: user.id,
      roleId: superAdminRole[0].id,
      approvalStatus: 'APPROVED',
      isPrimary: true,
      approvedAt: new Date(),
    });

    const ip = getClientIp(req);
    const ua = req.headers['user-agent'] || 'Unknown';
    const session = await issueUserSession({ userId: user.id, uid: user.uid, ipAddress: ip, userAgent: ua, req, res });

    await recordAudit({
      actorUserId: user.id,
      action: 'BOOTSTRAP_SUPER_ADMIN',
      resourceType: 'SYSTEM',
      resourceId: user.id,
      ipAddress: ip,
      userAgent: ua,
    });

    const hydrated = await loadHydratedUserById(user.id);
    return res.status(201).json({
      success: true,
      data: {
        accessToken: session.accessToken,
        user: hydrated,
      },
    });
  } catch (error) {
    console.error('Bootstrap super admin error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to initialize Super Admin.' },
    });
  }
});

router.get('/roles-catalog', async (_req, res) => {
  try {
    await ensureRbacSeeded();
    const allRoles = await db.select().from(roles).where(eq(roles.isActive, true));
    return res.json({
      success: true,
      data: allRoles.filter((r) => r.slug !== RoleSlug.SUPER_ADMIN),
    });
  } catch (error) {
    console.error('Roles catalog error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'DB_ERROR', message: 'Failed to load roles.' },
    });
  }
});

const registerSchema = z.object({
  fullName: z.string().min(2).max(120),
  email: z.string().email(),
  phone: z.string().min(8).max(20),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/[A-Z]/, 'Include at least one uppercase letter')
    .regex(/[0-9]/, 'Include at least one number'),
  roleSlug: z.string().min(2),
  preferredLang: z.enum(['en', 'bn']).default('en'),
  bloodGroup: z.string().optional(),
  district: z.string().optional(),
  professionalLicenseNo: z.string().optional(),
  organizationName: z.string().optional(),
  instantVerify: z.boolean().optional(),
  termsAccepted: z.literal(true, {
    message: 'You must accept the Privacy Policy and Terms of Service.',
  }),
});

router.post('/register', authRateLimiter, async (req, res) => {
  try {
    await ensureRbacSeeded();
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid registration data' },
      });
    }

    const { roleSlug, email: rawEmail, phone, fullName, password, preferredLang } = parsed.data;
    const email = rawEmail.trim().toLowerCase();

    // Hard server-side security rule: never allow self-registration as Super Admin, Admin, or Operator
    if (
      roleSlug === RoleSlug.SUPER_ADMIN ||
      roleSlug === RoleSlug.ADMIN ||
      roleSlug === RoleSlug.EMERGENCY_OPERATOR
    ) {
      await recordAudit({
        action: 'BLOCKED_PRIVILEGED_REGISTRATION',
        resourceType: 'AUTH',
        resourceId: roleSlug,
        status: 'DENIED',
        ipAddress: getClientIp(req),
        userAgent: req.headers['user-agent'] ?? null,
        metadata: { email },
      });
      return res.status(403).json({
        success: false,
        error: {
          code: 'ROLE_RESTRICTED',
          message: 'Privileged roles cannot be self-registered. Request an administrator invitation.',
        },
      });
    }

    const roleRows = await db.select().from(roles).where(and(eq(roles.slug, roleSlug), eq(roles.isActive, true)));
    if (roleRows.length === 0 || !roleRows[0].selfRegistrable) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_ROLE', message: 'Selected role is unavailable for registration.' },
      });
    }
    const targetRole = roleRows[0];

    const existingEmail = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
    if (existingEmail.length > 0) {
      return res.status(409).json({
        success: false,
        error: { code: 'EMAIL_EXISTS', message: 'An account with this email already exists.' },
      });
    }

    const autoVerified = Boolean(parsed.data.instantVerify);
    const initialStatus = autoVerified
      ? targetRole.requiresAdminApproval
        ? AccountStatus.PENDING_ADMIN_APPROVAL
        : AccountStatus.ACTIVE
      : AccountStatus.PENDING_VERIFICATION;

    const inserted = await db
      .insert(users)
      .values({
        uid: `local-${crypto.randomUUID()}`,
        email,
        phone: phone.trim(),
        fullName: fullName.trim(),
        passwordHash: hashPassword(password),
        status: initialStatus,
        emailVerified: autoVerified,
        phoneVerified: autoVerified,
        preferredLang,
        termsAcceptedAt: new Date(),
      })
      .returning();

    const user = inserted[0];

    await db.insert(userProfiles).values({
      userId: user.id,
      bloodGroup: parsed.data.bloodGroup?.trim() || null,
      district: parsed.data.district?.trim() || null,
      professionalLicenseNo: parsed.data.professionalLicenseNo?.trim() || null,
      organizationName: parsed.data.organizationName?.trim() || null,
    });

    await db.insert(userRoles).values({
      userId: user.id,
      roleId: targetRole.id,
      approvalStatus: targetRole.requiresAdminApproval ? 'PENDING' : 'APPROVED',
      isPrimary: true,
      approvedAt: targetRole.requiresAdminApproval ? null : new Date(),
    });

    // Generate hashed Email Verification token + random 6-digit Phone OTP
    const rawEmailToken = generateRandomToken(20);
    const rawOtp = generateNumericOtp(6);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
    const usedAt = autoVerified ? new Date() : null;

    await db.insert(verificationTokens).values([
      {
        userId: user.id,
        purpose: 'EMAIL_VERIFY',
        tokenHash: sha256(rawEmailToken),
        target: email,
        usedAt,
        expiresAt,
      },
      {
        userId: user.id,
        purpose: 'PHONE_OTP',
        tokenHash: sha256(rawOtp),
        target: phone.trim(),
        usedAt,
        expiresAt,
      },
    ]);

    pushDevOutbox({
      channel: 'EMAIL',
      target: email,
      subject: 'LifeLine BD Email Verification Token',
      codeOrToken: rawEmailToken,
    });
    pushDevOutbox({
      channel: 'OTP',
      target: phone.trim(),
      subject: 'LifeLine BD 6-Digit Phone OTP',
      codeOrToken: rawOtp,
    });

    await createNotification({
      userId: user.id,
      category: 'VERIFICATION',
      title: autoVerified ? 'Account activated' : 'Verify your email and phone',
      message: autoVerified
        ? targetRole.requiresAdminApproval
          ? 'In-app verification completed. Your professional role is queued for administrator approval.'
          : 'Your LifeLine Bangladesh account is active and ready.'
        : targetRole.requiresAdminApproval
          ? 'Complete OTP/email verification. Your professional role is queued for administrator approval.'
          : 'Complete OTP/email verification to activate all dashboard capabilities.',
    });

    const ip = getClientIp(req);
    const ua = req.headers['user-agent'] || 'Unknown';
    const session = await issueUserSession({
      userId: user.id,
      uid: user.uid,
      ipAddress: ip,
      userAgent: ua,
      req,
      res,
    });

    await recordAudit({
      actorUserId: user.id,
      action: 'USER_REGISTERED',
      resourceType: 'USER',
      resourceId: user.id,
      ipAddress: ip,
      userAgent: ua,
      metadata: { roleSlug, autoVerified },
    });

    const hydrated = await loadHydratedUserById(user.id);
    return res.status(201).json({
      success: true,
      data: {
        accessToken: session.accessToken,
        user: hydrated,
        inAppVerification: {
          otp: rawOtp,
          emailToken: rawEmailToken,
          gatewayConfigured: false,
        },
      },
    });
  } catch (error) {
    console.error('Register error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'REGISTER_FAILED', message: 'Registration failed. Please try again.' },
    });
  }
});

router.post('/google', authRateLimiter, async (req, res) => {
  try {
    await ensureRbacSeeded();
    const { idToken, preferredRoleSlug } = req.body as {
      idToken?: string;
      preferredRoleSlug?: string;
    };
    if (!idToken) {
      return res.status(400).json({
        success: false,
        error: { code: 'MISSING_TOKEN', message: 'Firebase ID token is required.' },
      });
    }

    let decoded;
    try {
      decoded = await adminAuth.verifyIdToken(idToken);
    } catch (verifyErr) {
      console.error('Firebase verifyIdToken error:', verifyErr);
      return res.status(401).json({
        success: false,
        error: {
          code: 'GOOGLE_AUTH_FAILED',
          message: 'Could not verify Google sign-in token. Try again or use Email/Username sign-in.',
        },
      });
    }

    const email = (decoded.email || '').trim().toLowerCase();
    if (!email) {
      return res.status(400).json({
        success: false,
        error: { code: 'EMAIL_REQUIRED', message: 'Google account email is required.' },
      });
    }

    const existingRows = await db.select().from(users).where(eq(users.uid, decoded.uid));
    let user = existingRows[0];

    if (!user) {
      const byEmail = await db.select().from(users).where(eq(users.email, email));
      if (byEmail.length > 0) {
        const updated = await db
          .update(users)
          .set({ uid: decoded.uid, emailVerified: true, updatedAt: new Date() })
          .where(eq(users.id, byEmail[0].id))
          .returning();
        user = updated[0];
      } else {
        const superExists = await hasSuperAdmin();
        const isConfiguredSuper =
          process.env.SUPER_ADMIN_EMAIL &&
          process.env.SUPER_ADMIN_EMAIL.toLowerCase() === email;

        let assignSlug = RoleSlug.PATIENT;
        if (!superExists && isConfiguredSuper) {
          assignSlug = RoleSlug.SUPER_ADMIN;
        } else if (
          preferredRoleSlug &&
          preferredRoleSlug !== RoleSlug.SUPER_ADMIN &&
          preferredRoleSlug !== RoleSlug.ADMIN &&
          preferredRoleSlug !== RoleSlug.EMERGENCY_OPERATOR
        ) {
          assignSlug = preferredRoleSlug as RoleSlug;
        }

        const roleRow = await db.select().from(roles).where(eq(roles.slug, assignSlug));
        const targetRole = roleRow[0];
        const requiresApproval = targetRole?.requiresAdminApproval ?? false;

        const inserted = await db
          .insert(users)
          .values({
            uid: decoded.uid,
            email,
            fullName: decoded.name || email.split('@')[0],
            status: requiresApproval ? AccountStatus.PENDING_ADMIN_APPROVAL : AccountStatus.ACTIVE,
            emailVerified: Boolean(decoded.email_verified ?? true),
            phoneVerified: false,
            termsAcceptedAt: new Date(),
          })
          .returning();
        user = inserted[0];

        await db.insert(userProfiles).values({
          userId: user.id,
          avatarUrl: decoded.picture || null,
        });

        if (targetRole) {
          await db.insert(userRoles).values({
            userId: user.id,
            roleId: targetRole.id,
            approvalStatus: requiresApproval ? 'PENDING' : 'APPROVED',
            isPrimary: true,
            approvedAt: requiresApproval ? null : new Date(),
          });
        }
      }
    }

    if (user.status === AccountStatus.SUSPENDED) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'ACCOUNT_SUSPENDED',
          message: user.suspendedReason || 'Account is suspended.',
        },
      });
    }

    const ip = getClientIp(req);
    const ua = req.headers['user-agent'] || 'Unknown';
    await db
      .update(users)
      .set({ lastLoginAt: new Date(), lastLoginIp: ip, updatedAt: new Date() })
      .where(eq(users.id, user.id));

    const session = await issueUserSession({
      userId: user.id,
      uid: user.uid,
      ipAddress: ip,
      userAgent: ua,
      req,
      res,
    });

    await recordAudit({
      actorUserId: user.id,
      action: 'LOGIN_GOOGLE',
      resourceType: 'AUTH',
      resourceId: user.id,
      ipAddress: ip,
      userAgent: ua,
    });

    const hydrated = await loadHydratedUserById(user.id);
    return res.json({
      success: true,
      data: {
        accessToken: session.accessToken,
        user: hydrated,
      },
    });
  } catch (error) {
    console.error('Google auth sync failed:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'GOOGLE_SYNC_ERROR', message: 'Google sign-in session sync failed.' },
    });
  }
});

const USERNAME_EMAIL_ALIASES: Record<string, string> = {
  patient: 'patient@lifelinebd.org',
  citizen: 'patient@lifelinebd.org',
  doctor: 'doctor@lifelinebd.org',
  driver: 'driver@lifelinebd.org',
  admin: 'admin@lifelinebd.org',
};

function resolveLoginIdentifiers(rawInput: string): { emailCandidate: string; phoneCandidates: string[] } {
  const trimmed = rawInput.trim();
  const lowered = trimmed.toLowerCase();
  const aliased = USERNAME_EMAIL_ALIASES[lowered] || lowered;

  const phoneCandidates: string[] = [];
  if (!trimmed.includes('@')) {
    const compact = trimmed.replace(/[\s-]/g, '');
    if (compact) {
      phoneCandidates.push(compact);
      if (/^01\d{9}$/.test(compact)) {
        phoneCandidates.push(`+88${compact}`);
      } else if (/^8801\d{9}$/.test(compact)) {
        phoneCandidates.push(`+${compact}`);
      }
    }
  }
  return { emailCandidate: aliased, phoneCandidates };
}

const loginSchema = z
  .object({
    email: z.string().min(1).optional(),
    identifier: z.string().min(1).optional(),
    password: z.string().min(1),
  })
  .refine((data) => Boolean((data.identifier || data.email || '').trim()), {
    message: 'Email, username, or mobile number is required.',
  });

router.post('/login', strictLoginLimiter, async (req, res) => {
  try {
    await ensureRbacSeeded();
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Valid email/username and password are required.' },
      });
    }

    const rawIdentifier = (parsed.data.identifier || parsed.data.email || '').trim();
    const { emailCandidate, phoneCandidates } = resolveLoginIdentifiers(rawIdentifier);
    const ip = getClientIp(req);
    const ua = req.headers['user-agent'] || 'Unknown';

    const whereCond =
      phoneCandidates.length > 0
        ? or(eq(users.email, emailCandidate), ...phoneCandidates.map((p) => eq(users.phone, p)))
        : eq(users.email, emailCandidate);

    const rows = await db.select().from(users).where(whereCond);
    const user = rows[0];

    if (!user || !user.passwordHash) {
      await recordAudit({
        action: 'LOGIN_FAILED',
        resourceType: 'AUTH',
        status: 'FAILED',
        ipAddress: ip,
        userAgent: ua,
        metadata: { identifier: emailCandidate },
      });
      return res.status(401).json({
        success: false,
        error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email/username or password.' },
      });
    }

    if (user.status === AccountStatus.SUSPENDED) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'ACCOUNT_SUSPENDED',
          message: user.suspendedReason || 'Your account has been suspended.',
        },
      });
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      const minsLeft = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
      return res.status(423).json({
        success: false,
        error: {
          code: 'ACCOUNT_LOCKED',
          message: `Account temporarily locked due to repeated failed attempts. Retry in ${minsLeft} min.`,
        },
      });
    }

    const valid = verifyPassword(parsed.data.password, user.passwordHash);
    if (!valid) {
      const nextAttempts = user.failedLoginAttempts + 1;
      const shouldLock = nextAttempts >= 5;
      const lockedUntil = shouldLock ? new Date(Date.now() + 15 * 60 * 1000) : null;

      await db
        .update(users)
        .set({
          failedLoginAttempts: nextAttempts,
          lockedUntil,
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id));

      if (shouldLock) {
        await createNotification({
          userId: user.id,
          category: 'SECURITY',
          title: 'Account temporarily locked',
          message: `5 consecutive failed sign-in attempts from ${ip}. Locked for 15 minutes.`,
        });
      }

      await recordAudit({
        actorUserId: user.id,
        action: shouldLock ? 'ACCOUNT_LOCKED' : 'LOGIN_FAILED',
        resourceType: 'AUTH',
        resourceId: user.id,
        status: 'FAILED',
        ipAddress: ip,
        userAgent: ua,
        metadata: { attempts: nextAttempts },
      });

      return res.status(shouldLock ? 423 : 401).json({
        success: false,
        error: {
          code: shouldLock ? 'ACCOUNT_LOCKED' : 'INVALID_CREDENTIALS',
          message: shouldLock
            ? 'Too many failed attempts. Account locked for 15 minutes.'
            : 'Invalid email or password.',
        },
      });
    }

    await db
      .update(users)
      .set({
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
        lastLoginIp: ip,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));

    const session = await issueUserSession({
      userId: user.id,
      uid: user.uid,
      ipAddress: ip,
      userAgent: ua,
      req,
      res,
    });

    await recordAudit({
      actorUserId: user.id,
      action: 'LOGIN_SUCCESS',
      resourceType: 'AUTH',
      resourceId: user.id,
      ipAddress: ip,
      userAgent: ua,
      metadata: { isNewDevice: session.isNewDevice },
    });

    const hydrated = await loadHydratedUserById(user.id);
    return res.json({
      success: true,
      data: {
        accessToken: session.accessToken,
        user: hydrated,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'LOGIN_ERROR', message: 'Unable to sign in.' },
    });
  }
});

router.post('/verify-email', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { token } = req.body as { token?: string };
    if (!token) {
      return res.status(400).json({
        success: false,
        error: { code: 'MISSING_TOKEN', message: 'Verification token is required.' },
      });
    }

    const user = req.authUser!;
    const rows = await db
      .select()
      .from(verificationTokens)
      .where(
        and(
          eq(verificationTokens.userId, user.id),
          eq(verificationTokens.purpose, 'EMAIL_VERIFY'),
          eq(verificationTokens.tokenHash, sha256(token.trim())),
          isNull(verificationTokens.usedAt),
          gt(verificationTokens.expiresAt, new Date()),
        ),
      );

    if (rows.length === 0) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_TOKEN', message: 'Invalid or expired email verification token.' },
      });
    }

    await db
      .update(verificationTokens)
      .set({ usedAt: new Date() })
      .where(eq(verificationTokens.id, rows[0].id));

    const hasPendingRole = user.roles.some((r) => r.approvalStatus === 'PENDING');
    const nextStatus =
      user.status === AccountStatus.PENDING_VERIFICATION
        ? hasPendingRole
          ? AccountStatus.PENDING_ADMIN_APPROVAL
          : AccountStatus.ACTIVE
        : user.status;

    await db
      .update(users)
      .set({ emailVerified: true, status: nextStatus, updatedAt: new Date() })
      .where(eq(users.id, user.id));

    await recordAudit({
      actorUserId: user.id,
      action: 'EMAIL_VERIFIED',
      resourceType: 'USER',
      resourceId: user.id,
      ipAddress: getClientIp(req),
    });

    const hydrated = await loadHydratedUserById(user.id);
    return res.json({ success: true, data: { user: hydrated } });
  } catch (error) {
    console.error('Verify email error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'VERIFY_ERROR', message: 'Email verification failed.' },
    });
  }
});

router.post('/verify-otp', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { otp } = req.body as { otp?: string };
    if (!otp || !/^\d{6}$/.test(otp.trim())) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_OTP', message: 'A valid 6-digit OTP is required.' },
      });
    }

    const user = req.authUser!;
    const activeTokens = await db
      .select()
      .from(verificationTokens)
      .where(
        and(
          eq(verificationTokens.userId, user.id),
          eq(verificationTokens.purpose, 'PHONE_OTP'),
          isNull(verificationTokens.usedAt),
          gt(verificationTokens.expiresAt, new Date()),
        ),
      )
      .orderBy(desc(verificationTokens.createdAt));

    const latest = activeTokens[0];
    if (!latest || latest.attempts >= 5) {
      return res.status(400).json({
        success: false,
        error: { code: 'OTP_EXPIRED', message: 'OTP expired or too many attempts. Request a new code.' },
      });
    }

    if (latest.tokenHash !== sha256(otp.trim())) {
      await db
        .update(verificationTokens)
        .set({ attempts: latest.attempts + 1 })
        .where(eq(verificationTokens.id, latest.id));
      return res.status(400).json({
        success: false,
        error: { code: 'OTP_MISMATCH', message: 'Incorrect OTP code.' },
      });
    }

    await db
      .update(verificationTokens)
      .set({ usedAt: new Date() })
      .where(eq(verificationTokens.id, latest.id));

    const hasPendingRole = user.roles.some((r) => r.approvalStatus === 'PENDING');
    const nextStatus =
      user.status === AccountStatus.PENDING_VERIFICATION
        ? hasPendingRole
          ? AccountStatus.PENDING_ADMIN_APPROVAL
          : AccountStatus.ACTIVE
        : user.status;

    await db
      .update(users)
      .set({
        phoneVerified: true,
        emailVerified: true,
        status: nextStatus,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));

    await recordAudit({
      actorUserId: user.id,
      action: 'PHONE_OTP_VERIFIED',
      resourceType: 'USER',
      resourceId: user.id,
      ipAddress: getClientIp(req),
    });

    const hydrated = await loadHydratedUserById(user.id);
    return res.json({ success: true, data: { user: hydrated } });
  } catch (error) {
    console.error('Verify OTP error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'VERIFY_ERROR', message: 'OTP verification failed.' },
    });
  }
});

router.post('/generate-inapp-otp', requireAuth, authRateLimiter, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
    const otp = generateNumericOtp(6);
    const emailToken = generateRandomToken(16);

    await db.insert(verificationTokens).values([
      {
        userId: user.id,
        purpose: 'PHONE_OTP',
        tokenHash: sha256(otp),
        target: user.phone || user.email,
        expiresAt,
      },
      {
        userId: user.id,
        purpose: 'EMAIL_VERIFY',
        tokenHash: sha256(emailToken),
        target: user.email,
        expiresAt,
      },
    ]);

    await recordAudit({
      actorUserId: user.id,
      action: 'INAPP_OTP_GENERATED',
      resourceType: 'USER',
      resourceId: user.id,
      ipAddress: getClientIp(req),
    });

    return res.json({
      success: true,
      data: {
        otp,
        emailToken,
        expiresInMinutes: 15,
      },
    });
  } catch (error) {
    console.error('Generate in-app OTP error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'OTP_GEN_ERROR', message: 'Could not generate in-app OTP.' },
    });
  }
});

router.post('/verify-instant', requireAuth, authRateLimiter, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const hasPendingRole = user.roles.some((r) => r.approvalStatus === 'PENDING');
    const nextStatus =
      user.status === AccountStatus.PENDING_VERIFICATION
        ? hasPendingRole
          ? AccountStatus.PENDING_ADMIN_APPROVAL
          : AccountStatus.ACTIVE
        : user.status;

    await db
      .update(users)
      .set({
        phoneVerified: true,
        emailVerified: true,
        status: nextStatus,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));

    await recordAudit({
      actorUserId: user.id,
      action: 'VERIFIED_WITHOUT_SMS_GATEWAY',
      resourceType: 'USER',
      resourceId: user.id,
      ipAddress: getClientIp(req),
    });

    const hydrated = await loadHydratedUserById(user.id);
    return res.json({ success: true, data: { user: hydrated } });
  } catch (error) {
    console.error('Instant verify error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'VERIFY_ERROR', message: 'Unable to complete in-app verification.' },
    });
  }
});

router.post('/resend-verification', requireAuth, authRateLimiter, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const channel = (req.body as { channel?: 'EMAIL' | 'OTP' }).channel || 'OTP';
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
    let inAppCode: string | undefined;

    if (channel === 'EMAIL') {
      const token = generateRandomToken(20);
      await db.insert(verificationTokens).values({
        userId: user.id,
        purpose: 'EMAIL_VERIFY',
        tokenHash: sha256(token),
        target: user.email,
        expiresAt,
      });
      pushDevOutbox({
        channel: 'EMAIL',
        target: user.email,
        subject: 'LifeLine BD Email Verification Token',
        codeOrToken: token,
      });
      inAppCode = token;
    } else {
      const otp = generateNumericOtp(6);
      await db.insert(verificationTokens).values({
        userId: user.id,
        purpose: 'PHONE_OTP',
        tokenHash: sha256(otp),
        target: user.phone || user.email,
        expiresAt,
      });
      pushDevOutbox({
        channel: 'OTP',
        target: user.phone || user.email,
        subject: 'LifeLine BD 6-Digit Phone OTP',
        codeOrToken: otp,
      });
      inAppCode = otp;
    }

    return res.json({
      success: true,
      data: {
        message: `Verification ${channel} generated.`,
        inAppCode,
      },
    });
  } catch (error) {
    console.error('Resend verification error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'RESEND_ERROR', message: 'Could not resend verification.' },
    });
  }
});

router.post('/forgot-password', authRateLimiter, async (req, res) => {
  try {
    const email = String((req.body as { email?: string }).email || '')
      .trim()
      .toLowerCase();
    if (!email) {
      return res.status(400).json({
        success: false,
        error: { code: 'EMAIL_REQUIRED', message: 'Email address is required.' },
      });
    }

    const found = await db.select().from(users).where(eq(users.email, email));
    if (found.length > 0) {
      const rawToken = generateRandomToken(20);
      await db.insert(verificationTokens).values({
        userId: found[0].id,
        purpose: 'PASSWORD_RESET',
        tokenHash: sha256(rawToken),
        target: email,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      });
      pushDevOutbox({
        channel: 'EMAIL',
        target: email,
        subject: 'LifeLine BD Password Reset Token',
        codeOrToken: rawToken,
      });
      await recordAudit({
        actorUserId: found[0].id,
        action: 'PASSWORD_RESET_REQUESTED',
        resourceType: 'AUTH',
        ipAddress: getClientIp(req),
      });
    }

    return res.json({
      success: true,
      data: {
        message: 'If an account matches that email, a reset token has been sent.',
      },
    });
  } catch (error) {
    console.error('Forgot password error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'RESET_ERROR', message: 'Password reset request failed.' },
    });
  }
});

const resetPasswordSchema = z.object({
  email: z.string().email(),
  token: z.string().min(8),
  newPassword: z
    .string()
    .min(8)
    .regex(/[A-Z]/)
    .regex(/[0-9]/),
});

router.post('/reset-password', authRateLimiter, async (req, res) => {
  try {
    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Valid email, reset token, and strong password are required.' },
      });
    }

    const email = parsed.data.email.trim().toLowerCase();
    const found = await db.select().from(users).where(eq(users.email, email));
    if (found.length === 0) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_TOKEN', message: 'Invalid or expired reset token.' },
      });
    }

    const user = found[0];
    const tokenRows = await db
      .select()
      .from(verificationTokens)
      .where(
        and(
          eq(verificationTokens.userId, user.id),
          eq(verificationTokens.purpose, 'PASSWORD_RESET'),
          eq(verificationTokens.tokenHash, sha256(parsed.data.token.trim())),
          isNull(verificationTokens.usedAt),
          gt(verificationTokens.expiresAt, new Date()),
        ),
      );

    if (tokenRows.length === 0) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_TOKEN', message: 'Invalid or expired reset token.' },
      });
    }

    await db
      .update(verificationTokens)
      .set({ usedAt: new Date() })
      .where(eq(verificationTokens.id, tokenRows[0].id));

    await db
      .update(users)
      .set({
        passwordHash: hashPassword(parsed.data.newPassword),
        failedLoginAttempts: 0,
        lockedUntil: null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));

    // Revoke all existing sessions on password reset
    await db.update(sessions).set({ isRevoked: true }).where(eq(sessions.userId, user.id));

    await recordAudit({
      actorUserId: user.id,
      action: 'PASSWORD_RESET_COMPLETED',
      resourceType: 'AUTH',
      ipAddress: getClientIp(req),
    });

    return res.json({
      success: true,
      data: { message: 'Password updated and previous sessions revoked. Please sign in.' },
    });
  } catch (error) {
    console.error('Reset password error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'RESET_ERROR', message: 'Unable to reset password.' },
    });
  }
});

router.post('/recover-account', authRateLimiter, async (req, res) => {
  try {
    const { email, phone, details } = req.body as {
      email?: string;
      phone?: string;
      details?: string;
    };
    if (!email || !phone) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Email and phone number are required.' },
      });
    }

    const found = await db.select().from(users).where(eq(users.email, email.trim().toLowerCase()));
    await recordAudit({
      actorUserId: found[0]?.id ?? null,
      action: 'ACCOUNT_RECOVERY_REQUESTED',
      resourceType: 'AUTH',
      ipAddress: getClientIp(req),
      metadata: { email: email.trim().toLowerCase(), phone: phone.trim(), details: details || '' },
    });

    return res.json({
      success: true,
      data: {
        message: 'Recovery ticket logged for verification. An administrator will verify your identity.',
      },
    });
  } catch (error) {
    console.error('Account recovery error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'RECOVERY_ERROR', message: 'Recovery submission failed.' },
    });
  }
});

router.post('/refresh', async (req, res) => {
  if (!verifySameOriginRequest(req)) {
    return res.status(403).json({
      success: false,
      error: { code: 'CSRF_BLOCKED', message: 'Origin verification failed.' },
    });
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  const rawRefresh = cookies[REFRESH_COOKIE_NAME];
  if (!rawRefresh) {
    return res.status(401).json({
      success: false,
      error: { code: 'NO_REFRESH_COOKIE', message: 'No active session cookie.' },
    });
  }

  try {
    const [sid] = rawRefresh.split('.');
    const sessionRows = await db.select().from(sessions).where(eq(sessions.sessionTokenId, sid));
    const session = sessionRows[0];
    if (
      !session ||
      session.isRevoked ||
      session.expiresAt < new Date() ||
      session.refreshTokenHash !== sha256(rawRefresh)
    ) {
      clearRefreshCookie(req, res);
      return res.status(401).json({
        success: false,
        error: { code: 'INVALID_SESSION', message: 'Session expired or revoked.' },
      });
    }

    const user = await loadHydratedUserById(session.userId);
    if (!user || user.status === AccountStatus.SUSPENDED) {
      clearRefreshCookie(req, res);
      return res.status(403).json({
        success: false,
        error: { code: 'ACCOUNT_UNAVAILABLE', message: 'Account unavailable.' },
      });
    }

    // Rotate refresh token
    const nextRefresh = `${session.sessionTokenId}.${generateRandomToken(32)}`;
    await db
      .update(sessions)
      .set({
        refreshTokenHash: sha256(nextRefresh),
        lastActiveAt: new Date(),
      })
      .where(eq(sessions.id, session.id));

    setRefreshCookie(req, res, nextRefresh);
    const accessToken = signAccessToken({
      sub: user.id,
      uid: user.uid,
      sid: session.sessionTokenId,
    });

    return res.json({
      success: true,
      data: { accessToken, user },
    });
  } catch (error) {
    console.error('Refresh error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'REFRESH_ERROR', message: 'Unable to refresh session.' },
    });
  }
});

router.post('/logout', async (req: AuthRequest, res) => {
  if (!verifySameOriginRequest(req)) {
    return res.status(403).json({
      success: false,
      error: { code: 'CSRF_BLOCKED', message: 'Origin verification failed.' },
    });
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  const rawRefresh = cookies[REFRESH_COOKIE_NAME];
  if (rawRefresh) {
    const [sid] = rawRefresh.split('.');
    if (sid) {
      await db.update(sessions).set({ isRevoked: true }).where(eq(sessions.sessionTokenId, sid));
    }
  }
  clearRefreshCookie(req, res);
  return res.json({ success: true, data: { loggedOut: true } });
});

router.get('/me', requireAuth, async (req: AuthRequest, res) => {
  return res.json({ success: true, data: { user: req.authUser } });
});

router.patch('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const {
      fullName,
      phone,
      preferredLang,
      bloodGroup,
      district,
      division,
      address,
      nidNumber,
      emergencyNotes,
      professionalLicenseNo,
      organizationName,
    } = req.body as Record<string, string | undefined>;

    await db
      .update(users)
      .set({
        fullName: fullName?.trim() || user.fullName,
        phone: phone !== undefined ? phone.trim() : user.phone,
        preferredLang: preferredLang === 'bn' || preferredLang === 'en' ? preferredLang : user.preferredLang,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));

    await db
      .insert(userProfiles)
      .values({
        userId: user.id,
        bloodGroup: bloodGroup ?? user.profile?.bloodGroup ?? null,
        district: district ?? user.profile?.district ?? null,
        division: division ?? user.profile?.division ?? null,
        address: address ?? user.profile?.address ?? null,
        nidNumber: nidNumber ?? user.profile?.nidNumber ?? null,
        emergencyNotes: emergencyNotes ?? user.profile?.emergencyNotes ?? null,
        professionalLicenseNo: professionalLicenseNo ?? user.profile?.professionalLicenseNo ?? null,
        organizationName: organizationName ?? user.profile?.organizationName ?? null,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: userProfiles.userId,
        set: {
          bloodGroup: bloodGroup !== undefined ? bloodGroup : user.profile?.bloodGroup ?? null,
          district: district !== undefined ? district : user.profile?.district ?? null,
          division: division !== undefined ? division : user.profile?.division ?? null,
          address: address !== undefined ? address : user.profile?.address ?? null,
          nidNumber: nidNumber !== undefined ? nidNumber : user.profile?.nidNumber ?? null,
          emergencyNotes: emergencyNotes !== undefined ? emergencyNotes : user.profile?.emergencyNotes ?? null,
          professionalLicenseNo:
            professionalLicenseNo !== undefined
              ? professionalLicenseNo
              : user.profile?.professionalLicenseNo ?? null,
          organizationName:
            organizationName !== undefined ? organizationName : user.profile?.organizationName ?? null,
          updatedAt: new Date(),
        },
      });

    await recordAudit({
      actorUserId: user.id,
      action: 'PROFILE_UPDATED',
      resourceType: 'USER_PROFILE',
      resourceId: user.id,
      ipAddress: getClientIp(req),
    });

    const hydrated = await loadHydratedUserById(user.id);
    return res.json({ success: true, data: { user: hydrated } });
  } catch (error) {
    console.error('Update profile error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'PROFILE_UPDATE_ERROR', message: 'Failed to update profile.' },
    });
  }
});

router.post('/change-password', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const { currentPassword, newPassword } = req.body as {
      currentPassword?: string;
      newPassword?: string;
    };
    if (!newPassword || newPassword.length < 8 || !/[A-Z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'WEAK_PASSWORD',
          message: 'New password must be 8+ characters with an uppercase letter and a number.',
        },
      });
    }

    const rows = await db.select().from(users).where(eq(users.id, user.id));
    if (rows[0]?.passwordHash) {
      if (!currentPassword || !verifyPassword(currentPassword, rows[0].passwordHash)) {
        return res.status(400).json({
          success: false,
          error: { code: 'WRONG_PASSWORD', message: 'Current password is incorrect.' },
        });
      }
    }

    await db
      .update(users)
      .set({ passwordHash: hashPassword(newPassword), updatedAt: new Date() })
      .where(eq(users.id, user.id));

    await recordAudit({
      actorUserId: user.id,
      action: 'PASSWORD_CHANGED',
      resourceType: 'AUTH',
      resourceId: user.id,
      ipAddress: getClientIp(req),
    });

    return res.json({ success: true, data: { message: 'Password updated successfully.' } });
  } catch (error) {
    console.error('Change password error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'PASSWORD_ERROR', message: 'Could not update password.' },
    });
  }
});

router.get('/sessions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const activeSessions = await db
      .select({
        id: sessions.id,
        sessionTokenId: sessions.sessionTokenId,
        ipAddress: sessions.ipAddress,
        userAgent: sessions.userAgent,
        isRevoked: sessions.isRevoked,
        expiresAt: sessions.expiresAt,
        lastActiveAt: sessions.lastActiveAt,
        createdAt: sessions.createdAt,
      })
      .from(sessions)
      .where(and(eq(sessions.userId, user.id), eq(sessions.isRevoked, false)))
      .orderBy(desc(sessions.lastActiveAt));

    return res.json({
      success: true,
      data: activeSessions.map((s) => ({
        ...s,
        isCurrent: s.sessionTokenId === req.sessionTokenId,
      })),
    });
  } catch (error) {
    console.error('List sessions error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'SESSION_LIST_ERROR', message: 'Unable to fetch active sessions.' },
    });
  }
});

router.delete('/sessions/:sessionId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const sessionId = Number(req.params.sessionId);
    await db
      .update(sessions)
      .set({ isRevoked: true })
      .where(and(eq(sessions.id, sessionId), eq(sessions.userId, user.id)));

    await recordAudit({
      actorUserId: user.id,
      action: 'SESSION_REVOKED',
      resourceType: 'SESSION',
      resourceId: sessionId,
      ipAddress: getClientIp(req),
    });

    return res.json({ success: true, data: { revoked: true } });
  } catch (error) {
    console.error('Revoke session error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'SESSION_REVOKE_ERROR', message: 'Unable to revoke session.' },
    });
  }
});

router.get('/dev-outbox', requireAuth, (req: AuthRequest, res) => {
  if (process.env.NODE_ENV === 'production' || process.env.SMTP_HOST) {
    return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Not available.' } });
  }
  const user = req.authUser!;
  const items = getDevOutboxForTarget().filter(
    (m) =>
      m.target.toLowerCase() === user.email.toLowerCase() ||
      (user.phone && m.target === user.phone),
  );
  return res.json({
    success: true,
    data: items,
  });
});

export default router;
