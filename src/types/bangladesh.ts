export interface HospitalItem {
  id: number;
  code: string;
  name: string;
  nameBn: string;
  division: string;
  district: string;
  address: string;
  phone: string;
  hospitalType: string;
  latitude: number;
  longitude: number;
  erAvailable: boolean;
  icuBedsTotal: number;
  icuBedsFree: number;
  generalBedsFree: number;
  erFeeBdt: number;
  wardCostBdt: number;
  cabinCostBdt: number;
  icuDailyCostBdt: number;
  imageUrl: string | null;
  isVerified: boolean;
}

export interface ShelterItem {
  id: number;
  code: string;
  name: string;
  nameBn: string;
  division: string;
  district: string;
  upazila: string;
  address: string;
  category: string;
  latitude: number;
  longitude: number;
  capacity: number;
  occupiedCount: number;
  availableSpots: number;
  costPerNightBdt: number;
  hasFoodWater: boolean;
  hasMedicalAid: boolean;
  hasWheelchairAccess: boolean;
  contactPhone: string;
  status: string;
}

export interface AmbulanceItem {
  id: number;
  code: string;
  driverUserId: number | null;
  vehiclePlate: string;
  ambulanceType: string;
  operatorName: string;
  division: string;
  district: string;
  contactPhone: string;
  baseFareBdt: number;
  perKmBdt: number;
  waitingPerHourBdt: number;
  oxygenIncluded: boolean;
  ventilatorIncluded: boolean;
  currentLat: number;
  currentLng: number;
  lastLocationAt: string;
  isLiveSharing: boolean;
  availability: string;
  isVerified: boolean;
  isStale: boolean;
}

export interface DoctorItem {
  id: number;
  code: string;
  userId: number | null;
  hospitalId: number | null;
  fullName: string;
  fullNameBn: string;
  specialty: string;
  specialtyBn: string;
  qualification: string;
  bmdcRegNo: string;
  hospitalName: string;
  division: string;
  district: string;
  consultationFeeBdt: number;
  telemedicineFeeBdt: number;
  chamberHours: string;
  experienceYears: number;
  languages: string;
  telemedicineAvailable: boolean;
  availableToday: boolean;
  contactPhone: string;
  isVerified: boolean;
}

export interface PharmacyItem {
  id: number;
  code: string;
  name: string;
  nameBn: string;
  division: string;
  district: string;
  address: string;
  phone: string;
  is24Hours: boolean;
  hasOxygenRefill: boolean;
  hasInsulinColdChain: boolean;
  deliveryAvailable: boolean;
  deliveryFeeBdt: number;
  imageUrl: string | null;
  latitude: number;
  longitude: number;
  isVerified: boolean;
}

export interface AppointmentItem {
  id: number;
  bookingRef: string;
  doctorId: number;
  hospitalId: number | null;
  visitType: 'IN_PERSON' | 'TELEMEDICINE';
  appointmentDate: string;
  timeSlot: string;
  patientName: string;
  contactPhone: string;
  reason: string | null;
  feeBdt: number;
  status: string;
  createdAt: string;
  doctorName?: string | null;
  doctorNameBn?: string | null;
  specialty?: string | null;
  hospitalName?: string | null;
}

export interface EmergencyContactItem {
  id: number;
  code: string;
  name: string;
  nameBn: string;
  category: string;
  hotlineNumber: string;
  alternatePhone: string | null;
  division: string;
  district: string;
  description: string;
  descriptionBn: string;
  is24x7: boolean;
  isTollFree: boolean;
  sortOrder: number;
  isVerified: boolean;
}

export interface DisasterNoticeItem {
  id: number;
  code: string;
  title: string;
  titleBn: string;
  hazardType: string;
  severity: string;
  signalLevel: string;
  division: string;
  affectedDistricts: string;
  issuedBy: string;
  issuedByBn: string;
  summary: string;
  summaryBn: string;
  safetyInstructions: string;
  safetyInstructionsBn: string;
  helplineNumber: string;
  isActive: boolean;
  issuedAt: string;
  expiresAt: string | null;
}

export interface DirectoryPayload {
  hospitals: HospitalItem[];
  doctors: DoctorItem[];
  pharmacies: PharmacyItem[];
  shelters: ShelterItem[];
  ambulances: AmbulanceItem[];
  emergencyContacts?: EmergencyContactItem[];
  disasterNotices?: DisasterNoticeItem[];
}

export interface FareEstimateResult {
  ambulanceId: number;
  code: string;
  ambulanceType: string;
  operatorName: string;
  distanceKm: number;
  baseFareBdt: number;
  distanceCostBdt: number;
  waitingHours: number;
  waitingCostBdt: number;
  oxygenFeeBdt: number;
  totalEstimatedBdt: number;
  oxygenIncluded: boolean;
  ventilatorIncluded: boolean;
  currency: 'BDT';
}

export interface EmergencyHistoryEntry {
  id: number;
  emergencyId: number;
  fromStatus: string | null;
  toStatus: string;
  actorUserId: number | null;
  note: string | null;
  createdAt: string;
}

export interface EmergencyRequestItem {
  id: number;
  trackingCode: string;
  requesterUserId: number | null;
  patientName: string;
  contactPhone: string;
  category: string;
  status: string;
  pickupAddress: string;
  pickupLat: number;
  pickupLng: number;
  destinationName: string | null;
  destinationLat: number | null;
  destinationLng: number | null;
  assignedAmbulanceId: number | null;
  assignedHospitalId: number | null;
  estimatedDistanceKm: number | null;
  estimatedFareBdt: number | null;
  etaMinutes: number | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  history: EmergencyHistoryEntry[];
}

export interface BloodRequestItem {
  id: number;
  requesterUserId: number | null;
  patientName: string;
  bloodGroup: string;
  unitsNeeded: number;
  hospitalName: string;
  district: string;
  contactPhone: string;
  urgency: string;
  status: string;
  createdAt: string;
}

export interface MedicalRecordItem {
  id: number;
  patientUserId: number;
  title: string;
  recordType: string;
  summary: string;
  hospitalOrDoctor: string | null;
  recordedDate: string;
  createdAt: string;
  patientName?: string | null;
}

export interface ConsentItem {
  id: number;
  doctorUserId: number;
  scope: string;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
  doctorName: string | null;
}

export interface AiTriageResponse {
  urgencyLevel: 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW';
  recommendedAmbulanceType: 'ICU_CARDIAC' | 'NICU_NEONATAL' | 'AC_STANDARD' | 'BASIC_NON_AC';
  call999Now: boolean;
  summary: string;
  immediateSteps: string[];
  redFlagsToWatch: string[];
  recommendedHospitalFocus: string;
}
