import crypto from 'crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { and, asc, desc, eq, gt, isNull, or } from 'drizzle-orm';
import { Router } from 'express';
import type { Server as SocketIOServer } from 'socket.io';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { ensureBangladeshDataSeeded } from '../../db/bangladeshSeed.ts';
import {
  aiTriageLogs,
  ambulances,
  appointments,
  bloodRequests,
  disasterNotices,
  doctors,
  emergencyContacts,
  emergencyHistory,
  emergencyRequests,
  hospitals,
  locationHistory,
  medicalRecords,
  notifications,
  pharmacies,
  recordConsents,
  roles,
  shelters,
  userRoles,
  users,
} from '../../db/schema.ts';
import {
  calculateAmbulanceFareBdt,
  haversineDistanceKm,
  isGpsLocationStale,
  isValidEmergencyTransition,
  maskBangladeshPhone,
} from '../../shared/bangladesh.ts';
import {
  requireActiveAccount,
  requireAuth,
  requirePermission,
  type AuthRequest,
} from '../middleware/auth.ts';
import { getClientIp } from '../security.ts';
import { recordAudit } from '../services/audit.ts';

const fareEstimateSchema = z.object({
  ambulanceId: z.number().int().positive(),
  distanceKm: z.number().min(0.1).max(1000).optional(),
  pickupLat: z.number().min(-90).max(90).optional(),
  pickupLng: z.number().min(-180).max(180).optional(),
  destinationLat: z.number().min(-90).max(90).optional(),
  destinationLng: z.number().min(-180).max(180).optional(),
  waitingHours: z.number().min(0).max(24).optional(),
});

const createEmergencySchema = z.object({
  patientName: z.string().min(2).max(120),
  contactPhone: z.string().min(6).max(30),
  category: z.enum([
    'CARDIAC',
    'TRAUMA_ACCIDENT',
    'MATERNITY',
    'RESPIRATORY',
    'STROKE',
    'FIRE_DISASTER',
    'OTHER',
  ]),
  pickupAddress: z.string().min(3).max(240),
  pickupLat: z.number().min(20).max(27),
  pickupLng: z.number().min(87).max(93),
  destinationName: z.string().max(200).optional(),
  destinationLat: z.number().min(20).max(27).optional(),
  destinationLng: z.number().min(87).max(93).optional(),
  ambulanceId: z.number().int().positive().optional(),
  hospitalId: z.number().int().positive().optional(),
  estimatedDistanceKm: z.number().min(0.1).max(1000).optional(),
  notes: z.string().max(600).optional(),
});

const updateStatusSchema = z.object({
  toStatus: z.enum([
    'VERIFIED',
    'ASSIGNED',
    'ACCEPTED',
    'RESPONDING',
    'ARRIVED',
    'IN_PROGRESS',
    'COMPLETED',
    'CANCELLED',
    'REJECTED',
  ]),
  note: z.string().max(300).optional(),
});

const assignEmergencySchema = z.object({
  ambulanceId: z.number().int().positive().optional(),
  hospitalId: z.number().int().positive().optional(),
  etaMinutes: z.number().int().min(1).max(300).optional(),
  note: z.string().max(300).optional(),
});

const locationUpdateSchema = z.object({
  lat: z.number().min(20).max(27),
  lng: z.number().min(87).max(93),
  speedKmh: z.number().min(0).max(180).optional(),
  emergencyId: z.number().int().positive().optional(),
});

const sharingToggleSchema = z.object({
  isLiveSharing: z.boolean().optional(),
  availability: z.enum(['AVAILABLE', 'DISPATCHED', 'OFF_DUTY']).optional(),
});

const bloodRequestSchema = z.object({
  patientName: z.string().min(2).max(120),
  bloodGroup: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']),
  unitsNeeded: z.number().int().min(1).max(10),
  hospitalName: z.string().min(2).max(180),
  district: z.string().min(2).max(80),
  contactPhone: z.string().min(6).max(30),
  urgency: z.enum(['CRITICAL', 'URGENT', 'PLANNED']).default('URGENT'),
});

const medicalRecordSchema = z.object({
  patientUserId: z.number().int().positive().optional(),
  title: z.string().min(2).max(160),
  recordType: z.enum(['PRESCRIPTION', 'LAB_REPORT', 'ALLERGY', 'DIAGNOSIS', 'VACCINE']),
  summary: z.string().min(3).max(1200),
  hospitalOrDoctor: z.string().max(180).optional(),
  recordedDate: z.string().min(4).max(30),
});

const consentGrantSchema = z.object({
  doctorUserId: z.number().int().positive(),
  hours: z.number().int().min(1).max(720).default(24),
  scope: z.enum(['ALL_RECORDS', 'EMERGENCY_SUMMARY']).default('ALL_RECORDS'),
});

const aiTriageSchema = z.object({
  symptoms: z.string().min(4).max(1200),
  district: z.string().max(80).optional(),
  ageGroup: z.string().max(40).optional(),
  lang: z.enum(['en', 'bn']).default('en'),
});

const appointmentCreateSchema = z.object({
  doctorId: z.number().int().positive(),
  visitType: z.enum(['IN_PERSON', 'TELEMEDICINE']).default('IN_PERSON'),
  appointmentDate: z.string().min(8).max(20),
  timeSlot: z.string().min(3).max(40),
  patientName: z.string().min(2).max(120),
  contactPhone: z.string().min(6).max(30),
  reason: z.string().max(400).optional(),
});

const createDisasterNoticeSchema = z.object({
  title: z.string().min(4).max(160),
  titleBn: z.string().min(4).max(180).optional(),
  hazardType: z.enum([
    'CYCLONE',
    'FLOOD',
    'HEATWAVE',
    'LIGHTNING',
    'EARTHQUAKE',
    'FIRE_INDUSTRIAL',
    'HEALTH_OUTBREAK',
    'LANDSLIDE',
  ]),
  severity: z.enum(['EMERGENCY', 'WARNING', 'WATCH', 'ADVISORY']),
  signalLevel: z.string().min(2).max(60),
  division: z.string().min(2).max(40),
  affectedDistricts: z.string().min(2).max(200),
  issuedBy: z.string().min(2).max(120),
  issuedByBn: z.string().min(2).max(140).optional(),
  summary: z.string().min(10).max(1000),
  summaryBn: z.string().min(4).max(1000).optional(),
  safetyInstructions: z.string().min(6).max(1200),
  safetyInstructionsBn: z.string().min(4).max(1200).optional(),
  helplineNumber: z.string().min(3).max(30).default('1090'),
});

export function createBangladeshRouter(io: SocketIOServer): Router {
  const router = Router();

  // Public Bangladesh Directory: Verified Hospitals, Doctors, 24/7 Pharmacies, Shelters, Ambulances, Emergency Contacts, Disaster Notices & Urgent Blood Needs
  router.get('/bd/directory', async (_req, res) => {
    try {
      await ensureBangladeshDataSeeded();
      const [
        hospitalList,
        doctorList,
        pharmacyList,
        shelterList,
        ambulanceList,
        bloodList,
        contactList,
        noticeList,
      ] = await Promise.all([
        db.select().from(hospitals).where(eq(hospitals.isVerified, true)),
        db.select().from(doctors).where(eq(doctors.isVerified, true)),
        db.select().from(pharmacies).where(eq(pharmacies.isVerified, true)),
        db.select().from(shelters),
        db.select().from(ambulances).where(eq(ambulances.isVerified, true)),
        db
          .select()
          .from(bloodRequests)
          .where(eq(bloodRequests.status, 'OPEN'))
          .orderBy(desc(bloodRequests.createdAt)),
        db
          .select()
          .from(emergencyContacts)
          .where(eq(emergencyContacts.isVerified, true))
          .orderBy(asc(emergencyContacts.sortOrder)),
        db
          .select()
          .from(disasterNotices)
          .orderBy(desc(disasterNotices.isActive), desc(disasterNotices.issuedAt)),
      ]);

      const nowMs = Date.now();
      const formattedAmbulances = ambulanceList.map((amb) => ({
        ...amb,
        isStale: isGpsLocationStale(amb.lastLocationAt, nowMs),
      }));

      const formattedShelters = shelterList.map((s) => ({
        ...s,
        availableSpots: Math.max(0, s.capacity - s.occupiedCount),
      }));

      const formattedBlood = bloodList.map((b) => ({
        ...b,
        contactPhone: maskBangladeshPhone(b.contactPhone),
      }));

      return res.json({
        success: true,
        data: {
          hospitals: hospitalList,
          doctors: doctorList,
          pharmacies: pharmacyList,
          shelters: formattedShelters,
          ambulances: formattedAmbulances,
          bloodRequests: formattedBlood,
          emergencyContacts: contactList,
          disasterNotices: noticeList,
        },
      });
    } catch (error) {
      console.error('Directory fetch error:', error);
      return res.status(500).json({
        success: false,
        error: { code: 'DIRECTORY_FAILED', message: 'Could not load Bangladesh healthcare directory.' },
      });
    }
  });

  // Transparent BDT Ambulance Rent / Fare Estimator
  router.post('/bd/estimate-fare', async (req, res) => {
    const parsed = fareEstimateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid input' },
      });
    }

    try {
      await ensureBangladeshDataSeeded();
      const [amb] = await db
        .select()
        .from(ambulances)
        .where(eq(ambulances.id, parsed.data.ambulanceId));

      if (!amb) {
        return res.status(404).json({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Ambulance not found.' },
        });
      }

      let distanceKm = parsed.data.distanceKm;
      if (
        !distanceKm &&
        parsed.data.pickupLat !== undefined &&
        parsed.data.pickupLng !== undefined &&
        parsed.data.destinationLat !== undefined &&
        parsed.data.destinationLng !== undefined
      ) {
        const straight = haversineDistanceKm(
          parsed.data.pickupLat,
          parsed.data.pickupLng,
          parsed.data.destinationLat,
          parsed.data.destinationLng,
        );
        // Apply 1.35x Bangladesh urban road factor for Haversine fallback
        distanceKm = Math.max(1.5, Math.round(straight * 1.35 * 10) / 10);
      }

      const breakdown = calculateAmbulanceFareBdt({
        baseFareBdt: amb.baseFareBdt,
        perKmBdt: amb.perKmBdt,
        waitingPerHourBdt: amb.waitingPerHourBdt,
        distanceKm: distanceKm ?? 8,
        waitingHours: parsed.data.waitingHours ?? 0,
        oxygenIncluded: amb.oxygenIncluded,
        ventilatorIncluded: amb.ventilatorIncluded,
      });

      return res.json({
        success: true,
        data: {
          ambulanceId: amb.id,
          code: amb.code,
          ambulanceType: amb.ambulanceType,
          operatorName: amb.operatorName,
          oxygenIncluded: amb.oxygenIncluded,
          ventilatorIncluded: amb.ventilatorIncluded,
          ...breakdown,
        },
      });
    } catch (error) {
      console.error('Fare estimate error:', error);
      return res.status(500).json({
        success: false,
        error: { code: 'FARE_CALC_FAILED', message: 'Unable to estimate ambulance fare.' },
      });
    }
  });

  // Emergencies (Role-Scoped Read)
  router.get('/emergencies', requireAuth, requireActiveAccount, async (req: AuthRequest, res) => {
    const user = req.authUser!;
    try {
      await ensureBangladeshDataSeeded();
      const roleSlugs = new Set(user.roles.filter((r) => r.approvalStatus === 'APPROVED').map((r) => r.slug));
      const isGlobalDispatch =
        roleSlugs.has('SUPER_ADMIN') ||
        roleSlugs.has('ADMIN') ||
        roleSlugs.has('EMERGENCY_OPERATOR') ||
        roleSlugs.has('HOSPITAL_ADMIN') ||
        roleSlugs.has('VOLUNTEER');

      const isDriver = roleSlugs.has('AMBULANCE_DRIVER') || roleSlugs.has('EMERGENCY_DRIVER');

      let rows;
      if (isGlobalDispatch) {
        rows = await db.select().from(emergencyRequests).orderBy(desc(emergencyRequests.createdAt));
      } else if (isDriver) {
        const driverAmbs = await db
          .select({ id: ambulances.id })
          .from(ambulances)
          .where(eq(ambulances.driverUserId, user.id));
        const driverAmbIds = new Set(driverAmbs.map((d) => d.id));
        const all = await db.select().from(emergencyRequests).orderBy(desc(emergencyRequests.createdAt));
        rows = all.filter(
          (e) =>
            e.requesterUserId === user.id ||
            (e.assignedAmbulanceId !== null && driverAmbIds.has(e.assignedAmbulanceId)) ||
            e.status === 'CREATED' ||
            e.status === 'VERIFIED',
        );
      } else {
        rows = await db
          .select()
          .from(emergencyRequests)
          .where(eq(emergencyRequests.requesterUserId, user.id))
          .orderBy(desc(emergencyRequests.createdAt));
      }

      const historyRows = await db
        .select()
        .from(emergencyHistory)
        .orderBy(desc(emergencyHistory.createdAt));

      const historyByEmergency: Record<number, typeof historyRows> = {};
      for (const h of historyRows) {
        if (!historyByEmergency[h.emergencyId]) historyByEmergency[h.emergencyId] = [];
        historyByEmergency[h.emergencyId].push(h);
      }

      return res.json({
        success: true,
        data: rows.map((r) => ({
          ...r,
          history: historyByEmergency[r.id] || [],
        })),
      });
    } catch (error) {
      console.error('List emergencies error:', error);
      return res.status(500).json({
        success: false,
        error: { code: 'EMERGENCY_LIST_FAILED', message: 'Failed to load emergencies.' },
      });
    }
  });

  // Create Emergency SOS / Ambulance Dispatch
  router.post(
    '/emergencies',
    requireAuth,
    requirePermission('emergency.create'),
    async (req: AuthRequest, res) => {
      const parsed = createEmergencySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid SOS payload' },
        });
      }

      const user = req.authUser!;
      try {
        await ensureBangladeshDataSeeded();
        const trackingCode = `SOS-BD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

        let estDistance = parsed.data.estimatedDistanceKm ?? null;
        if (
          !estDistance &&
          parsed.data.destinationLat !== undefined &&
          parsed.data.destinationLng !== undefined
        ) {
          const straight = haversineDistanceKm(
            parsed.data.pickupLat,
            parsed.data.pickupLng,
            parsed.data.destinationLat,
            parsed.data.destinationLng,
          );
          estDistance = Math.max(1.5, Math.round(straight * 1.35 * 10) / 10);
        }

        let estimatedFareBdt: number | null = null;
        let etaMinutes: number | null = null;
        let initialStatus = 'CREATED';

        if (parsed.data.ambulanceId) {
          const [amb] = await db
            .select()
            .from(ambulances)
            .where(eq(ambulances.id, parsed.data.ambulanceId));
          if (amb) {
            const fare = calculateAmbulanceFareBdt({
              baseFareBdt: amb.baseFareBdt,
              perKmBdt: amb.perKmBdt,
              waitingPerHourBdt: amb.waitingPerHourBdt,
              distanceKm: estDistance ?? 6.5,
              oxygenIncluded: amb.oxygenIncluded,
              ventilatorIncluded: amb.ventilatorIncluded,
            });
            estimatedFareBdt = fare.totalEstimatedBdt;
            const approachKm = haversineDistanceKm(
              amb.currentLat,
              amb.currentLng,
              parsed.data.pickupLat,
              parsed.data.pickupLng,
            );
            etaMinutes = Math.max(5, Math.round((approachKm / 28) * 60));
            initialStatus = 'ASSIGNED';
          }
        }

        const [created] = await db
          .insert(emergencyRequests)
          .values({
            trackingCode,
            requesterUserId: user.id,
            patientName: parsed.data.patientName,
            contactPhone: parsed.data.contactPhone,
            category: parsed.data.category,
            status: initialStatus,
            pickupAddress: parsed.data.pickupAddress,
            pickupLat: parsed.data.pickupLat,
            pickupLng: parsed.data.pickupLng,
            destinationName: parsed.data.destinationName ?? null,
            destinationLat: parsed.data.destinationLat ?? null,
            destinationLng: parsed.data.destinationLng ?? null,
            assignedAmbulanceId: parsed.data.ambulanceId ?? null,
            assignedHospitalId: parsed.data.hospitalId ?? null,
            estimatedDistanceKm: estDistance,
            estimatedFareBdt,
            etaMinutes,
            notes: parsed.data.notes ?? null,
          })
          .returning();

        await db.insert(emergencyHistory).values({
          emergencyId: created.id,
          fromStatus: null,
          toStatus: initialStatus,
          actorUserId: user.id,
          note:
            initialStatus === 'ASSIGNED'
              ? 'SOS created with ambulance pre-selected by requester.'
              : 'SOS emergency created; awaiting dispatch verification.',
        });

        await db.insert(notifications).values({
          userId: user.id,
          category: 'EMERGENCY',
          title: `SOS Active (${trackingCode})`,
          message: `Emergency dispatch created at ${parsed.data.pickupAddress}. Call 999 immediately if critical.`,
        });

        await recordAudit({
          actorUserId: user.id,
          action: 'EMERGENCY_CREATED',
          resourceType: 'EMERGENCY',
          resourceId: String(created.id),
          ipAddress: getClientIp(req),
          userAgent: req.headers['user-agent'] ?? null,
          metadata: { trackingCode, category: parsed.data.category },
        });

        io.to('ambulance_tracking').emit('emergency:created', created);
        io.to(`user:${user.id}`).emit('emergency:created', created);

        return res.status(201).json({ success: true, data: created });
      } catch (error) {
        console.error('Create emergency error:', error);
        return res.status(500).json({
          success: false,
          error: { code: 'EMERGENCY_CREATE_FAILED', message: 'Failed to dispatch SOS request.' },
        });
      }
    },
  );

  // Advance 8-Stage Emergency State Machine
  router.patch(
    '/emergencies/:id/status',
    requireAuth,
    requireActiveAccount,
    async (req: AuthRequest, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_ID', message: 'Invalid emergency ID.' },
        });
      }

      const parsed = updateStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid status' },
        });
      }

      const user = req.authUser!;
      const canUpdate =
        user.permissions.includes('emergency.update') ||
        user.permissions.includes('trip.manage') ||
        user.permissions.includes('emergency.assign');

      if (!canUpdate) {
        return res.status(403).json({
          success: false,
          error: { code: 'FORBIDDEN', message: 'Missing permission to update emergency status.' },
        });
      }

      try {
        const [existing] = await db
          .select()
          .from(emergencyRequests)
          .where(eq(emergencyRequests.id, id));
        if (!existing) {
          return res.status(404).json({
            success: false,
            error: { code: 'NOT_FOUND', message: 'Emergency request not found.' },
          });
        }

        if (!isValidEmergencyTransition(existing.status, parsed.data.toStatus)) {
          return res.status(400).json({
            success: false,
            error: {
              code: 'INVALID_STATE_TRANSITION',
              message: `Cannot transition emergency from ${existing.status} to ${parsed.data.toStatus}.`,
            },
          });
        }

        const [updated] = await db
          .update(emergencyRequests)
          .set({ status: parsed.data.toStatus, updatedAt: new Date() })
          .where(eq(emergencyRequests.id, id))
          .returning();

        await db.insert(emergencyHistory).values({
          emergencyId: id,
          fromStatus: existing.status,
          toStatus: parsed.data.toStatus,
          actorUserId: user.id,
          note: parsed.data.note ?? null,
        });

        if (existing.assignedAmbulanceId) {
          if (parsed.data.toStatus === 'COMPLETED' || parsed.data.toStatus === 'CANCELLED') {
            await db
              .update(ambulances)
              .set({ availability: 'AVAILABLE' })
              .where(eq(ambulances.id, existing.assignedAmbulanceId));
          } else if (parsed.data.toStatus === 'RESPONDING' || parsed.data.toStatus === 'ACCEPTED') {
            await db
              .update(ambulances)
              .set({ availability: 'DISPATCHED' })
              .where(eq(ambulances.id, existing.assignedAmbulanceId));
          }
        }

        await recordAudit({
          actorUserId: user.id,
          action: `EMERGENCY_STATUS:${parsed.data.toStatus}`,
          resourceType: 'EMERGENCY',
          resourceId: String(id),
          ipAddress: getClientIp(req),
          userAgent: req.headers['user-agent'] ?? null,
          metadata: { from: existing.status, to: parsed.data.toStatus },
        });

        io.to('ambulance_tracking').emit('emergency:status_changed', updated);
        if (existing.requesterUserId) {
          io.to(`user:${existing.requesterUserId}`).emit('emergency:status_changed', updated);
        }

        return res.json({ success: true, data: updated });
      } catch (error) {
        console.error('Update status error:', error);
        return res.status(500).json({
          success: false,
          error: { code: 'STATUS_UPDATE_FAILED', message: 'Failed to update emergency status.' },
        });
      }
    },
  );

  // Assign Ambulance & Hospital to Emergency
  router.post(
    '/emergencies/:id/assign',
    requireAuth,
    requirePermission('emergency.assign'),
    async (req: AuthRequest, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_ID', message: 'Invalid emergency ID.' },
        });
      }
      const parsed = assignEmergencySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid assignment' },
        });
      }

      const user = req.authUser!;
      try {
        const [existing] = await db
          .select()
          .from(emergencyRequests)
          .where(eq(emergencyRequests.id, id));
        if (!existing) {
          return res.status(404).json({
            success: false,
            error: { code: 'NOT_FOUND', message: 'Emergency request not found.' },
          });
        }

        const nextStatus =
          existing.status === 'CREATED' || existing.status === 'VERIFIED'
            ? 'ASSIGNED'
            : existing.status;

        const [updated] = await db
          .update(emergencyRequests)
          .set({
            assignedAmbulanceId: parsed.data.ambulanceId ?? existing.assignedAmbulanceId,
            assignedHospitalId: parsed.data.hospitalId ?? existing.assignedHospitalId,
            etaMinutes: parsed.data.etaMinutes ?? existing.etaMinutes ?? 12,
            status: nextStatus,
            updatedAt: new Date(),
          })
          .where(eq(emergencyRequests.id, id))
          .returning();

        if (parsed.data.ambulanceId) {
          await db
            .update(ambulances)
            .set({ availability: 'DISPATCHED' })
            .where(eq(ambulances.id, parsed.data.ambulanceId));
        }

        await db.insert(emergencyHistory).values({
          emergencyId: id,
          fromStatus: existing.status,
          toStatus: nextStatus,
          actorUserId: user.id,
          note: parsed.data.note || 'Responder assigned by dispatch control.',
        });

        io.to('ambulance_tracking').emit('emergency:status_changed', updated);
        return res.json({ success: true, data: updated });
      } catch (error) {
        console.error('Assign emergency error:', error);
        return res.status(500).json({
          success: false,
          error: { code: 'ASSIGN_FAILED', message: 'Failed to assign responder.' },
        });
      }
    },
  );

  // Consent-Gated Live GPS Sharing Update
  router.post(
    '/ambulances/:id/location',
    requireAuth,
    requireActiveAccount,
    async (req: AuthRequest, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_ID', message: 'Invalid ambulance ID.' },
        });
      }
      const parsed = locationUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid GPS payload' },
        });
      }

      const user = req.authUser!;
      const allowed =
        user.permissions.includes('location.share_live') ||
        user.permissions.includes('emergency.assign');
      if (!allowed) {
        return res.status(403).json({
          success: false,
          error: { code: 'FORBIDDEN', message: 'GPS sharing requires driver or operator permission.' },
        });
      }

      try {
        const [amb] = await db.select().from(ambulances).where(eq(ambulances.id, id));
        if (!amb) {
          return res.status(404).json({
            success: false,
            error: { code: 'NOT_FOUND', message: 'Ambulance not found.' },
          });
        }
        if (!amb.isLiveSharing) {
          return res.status(403).json({
            success: false,
            error: {
              code: 'GPS_SHARING_PAUSED',
              message: 'Live GPS sharing is currently turned off. Enable live sharing before sending coordinates.',
            },
          });
        }

        const now = new Date();
        const [updated] = await db
          .update(ambulances)
          .set({
            currentLat: parsed.data.lat,
            currentLng: parsed.data.lng,
            lastLocationAt: now,
          })
          .where(eq(ambulances.id, id))
          .returning();

        await db.insert(locationHistory).values({
          ambulanceId: id,
          emergencyId: parsed.data.emergencyId ?? null,
          userId: user.id,
          lat: parsed.data.lat,
          lng: parsed.data.lng,
          speedKmh: parsed.data.speedKmh ?? null,
          consentActive: true,
        });

        const payload = {
          ...updated,
          isStale: false,
        };
        io.to('ambulance_tracking').emit('ambulance:location_updated', payload);

        return res.json({ success: true, data: payload });
      } catch (error) {
        console.error('Ambulance location update error:', error);
        return res.status(500).json({
          success: false,
          error: { code: 'LOCATION_UPDATE_FAILED', message: 'Failed to update ambulance telemetry.' },
        });
      }
    },
  );

  // Explicit Opt-In / Stop Toggle for Live Location Sharing & Vehicle Availability
  router.patch(
    '/ambulances/:id/sharing',
    requireAuth,
    requireActiveAccount,
    async (req: AuthRequest, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_ID', message: 'Invalid ambulance ID.' },
        });
      }
      const parsed = sharingToggleSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Invalid toggle payload' },
        });
      }

      const user = req.authUser!;
      const allowed =
        user.permissions.includes('location.share_live') ||
        user.permissions.includes('trip.manage') ||
        user.permissions.includes('emergency.assign');
      if (!allowed) {
        return res.status(403).json({
          success: false,
          error: { code: 'FORBIDDEN', message: 'Not authorized to change ambulance sharing status.' },
        });
      }

      try {
        const [existing] = await db.select().from(ambulances).where(eq(ambulances.id, id));
        if (!existing) {
          return res.status(404).json({
            success: false,
            error: { code: 'NOT_FOUND', message: 'Ambulance not found.' },
          });
        }

        const [updated] = await db
          .update(ambulances)
          .set({
            isLiveSharing: parsed.data.isLiveSharing ?? existing.isLiveSharing,
            availability: parsed.data.availability ?? existing.availability,
          })
          .where(eq(ambulances.id, id))
          .returning();

        await recordAudit({
          actorUserId: user.id,
          action: 'AMBULANCE_SHARING_UPDATED',
          resourceType: 'AMBULANCE',
          resourceId: String(id),
          ipAddress: getClientIp(req),
          userAgent: req.headers['user-agent'] ?? null,
          metadata: {
            isLiveSharing: updated.isLiveSharing,
            availability: updated.availability,
          },
        });

        const payload = {
          ...updated,
          isStale: isGpsLocationStale(updated.lastLocationAt),
        };
        io.to('ambulance_tracking').emit('ambulance:location_updated', payload);

        return res.json({ success: true, data: payload });
      } catch (error) {
        console.error('Ambulance sharing toggle error:', error);
        return res.status(500).json({
          success: false,
          error: { code: 'SHARING_TOGGLE_FAILED', message: 'Failed to update sharing settings.' },
        });
      }
    },
  );

  // Blood Requests (Masks full phone when unauthenticated)
  router.get('/blood/requests', async (req, res) => {
    try {
      const hasAuthHeader = Boolean(req.headers.authorization?.startsWith('Bearer '));
      const rows = await db.select().from(bloodRequests).orderBy(desc(bloodRequests.createdAt));
      return res.json({
        success: true,
        data: rows.map((r) => ({
          ...r,
          contactPhone: hasAuthHeader ? r.contactPhone : maskBangladeshPhone(r.contactPhone),
        })),
      });
    } catch (error) {
      console.error('Blood list error:', error);
      return res.status(500).json({
        success: false,
        error: { code: 'BLOOD_LIST_FAILED', message: 'Failed to load blood requests.' },
      });
    }
  });

  router.post(
    '/blood/requests',
    requireAuth,
    requirePermission('blood.manage'),
    async (req: AuthRequest, res) => {
      const parsed = bloodRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid blood request' },
        });
      }
      const user = req.authUser!;
      try {
        const [created] = await db
          .insert(bloodRequests)
          .values({
            requesterUserId: user.id,
            patientName: parsed.data.patientName,
            bloodGroup: parsed.data.bloodGroup,
            unitsNeeded: parsed.data.unitsNeeded,
            hospitalName: parsed.data.hospitalName,
            district: parsed.data.district,
            contactPhone: parsed.data.contactPhone,
            urgency: parsed.data.urgency,
            status: 'OPEN',
          })
          .returning();
        return res.status(201).json({ success: true, data: created });
      } catch (error) {
        console.error('Blood create error:', error);
        return res.status(500).json({
          success: false,
          error: { code: 'BLOOD_CREATE_FAILED', message: 'Failed to post blood request.' },
        });
      }
    },
  );

  router.patch(
    '/blood/requests/:id/status',
    requireAuth,
    requirePermission('blood.manage'),
    async (req: AuthRequest, res) => {
      const id = Number(req.params.id);
      const status = typeof req.body?.status === 'string' ? req.body.status : '';
      if (!['OPEN', 'DONOR_RESPONDING', 'FULFILLED', 'CANCELLED'].includes(status)) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_STATUS', message: 'Unsupported blood request status.' },
        });
      }
      try {
        const [updated] = await db
          .update(bloodRequests)
          .set({ status })
          .where(eq(bloodRequests.id, id))
          .returning();
        if (!updated) {
          return res.status(404).json({
            success: false,
            error: { code: 'NOT_FOUND', message: 'Blood request not found.' },
          });
        }
        return res.json({ success: true, data: updated });
      } catch (error) {
        console.error('Blood update error:', error);
        return res.status(500).json({
          success: false,
          error: { code: 'BLOOD_UPDATE_FAILED', message: 'Failed to update blood request.' },
        });
      }
    },
  );

  // Medical Records with Ownership & Time-Bound Consent + Break-Glass Audit
  router.get(
    '/records',
    requireAuth,
    requirePermission('medical_records.read'),
    async (req: AuthRequest, res) => {
      const user = req.authUser!;
      const now = new Date();
      try {
        const roleSlugs = new Set(user.roles.filter((r) => r.approvalStatus === 'APPROVED').map((r) => r.slug));
        const isDoctor = roleSlugs.has('DOCTOR');

        const ownRecords = await db
          .select()
          .from(medicalRecords)
          .where(eq(medicalRecords.patientUserId, user.id))
          .orderBy(desc(medicalRecords.createdAt));

        const myConsents = await db
          .select({
            id: recordConsents.id,
            doctorUserId: recordConsents.doctorUserId,
            scope: recordConsents.scope,
            expiresAt: recordConsents.expiresAt,
            revokedAt: recordConsents.revokedAt,
            createdAt: recordConsents.createdAt,
            doctorName: users.fullName,
          })
          .from(recordConsents)
          .leftJoin(users, eq(recordConsents.doctorUserId, users.id))
          .where(eq(recordConsents.patientUserId, user.id))
          .orderBy(desc(recordConsents.createdAt));

        // Approved doctors list so patients can select a doctor to grant consent
        const [doctorRole] = await db.select().from(roles).where(eq(roles.slug, 'DOCTOR'));
        const verifiedDoctors = doctorRole
          ? await db
              .select({
                id: users.id,
                fullName: users.fullName,
                email: users.email,
              })
              .from(userRoles)
              .innerJoin(users, eq(userRoles.userId, users.id))
              .where(
                and(
                  eq(userRoles.roleId, doctorRole.id),
                  eq(userRoles.approvalStatus, 'APPROVED'),
                ),
              )
          : [];

        let consentedPatientRecords: Array<typeof medicalRecords.$inferSelect & { patientName: string | null }> = [];
        if (isDoctor) {
          const activeConsents = await db
            .select()
            .from(recordConsents)
            .where(
              and(
                eq(recordConsents.doctorUserId, user.id),
                isNull(recordConsents.revokedAt),
                gt(recordConsents.expiresAt, now),
              ),
            );
          const consentedPatientIds = new Set(activeConsents.map((c) => c.patientUserId));
          if (consentedPatientIds.size > 0) {
            const allWithPatient = await db
              .select({
                id: medicalRecords.id,
                patientUserId: medicalRecords.patientUserId,
                title: medicalRecords.title,
                recordType: medicalRecords.recordType,
                summary: medicalRecords.summary,
                hospitalOrDoctor: medicalRecords.hospitalOrDoctor,
                recordedDate: medicalRecords.recordedDate,
                createdAt: medicalRecords.createdAt,
                patientName: users.fullName,
              })
              .from(medicalRecords)
              .leftJoin(users, eq(medicalRecords.patientUserId, users.id))
              .orderBy(desc(medicalRecords.createdAt));
            consentedPatientRecords = allWithPatient.filter((r) =>
              consentedPatientIds.has(r.patientUserId),
            );
          }

          // Break-glass read during active SOS emergency (audited!)
          const breakGlassEmergencyId = Number(req.query.breakGlassEmergencyId);
          if (Number.isInteger(breakGlassEmergencyId) && breakGlassEmergencyId > 0) {
            const [sos] = await db
              .select()
              .from(emergencyRequests)
              .where(eq(emergencyRequests.id, breakGlassEmergencyId));
            if (sos?.requesterUserId && !consentedPatientIds.has(sos.requesterUserId)) {
              const bgRecords = await db
                .select({
                  id: medicalRecords.id,
                  patientUserId: medicalRecords.patientUserId,
                  title: medicalRecords.title,
                  recordType: medicalRecords.recordType,
                  summary: medicalRecords.summary,
                  hospitalOrDoctor: medicalRecords.hospitalOrDoctor,
                  recordedDate: medicalRecords.recordedDate,
                  createdAt: medicalRecords.createdAt,
                  patientName: users.fullName,
                })
                .from(medicalRecords)
                .leftJoin(users, eq(medicalRecords.patientUserId, users.id))
                .where(
                  and(
                    eq(medicalRecords.patientUserId, sos.requesterUserId),
                    or(
                      eq(medicalRecords.recordType, 'ALLERGY'),
                      eq(medicalRecords.recordType, 'DIAGNOSIS'),
                    ),
                  ),
                );
              consentedPatientRecords = [...consentedPatientRecords, ...bgRecords];
              await recordAudit({
                actorUserId: user.id,
                action: 'BREAK_GLASS_MEDICAL_ACCESS',
                resourceType: 'MEDICAL_RECORD',
                resourceId: String(sos.requesterUserId),
                ipAddress: getClientIp(req),
                userAgent: req.headers['user-agent'] ?? null,
                metadata: { emergencyId: breakGlassEmergencyId },
              });
            }
          }
        }

        return res.json({
          success: true,
          data: {
            ownRecords,
            myConsents,
            verifiedDoctors,
            consentedPatientRecords,
          },
        });
      } catch (error) {
        console.error('Medical records read error:', error);
        return res.status(500).json({
          success: false,
          error: { code: 'RECORDS_FAILED', message: 'Failed to load medical records.' },
        });
      }
    },
  );

  router.post(
    '/records',
    requireAuth,
    requirePermission('medical_records.update'),
    async (req: AuthRequest, res) => {
      const parsed = medicalRecordSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid record' },
        });
      }
      const user = req.authUser!;
      const targetPatientId = parsed.data.patientUserId ?? user.id;

      try {
        if (targetPatientId !== user.id) {
          // Verify active non-revoked consent from target patient to this doctor
          const [consent] = await db
            .select()
            .from(recordConsents)
            .where(
              and(
                eq(recordConsents.patientUserId, targetPatientId),
                eq(recordConsents.doctorUserId, user.id),
                isNull(recordConsents.revokedAt),
                gt(recordConsents.expiresAt, new Date()),
              ),
            );
          if (!consent) {
            return res.status(403).json({
              success: false,
              error: {
                code: 'CONSENT_REQUIRED',
                message: 'Patient has not granted active time-bound consent to write records.',
              },
            });
          }
        }

        const [created] = await db
          .insert(medicalRecords)
          .values({
            patientUserId: targetPatientId,
            title: parsed.data.title,
            recordType: parsed.data.recordType,
            summary: parsed.data.summary,
            hospitalOrDoctor: parsed.data.hospitalOrDoctor ?? user.fullName,
            recordedDate: parsed.data.recordedDate,
          })
          .returning();

        await recordAudit({
          actorUserId: user.id,
          action: 'MEDICAL_RECORD_CREATED',
          resourceType: 'MEDICAL_RECORD',
          resourceId: String(created.id),
          ipAddress: getClientIp(req),
          userAgent: req.headers['user-agent'] ?? null,
          metadata: { patientUserId: targetPatientId, recordType: parsed.data.recordType },
        });

        return res.status(201).json({ success: true, data: created });
      } catch (error) {
        console.error('Create medical record error:', error);
        return res.status(500).json({
          success: false,
          error: { code: 'RECORD_CREATE_FAILED', message: 'Failed to save medical record.' },
        });
      }
    },
  );

  router.post(
    '/records/consent',
    requireAuth,
    requirePermission('medical_records.read'),
    async (req: AuthRequest, res) => {
      const parsed = consentGrantSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid consent' },
        });
      }
      const user = req.authUser!;
      try {
        const expiresAt = new Date(Date.now() + parsed.data.hours * 3600_000);
        const [created] = await db
          .insert(recordConsents)
          .values({
            patientUserId: user.id,
            doctorUserId: parsed.data.doctorUserId,
            scope: parsed.data.scope,
            expiresAt,
          })
          .returning();

        await recordAudit({
          actorUserId: user.id,
          action: 'RECORD_CONSENT_GRANTED',
          resourceType: 'RECORD_CONSENT',
          resourceId: String(created.id),
          ipAddress: getClientIp(req),
          userAgent: req.headers['user-agent'] ?? null,
          metadata: { doctorUserId: parsed.data.doctorUserId, hours: parsed.data.hours },
        });

        return res.status(201).json({ success: true, data: created });
      } catch (error) {
        console.error('Consent grant error:', error);
        return res.status(500).json({
          success: false,
          error: { code: 'CONSENT_FAILED', message: 'Failed to grant doctor consent.' },
        });
      }
    },
  );

  router.delete(
    '/records/consent/:id',
    requireAuth,
    requirePermission('medical_records.read'),
    async (req: AuthRequest, res) => {
      const id = Number(req.params.id);
      const user = req.authUser!;
      try {
        const [updated] = await db
          .update(recordConsents)
          .set({ revokedAt: new Date() })
          .where(and(eq(recordConsents.id, id), eq(recordConsents.patientUserId, user.id)))
          .returning();
        if (!updated) {
          return res.status(404).json({
            success: false,
            error: { code: 'NOT_FOUND', message: 'Consent record not found.' },
          });
        }
        return res.json({ success: true, data: updated });
      } catch (error) {
        console.error('Revoke consent error:', error);
        return res.status(500).json({
          success: false,
          error: { code: 'REVOKE_FAILED', message: 'Failed to revoke consent.' },
        });
      }
    },
  );

  // Server-Side Gemini Emergency Triage & First-Aid Guidance
  router.post('/ai/triage', requireAuth, requireActiveAccount, async (req: AuthRequest, res) => {
    const parsed = aiTriageSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Describe symptoms clearly.' },
      });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return res.status(503).json({
        success: false,
        error: {
          code: 'AI_UNCONFIGURED',
          message: 'AI triage service is unavailable because GEMINI_API_KEY is not configured. Please call 999 for urgent emergencies.',
        },
      });
    }

    const user = req.authUser!;
    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const languageLabel = parsed.data.lang === 'bn' ? 'Bengali (বাংলা)' : 'English';
      const prompt = [
        `You are a calm emergency medical triage assistant for Bangladesh (National Emergency Helpline: 999).`,
        `Respond strictly in ${languageLabel}.`,
        `Patient district: ${parsed.data.district || 'Dhaka'}. Age group: ${parsed.data.ageGroup || 'Adult'}.`,
        `Reported symptoms / situation: ${parsed.data.symptoms}`,
        `Classify urgency level, recommend the exact ambulance type needed (BASIC_NON_AC, AC_STANDARD, ICU_CARDIAC, or NICU_NEONATAL), recommend whether immediate hospital ER or 999 call is required, and give concise safe first-aid steps while waiting (no definitive diagnosis or unsafe drug dosing).`,
      ].join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              urgencyLevel: { type: Type.STRING, enum: ['CRITICAL', 'HIGH', 'MODERATE', 'LOW'] },
              recommendedAmbulanceType: {
                type: Type.STRING,
                enum: ['ICU_CARDIAC', 'NICU_NEONATAL', 'AC_STANDARD', 'BASIC_NON_AC'],
              },
              call999Now: { type: Type.BOOLEAN },
              summary: { type: Type.STRING },
              immediateSteps: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              redFlagsToWatch: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              recommendedHospitalFocus: { type: Type.STRING },
            },
            required: [
              'urgencyLevel',
              'recommendedAmbulanceType',
              'call999Now',
              'summary',
              'immediateSteps',
              'redFlagsToWatch',
              'recommendedHospitalFocus',
            ],
          },
        },
      });

      const rawText = response.text;
      if (!rawText) {
        return res.status(502).json({
          success: false,
          error: { code: 'AI_EMPTY_RESPONSE', message: 'AI triage returned an empty response.' },
        });
      }

      const triage = JSON.parse(rawText) as {
        urgencyLevel: string;
        recommendedAmbulanceType: string;
        call999Now: boolean;
        summary: string;
        immediateSteps: string[];
        redFlagsToWatch: string[];
        recommendedHospitalFocus: string;
      };

      await db.insert(aiTriageLogs).values({
        userId: user.id,
        symptoms: parsed.data.symptoms.slice(0, 400),
        district: parsed.data.district ?? null,
        urgencyLevel: triage.urgencyLevel,
        guidanceSummary: triage.summary,
      });

      return res.json({ success: true, data: triage });
    } catch (error) {
      console.error('Gemini triage error:', error);
      return res.status(502).json({
        success: false,
        error: {
          code: 'AI_TRIAGE_ERROR',
          message: 'Unable to complete AI triage right now. For urgent symptoms, call 999 or request an ambulance directly.',
        },
      });
    }
  });

  // Doctor Chamber & Telemedicine Appointments
  router.get('/appointments', requireAuth, requireActiveAccount, async (req: AuthRequest, res) => {
    const user = req.authUser!;
    try {
      const rows = await db
        .select({
          id: appointments.id,
          bookingRef: appointments.bookingRef,
          doctorId: appointments.doctorId,
          hospitalId: appointments.hospitalId,
          visitType: appointments.visitType,
          appointmentDate: appointments.appointmentDate,
          timeSlot: appointments.timeSlot,
          patientName: appointments.patientName,
          contactPhone: appointments.contactPhone,
          reason: appointments.reason,
          feeBdt: appointments.feeBdt,
          status: appointments.status,
          createdAt: appointments.createdAt,
          doctorName: doctors.fullName,
          doctorNameBn: doctors.fullNameBn,
          specialty: doctors.specialty,
          hospitalName: doctors.hospitalName,
        })
        .from(appointments)
        .leftJoin(doctors, eq(appointments.doctorId, doctors.id))
        .where(eq(appointments.patientUserId, user.id))
        .orderBy(desc(appointments.createdAt));

      return res.json({ success: true, data: rows });
    } catch (error) {
      console.error('Appointments fetch error:', error);
      return res.status(500).json({
        success: false,
        error: { code: 'APPOINTMENTS_FAILED', message: 'Failed to load appointments.' },
      });
    }
  });

  router.post('/appointments', requireAuth, requireActiveAccount, async (req: AuthRequest, res) => {
    const parsed = appointmentCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid appointment details' },
      });
    }
    const user = req.authUser!;
    try {
      const [doc] = await db.select().from(doctors).where(eq(doctors.id, parsed.data.doctorId));
      if (!doc) {
        return res.status(404).json({
          success: false,
          error: { code: 'DOCTOR_NOT_FOUND', message: 'Selected doctor not found.' },
        });
      }

      const feeBdt =
        parsed.data.visitType === 'TELEMEDICINE'
          ? doc.telemedicineFeeBdt
          : doc.consultationFeeBdt;
      const bookingRef = `APT-BD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

      const [created] = await db
        .insert(appointments)
        .values({
          bookingRef,
          patientUserId: user.id,
          doctorId: doc.id,
          hospitalId: doc.hospitalId,
          visitType: parsed.data.visitType,
          appointmentDate: parsed.data.appointmentDate,
          timeSlot: parsed.data.timeSlot,
          patientName: parsed.data.patientName,
          contactPhone: parsed.data.contactPhone,
          reason: parsed.data.reason ?? null,
          feeBdt,
          status: 'CONFIRMED',
        })
        .returning();

      await db.insert(notifications).values({
        userId: user.id,
        category: 'APPOINTMENT',
        title: `Appointment Confirmed (${bookingRef})`,
        message: `${doc.fullName} (${doc.hospitalName}) · ${parsed.data.appointmentDate} at ${parsed.data.timeSlot}`,
      });

      await recordAudit({
        actorUserId: user.id,
        action: 'APPOINTMENT_BOOKED',
        resourceType: 'APPOINTMENT',
        resourceId: String(created.id),
        ipAddress: getClientIp(req),
        userAgent: req.headers['user-agent'] ?? null,
        metadata: { bookingRef, doctorId: doc.id, visitType: parsed.data.visitType, feeBdt },
      });

      return res.status(201).json({ success: true, data: created });
    } catch (error) {
      console.error('Appointment create error:', error);
      return res.status(500).json({
        success: false,
        error: { code: 'APPOINTMENT_CREATE_FAILED', message: 'Failed to book appointment.' },
      });
    }
  });

  router.patch(
    '/appointments/:id/cancel',
    requireAuth,
    requireActiveAccount,
    async (req: AuthRequest, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_ID', message: 'Invalid appointment ID.' },
        });
      }
      const user = req.authUser!;
      try {
        const [updated] = await db
          .update(appointments)
          .set({ status: 'CANCELLED' })
          .where(and(eq(appointments.id, id), eq(appointments.patientUserId, user.id)))
          .returning();
        if (!updated) {
          return res.status(404).json({
            success: false,
            error: { code: 'NOT_FOUND', message: 'Appointment not found.' },
          });
        }
        return res.json({ success: true, data: updated });
      } catch (error) {
        console.error('Appointment cancel error:', error);
        return res.status(500).json({
          success: false,
          error: { code: 'APPOINTMENT_CANCEL_FAILED', message: 'Failed to cancel appointment.' },
        });
      }
    },
  );

  router.get('/bd/disaster-notices', async (_req, res) => {
    try {
      await ensureBangladeshDataSeeded();
      const rows = await db
        .select()
        .from(disasterNotices)
        .orderBy(desc(disasterNotices.isActive), desc(disasterNotices.issuedAt));
      return res.json({ success: true, data: rows });
    } catch (error) {
      console.error('Disaster notices fetch error:', error);
      return res.status(500).json({
        success: false,
        error: { code: 'DISASTER_NOTICES_FAILED', message: 'Could not load disaster notices.' },
      });
    }
  });

  router.post(
    '/disaster-notices',
    requireAuth,
    requireActiveAccount,
    requirePermission('emergency.assign'),
    async (req: AuthRequest, res) => {
      const parsed = createDisasterNoticeSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message || 'Invalid disaster notice payload.',
          },
        });
      }

      const user = req.authUser!;
      try {
        const code = `BD-DN-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        const [created] = await db
          .insert(disasterNotices)
          .values({
            code,
            title: parsed.data.title,
            titleBn: parsed.data.titleBn || parsed.data.title,
            hazardType: parsed.data.hazardType,
            severity: parsed.data.severity,
            signalLevel: parsed.data.signalLevel,
            division: parsed.data.division,
            affectedDistricts: parsed.data.affectedDistricts,
            issuedBy: parsed.data.issuedBy,
            issuedByBn: parsed.data.issuedByBn || parsed.data.issuedBy,
            summary: parsed.data.summary,
            summaryBn: parsed.data.summaryBn || parsed.data.summary,
            safetyInstructions: parsed.data.safetyInstructions,
            safetyInstructionsBn: parsed.data.safetyInstructionsBn || parsed.data.safetyInstructions,
            helplineNumber: parsed.data.helplineNumber,
            isActive: true,
            createdByUserId: user.id,
          })
          .returning();

        await recordAudit({
          actorUserId: user.id,
          action: 'DISASTER_NOTICE_PUBLISHED',
          resourceType: 'DISASTER_NOTICE',
          resourceId: String(created.id),
          ipAddress: getClientIp(req),
          userAgent: req.headers['user-agent'] ?? null,
          metadata: {
            code,
            hazardType: created.hazardType,
            severity: created.severity,
            division: created.division,
          },
        });

        io.emit('disaster:notice_updated', created);
        return res.status(201).json({ success: true, data: created });
      } catch (error) {
        console.error('Disaster notice create error:', error);
        return res.status(500).json({
          success: false,
          error: { code: 'DISASTER_CREATE_FAILED', message: 'Failed to publish disaster notice.' },
        });
      }
    },
  );

  router.patch(
    '/disaster-notices/:id/toggle',
    requireAuth,
    requireActiveAccount,
    requirePermission('emergency.assign'),
    async (req: AuthRequest, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_ID', message: 'Invalid disaster notice ID.' },
        });
      }
      const user = req.authUser!;
      try {
        const [existing] = await db
          .select()
          .from(disasterNotices)
          .where(eq(disasterNotices.id, id));
        if (!existing) {
          return res.status(404).json({
            success: false,
            error: { code: 'NOT_FOUND', message: 'Disaster notice not found.' },
          });
        }
        const [updated] = await db
          .update(disasterNotices)
          .set({ isActive: !existing.isActive })
          .where(eq(disasterNotices.id, id))
          .returning();

        await recordAudit({
          actorUserId: user.id,
          action: updated.isActive ? 'DISASTER_NOTICE_ACTIVATED' : 'DISASTER_NOTICE_RESOLVED',
          resourceType: 'DISASTER_NOTICE',
          resourceId: String(updated.id),
          ipAddress: getClientIp(req),
          userAgent: req.headers['user-agent'] ?? null,
          metadata: { code: updated.code, isActive: updated.isActive },
        });

        io.emit('disaster:notice_updated', updated);
        return res.json({ success: true, data: updated });
      } catch (error) {
        console.error('Disaster notice toggle error:', error);
        return res.status(500).json({
          success: false,
          error: { code: 'DISASTER_TOGGLE_FAILED', message: 'Failed to update disaster notice.' },
        });
      }
    },
  );

  return router;
}
