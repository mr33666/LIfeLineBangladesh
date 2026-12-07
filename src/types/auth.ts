export interface UserRoleInfo {
  roleId: number;
  slug: string;
  name: string;
  nameBn: string;
  approvalStatus: 'PENDING' | 'APPROVED' | 'REJECTED' | 'REVOKED';
  isPrimary: boolean;
  isActive: boolean;
}

export interface UserProfileInfo {
  nidNumber: string | null;
  bloodGroup: string | null;
  district: string | null;
  division: string | null;
  address: string | null;
  professionalLicenseNo: string | null;
  organizationName: string | null;
  emergencyNotes: string | null;
}

export interface AuthUser {
  id: number;
  uid: string;
  email: string;
  phone: string | null;
  fullName: string;
  status: 'PENDING_VERIFICATION' | 'PENDING_ADMIN_APPROVAL' | 'ACTIVE' | 'SUSPENDED' | 'LOCKED';
  suspendedReason: string | null;
  emailVerified: boolean;
  phoneVerified: boolean;
  preferredLang: 'en' | 'bn';
  lastLoginAt: string | null;
  createdAt: string;
  profile: UserProfileInfo | null;
  roles: UserRoleInfo[];
  permissions: string[];
}

export interface RoleCatalogItem {
  id: number;
  slug: string;
  name: string;
  nameBn: string;
  description: string;
  requiresAdminApproval: boolean;
  selfRegistrable: boolean;
  isSystem: boolean;
  isActive: boolean;
  permissions?: string[];
}

export interface PermissionItem {
  id: number;
  key: string;
  module: string;
  description: string;
  isSystem: boolean;
}

export interface SessionItem {
  id: number;
  sessionTokenId: string;
  ipAddress: string;
  userAgent: string;
  expiresAt: string;
  lastActiveAt: string;
  createdAt: string;
  isCurrent: boolean;
}

export interface NotificationItem {
  id: number;
  category: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLogItem {
  id: number;
  actorUserId: number | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  status: string;
  ipAddress: string | null;
  createdAt: string;
  metadata?: Record<string, unknown>;
}
