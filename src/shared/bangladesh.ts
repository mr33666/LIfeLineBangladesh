export const BANGLADESH_DIVISIONS = [
  'All',
  'Dhaka',
  'Chattogram',
  'Sylhet',
  'Rajshahi',
  'Khulna',
  'Barishal',
  'Rangpur',
  'Mymensingh',
] as const;

export const BANGLADESH_HUBS = [
  { name: 'Shahbagh / DMCH, Dhaka', lat: 23.7389, lng: 90.3958, district: 'Dhaka' },
  { name: 'Dhanmondi 27, Dhaka', lat: 23.7516, lng: 90.3765, district: 'Dhaka' },
  { name: 'Mirpur-10 Circle, Dhaka', lat: 23.8069, lng: 90.3687, district: 'Dhaka' },
  { name: 'Uttara Sector 7, Dhaka', lat: 23.8685, lng: 90.3983, district: 'Dhaka' },
  { name: 'Bashundhara R/A Gate, Dhaka', lat: 23.8135, lng: 90.4242, district: 'Dhaka' },
  { name: 'Motijheel Shapla Chattar, Dhaka', lat: 23.7272, lng: 90.4214, district: 'Dhaka' },
  { name: 'GEC Circle, Chattogram', lat: 22.3592, lng: 91.8214, district: 'Chattogram' },
  { name: 'Zindabazar, Sylhet', lat: 24.8949, lng: 91.8687, district: 'Sylhet' },
  { name: 'Shaheb Bazar, Rajshahi', lat: 24.3666, lng: 88.6004, district: 'Rajshahi' },
  { name: 'Shibbari More, Khulna', lat: 22.8185, lng: 89.5535, district: 'Khulna' },
] as const;

export const EMERGENCY_STAGES = [
  'CREATED',
  'VERIFIED',
  'ASSIGNED',
  'ACCEPTED',
  'RESPONDING',
  'ARRIVED',
  'IN_PROGRESS',
  'COMPLETED',
] as const;

export type EmergencyStage =
  | (typeof EMERGENCY_STAGES)[number]
  | 'CANCELLED'
  | 'REJECTED';

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  CREATED: ['VERIFIED', 'ASSIGNED', 'CANCELLED', 'REJECTED'],
  VERIFIED: ['ASSIGNED', 'CANCELLED', 'REJECTED'],
  ASSIGNED: ['ACCEPTED', 'RESPONDING', 'CANCELLED', 'REJECTED'],
  ACCEPTED: ['RESPONDING', 'ARRIVED', 'CANCELLED'],
  RESPONDING: ['ARRIVED', 'IN_PROGRESS', 'CANCELLED'],
  ARRIVED: ['IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
  REJECTED: [],
};

export function isValidEmergencyTransition(fromStatus: string, toStatus: string): boolean {
  if (fromStatus === toStatus) return false;
  const allowed = ALLOWED_TRANSITIONS[fromStatus];
  return Array.isArray(allowed) && allowed.includes(toStatus);
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export interface FareCalculationInput {
  baseFareBdt: number;
  perKmBdt: number;
  waitingPerHourBdt: number;
  distanceKm: number;
  waitingHours?: number;
  oxygenIncluded?: boolean;
  ventilatorIncluded?: boolean;
}

export interface FareCalculationResult {
  distanceKm: number;
  baseFareBdt: number;
  distanceCostBdt: number;
  waitingHours: number;
  waitingCostBdt: number;
  oxygenFeeBdt: number;
  totalEstimatedBdt: number;
  currency: 'BDT';
}

export function calculateAmbulanceFareBdt(input: FareCalculationInput): FareCalculationResult {
  const safeDistance = Math.max(0.5, Math.round(input.distanceKm * 10) / 10);
  const safeWait = Math.max(0, Math.min(24, input.waitingHours ?? 0));
  const distanceCostBdt = Math.round(safeDistance * input.perKmBdt);
  const waitingCostBdt = Math.round(safeWait * input.waitingPerHourBdt);
  const oxygenFeeBdt = input.oxygenIncluded === false ? 300 : 0;
  const totalEstimatedBdt =
    input.baseFareBdt + distanceCostBdt + waitingCostBdt + oxygenFeeBdt;

  return {
    distanceKm: safeDistance,
    baseFareBdt: input.baseFareBdt,
    distanceCostBdt,
    waitingHours: safeWait,
    waitingCostBdt,
    oxygenFeeBdt,
    totalEstimatedBdt,
    currency: 'BDT',
  };
}

export function isGpsLocationStale(lastLocationAt: string | Date, nowMs = Date.now()): boolean {
  const ts = lastLocationAt instanceof Date ? lastLocationAt.getTime() : new Date(lastLocationAt).getTime();
  if (Number.isNaN(ts)) return true;
  return nowMs - ts > 60_000;
}

export function maskBangladeshPhone(phone: string): string {
  const trimmed = phone.trim();
  if (trimmed.length < 7) return '***';
  return `${trimmed.slice(0, 5)}****${trimmed.slice(-3)}`;
}

export function formatBdt(amount: number): string {
  return `৳${Math.round(amount).toLocaleString('en-BD')}`;
}
