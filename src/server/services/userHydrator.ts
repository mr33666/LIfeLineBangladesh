import { and, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  permissions,
  rolePermissions,
  roles,
  userProfiles,
  userRoles,
  users,
} from '../../db/schema.ts';

export interface HydratedUserRole {
  roleId: number;
  slug: string;
  name: string;
  nameBn: string;
  approvalStatus: string;
  isPrimary: boolean;
  isActive: boolean;
}

export interface HydratedUser {
  id: number;
  uid: string;
  email: string;
  phone: string | null;
  fullName: string;
  status: string;
  suspendedReason: string | null;
  emailVerified: boolean;
  phoneVerified: boolean;
  preferredLang: string;
  lastLoginAt: Date | null;
  createdAt: Date;
  profile: {
    nidNumber: string | null;
    bloodGroup: string | null;
    district: string | null;
    division: string | null;
    address: string | null;
    professionalLicenseNo: string | null;
    organizationName: string | null;
    emergencyNotes: string | null;
  } | null;
  roles: HydratedUserRole[];
  permissions: string[];
}

export async function loadHydratedUserById(userId: number): Promise<HydratedUser | null> {
  const userRows = await db.select().from(users).where(eq(users.id, userId));
  if (userRows.length === 0) return null;
  const user = userRows[0];

  const profileRows = await db.select().from(userProfiles).where(eq(userProfiles.userId, user.id));
  const profile = profileRows[0] ?? null;

  const assignedRoles = await db
    .select({
      roleId: roles.id,
      slug: roles.slug,
      name: roles.name,
      nameBn: roles.nameBn,
      isActive: roles.isActive,
      approvalStatus: userRoles.approvalStatus,
      isPrimary: userRoles.isPrimary,
    })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(eq(userRoles.userId, user.id));

  const approvedActiveRoleIds = assignedRoles
    .filter((r) => r.approvalStatus === 'APPROVED' && r.isActive)
    .map((r) => r.roleId);

  const permSet = new Set<string>();
  for (const rId of approvedActiveRoleIds) {
    const perms = await db
      .select({ key: permissions.key })
      .from(rolePermissions)
      .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
      .where(eq(rolePermissions.roleId, rId));
    for (const p of perms) {
      permSet.add(p.key);
    }
  }

  return {
    id: user.id,
    uid: user.uid,
    email: user.email,
    phone: user.phone,
    fullName: user.fullName,
    status: user.status,
    suspendedReason: user.suspendedReason,
    emailVerified: user.emailVerified,
    phoneVerified: user.phoneVerified,
    preferredLang: user.preferredLang,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    profile: profile
      ? {
          nidNumber: profile.nidNumber,
          bloodGroup: profile.bloodGroup,
          district: profile.district,
          division: profile.division,
          address: profile.address,
          professionalLicenseNo: profile.professionalLicenseNo,
          organizationName: profile.organizationName,
          emergencyNotes: profile.emergencyNotes,
        }
      : null,
    roles: assignedRoles,
    permissions: Array.from(permSet),
  };
}

export async function loadHydratedUserByUid(uid: string): Promise<HydratedUser | null> {
  const rows = await db.select({ id: users.id }).from(users).where(eq(users.uid, uid));
  if (rows.length === 0) return null;
  return loadHydratedUserById(rows[0].id);
}

export async function hasSuperAdmin(): Promise<boolean> {
  const rows = await db
    .select({ id: userRoles.id })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(and(eq(roles.slug, 'SUPER_ADMIN'), eq(userRoles.approvalStatus, 'APPROVED')));
  return rows.length > 0;
}
