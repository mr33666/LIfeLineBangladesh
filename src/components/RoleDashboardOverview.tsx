import React from 'react';
import {
  Activity,
  AlertTriangle,
  Ambulance,
  Building2,
  Droplets,
  FileText,
  HeartHandshake,
  Lock,
  Megaphone,
  Phone,
  Pill,
  Radio,
  ShieldCheck,
  ArrowRight,
  Stethoscope,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { DirectoryPayload } from '../types/bangladesh';

export interface RoleModuleSpec {
  id: string;
  label: string;
  requiredPermission?: string;
  statusLabel: string;
  summary: string;
}

export const ROLE_WORKSPACES: Record<
  string,
  {
    title: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    modules: RoleModuleSpec[];
  }
> = {
  SUPER_ADMIN: {
    title: 'Super Admin Command',
    subtitle: 'Platform governance, admin verification, dynamic permissions, and national operations.',
    icon: ShieldCheck,
    modules: [
      { id: 'tracking', label: 'National Live Ambulance Map & BDT Fares', statusLabel: 'Live', summary: 'Monitor verified Bangladesh ambulances, route ETAs, BDT fare rules, and hospital/shelter capacity.' },
      { id: 'sos', label: 'SOS Dispatch & Lifecycle Monitor', requiredPermission: 'emergency.read', statusLabel: 'Live', summary: 'Inspect active SOS dispatches, advance statuses, and monitor SLA response times.' },
      { id: 'rbac', label: 'Roles & Permissions Matrix', requiredPermission: 'roles.manage', statusLabel: 'Live', summary: 'Create roles, define custom permissions, grant/revoke role scopes, and audit permission history.' },
      { id: 'users', label: 'Users & Admin Approvals', requiredPermission: 'users.read', statusLabel: 'Live', summary: 'Verify hospitals, doctors, drivers, pharmacies, and manage admin privileges.' },
      { id: 'activity', label: 'Security & Audit Ledger', requiredPermission: 'audit.read', statusLabel: 'Live', summary: 'Inspect authentication events, break-glass record reads, and role updates.' },
    ],
  },
  ADMIN: {
    title: 'Administrator Operations',
    subtitle: 'Hospital & driver approvals, live fleet tracking, emergency oversight, and audit monitoring.',
    icon: Users,
    modules: [
      { id: 'users', label: 'Verification & Approval Queue', requiredPermission: 'users.read', statusLabel: 'Live', summary: 'Approve or reject professional registrations across hospitals, doctors, and ambulance drivers.' },
      { id: 'tracking', label: 'Live Ambulance Map & Fares', statusLabel: 'Live', summary: 'Monitor live Bangladesh ambulance fleet, routes, and transparent Taka pricing.' },
      { id: 'sos', label: 'Emergency Monitoring', requiredPermission: 'emergency.read', statusLabel: 'Live', summary: 'Monitor live SOS incidents, responder assignments, and status stages.' },
      { id: 'activity', label: 'Operational Audit Logs', requiredPermission: 'audit.read', statusLabel: 'Live', summary: 'Review login history, device alerts, and verification records.' },
    ],
  },
  PATIENT: {
    title: 'Patient & Citizen Portal',
    subtitle: 'Live ambulance tracking, transparent Taka fares, nearby hospitals & shelters, SOS, and medical records.',
    icon: Activity,
    modules: [
      { id: 'tracking', label: 'Live Ambulance Tracking & BDT Fare', statusLabel: 'Live', summary: 'View nearby ambulances on Google Maps, calculate exact BDT route costs, and dispatch directly.' },
      { id: 'directory', label: 'Bangladesh Hospitals, Doctors & Shelters', statusLabel: 'Live', summary: 'Compare ICU/ward costs in Taka, browse verified BMDC specialist doctors, and find open shelters.' },
      { id: 'sos', label: 'Emergency SOS Dispatch', requiredPermission: 'emergency.create', statusLabel: 'Live', summary: 'Trigger SOS dispatch and watch all 8 live response stages.' },
      { id: 'blood-records', label: 'Blood Network & Medical Records', requiredPermission: 'medical_records.read', statusLabel: 'Live', summary: 'Request urgent blood donors and manage time-bound doctor record consent.' },
      { id: 'ai', label: 'AI First-Aid & Triage Assistant', statusLabel: 'Live', summary: 'Bilingual EN/বাংলা symptom triage recommending ambulance type and safe immediate care.' },
    ],
  },
  FAMILY_MEMBER: {
    title: 'Family & Emergency Contact Hub',
    subtitle: 'Live emergency tracking, hospital/shelter locator, and family SOS dispatch.',
    icon: HeartHandshake,
    modules: [
      { id: 'tracking', label: 'Live Ambulance Map & Fare Calculator', statusLabel: 'Live', summary: 'Track dispatched ambulances live and verify transparent BDT fares.' },
      { id: 'directory', label: 'Hospitals & Patient Attendant Shelters', statusLabel: 'Live', summary: 'Locate affordable attendant shelters near DMCH, Chattogram, Sylhet, and coastal hubs.' },
      { id: 'sos', label: 'Family SOS Dispatch', requiredPermission: 'emergency.create', statusLabel: 'Live', summary: 'Trigger emergency ambulance dispatch on behalf of dependents.' },
      { id: 'ai', label: 'AI First-Aid Guidance', statusLabel: 'Live', summary: 'Immediate waiting-period first-aid guidance in English or বাংলা.' },
    ],
  },
  BLOOD_DONOR: {
    title: 'Blood Donor Network',
    subtitle: 'Urgent Bangladesh blood requests, hospital lookup, and donor response.',
    icon: Droplets,
    modules: [
      { id: 'blood-records', label: 'Nearby Blood Requests', requiredPermission: 'blood.manage', statusLabel: 'Live', summary: 'View and respond to ABO/Rh emergency requests across Bangladesh districts.' },
      { id: 'directory', label: 'Hospitals & Blood Banks Directory', statusLabel: 'Live', summary: 'Find hospital locations and ER contact numbers on the map.' },
    ],
  },
  AMBULANCE_DRIVER: {
    title: 'Ambulance Driver Console',
    subtitle: 'Opt-in live GPS sharing, assigned trips, pickup/hospital routing, and trip stages.',
    icon: Ambulance,
    modules: [
      { id: 'tracking', label: 'Opt-In Live GPS & Route Map', requiredPermission: 'location.share_live', statusLabel: 'Live', summary: 'Toggle live GPS sharing on/off anytime and broadcast vehicle coordinates to dispatch.' },
      { id: 'sos', label: 'Assigned Ambulance Trips', requiredPermission: 'trip.manage', statusLabel: 'Live', summary: 'Accept dispatch requests and advance trips from Accepted to Completed.' },
      { id: 'directory', label: 'Hospitals & Relief Shelters', statusLabel: 'Live', summary: 'Check open ICU bays and drop-off points across divisions.' },
    ],
  },
  EMERGENCY_DRIVER: {
    title: 'Emergency Vehicle Driver Console',
    subtitle: 'Rapid-response rescue dispatch, hazard routing, and live GPS sharing.',
    icon: Ambulance,
    modules: [
      { id: 'tracking', label: 'Opt-In Fleet GPS & Routing', requiredPermission: 'location.share_live', statusLabel: 'Live', summary: 'Share live telemetry while responding with one-tap stop control.' },
      { id: 'sos', label: 'Assigned Rescue Dispatches', requiredPermission: 'trip.manage', statusLabel: 'Live', summary: 'Update rescue arrival and completion milestones.' },
    ],
  },
  HOSPITAL_ADMIN: {
    title: 'Hospital Administration',
    subtitle: 'Facility bed & cost visibility, incoming emergencies, and ambulance tracking.',
    icon: Building2,
    modules: [
      { id: 'directory', label: 'Hospital ICU & Cost Directory', statusLabel: 'Live', summary: 'Review ER ticket, ward, cabin, and ICU bed availability across verified facilities.' },
      { id: 'sos', label: 'Incoming Ambulance & SOS Queue', requiredPermission: 'emergency.read', statusLabel: 'Live', summary: 'Track incoming SOS transfers and coordinate triage bays.' },
      { id: 'tracking', label: 'Live Ambulance Arrival Map', statusLabel: 'Live', summary: 'Monitor approaching ambulances on Google Maps.' },
    ],
  },
  DOCTOR: {
    title: 'Clinical Doctor Workspace',
    subtitle: 'Patient-consented medical records, break-glass emergency access, and AI triage support.',
    icon: Stethoscope,
    modules: [
      { id: 'blood-records', label: 'Consented Patient Records', requiredPermission: 'medical_records.read', statusLabel: 'Live', summary: 'Inspect time-bound consented medical histories and record clinical notes.' },
      { id: 'sos', label: 'Emergency Triage Feed', requiredPermission: 'emergency.read', statusLabel: 'Live', summary: 'View active emergencies and prepare hospital clinical handoff.' },
      { id: 'ai', label: 'AI Triage Reference', statusLabel: 'Live', summary: 'Rapid symptom severity classification in English and বাংলা.' },
    ],
  },
  PHARMACY_ADMIN: {
    title: 'Pharmacy Administration',
    subtitle: 'Consented prescription lookup, hospital network coordination, and emergency hubs.',
    icon: Pill,
    modules: [
      { id: 'directory', label: 'Hospital & Clinic Network', statusLabel: 'Live', summary: 'Coordinate emergency medicine fulfillment with nearby verified hospitals.' },
      { id: 'blood-records', label: 'Authorized Prescription Lookup', requiredPermission: 'medical_records.read', statusLabel: 'Live', summary: 'Verify authorized patient prescriptions safely.' },
    ],
  },
  VOLUNTEER: {
    title: 'Volunteer & Disaster Response',
    subtitle: 'Bangladesh cyclone/flood shelters, active SOS assistance, and emergency routing.',
    icon: HeartHandshake,
    modules: [
      { id: 'directory', label: 'Emergency & Disaster Shelters', statusLabel: 'Live', summary: 'Locate open cyclone, flood, and medical relief shelters with live capacity.' },
      { id: 'tracking', label: 'Live Rescue & Shelter Map', statusLabel: 'Live', summary: 'Navigate roads to shelters, ambulances, and hospitals.' },
      { id: 'sos', label: 'Nearby SOS Incidents', requiredPermission: 'emergency.read', statusLabel: 'Live', summary: 'Coordinate community assistance for active dispatches.' },
    ],
  },
  EMERGENCY_OPERATOR: {
    title: '24/7 Emergency Dispatch Center',
    subtitle: 'National SOS verification, live Google Maps fleet control, and responder dispatch.',
    icon: Radio,
    modules: [
      { id: 'tracking', label: 'National Live Fleet & Map Control', statusLabel: 'Live', summary: 'Track all live ambulances, hospitals, and shelters across Bangladesh.' },
      { id: 'sos', label: 'Live SOS Triage & Assignment', requiredPermission: 'emergency.assign', statusLabel: 'Live', summary: 'Verify incoming SOS requests and advance dispatch lifecycle stages.' },
      { id: 'directory', label: 'Hospitals & Shelters Capacity', statusLabel: 'Live', summary: 'Route ambulances to hospitals with open ICU beds or relief shelters.' },
    ],
  },
};

export function RoleDashboardOverview({
  onNavigate,
  directory,
}: {
  onNavigate: (view: string) => void;
  directory?: DirectoryPayload;
}) {
  const { user, activeRoleSlug, t } = useAuth();
  if (!user) return null;

  const currentRole =
    user.roles.find((r) => r.slug === activeRoleSlug) || user.roles[0];
  const workspace =
    (currentRole && ROLE_WORKSPACES[currentRole.slug]) || ROLE_WORKSPACES.PATIENT;
  const Icon = workspace.icon;

  const isPendingApproval =
    user.status === 'PENDING_ADMIN_APPROVAL' ||
    currentRole?.approvalStatus === 'PENDING';

  const openIcuTotal = (directory?.hospitals || []).reduce(
    (sum, h) => sum + (h.icuBedsFree || 0),
    0,
  );
  const availableAmbulances = (directory?.ambulances || []).filter(
    (a) => a.availability === 'AVAILABLE',
  ).length;
  const openShelterSpots = (directory?.shelters || []).reduce(
    (sum, s) => sum + (s.availableSpots || 0),
    0,
  );
  const activeDisasterNotices = (directory?.disasterNotices || []).filter((n) => n.isActive);
  const topActiveNotice =
    activeDisasterNotices.find((n) => n.severity === 'EMERGENCY') ||
    activeDisasterNotices.find((n) => n.severity === 'WARNING') ||
    activeDisasterNotices[0];

  return (
    <div className="space-y-6">
      {isPendingApproval && (
        <div className="p-5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 flex items-start gap-3">
          <Lock className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h2 className="font-display text-sm font-bold text-amber-950 dark:text-amber-200">
              {t.pendingApprovalTitle}
            </h2>
            <p className="text-xs text-amber-900/90 dark:text-amber-300/90 leading-relaxed">
              {t.pendingApprovalDesc}
            </p>
          </div>
        </div>
      )}

      {/* Role Summary Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="p-3 rounded-xl border border-[#006A4E]/20 bg-[#006A4E]/5 dark:bg-[#006A4E]/15">
            <Icon className="w-6 h-6 text-[#006A4E] dark:text-emerald-400" />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              {workspace.title}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
              {workspace.subtitle}
            </p>
            <p className="text-xs text-slate-500 font-mono mt-2">
              {currentRole?.name || 'Citizen'} · {currentRole?.approvalStatus || user.status}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('tracking')}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#F42A41] text-white hover:opacity-90 whitespace-nowrap"
          >
            Open Live Google Map
          </button>
          <button
            type="button"
            onClick={() => onNavigate('directory')}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#006A4E] text-white hover:opacity-90 whitespace-nowrap"
          >
            Browse Hospitals & Pharmacies
          </button>
        </div>
      </div>

      {/* Active Disaster Notice & National Contacts Strip */}
      {topActiveNotice && (
        <div className="bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-900/70 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <AlertTriangle className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-amber-900 dark:text-amber-300">
                <span>{topActiveNotice.severity}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{topActiveNotice.signalLevel}</span>
                <span aria-hidden="true">·</span>
                <span>{topActiveNotice.division}</span>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-amber-800 dark:text-amber-200">
                  {activeDisasterNotices.length} active Bangladesh bulletins
                </span>
              </div>
              <p className="font-display text-sm font-bold text-slate-900 dark:text-white mt-0.5 truncate">
                {topActiveNotice.title}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                Affected: {topActiveNotice.affectedDistricts} · {topActiveNotice.issuedBy}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={`tel:${topActiveNotice.helplineNumber}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white hover:bg-amber-100/50 whitespace-nowrap"
            >
              <Phone className="w-3.5 h-3.5 text-[#006A4E]" />
              Helpline {topActiveNotice.helplineNumber}
            </a>
            <button
              type="button"
              onClick={() => onNavigate('emergency-alerts')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#006A4E] text-white hover:opacity-90 whitespace-nowrap"
            >
              <Megaphone className="w-3.5 h-3.5" />
              All Emergency Contacts & Notices
            </button>
          </div>
        </div>
      )}

      {/* Live Bangladesh Capacity Strip */}
      {directory && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 border-y border-slate-200 dark:border-slate-800 py-4 px-1">
          <button
            type="button"
            onClick={() => onNavigate('directory')}
            className="text-left group"
          >
            <p className="text-[11px] font-medium text-slate-500">Verified Hospitals</p>
            <p className="font-display text-xl font-bold text-slate-900 dark:text-white tabular-nums mt-0.5 group-hover:text-[#006A4E] transition-colors">
              {directory.hospitals.length}{' '}
              <span className="text-xs font-normal text-emerald-700 dark:text-emerald-400">
                ({openIcuTotal} ICU free)
              </span>
            </p>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('directory')}
            className="text-left group"
          >
            <p className="text-[11px] font-medium text-slate-500">Doctors & 24/7 Pharmacies</p>
            <p className="font-display text-xl font-bold text-slate-900 dark:text-white tabular-nums mt-0.5 group-hover:text-[#006A4E] transition-colors">
              {directory.doctors.length} Drs · {(directory.pharmacies || []).length} Rx
            </p>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('tracking')}
            className="text-left group"
          >
            <p className="text-[11px] font-medium text-slate-500">Live Fleet Ready</p>
            <p className="font-display text-xl font-bold text-[#F42A41] dark:text-red-400 tabular-nums mt-0.5">
              {availableAmbulances} / {directory.ambulances.length}{' '}
              <span className="text-xs font-normal text-slate-500">ambulances</span>
            </p>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('directory')}
            className="text-left group"
          >
            <p className="text-[11px] font-medium text-slate-500">Relief & Patient Shelters</p>
            <p className="font-display text-xl font-bold text-slate-900 dark:text-white tabular-nums mt-0.5 group-hover:text-[#006A4E] transition-colors">
              {directory.shelters.length}{' '}
              <span className="text-xs font-normal text-slate-500">
                ({openShelterSpots} beds open)
              </span>
            </p>
          </button>
        </div>
      )}

      {/* Role-Specific Modules Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {workspace.modules.map((mod) => {
          const hasPerm =
            !mod.requiredPermission || user.permissions.includes(mod.requiredPermission);
          return (
            <div
              key={mod.id + mod.label}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#006A4E]/40 transition-colors rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    {mod.label}
                  </h3>
                  <span className="font-mono text-[11px] text-[#006A4E] dark:text-emerald-400 font-semibold">
                    {mod.statusLabel}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {mod.summary}
                </p>
              </div>
              <div className="flex items-center justify-between pt-2.5 border-t border-slate-100 dark:border-slate-800">
                <span className="text-[11px] text-slate-500">
                  {hasPerm && !isPendingApproval ? 'Ready to open' : 'Verification pending'}
                </span>
                {hasPerm && !isPendingApproval ? (
                  <button
                    type="button"
                    onClick={() => onNavigate(mod.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#006A4E] text-white hover:opacity-90"
                  >
                    Open
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <span className="text-[11px] font-medium text-slate-400">
                    Locked until verified
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Concise Account Access Summary */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-400">
          <FileText className="w-4 h-4 text-slate-500 shrink-0" />
          <span>
            {user.permissions.length > 0
              ? `${user.permissions.length} authorized service permissions active on your account.`
              : 'Complete OTP verification or await administrator approval to unlock restricted modules.'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('security')}
          className="text-xs font-semibold text-slate-900 dark:text-white underline shrink-0"
        >
          Manage Sessions
        </button>
      </div>
    </div>
  );
}
