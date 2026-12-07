import { describe, expect, it } from 'vitest';
import type { Request } from 'express';
import {
  generateNumericOtp,
  hashPassword,
  isHttpsRequest,
  sha256,
  signAccessToken,
  verifyAccessToken,
  verifyPassword,
  verifySameOriginRequest,
} from '../src/server/security.ts';
import { PERMISSION_DEFINITIONS, ROLE_DEFINITIONS, RoleSlug } from '../src/shared/rbac.ts';

describe('Security Primitives (Phase 5)', () => {
  it('hashes passwords with unique per-user scrypt salt and verifies accurately', () => {
    const hashA = hashPassword('DhakaRescue#2026');
    const hashB = hashPassword('DhakaRescue#2026');
    expect(hashA).not.toBe(hashB);
    expect(hashA.startsWith('scrypt:')).toBe(true);
    expect(verifyPassword('DhakaRescue#2026', hashA)).toBe(true);
    expect(verifyPassword('WrongPassword!1', hashA)).toBe(false);
  });

  it('signs and verifies HMAC access JWT and rejects tampered payloads', () => {
    const token = signAccessToken({ sub: 42, uid: 'u-42', sid: 'sess-1' }, 300);
    const decoded = verifyAccessToken(token);
    expect(decoded).not.toBeNull();
    expect(decoded?.sub).toBe(42);
    expect(decoded?.sid).toBe('sess-1');

    const parts = token.split('.');
    const tampered = `${parts[0]}.${parts[1]}.tampered_sig`;
    expect(verifyAccessToken(tampered)).toBeNull();
  });

  it('generates 6-digit OTPs and stores only SHA-256 digests', () => {
    const otp = generateNumericOtp(6);
    expect(otp).toMatch(/^\d{6}$/);
    expect(sha256(otp)).toHaveLength(64);
    expect(sha256(otp)).not.toBe(otp);
  });

  it('verifies same-origin requests behind Cloud Run multi-hop proxy headers', () => {
    const req = {
      headers: {
        origin: 'https://lifeline-bd.run.app',
        'x-forwarded-host': 'lifeline-bd.run.app, internal-proxy',
        'x-forwarded-proto': 'https',
        host: '0.0.0.0:3000',
      },
      secure: false,
    } as unknown as Request;
    expect(verifySameOriginRequest(req)).toBe(true);
    expect(isHttpsRequest(req)).toBe(true);
  });
});

describe('12-Role RBAC Matrix & Least Privilege (Phase 6)', () => {
  it('defines all 12 required user roles', () => {
    expect(ROLE_DEFINITIONS).toHaveLength(12);
    const slugs = new Set(ROLE_DEFINITIONS.map((r) => r.slug));
    for (const required of Object.values(RoleSlug)) {
      expect(slugs.has(required)).toBe(true);
    }
  });

  it('prevents Super Admin, Admin, and Emergency Operator self-registration', () => {
    const bySlug = new Map(ROLE_DEFINITIONS.map((r) => [r.slug, r]));
    expect(bySlug.get(RoleSlug.SUPER_ADMIN)?.selfRegistrable).toBe(false);
    expect(bySlug.get(RoleSlug.ADMIN)?.selfRegistrable).toBe(false);
    expect(bySlug.get(RoleSlug.EMERGENCY_OPERATOR)?.selfRegistrable).toBe(false);
  });

  it('requires administrator approval for professional roles', () => {
    const bySlug = new Map(ROLE_DEFINITIONS.map((r) => [r.slug, r]));
    expect(bySlug.get(RoleSlug.DOCTOR)?.requiresAdminApproval).toBe(true);
    expect(bySlug.get(RoleSlug.HOSPITAL_ADMIN)?.requiresAdminApproval).toBe(true);
    expect(bySlug.get(RoleSlug.AMBULANCE_DRIVER)?.requiresAdminApproval).toBe(true);
    expect(bySlug.get(RoleSlug.EMERGENCY_DRIVER)?.requiresAdminApproval).toBe(true);
    expect(bySlug.get(RoleSlug.PHARMACY_ADMIN)?.requiresAdminApproval).toBe(true);
    expect(bySlug.get(RoleSlug.VOLUNTEER)?.requiresAdminApproval).toBe(true);
    expect(bySlug.get(RoleSlug.PATIENT)?.requiresAdminApproval).toBe(false);
  });

  it('enforces separation between Admin and Super Admin permissions', () => {
    const bySlug = new Map(ROLE_DEFINITIONS.map((r) => [r.slug, r]));
    const adminPerms = new Set(bySlug.get(RoleSlug.ADMIN)?.permissions || []);
    const superPerms = new Set(bySlug.get(RoleSlug.SUPER_ADMIN)?.permissions || []);

    expect(superPerms.has('roles.manage')).toBe(true);
    expect(superPerms.has('permissions.manage')).toBe(true);
    expect(superPerms.has('system.settings')).toBe(true);

    expect(adminPerms.has('roles.manage')).toBe(false);
    expect(adminPerms.has('permissions.manage')).toBe(false);
    expect(adminPerms.has('system.settings')).toBe(false);
  });

  it('keeps all role permission references registered in PERMISSION_DEFINITIONS', () => {
    const validKeys = new Set(PERMISSION_DEFINITIONS.map((p) => p.key));
    for (const role of ROLE_DEFINITIONS) {
      for (const perm of role.permissions) {
        expect(validKeys.has(perm)).toBe(true);
      }
    }
  });
});
