import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  phone: text('phone'),
  fullName: text('full_name').notNull(),
  passwordHash: text('password_hash'),
  status: text('status').notNull().default('PENDING_VERIFICATION'),
  suspendedReason: text('suspended_reason'),
  emailVerified: boolean('email_verified').notNull().default(false),
  phoneVerified: boolean('phone_verified').notNull().default(false),
  preferredLang: text('preferred_lang').notNull().default('en'),
  failedLoginAttempts: integer('failed_login_attempts').notNull().default(0),
  lockedUntil: timestamp('locked_until'),
  lastLoginAt: timestamp('last_login_at'),
  lastLoginIp: text('last_login_ip'),
  termsAcceptedAt: timestamp('terms_accepted_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const userProfiles = pgTable('user_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  nidNumber: text('nid_number'),
  dateOfBirth: text('date_of_birth'),
  gender: text('gender'),
  bloodGroup: text('blood_group'),
  address: text('address'),
  district: text('district'),
  division: text('division'),
  emergencyNotes: text('emergency_notes'),
  professionalLicenseNo: text('professional_license_no'),
  organizationName: text('organization_name'),
  avatarUrl: text('avatar_url'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const roles = pgTable('roles', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  nameBn: text('name_bn').notNull(),
  description: text('description').notNull(),
  requiresAdminApproval: boolean('requires_admin_approval').notNull().default(false),
  selfRegistrable: boolean('self_registrable').notNull().default(true),
  isSystem: boolean('is_system').notNull().default(true),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const permissions = pgTable('permissions', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  module: text('module').notNull(),
  description: text('description').notNull(),
  isSystem: boolean('is_system').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const rolePermissions = pgTable(
  'role_permissions',
  {
    id: serial('id').primaryKey(),
    roleId: integer('role_id')
      .references(() => roles.id, { onDelete: 'cascade' })
      .notNull(),
    permissionId: integer('permission_id')
      .references(() => permissions.id, { onDelete: 'cascade' })
      .notNull(),
    grantedByUserId: integer('granted_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('role_permissions_role_perm_idx').on(table.roleId, table.permissionId)],
);

export const userRoles = pgTable(
  'user_roles',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    roleId: integer('role_id')
      .references(() => roles.id, { onDelete: 'cascade' })
      .notNull(),
    approvalStatus: text('approval_status').notNull().default('APPROVED'),
    isPrimary: boolean('is_primary').notNull().default(false),
    approvedByUserId: integer('approved_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    approvedAt: timestamp('approved_at'),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('user_roles_user_role_idx').on(table.userId, table.roleId)],
);

export const permissionHistory = pgTable(
  'permission_history',
  {
    id: serial('id').primaryKey(),
    actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    targetType: text('target_type').notNull(),
    targetId: text('target_id').notNull(),
    action: text('action').notNull(),
    details: jsonb('details').$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('permission_history_created_idx').on(table.createdAt)],
);

export const devices = pgTable(
  'devices',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    fingerprintHash: text('fingerprint_hash').notNull(),
    deviceName: text('device_name').notNull(),
    userAgent: text('user_agent').notNull(),
    lastIp: text('last_ip').notNull(),
    isTrusted: boolean('is_trusted').notNull().default(false),
    firstSeenAt: timestamp('first_seen_at').defaultNow().notNull(),
    lastSeenAt: timestamp('last_seen_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('devices_user_fp_idx').on(table.userId, table.fingerprintHash)],
);

export const sessions = pgTable(
  'sessions',
  {
    id: serial('id').primaryKey(),
    sessionTokenId: text('session_token_id').notNull().unique(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    deviceId: integer('device_id').references(() => devices.id, { onDelete: 'set null' }),
    refreshTokenHash: text('refresh_token_hash').notNull(),
    ipAddress: text('ip_address').notNull(),
    userAgent: text('user_agent').notNull(),
    isRevoked: boolean('is_revoked').notNull().default(false),
    expiresAt: timestamp('expires_at').notNull(),
    lastActiveAt: timestamp('last_active_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('sessions_user_idx').on(table.userId)],
);

export const verificationTokens = pgTable(
  'verification_tokens',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    purpose: text('purpose').notNull(),
    tokenHash: text('token_hash').notNull(),
    target: text('target').notNull(),
    attempts: integer('attempts').notNull().default(0),
    usedAt: timestamp('used_at'),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('verification_tokens_user_purpose_idx').on(table.userId, table.purpose)],
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    category: text('category').notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    isRead: boolean('is_read').notNull().default(false),
    readAt: timestamp('read_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('notifications_user_read_idx').on(table.userId, table.isRead)],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    resourceType: text('resource_type').notNull(),
    resourceId: text('resource_id'),
    status: text('status').notNull().default('SUCCESS'),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('audit_logs_actor_idx').on(table.actorUserId),
    index('audit_logs_created_idx').on(table.createdAt),
  ],
);

export const systemSettings = pgTable('system_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  value: jsonb('value').$type<Record<string, unknown>>().notNull(),
  updatedByUserId: integer('updated_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// --- Bangladesh Healthcare, Ambulance Tracking, Cost & Shelter Tables ---

export const hospitals = pgTable('hospitals', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  nameBn: text('name_bn').notNull(),
  division: text('division').notNull(),
  district: text('district').notNull(),
  address: text('address').notNull(),
  phone: text('phone').notNull(),
  hospitalType: text('hospital_type').notNull(), // GOVT | PRIVATE | SPECIALIZED
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  erAvailable: boolean('er_available').notNull().default(true),
  icuBedsTotal: integer('icu_beds_total').notNull().default(0),
  icuBedsFree: integer('icu_beds_free').notNull().default(0),
  generalBedsFree: integer('general_beds_free').notNull().default(0),
  erFeeBdt: integer('er_fee_bdt').notNull().default(0),
  wardCostBdt: integer('ward_cost_bdt').notNull().default(0),
  cabinCostBdt: integer('cabin_cost_bdt').notNull().default(0),
  icuDailyCostBdt: integer('icu_daily_cost_bdt').notNull().default(0),
  imageUrl: text('image_url'),
  isVerified: boolean('is_verified').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const doctors = pgTable('doctors', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  hospitalId: integer('hospital_id').references(() => hospitals.id, { onDelete: 'set null' }),
  fullName: text('full_name').notNull(),
  fullNameBn: text('full_name_bn').notNull(),
  specialty: text('specialty').notNull(),
  specialtyBn: text('specialty_bn').notNull(),
  qualification: text('qualification').notNull(),
  bmdcRegNo: text('bmdc_reg_no').notNull(),
  hospitalName: text('hospital_name').notNull(),
  division: text('division').notNull(),
  district: text('district').notNull(),
  consultationFeeBdt: integer('consultation_fee_bdt').notNull().default(800),
  telemedicineFeeBdt: integer('telemedicine_fee_bdt').notNull().default(500),
  chamberHours: text('chamber_hours').notNull(),
  experienceYears: integer('experience_years').notNull().default(8),
  languages: text('languages').notNull().default('বাংলা, English'),
  telemedicineAvailable: boolean('telemedicine_available').notNull().default(true),
  availableToday: boolean('available_today').notNull().default(true),
  contactPhone: text('contact_phone').notNull(),
  isVerified: boolean('is_verified').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const appointments = pgTable('appointments', {
  id: serial('id').primaryKey(),
  bookingRef: text('booking_ref').notNull().unique(),
  patientUserId: integer('patient_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  doctorId: integer('doctor_id')
    .references(() => doctors.id, { onDelete: 'cascade' })
    .notNull(),
  hospitalId: integer('hospital_id').references(() => hospitals.id, { onDelete: 'set null' }),
  visitType: text('visit_type').notNull().default('IN_PERSON'), // IN_PERSON | TELEMEDICINE
  appointmentDate: text('appointment_date').notNull(),
  timeSlot: text('time_slot').notNull(),
  patientName: text('patient_name').notNull(),
  contactPhone: text('contact_phone').notNull(),
  reason: text('reason'),
  feeBdt: integer('fee_bdt').notNull(),
  status: text('status').notNull().default('CONFIRMED'), // CONFIRMED | COMPLETED | CANCELLED
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const pharmacies = pgTable('pharmacies', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  nameBn: text('name_bn').notNull(),
  division: text('division').notNull(),
  district: text('district').notNull(),
  address: text('address').notNull(),
  phone: text('phone').notNull(),
  is24Hours: boolean('is_24_hours').notNull().default(true),
  hasOxygenRefill: boolean('has_oxygen_refill').notNull().default(false),
  hasInsulinColdChain: boolean('has_insulin_cold_chain').notNull().default(true),
  deliveryAvailable: boolean('delivery_available').notNull().default(true),
  deliveryFeeBdt: integer('delivery_fee_bdt').notNull().default(60),
  imageUrl: text('image_url'),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  isVerified: boolean('is_verified').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const shelters = pgTable('shelters', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  nameBn: text('name_bn').notNull(),
  division: text('division').notNull(),
  district: text('district').notNull(),
  upazila: text('upazila').notNull(),
  address: text('address').notNull(),
  category: text('category').notNull(), // CYCLONE | FLOOD | MEDICAL_RELIEF | PATIENT_ATTENDANT
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  capacity: integer('capacity').notNull(),
  occupiedCount: integer('occupied_count').notNull().default(0),
  costPerNightBdt: integer('cost_per_night_bdt').notNull().default(0),
  hasFoodWater: boolean('has_food_water').notNull().default(true),
  hasMedicalAid: boolean('has_medical_aid').notNull().default(true),
  hasWheelchairAccess: boolean('has_wheelchair_access').notNull().default(false),
  contactPhone: text('contact_phone').notNull(),
  status: text('status').notNull().default('OPEN'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const ambulances = pgTable('ambulances', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  driverUserId: integer('driver_user_id').references(() => users.id, { onDelete: 'set null' }),
  vehiclePlate: text('vehicle_plate').notNull(),
  ambulanceType: text('ambulance_type').notNull(), // BASIC_NON_AC | AC_STANDARD | ICU_CARDIAC | NICU_NEONATAL | FREEZER_CARRIER
  operatorName: text('operator_name').notNull(),
  division: text('division').notNull(),
  district: text('district').notNull(),
  contactPhone: text('contact_phone').notNull(),
  baseFareBdt: integer('base_fare_bdt').notNull(),
  perKmBdt: integer('per_km_bdt').notNull(),
  waitingPerHourBdt: integer('waiting_per_hour_bdt').notNull().default(300),
  oxygenIncluded: boolean('oxygen_included').notNull().default(true),
  ventilatorIncluded: boolean('ventilator_included').notNull().default(false),
  currentLat: doublePrecision('current_lat').notNull(),
  currentLng: doublePrecision('current_lng').notNull(),
  lastLocationAt: timestamp('last_location_at').defaultNow().notNull(),
  isLiveSharing: boolean('is_live_sharing').notNull().default(true),
  availability: text('availability').notNull().default('AVAILABLE'),
  isVerified: boolean('is_verified').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const emergencyRequests = pgTable('emergency_requests', {
  id: serial('id').primaryKey(),
  trackingCode: text('tracking_code').notNull().unique(),
  requesterUserId: integer('requester_user_id').references(() => users.id, { onDelete: 'set null' }),
  patientName: text('patient_name').notNull(),
  contactPhone: text('contact_phone').notNull(),
  category: text('category').notNull(),
  status: text('status').notNull().default('CREATED'),
  pickupAddress: text('pickup_address').notNull(),
  pickupLat: doublePrecision('pickup_lat').notNull(),
  pickupLng: doublePrecision('pickup_lng').notNull(),
  destinationName: text('destination_name'),
  destinationLat: doublePrecision('destination_lat'),
  destinationLng: doublePrecision('destination_lng'),
  assignedAmbulanceId: integer('assigned_ambulance_id').references(() => ambulances.id, {
    onDelete: 'set null',
  }),
  assignedHospitalId: integer('assigned_hospital_id').references(() => hospitals.id, {
    onDelete: 'set null',
  }),
  estimatedDistanceKm: doublePrecision('estimated_distance_km'),
  estimatedFareBdt: integer('estimated_fare_bdt'),
  etaMinutes: integer('eta_minutes'),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const emergencyHistory = pgTable('emergency_history', {
  id: serial('id').primaryKey(),
  emergencyId: integer('emergency_id')
    .references(() => emergencyRequests.id, { onDelete: 'cascade' })
    .notNull(),
  fromStatus: text('from_status'),
  toStatus: text('to_status').notNull(),
  actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  note: text('note'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const locationHistory = pgTable('location_history', {
  id: serial('id').primaryKey(),
  ambulanceId: integer('ambulance_id').references(() => ambulances.id, { onDelete: 'cascade' }),
  emergencyId: integer('emergency_id').references(() => emergencyRequests.id, {
    onDelete: 'cascade',
  }),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  speedKmh: doublePrecision('speed_kmh'),
  consentActive: boolean('consent_active').notNull().default(true),
  recordedAt: timestamp('recorded_at').defaultNow().notNull(),
});

export const bloodRequests = pgTable('blood_requests', {
  id: serial('id').primaryKey(),
  requesterUserId: integer('requester_user_id').references(() => users.id, { onDelete: 'set null' }),
  patientName: text('patient_name').notNull(),
  bloodGroup: text('blood_group').notNull(),
  unitsNeeded: integer('units_needed').notNull().default(1),
  hospitalName: text('hospital_name').notNull(),
  district: text('district').notNull(),
  contactPhone: text('contact_phone').notNull(),
  urgency: text('urgency').notNull().default('URGENT'),
  status: text('status').notNull().default('OPEN'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const medicalRecords = pgTable('medical_records', {
  id: serial('id').primaryKey(),
  patientUserId: integer('patient_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  recordType: text('record_type').notNull(),
  summary: text('summary').notNull(),
  hospitalOrDoctor: text('hospital_or_doctor'),
  recordedDate: text('recorded_date').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const recordConsents = pgTable('record_consents', {
  id: serial('id').primaryKey(),
  patientUserId: integer('patient_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  doctorUserId: integer('doctor_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  scope: text('scope').notNull().default('ALL_RECORDS'),
  expiresAt: timestamp('expires_at').notNull(),
  revokedAt: timestamp('revoked_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const aiTriageLogs = pgTable('ai_triage_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  symptoms: text('symptoms').notNull(),
  district: text('district'),
  urgencyLevel: text('urgency_level').notNull(),
  guidanceSummary: text('guidance_summary').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const emergencyContacts = pgTable('emergency_contacts', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  nameBn: text('name_bn').notNull(),
  category: text('category').notNull(), // NATIONAL_HOTLINE | FIRE_RESCUE | POLICE_SECURITY | HEALTH_AMBULANCE | DISASTER_RELIEF | COAST_HIGHWAY_RAIL | WOMEN_CHILD_HELPLINE | UTILITY_GAS_POWER
  hotlineNumber: text('hotline_number').notNull(),
  alternatePhone: text('alternate_phone'),
  division: text('division').notNull().default('All'),
  district: text('district').notNull().default('Nationwide'),
  description: text('description').notNull(),
  descriptionBn: text('description_bn').notNull(),
  is24x7: boolean('is_24x7').notNull().default(true),
  isTollFree: boolean('is_toll_free').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(100),
  isVerified: boolean('is_verified').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const disasterNotices = pgTable(
  'disaster_notices',
  {
    id: serial('id').primaryKey(),
    code: text('code').notNull().unique(),
    title: text('title').notNull(),
    titleBn: text('title_bn').notNull(),
    hazardType: text('hazard_type').notNull(), // CYCLONE | FLOOD | HEATWAVE | LIGHTNING | EARTHQUAKE | FIRE_INDUSTRIAL | HEALTH_OUTBREAK | LANDSLIDE
    severity: text('severity').notNull(), // EMERGENCY | WARNING | WATCH | ADVISORY
    signalLevel: text('signal_level').notNull(),
    division: text('division').notNull(),
    affectedDistricts: text('affected_districts').notNull(),
    issuedBy: text('issued_by').notNull(),
    issuedByBn: text('issued_by_bn').notNull(),
    summary: text('summary').notNull(),
    summaryBn: text('summary_bn').notNull(),
    safetyInstructions: text('safety_instructions').notNull(),
    safetyInstructionsBn: text('safety_instructions_bn').notNull(),
    helplineNumber: text('helpline_number').notNull().default('1090'),
    isActive: boolean('is_active').notNull().default(true),
    issuedAt: timestamp('issued_at').defaultNow().notNull(),
    expiresAt: timestamp('expires_at'),
    createdByUserId: integer('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
  },
  (table) => [
    index('disaster_notices_active_idx').on(table.isActive),
    index('disaster_notices_division_idx').on(table.division),
  ],
);

// Relations
export const usersRelations = relations(users, ({ one, many }) => ({
  profile: one(userProfiles, { fields: [users.id], references: [userProfiles.userId] }),
  userRoles: many(userRoles),
  sessions: many(sessions),
  devices: many(devices),
  notifications: many(notifications),
}));

export const rolesRelations = relations(roles, ({ many }) => ({
  rolePermissions: many(rolePermissions),
  userRoles: many(userRoles),
}));

export const permissionsRelations = relations(permissions, ({ many }) => ({
  rolePermissions: many(rolePermissions),
}));

export const userRolesRelations = relations(userRoles, ({ one }) => ({
  user: one(users, { fields: [userRoles.userId], references: [users.id] }),
  role: one(roles, { fields: [userRoles.roleId], references: [roles.id] }),
}));

export const rolePermissionsRelations = relations(rolePermissions, ({ one }) => ({
  role: one(roles, { fields: [rolePermissions.roleId], references: [roles.id] }),
  permission: one(permissions, {
    fields: [rolePermissions.permissionId],
    references: [permissions.id],
  }),
}));
