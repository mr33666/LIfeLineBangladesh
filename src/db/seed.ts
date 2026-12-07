import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  permissions,
  rolePermissions,
  roles,
  systemSettings,
  userProfiles,
  userRoles,
  users,
} from './schema.ts';
import { hashPassword } from '../server/security.ts';
import { AccountStatus, PERMISSION_DEFINITIONS, ROLE_DEFINITIONS, RoleSlug } from '../shared/rbac.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureRbacSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runIdempotentSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

async function runIdempotentSeed(): Promise<void> {
  // 1. Upsert all canonical permissions
  for (const perm of PERMISSION_DEFINITIONS) {
    await db
      .insert(permissions)
      .values({
        key: perm.key,
        module: perm.module,
        description: perm.description,
        isSystem: true,
      })
      .onConflictDoUpdate({
        target: permissions.key,
        set: {
          module: perm.module,
          description: perm.description,
        },
      });
  }

  const allPerms = await db.select().from(permissions);
  const permByKey = new Map(allPerms.map((p) => [p.key, p.id]));

  // 2. Upsert all 12 roles and bind default permissions only when role is newly created
  for (const roleDef of ROLE_DEFINITIONS) {
    const existing = await db.select().from(roles).where(eq(roles.slug, roleDef.slug));
    let roleId: number;
    if (existing.length === 0) {
      const inserted = await db
        .insert(roles)
        .values({
          slug: roleDef.slug,
          name: roleDef.name,
          nameBn: roleDef.nameBn,
          description: roleDef.description,
          requiresAdminApproval: roleDef.requiresAdminApproval,
          selfRegistrable: roleDef.selfRegistrable,
          isSystem: true,
          isActive: true,
        })
        .returning();
      roleId = inserted[0].id;

      for (const permKey of roleDef.permissions) {
        const permId = permByKey.get(permKey);
        if (permId) {
          await db
            .insert(rolePermissions)
            .values({
              roleId,
              permissionId: permId,
            })
            .onConflictDoNothing();
        }
      }
    }
  }

  // 3. Seed default system settings if absent
  await db
    .insert(systemSettings)
    .values({
      key: 'security_policy',
      value: {
        maxFailedLogins: 5,
        lockoutMinutes: 15,
        otpExpiryMinutes: 10,
        sessionTimeoutMinutes: 15,
        refreshExpiryDays: 14,
        requireProfessionalVerification: true,
      },
    })
    .onConflictDoNothing();

  // 4. Seed persistent always-available portal accounts (stored in Cloud SQL, zero browser storage)
  const adminPassword = process.env.SEED_DEMO_ADMIN_PASSWORD || 'AdminLife@2026';
  const userPassword = process.env.SEED_DEMO_USER_PASSWORD || 'LifeLine@2026';

  const portalAccounts = [
    {
      email: 'patient@lifelinebd.org',
      phone: '+8801711000101',
      fullName: 'Ayesha Rahman (Citizen)',
      roleSlug: RoleSlug.PATIENT,
      password: userPassword,
      district: 'Dhaka',
      division: 'Dhaka',
      bloodGroup: 'O+',
      licenseNo: null,
      organizationName: null,
    },
    {
      email: 'doctor@lifelinebd.org',
      phone: '+8801711000102',
      fullName: 'Dr. Mahmudul Hasan',
      roleSlug: RoleSlug.DOCTOR,
      password: userPassword,
      district: 'Dhaka',
      division: 'Dhaka',
      bloodGroup: 'A+',
      licenseNo: 'BMDC-A-48210',
      organizationName: 'Dhaka Medical College Hospital',
    },
    {
      email: 'driver@lifelinebd.org',
      phone: '+8801711000103',
      fullName: 'Kamrul Islam (Ambulance Pilot)',
      roleSlug: RoleSlug.AMBULANCE_DRIVER,
      password: userPassword,
      district: 'Dhaka',
      division: 'Dhaka',
      bloodGroup: 'B+',
      licenseNo: 'BRTA-DM-19402',
      organizationName: 'Dhaka Central ICU Fleet',
    },
    {
      email: 'admin@lifelinebd.org',
      phone: '+8801711000100',
      fullName: 'LifeLine Bangladesh Admin',
      roleSlug: RoleSlug.SUPER_ADMIN,
      password: adminPassword,
      district: 'Dhaka',
      division: 'Dhaka',
      bloodGroup: 'AB+',
      licenseNo: 'DGHS-CTRL-001',
      organizationName: 'LifeLine Bangladesh National Operations',
    },
  ];

  const allRoles = await db.select().from(roles);
  const roleBySlug = new Map(allRoles.map((r) => [r.slug, r]));

  for (const acct of portalAccounts) {
    const existingUser = await db.select().from(users).where(eq(users.email, acct.email));
    if (existingUser.length > 0) {
      continue;
    }
    const roleRow = roleBySlug.get(acct.roleSlug);
    if (!roleRow) {
      continue;
    }

    const insertedUser = await db
      .insert(users)
      .values({
        uid: `seed-${crypto.randomUUID()}`,
        email: acct.email,
        phone: acct.phone,
        fullName: acct.fullName,
        passwordHash: hashPassword(acct.password),
        status: AccountStatus.ACTIVE,
        emailVerified: true,
        phoneVerified: true,
        preferredLang: 'en',
        termsAcceptedAt: new Date(),
      })
      .returning();

    const createdUser = insertedUser[0];

    await db
      .insert(userProfiles)
      .values({
        userId: createdUser.id,
        bloodGroup: acct.bloodGroup,
        district: acct.district,
        division: acct.division,
        professionalLicenseNo: acct.licenseNo,
        organizationName: acct.organizationName,
      })
      .onConflictDoNothing();

    await db
      .insert(userRoles)
      .values({
        userId: createdUser.id,
        roleId: roleRow.id,
        approvalStatus: 'APPROVED',
        isPrimary: true,
        approvedAt: new Date(),
      })
      .onConflictDoNothing();
  }
}
