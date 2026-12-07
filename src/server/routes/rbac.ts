import { Router } from 'express';
import { and, count, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { ensureRbacSeeded } from '../../db/seed.ts';
import {
  ambulances,
  appointments,
  auditLogs,
  bloodRequests,
  disasterNotices,
  doctors,
  emergencyContacts,
  emergencyRequests,
  hospitals,
  medicalRecords,
  notifications,
  permissionHistory,
  permissions,
  pharmacies,
  rolePermissions,
  roles,
  sessions,
  shelters,
  userRoles,
  users,
} from '../../db/schema.ts';
import { AccountStatus, RoleSlug } from '../../shared/rbac.ts';
import { requireAuth, requirePermission, type AuthRequest } from '../middleware/auth.ts';
import { getClientIp } from '../security.ts';
import { createNotification, recordAudit } from '../services/audit.ts';
import { loadHydratedUserById } from '../services/userHydrator.ts';

const router = Router();

router.use(requireAuth);

// --- Roles & Permissions Management ---

router.get('/rbac/roles', requirePermission('users.read'), async (_req, res) => {
  try {
    await ensureRbacSeeded();
    const roleRows = await db.select().from(roles);
    const permRows = await db.select().from(permissions);
    const rpRows = await db.select().from(rolePermissions);

    const permMap = new Map(permRows.map((p) => [p.id, p.key]));
    const result = roleRows.map((role) => ({
      ...role,
      permissions: rpRows
        .filter((rp) => rp.roleId === role.id)
        .map((rp) => permMap.get(rp.permissionId))
        .filter(Boolean),
    }));

    return res.json({ success: true, data: result });
  } catch (error) {
    console.error('List roles error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'RBAC_ERROR', message: 'Failed to load roles.' },
    });
  }
});

router.get('/rbac/permissions', requirePermission('users.read'), async (_req, res) => {
  try {
    await ensureRbacSeeded();
    const permRows = await db.select().from(permissions);
    return res.json({ success: true, data: permRows });
  } catch (error) {
    console.error('List permissions error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'RBAC_ERROR', message: 'Failed to load permissions.' },
    });
  }
});

const createRoleSchema = z.object({
  slug: z
    .string()
    .min(3)
    .max(40)
    .regex(/^[A-Z0-9_]+$/, 'Slug must be uppercase alphanumeric with underscores'),
  name: z.string().min(2).max(80),
  nameBn: z.string().min(1).max(80),
  description: z.string().min(4).max(300),
  requiresAdminApproval: z.boolean().default(true),
  selfRegistrable: z.boolean().default(false),
});

router.post('/rbac/roles', requirePermission('roles.manage'), async (req: AuthRequest, res) => {
  try {
    const parsed = createRoleSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid role payload' },
      });
    }

    const existing = await db.select().from(roles).where(eq(roles.slug, parsed.data.slug));
    if (existing.length > 0) {
      return res.status(409).json({
        success: false,
        error: { code: 'ROLE_EXISTS', message: 'A role with this slug already exists.' },
      });
    }

    const inserted = await db
      .insert(roles)
      .values({
        ...parsed.data,
        isSystem: false,
        isActive: true,
      })
      .returning();

    await db.insert(permissionHistory).values({
      actorUserId: req.authUser!.id,
      targetType: 'ROLE',
      targetId: String(inserted[0].id),
      action: 'CREATE_ROLE',
      details: parsed.data,
    });

    await recordAudit({
      actorUserId: req.authUser!.id,
      action: 'CREATE_ROLE',
      resourceType: 'ROLE',
      resourceId: inserted[0].id,
      ipAddress: getClientIp(req),
      metadata: parsed.data,
    });

    return res.status(201).json({ success: true, data: inserted[0] });
  } catch (error) {
    console.error('Create role error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'ROLE_CREATE_ERROR', message: 'Failed to create role.' },
    });
  }
});

router.patch('/rbac/roles/:id', requirePermission('roles.manage'), async (req: AuthRequest, res) => {
  try {
    const roleId = Number(req.params.id);
    const existing = await db.select().from(roles).where(eq(roles.id, roleId));
    if (existing.length === 0) {
      return res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Role not found.' },
      });
    }

    const role = existing[0];
    const { name, nameBn, description, isActive, requiresAdminApproval } = req.body as {
      name?: string;
      nameBn?: string;
      description?: string;
      isActive?: boolean;
      requiresAdminApproval?: boolean;
    };

    if (role.slug === RoleSlug.SUPER_ADMIN && isActive === false) {
      return res.status(400).json({
        success: false,
        error: { code: 'PROTECTED_ROLE', message: 'Super Admin role cannot be disabled.' },
      });
    }

    const updated = await db
      .update(roles)
      .set({
        name: name?.trim() || role.name,
        nameBn: nameBn?.trim() || role.nameBn,
        description: description?.trim() || role.description,
        isActive: typeof isActive === 'boolean' ? isActive : role.isActive,
        requiresAdminApproval:
          typeof requiresAdminApproval === 'boolean'
            ? requiresAdminApproval
            : role.requiresAdminApproval,
      })
      .where(eq(roles.id, roleId))
      .returning();

    await db.insert(permissionHistory).values({
      actorUserId: req.authUser!.id,
      targetType: 'ROLE',
      targetId: String(roleId),
      action: isActive === false ? 'DISABLE_ROLE' : 'UPDATE_ROLE',
      details: { name, nameBn, description, isActive, requiresAdminApproval },
    });

    return res.json({ success: true, data: updated[0] });
  } catch (error) {
    console.error('Update role error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'ROLE_UPDATE_ERROR', message: 'Failed to update role.' },
    });
  }
});

const createPermSchema = z.object({
  key: z
    .string()
    .min(3)
    .max(60)
    .regex(/^[a-z0-9_]+\.[a-z0-9_]+$/, 'Use module.action lowercase format (e.g., billing.export)'),
  module: z.string().min(2).max(40),
  description: z.string().min(4).max(200),
});

router.post(
  '/rbac/permissions',
  requirePermission('permissions.manage'),
  async (req: AuthRequest, res) => {
    try {
      const parsed = createPermSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid permission' },
        });
      }

      const existing = await db.select().from(permissions).where(eq(permissions.key, parsed.data.key));
      if (existing.length > 0) {
        return res.status(409).json({
          success: false,
          error: { code: 'PERMISSION_EXISTS', message: 'Permission key already exists.' },
        });
      }

      const inserted = await db
        .insert(permissions)
        .values({ ...parsed.data, isSystem: false })
        .returning();

      await db.insert(permissionHistory).values({
        actorUserId: req.authUser!.id,
        targetType: 'PERMISSION',
        targetId: parsed.data.key,
        action: 'CREATE_PERMISSION',
        details: parsed.data,
      });

      return res.status(201).json({ success: true, data: inserted[0] });
    } catch (error) {
      console.error('Create permission error:', error);
      return res.status(500).json({
        success: false,
        error: { code: 'PERMISSION_ERROR', message: 'Failed to create permission.' },
      });
    }
  },
);

router.post(
  '/rbac/roles/:id/permissions',
  requirePermission('permissions.manage'),
  async (req: AuthRequest, res) => {
    try {
      const roleId = Number(req.params.id);
      const { permissionKey, action } = req.body as {
        permissionKey?: string;
        action?: 'GRANT' | 'REVOKE';
      };
      if (!permissionKey || (action !== 'GRANT' && action !== 'REVOKE')) {
        return res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'permissionKey and action (GRANT|REVOKE) required.' },
        });
      }

      const roleRows = await db.select().from(roles).where(eq(roles.id, roleId));
      const permRows = await db.select().from(permissions).where(eq(permissions.key, permissionKey));
      if (roleRows.length === 0 || permRows.length === 0) {
        return res.status(404).json({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Role or permission not found.' },
        });
      }

      if (
        roleRows[0].slug === RoleSlug.SUPER_ADMIN &&
        action === 'REVOKE' &&
        (permissionKey === 'roles.manage' || permissionKey === 'permissions.manage')
      ) {
        return res.status(400).json({
          success: false,
          error: { code: 'PROTECTED_PERMISSION', message: 'Cannot revoke core RBAC permissions from Super Admin.' },
        });
      }

      if (action === 'GRANT') {
        await db
          .insert(rolePermissions)
          .values({
            roleId,
            permissionId: permRows[0].id,
            grantedByUserId: req.authUser!.id,
          })
          .onConflictDoNothing();
      } else {
        await db
          .delete(rolePermissions)
          .where(
            and(
              eq(rolePermissions.roleId, roleId),
              eq(rolePermissions.permissionId, permRows[0].id),
            ),
          );
      }

      await db.insert(permissionHistory).values({
        actorUserId: req.authUser!.id,
        targetType: 'ROLE',
        targetId: roleRows[0].slug,
        action: action === 'GRANT' ? 'GRANT_PERMISSION' : 'REVOKE_PERMISSION',
        details: { permissionKey, roleId },
      });

      await recordAudit({
        actorUserId: req.authUser!.id,
        action: action === 'GRANT' ? 'GRANT_PERMISSION' : 'REVOKE_PERMISSION',
        resourceType: 'ROLE_PERMISSION',
        resourceId: `${roleRows[0].slug}:${permissionKey}`,
        ipAddress: getClientIp(req),
      });

      return res.json({ success: true, data: { updated: true } });
    } catch (error) {
      console.error('Role permission toggle error:', error);
      return res.status(500).json({
        success: false,
        error: { code: 'RBAC_ERROR', message: 'Failed to update role permission.' },
      });
    }
  },
);

router.get('/rbac/permission-history', requirePermission('audit.read'), async (_req, res) => {
  try {
    const history = await db
      .select()
      .from(permissionHistory)
      .orderBy(desc(permissionHistory.createdAt))
      .limit(100);
    return res.json({ success: true, data: history });
  } catch (error) {
    console.error('Permission history error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'AUDIT_ERROR', message: 'Failed to load permission history.' },
    });
  }
});

// --- User Management & Role Verification ---

router.get('/users', requirePermission('users.read'), async (req: AuthRequest, res) => {
  try {
    const allUsers = await db.select().from(users).orderBy(desc(users.createdAt)).limit(100);
    const hydratedList = await Promise.all(allUsers.map((u) => loadHydratedUserById(u.id)));
    const search = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const filtered = search
      ? hydratedList.filter(
          (u) =>
            u &&
            (u.fullName.toLowerCase().includes(search) ||
              u.email.toLowerCase().includes(search) ||
              (u.phone && u.phone.includes(search))),
        )
      : hydratedList;
    return res.json({ success: true, data: filtered.filter(Boolean) });
  } catch (error) {
    console.error('List users error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'USERS_ERROR', message: 'Failed to list users.' },
    });
  }
});

router.post('/users/:id/roles', requirePermission('users.update'), async (req: AuthRequest, res) => {
  try {
    const targetUserId = Number(req.params.id);
    const { roleSlug, action } = req.body as {
      roleSlug?: string;
      action?: 'ASSIGN' | 'APPROVE' | 'REJECT' | 'REMOVE';
    };

    if (!roleSlug || !action) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'roleSlug and action are required.' },
      });
    }

    const actorIsSuperAdmin = req.authUser!.roles.some(
      (r) => r.slug === RoleSlug.SUPER_ADMIN && r.approvalStatus === 'APPROVED',
    );
    if (
      (roleSlug === RoleSlug.SUPER_ADMIN || roleSlug === RoleSlug.ADMIN) &&
      !actorIsSuperAdmin
    ) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'SUPER_ADMIN_ONLY',
          message: 'Only Super Admin can assign or modify Admin / Super Admin roles.',
        },
      });
    }

    const roleRows = await db.select().from(roles).where(eq(roles.slug, roleSlug));
    if (roleRows.length === 0) {
      return res.status(404).json({
        success: false,
        error: { code: 'ROLE_NOT_FOUND', message: 'Role not found.' },
      });
    }
    const role = roleRows[0];

    if (action === 'ASSIGN' || action === 'APPROVE') {
      await db
        .insert(userRoles)
        .values({
          userId: targetUserId,
          roleId: role.id,
          approvalStatus: 'APPROVED',
          approvedByUserId: req.authUser!.id,
          approvedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [userRoles.userId, userRoles.roleId],
          set: {
            approvalStatus: 'APPROVED',
            approvedByUserId: req.authUser!.id,
            approvedAt: new Date(),
          },
        });

      const targetRows = await db.select().from(users).where(eq(users.id, targetUserId));
      if (targetRows[0]?.status === AccountStatus.PENDING_ADMIN_APPROVAL) {
        await db
          .update(users)
          .set({ status: AccountStatus.ACTIVE, updatedAt: new Date() })
          .where(eq(users.id, targetUserId));
      }

      await createNotification({
        userId: targetUserId,
        category: 'VERIFICATION',
        title: `Role approved: ${role.name}`,
        message: `Your ${role.name} capabilities are now active.`,
      });
    } else if (action === 'REJECT') {
      await db
        .update(userRoles)
        .set({ approvalStatus: 'REJECTED' })
        .where(and(eq(userRoles.userId, targetUserId), eq(userRoles.roleId, role.id)));
    } else if (action === 'REMOVE') {
      await db
        .delete(userRoles)
        .where(and(eq(userRoles.userId, targetUserId), eq(userRoles.roleId, role.id)));
    }

    await db.insert(permissionHistory).values({
      actorUserId: req.authUser!.id,
      targetType: 'USER_ROLE',
      targetId: String(targetUserId),
      action: `${action}_ROLE`,
      details: { roleSlug },
    });

    await recordAudit({
      actorUserId: req.authUser!.id,
      action: `USER_ROLE_${action}`,
      resourceType: 'USER_ROLE',
      resourceId: `${targetUserId}:${roleSlug}`,
      ipAddress: getClientIp(req),
    });

    const updatedUser = await loadHydratedUserById(targetUserId);
    return res.json({ success: true, data: { user: updatedUser } });
  } catch (error) {
    console.error('Manage user role error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'USER_ROLE_ERROR', message: 'Failed to update user role.' },
    });
  }
});

router.patch('/users/:id/status', requirePermission('users.update'), async (req: AuthRequest, res) => {
  try {
    const targetUserId = Number(req.params.id);
    const { status, reason } = req.body as { status?: string; reason?: string };

    if (!status || !Object.values(AccountStatus).includes(status as AccountStatus)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_STATUS', message: 'Invalid account status.' },
      });
    }

    const target = await loadHydratedUserById(targetUserId);
    if (!target) {
      return res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'User not found.' },
      });
    }

    const targetIsSuper = target.roles.some((r) => r.slug === RoleSlug.SUPER_ADMIN);
    if (targetIsSuper && status === AccountStatus.SUSPENDED) {
      return res.status(400).json({
        success: false,
        error: { code: 'PROTECTED_USER', message: 'Super Admin account cannot be suspended.' },
      });
    }

    await db
      .update(users)
      .set({
        status,
        suspendedReason: status === AccountStatus.SUSPENDED ? reason || 'Policy violation' : null,
        lockedUntil: status === AccountStatus.ACTIVE ? null : undefined,
        failedLoginAttempts: status === AccountStatus.ACTIVE ? 0 : undefined,
        updatedAt: new Date(),
      })
      .where(eq(users.id, targetUserId));

    await recordAudit({
      actorUserId: req.authUser!.id,
      action: `USER_STATUS_${status}`,
      resourceType: 'USER',
      resourceId: targetUserId,
      ipAddress: getClientIp(req),
      metadata: { reason },
    });

    const updatedUser = await loadHydratedUserById(targetUserId);
    return res.json({ success: true, data: { user: updatedUser } });
  } catch (error) {
    console.error('Update user status error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'STATUS_ERROR', message: 'Failed to update user status.' },
    });
  }
});

// --- Notifications & Audit Logs ---

router.get('/notifications', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.authUser!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(40);
    return res.json({ success: true, data: rows });
  } catch (error) {
    console.error('Notifications error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'NOTIFICATIONS_ERROR', message: 'Failed to load notifications.' },
    });
  }
});

router.patch('/notifications/:id/read', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    await db
      .update(notifications)
      .set({ isRead: true, readAt: new Date() })
      .where(and(eq(notifications.id, id), eq(notifications.userId, req.authUser!.id)));
    return res.json({ success: true, data: { read: true } });
  } catch (error) {
    console.error('Mark notification read error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'NOTIFICATIONS_ERROR', message: 'Failed to update notification.' },
    });
  }
});

router.get('/audit', requirePermission('audit.read'), async (req: AuthRequest, res) => {
  try {
    const canViewAll = req.authUser!.roles.some(
      (r) =>
        (r.slug === RoleSlug.SUPER_ADMIN || r.slug === RoleSlug.ADMIN) &&
        r.approvalStatus === 'APPROVED',
    );
    const rows = canViewAll
      ? await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(100)
      : await db
          .select()
          .from(auditLogs)
          .where(eq(auditLogs.actorUserId, req.authUser!.id))
          .orderBy(desc(auditLogs.createdAt))
          .limit(50);

    return res.json({ success: true, data: rows });
  } catch (error) {
    console.error('Audit fetch error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'AUDIT_ERROR', message: 'Failed to load audit logs.' },
    });
  }
});

// --- Read-Only Cloud SQL Database Explorer (Super Admin Only) ---

router.get('/rbac/db-overview', requirePermission('system.settings'), async (_req, res) => {
  try {
    const [
      uCount,
      hCount,
      dCount,
      pCount,
      sCount,
      aCount,
      eCount,
      apCount,
      bCount,
      mCount,
      ecCount,
      dnCount,
      auCount,
      sessCount,
    ] = await Promise.all([
      db.select({ value: count() }).from(users),
      db.select({ value: count() }).from(hospitals),
      db.select({ value: count() }).from(doctors),
      db.select({ value: count() }).from(pharmacies),
      db.select({ value: count() }).from(shelters),
      db.select({ value: count() }).from(ambulances),
      db.select({ value: count() }).from(emergencyRequests),
      db.select({ value: count() }).from(appointments),
      db.select({ value: count() }).from(bloodRequests),
      db.select({ value: count() }).from(medicalRecords),
      db.select({ value: count() }).from(emergencyContacts),
      db.select({ value: count() }).from(disasterNotices),
      db.select({ value: count() }).from(auditLogs),
      db.select({ value: count() }).from(sessions),
    ]);

    return res.json({
      success: true,
      data: {
        engine: 'Google Cloud SQL (PostgreSQL)',
        databaseName: process.env.SQL_DB_NAME || 'lifeline_bd',
        tables: [
          { key: 'users', label: 'Users & Accounts', count: Number(uCount[0]?.value ?? 0) },
          { key: 'emergency_requests', label: 'SOS Dispatches', count: Number(eCount[0]?.value ?? 0) },
          { key: 'appointments', label: 'Doctor Appointments', count: Number(apCount[0]?.value ?? 0) },
          { key: 'hospitals', label: 'Hospitals & ICU Beds', count: Number(hCount[0]?.value ?? 0) },
          { key: 'doctors', label: 'Verified Doctors', count: Number(dCount[0]?.value ?? 0) },
          { key: 'pharmacies', label: 'Pharmacies', count: Number(pCount[0]?.value ?? 0) },
          { key: 'ambulances', label: 'Ambulance Fleet', count: Number(aCount[0]?.value ?? 0) },
          { key: 'shelters', label: 'Emergency Shelters', count: Number(sCount[0]?.value ?? 0) },
          { key: 'blood_requests', label: 'Blood Requests', count: Number(bCount[0]?.value ?? 0) },
          { key: 'medical_records', label: 'Medical Records', count: Number(mCount[0]?.value ?? 0) },
          { key: 'emergency_contacts', label: 'Emergency Hotlines', count: Number(ecCount[0]?.value ?? 0) },
          { key: 'disaster_notices', label: 'Disaster Notices', count: Number(dnCount[0]?.value ?? 0) },
          { key: 'sessions', label: 'Login Sessions', count: Number(sessCount[0]?.value ?? 0) },
          { key: 'audit_logs', label: 'Audit Logs', count: Number(auCount[0]?.value ?? 0) },
        ],
      },
    });
  } catch (error) {
    console.error('DB overview error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'DB_OVERVIEW_ERROR', message: 'Failed to inspect database tables.' },
    });
  }
});

router.get('/rbac/db-table/:tableKey', requirePermission('system.settings'), async (req, res) => {
  try {
    const key = String(req.params.tableKey);
    let rows: Array<Record<string, unknown>> = [];

    switch (key) {
      case 'users':
        rows = await db
          .select({
            id: users.id,
            fullName: users.fullName,
            email: users.email,
            phone: users.phone,
            status: users.status,
            emailVerified: users.emailVerified,
            phoneVerified: users.phoneVerified,
            lastLoginAt: users.lastLoginAt,
            createdAt: users.createdAt,
          })
          .from(users)
          .orderBy(desc(users.id))
          .limit(50);
        break;
      case 'emergency_requests':
        rows = await db.select().from(emergencyRequests).orderBy(desc(emergencyRequests.id)).limit(50);
        break;
      case 'appointments':
        rows = await db.select().from(appointments).orderBy(desc(appointments.id)).limit(50);
        break;
      case 'hospitals':
        rows = await db
          .select({
            id: hospitals.id,
            code: hospitals.code,
            name: hospitals.name,
            division: hospitals.division,
            district: hospitals.district,
            hospitalType: hospitals.hospitalType,
            icuBedsFree: hospitals.icuBedsFree,
            generalBedsFree: hospitals.generalBedsFree,
            erFeeBdt: hospitals.erFeeBdt,
          })
          .from(hospitals)
          .orderBy(desc(hospitals.id))
          .limit(50);
        break;
      case 'doctors':
        rows = await db
          .select({
            id: doctors.id,
            code: doctors.code,
            fullName: doctors.fullName,
            specialty: doctors.specialty,
            hospitalName: doctors.hospitalName,
            district: doctors.district,
            consultationFeeBdt: doctors.consultationFeeBdt,
            availableToday: doctors.availableToday,
          })
          .from(doctors)
          .orderBy(desc(doctors.id))
          .limit(50);
        break;
      case 'pharmacies':
        rows = await db
          .select({
            id: pharmacies.id,
            code: pharmacies.code,
            name: pharmacies.name,
            district: pharmacies.district,
            phone: pharmacies.phone,
            is24Hours: pharmacies.is24Hours,
            hasOxygenRefill: pharmacies.hasOxygenRefill,
          })
          .from(pharmacies)
          .orderBy(desc(pharmacies.id))
          .limit(50);
        break;
      case 'ambulances':
        rows = await db
          .select({
            id: ambulances.id,
            code: ambulances.code,
            vehiclePlate: ambulances.vehiclePlate,
            ambulanceType: ambulances.ambulanceType,
            operatorName: ambulances.operatorName,
            district: ambulances.district,
            baseFareBdt: ambulances.baseFareBdt,
            availability: ambulances.availability,
          })
          .from(ambulances)
          .orderBy(desc(ambulances.id))
          .limit(50);
        break;
      case 'shelters':
        rows = await db
          .select({
            id: shelters.id,
            code: shelters.code,
            name: shelters.name,
            district: shelters.district,
            category: shelters.category,
            capacity: shelters.capacity,
            occupiedCount: shelters.occupiedCount,
            status: shelters.status,
          })
          .from(shelters)
          .orderBy(desc(shelters.id))
          .limit(50);
        break;
      case 'blood_requests':
        rows = await db.select().from(bloodRequests).orderBy(desc(bloodRequests.id)).limit(50);
        break;
      case 'medical_records':
        rows = await db.select().from(medicalRecords).orderBy(desc(medicalRecords.id)).limit(50);
        break;
      case 'emergency_contacts':
        rows = await db
          .select({
            id: emergencyContacts.id,
            code: emergencyContacts.code,
            name: emergencyContacts.name,
            category: emergencyContacts.category,
            hotlineNumber: emergencyContacts.hotlineNumber,
            division: emergencyContacts.division,
            is24x7: emergencyContacts.is24x7,
          })
          .from(emergencyContacts)
          .orderBy(desc(emergencyContacts.id))
          .limit(50);
        break;
      case 'disaster_notices':
        rows = await db
          .select({
            id: disasterNotices.id,
            code: disasterNotices.code,
            title: disasterNotices.title,
            hazardType: disasterNotices.hazardType,
            severity: disasterNotices.severity,
            division: disasterNotices.division,
            isActive: disasterNotices.isActive,
            issuedAt: disasterNotices.issuedAt,
          })
          .from(disasterNotices)
          .orderBy(desc(disasterNotices.id))
          .limit(50);
        break;
      case 'sessions':
        rows = await db
          .select({
            id: sessions.id,
            userId: sessions.userId,
            ipAddress: sessions.ipAddress,
            userAgent: sessions.userAgent,
            isRevoked: sessions.isRevoked,
            lastActiveAt: sessions.lastActiveAt,
            expiresAt: sessions.expiresAt,
          })
          .from(sessions)
          .orderBy(desc(sessions.id))
          .limit(50);
        break;
      case 'audit_logs':
        rows = await db.select().from(auditLogs).orderBy(desc(auditLogs.id)).limit(50);
        break;
      default:
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_TABLE', message: 'Unsupported table key.' },
        });
    }

    return res.json({ success: true, data: { tableKey: key, rows } });
  } catch (error) {
    console.error('DB table read error:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'DB_READ_ERROR', message: 'Failed to read table rows.' },
    });
  }
});

export default router;
