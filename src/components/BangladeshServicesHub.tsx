import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  CalendarCheck,
  CheckCircle2,
  Droplets,
  ExternalLink,
  FileText,
  Home,
  MapPin,
  Phone,
  Pill,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import {
  BANGLADESH_DIVISIONS,
  BANGLADESH_HUBS,
  EMERGENCY_STAGES,
  formatBdt,
} from '../shared/bangladesh';
import type {
  AiTriageResponse,
  AppointmentItem,
  BloodRequestItem,
  ConsentItem,
  DirectoryPayload,
  DoctorItem,
  EmergencyRequestItem,
  HospitalItem,
  MedicalRecordItem,
  PharmacyItem,
  ShelterItem,
} from '../types/bangladesh';

export function HospitalsAndSheltersView({
  directory,
  onLocateOnMap,
}: {
  directory: DirectoryPayload;
  onLocateOnMap: (focus: {
    lat: number;
    lng: number;
    label: string;
    hospitalId?: number;
    pharmacyId?: number;
    shelterId?: number;
  }) => void;
}) {
  const { user, lang } = useAuth();
  const [division, setDivision] = useState<string>('All');
  const [hospitalType, setHospitalType] = useState<string>('ALL');
  const [specialty, setSpecialty] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<
    'hospitals' | 'doctors' | 'pharmacies' | 'shelters' | 'appointments'
  >('hospitals');

  // Appointment Booking State
  const [bookingDoctor, setBookingDoctor] = useState<DoctorItem | null>(null);
  const [visitType, setVisitType] = useState<'IN_PERSON' | 'TELEMEDICINE'>('IN_PERSON');
  const [appointmentDate, setAppointmentDate] = useState(() => {
    const tomorrow = new Date(Date.now() + 86400_000);
    return tomorrow.toISOString().slice(0, 10);
  });
  const [timeSlot, setTimeSlot] = useState('5:00 PM');
  const [patientName, setPatientName] = useState(user?.fullName || '');
  const [contactPhone, setContactPhone] = useState(user?.phone || '+8801711000000');
  const [reason, setReason] = useState('');
  const [bookingBusy, setBookingBusy] = useState(false);
  const [bookingNotice, setBookingNotice] = useState<string | null>(null);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);

  const loadAppointments = async () => {
    if (!user) return;
    const res = await apiRequest<AppointmentItem[]>('/appointments');
    if (res.success && res.data) {
      setAppointments(res.data);
    }
  };

  useEffect(() => {
    void loadAppointments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const handleBookAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingDoctor) return;
    setBookingBusy(true);
    setBookingError(null);
    setBookingNotice(null);
    try {
      const res = await apiRequest<AppointmentItem>('/appointments', {
        method: 'POST',
        body: JSON.stringify({
          doctorId: bookingDoctor.id,
          visitType,
          appointmentDate,
          timeSlot,
          patientName,
          contactPhone,
          reason: reason || undefined,
        }),
      });
      if (!res.success || !res.data) {
        setBookingError(res.error?.message || 'Failed to confirm appointment.');
        return;
      }
      setBookingNotice(
        `Confirmed ${res.data.bookingRef} with ${bookingDoctor.fullName} on ${appointmentDate} (${timeSlot})`,
      );
      setReason('');
      setBookingDoctor(null);
      setActiveTab('appointments');
      void loadAppointments();
    } finally {
      setBookingBusy(false);
    }
  };

  const handleCancelAppointment = async (id: number) => {
    const res = await apiRequest(`/appointments/${id}/cancel`, { method: 'PATCH' });
    if (res.success) {
      void loadAppointments();
    }
  };

  const q = search.trim().toLowerCase();

  const specialties = Array.from(
    new Set((directory.doctors || []).map((d) => d.specialty)),
  ).sort();

  const filteredHospitals = directory.hospitals.filter((h: HospitalItem) => {
    if (division !== 'All' && h.division !== division) return false;
    if (hospitalType !== 'ALL' && h.hospitalType !== hospitalType) return false;
    if (
      q &&
      !h.name.toLowerCase().includes(q) &&
      !h.nameBn.toLowerCase().includes(q) &&
      !h.district.toLowerCase().includes(q) &&
      !h.address.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  const filteredDoctors = (directory.doctors || []).filter((d: DoctorItem) => {
    if (division !== 'All' && d.division !== division) return false;
    if (specialty !== 'All' && d.specialty !== specialty) return false;
    if (
      q &&
      !d.fullName.toLowerCase().includes(q) &&
      !d.fullNameBn.toLowerCase().includes(q) &&
      !d.specialty.toLowerCase().includes(q) &&
      !d.specialtyBn.toLowerCase().includes(q) &&
      !d.hospitalName.toLowerCase().includes(q) &&
      !d.district.toLowerCase().includes(q) &&
      !d.qualification.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  const filteredPharmacies = (directory.pharmacies || []).filter((p: PharmacyItem) => {
    if (division !== 'All' && p.division !== division) return false;
    if (
      q &&
      !p.name.toLowerCase().includes(q) &&
      !p.nameBn.toLowerCase().includes(q) &&
      !p.district.toLowerCase().includes(q) &&
      !p.address.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  const filteredShelters = directory.shelters.filter((s: ShelterItem) => {
    if (division !== 'All' && s.division !== division) return false;
    if (
      q &&
      !s.name.toLowerCase().includes(q) &&
      !s.nameBn.toLowerCase().includes(q) &&
      !s.district.toLowerCase().includes(q) &&
      !s.category.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  const findAffiliatedHospital = (doc: DoctorItem) =>
    directory.hospitals.find(
      (h) =>
        (doc.hospitalId !== null && h.id === doc.hospitalId) ||
        h.name.toLowerCase() === doc.hospitalName.toLowerCase(),
    );

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            {lang === 'bn'
              ? 'বাংলাদেশ হাসপাতাল, ডাক্তার, ফার্মেসি ও আশ্রয়কেন্দ্র'
              : 'Bangladesh Hospitals, Doctors, 24/7 Pharmacies & Shelters'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
            {lang === 'bn'
              ? 'হাসপাতালের ছবি, আইসিইউ খরচ (৳), ডাক্তার অ্যাপয়েন্টমেন্ট, ২৪/৭ অক্সিজেন ও ফার্মেসি এবং আশ্রয়কেন্দ্র দেখুন।'
              : 'Browse hospital facilities, ER/ICU Taka (৳) costs, book BMDC-verified specialist appointments, find 24/7 pharmacies with oxygen, and locate relief shelters.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('hospitals')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'hospitals'
                ? 'bg-[#006A4E] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {lang === 'bn' ? 'হাসপাতাল' : 'Hospitals'} ({filteredHospitals.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('doctors')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'doctors'
                ? 'bg-[#006A4E] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {lang === 'bn' ? 'ডাক্তার' : 'Doctors'} ({filteredDoctors.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('pharmacies')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'pharmacies'
                ? 'bg-[#006A4E] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {lang === 'bn' ? '২৪/৭ ফার্মেসি' : '24/7 Pharmacies'} ({filteredPharmacies.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('shelters')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'shelters'
                ? 'bg-[#006A4E] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {lang === 'bn' ? 'আশ্রয়কেন্দ্র' : 'Shelters'} ({filteredShelters.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('appointments')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'appointments'
                ? 'bg-[#006A4E] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {lang === 'bn' ? 'অ্যাপয়েন্টমেন্ট' : 'My Bookings'} ({appointments.length})
          </button>
        </div>
      </div>

      {bookingNotice && (
        <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{bookingNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setBookingNotice(null)}
            className="text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Doctor Appointment Booking Panel */}
      {bookingDoctor && (
        <form
          onSubmit={handleBookAppointment}
          className="bg-white dark:bg-slate-900 border border-[#006A4E]/40 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <CalendarCheck className="w-4 h-4 text-[#006A4E]" />
                {lang === 'bn' ? 'ডাক্তার অ্যাপয়েন্টমেন্ট বুক করুন' : 'Book Specialist Appointment'}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                {lang === 'bn' ? bookingDoctor.fullNameBn : bookingDoctor.fullName} · {bookingDoctor.specialty} · {bookingDoctor.hospitalName}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setBookingDoctor(null)}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white"
              aria-label="Close booking form"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {bookingError && (
            <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
              {bookingError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-medium mb-1">Consultation Mode</label>
              <select
                value={visitType}
                onChange={(e) => setVisitType(e.target.value as 'IN_PERSON' | 'TELEMEDICINE')}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="IN_PERSON">
                  In-Person Chamber ({formatBdt(bookingDoctor.consultationFeeBdt)})
                </option>
                <option value="TELEMEDICINE">
                  Video Telemedicine ({formatBdt(bookingDoctor.telemedicineFeeBdt)})
                </option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Preferred Date</label>
              <input
                type="date"
                required
                value={appointmentDate}
                onChange={(e) => setAppointmentDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Time Slot</label>
              <select
                value={timeSlot}
                onChange={(e) => setTimeSlot(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="11:00 AM">11:00 AM</option>
                <option value="4:00 PM">4:00 PM</option>
                <option value="5:00 PM">5:00 PM</option>
                <option value="7:30 PM">7:30 PM</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Contact Phone</label>
              <input
                type="tel"
                required
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-medium mb-1">Patient Full Name</label>
              <input
                type="text"
                required
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Symptoms / Visit Reason (Optional)</label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Chest tightness follow-up, fever, blood pressure check..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
              Confirmed Fee:{' '}
              <span className="font-bold text-slate-900 dark:text-white">
                {formatBdt(
                  visitType === 'TELEMEDICINE'
                    ? bookingDoctor.telemedicineFeeBdt
                    : bookingDoctor.consultationFeeBdt,
                )}
              </span>
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setBookingDoctor(null)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={bookingBusy}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#006A4E] text-white hover:opacity-90 disabled:opacity-50"
              >
                {bookingBusy ? 'Confirming...' : 'Confirm Appointment'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Filters */}
      {activeTab !== 'appointments' && (
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              activeTab === 'doctors'
                ? 'Search doctor name, specialty (Cardiology, Pediatrics...), hospital, district...'
                : activeTab === 'pharmacies'
                  ? 'Search 24/7 pharmacy, oxygen refill, Lazz Pharma, district...'
                  : 'Search hospital, shelter, district, cyclone/flood...'
            }
            className="flex-1 px-3.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          />

          {activeTab === 'hospitals' && (
            <select
              value={hospitalType}
              onChange={(e) => setHospitalType(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value="ALL">All Hospital Types</option>
              <option value="GOVT">Government (Govt)</option>
              <option value="SPECIALIZED">Specialized Institutes</option>
              <option value="PRIVATE">Private Hospitals</option>
            </select>
          )}

          {activeTab === 'doctors' && (
            <select
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value="All">All Specialties</option>
              {specialties.map((sp) => (
                <option key={sp} value={sp}>
                  {sp}
                </option>
              ))}
            </select>
          )}

          <select
            value={division}
            onChange={(e) => setDivision(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            {BANGLADESH_DIVISIONS.map((d) => (
              <option key={d} value={d}>
                {d === 'All' ? 'All 8 Divisions' : `${d} Division`}
              </option>
            ))}
          </select>
        </div>
      )}

      {activeTab === 'hospitals' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredHospitals.map((h) => (
            <div
              key={h.id}
              className="group bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#006A4E]/50 transition-colors rounded-xl overflow-hidden flex flex-col"
            >
              {/* Hospital Picture Header with Gradient Scrim & Fallback */}
              <div className="aspect-[16/9] w-full relative overflow-hidden bg-gradient-to-br from-[#006A4E]/15 via-slate-100 to-slate-200 dark:from-emerald-950/60 dark:via-slate-900 dark:to-slate-800">
                {h.imageUrl ? (
                  <img
                    src={h.imageUrl}
                    alt={lang === 'bn' ? h.nameBn : h.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <Building2 className="w-10 h-10 text-[#006A4E]/60" />
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
                <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-2 text-white">
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-emerald-200">
                      {h.hospitalType} · {h.district}, {h.division}
                    </p>
                    <h3 className="font-display text-sm sm:text-base font-bold truncate">
                      {lang === 'bn' ? h.nameBn : h.name}
                    </h3>
                  </div>
                  <span className="text-xs font-semibold text-emerald-300 shrink-0 tabular-nums">
                    {h.icuBedsFree} ICU Free
                  </span>
                </div>
              </div>

              <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {h.address} · {h.generalBedsFree} General Beds Open
                </p>

                <div className="grid grid-cols-4 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs tabular-nums">
                  <div>
                    <p className="text-[10px] text-slate-500">ER Ticket</p>
                    <p className="font-semibold">{formatBdt(h.erFeeBdt)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500">Ward / Day</p>
                    <p className="font-semibold">{h.wardCostBdt === 0 ? '৳0 (Free)' : formatBdt(h.wardCostBdt)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500">Cabin / Day</p>
                    <p className="font-semibold">{formatBdt(h.cabinCostBdt)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500">ICU / Day</p>
                    <p className="font-semibold">{formatBdt(h.icuDailyCostBdt)}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <a
                    href={`tel:${h.phone}`}
                    className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-mono hover:underline"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    {h.phone}
                  </a>
                  <div className="flex items-center gap-1.5">
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${h.latitude},${h.longitude}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      Google Maps
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        onLocateOnMap({
                          lat: h.latitude,
                          lng: h.longitude,
                          label: h.name,
                          hospitalId: h.id,
                        })
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#006A4E] text-white text-xs font-semibold hover:opacity-90 whitespace-nowrap"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      Route & Fare
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'doctors' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredDoctors.map((doc) => {
            const hospital = findAffiliatedHospital(doc);
            const cleanWords = doc.fullName
              .replace(/^(Prof\.|Dr\.)\s*/gi, '')
              .replace(/^(Prof\.|Dr\.)\s*/gi, '')
              .trim()
              .split(/\s+/);
            const initials = cleanWords
              .slice(0, 2)
              .map((w) => w[0]?.toUpperCase() || '')
              .join('');
            return (
              <div
                key={doc.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#006A4E]/40 transition-colors rounded-xl p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-lg bg-[#006A4E]/10 dark:bg-emerald-950/60 border border-[#006A4E]/20 flex items-center justify-center font-display font-bold text-xs text-[#006A4E] dark:text-emerald-400 shrink-0">
                      {initials || <Stethoscope className="w-4 h-4" />}
                    </div>
                    <div>
                      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        {lang === 'bn' ? doc.fullNameBn : doc.fullName}
                      </h3>
                      <p className="text-xs font-medium text-[#006A4E] dark:text-emerald-400 mt-0.5">
                        {lang === 'bn' ? doc.specialtyBn : doc.specialty} · {doc.qualification}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {doc.hospitalName} · {doc.district}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`text-[11px] font-semibold shrink-0 ${
                      doc.availableToday
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-500'
                    }`}
                  >
                    {doc.availableToday
                      ? lang === 'bn'
                        ? 'আজ উপলব্ধ'
                        : 'Available Today'
                      : lang === 'bn'
                        ? 'সময়সূচি অনুযায়ী'
                        : 'By Schedule'}
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs tabular-nums">
                  <div>
                    <p className="text-[10px] text-slate-500">Chamber Fee</p>
                    <p className="font-semibold">{formatBdt(doc.consultationFeeBdt)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500">Video Consult</p>
                    <p className="font-semibold">{formatBdt(doc.telemedicineFeeBdt)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500">Experience</p>
                    <p className="font-semibold">{doc.experienceYears} yrs</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500">BMDC Reg</p>
                    <p className="font-mono text-[11px] font-semibold">{doc.bmdcRegNo}</p>
                  </div>
                </div>

                <div className="text-[11px] text-slate-600 dark:text-slate-400">
                  Chamber: <span className="font-medium text-slate-800 dark:text-slate-200">{doc.chamberHours}</span> · {doc.languages}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <a
                    href={`tel:${doc.contactPhone}`}
                    className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-mono hover:underline"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    {doc.contactPhone}
                  </a>
                  <div className="flex items-center gap-2">
                    {hospital && (
                      <button
                        type="button"
                        onClick={() =>
                          onLocateOnMap({
                            lat: hospital.latitude,
                            lng: hospital.longitude,
                            label: hospital.name,
                            hospitalId: hospital.id,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        Map
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setBookingError(null);
                        setBookingDoctor(doc);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#006A4E] text-white text-xs font-semibold hover:opacity-90"
                    >
                      <CalendarCheck className="w-3.5 h-3.5" />
                      {lang === 'bn' ? 'অ্যাপয়েন্টমেন্ট নিন' : 'Book Appointment'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {activeTab === 'pharmacies' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredPharmacies.map((p) => (
            <div
              key={p.id}
              className="group bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#006A4E]/50 transition-colors rounded-xl overflow-hidden flex flex-col"
            >
              <div className="aspect-[16/9] w-full relative overflow-hidden bg-gradient-to-br from-[#006A4E]/15 via-slate-100 to-slate-200 dark:from-emerald-950/60 dark:via-slate-900 dark:to-slate-800">
                {p.imageUrl ? (
                  <img
                    src={p.imageUrl}
                    alt={lang === 'bn' ? p.nameBn : p.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <Pill className="w-10 h-10 text-[#006A4E]/60" />
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
                <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-2 text-white">
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-emerald-200">
                      {p.is24Hours ? 'Open 24/7' : 'Scheduled'} · {p.district}, {p.division}
                    </p>
                    <h3 className="font-display text-sm sm:text-base font-bold truncate">
                      {lang === 'bn' ? p.nameBn : p.name}
                    </h3>
                  </div>
                  <span className="text-xs font-semibold text-emerald-300 shrink-0 tabular-nums">
                    {formatBdt(p.deliveryFeeBdt)} Delivery
                  </span>
                </div>
              </div>

              <div className="p-4 space-y-3 flex-1 flex flex-col justify-between text-xs">
                <p className="text-slate-500 dark:text-slate-400">{p.address}</p>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <p className="text-[10px] text-slate-500">Oxygen Cylinder</p>
                    <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                      {p.hasOxygenRefill ? 'Refill Ready' : 'Not Stocked'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500">Cold-Chain</p>
                    <p className="font-semibold">
                      {p.hasInsulinColdChain ? 'Insulin / Sera' : 'Standard'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500">Home Delivery</p>
                    <p className="font-semibold tabular-nums">
                      {p.deliveryAvailable ? formatBdt(p.deliveryFeeBdt) : 'Pickup Only'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100 dark:border-slate-800">
                  <a
                    href={`tel:${p.phone}`}
                    className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-mono hover:underline"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    {p.phone}
                  </a>
                  <div className="flex items-center gap-1.5">
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${p.latitude},${p.longitude}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      Google Maps
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        onLocateOnMap({
                          lat: p.latitude,
                          lng: p.longitude,
                          label: p.name,
                          pharmacyId: p.id,
                        })
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#006A4E] text-white text-xs font-semibold hover:opacity-90 whitespace-nowrap"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      Locate
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'shelters' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredShelters.map((s) => {
            const pctOpen =
              s.capacity > 0 ? Math.min(100, Math.round((s.availableSpots / s.capacity) * 100)) : 0;
            return (
              <div
                key={s.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#006A4E]/40 transition-colors rounded-xl p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 flex items-center justify-center shrink-0">
                      <Home className="w-4 h-4 text-[#006A4E] dark:text-emerald-400" />
                    </div>
                    <div>
                      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        {lang === 'bn' ? s.nameBn : s.name}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {s.address} · {s.category.replace(/_/g, ' ')}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-slate-900 dark:text-white shrink-0 tabular-nums">
                    {s.costPerNightBdt === 0 ? '৳0 (Free)' : `${formatBdt(s.costPerNightBdt)}/night`}
                  </span>
                </div>

                {/* Capacity Bar */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] tabular-nums">
                    <span className="text-slate-500">Available Capacity</span>
                    <span className="font-semibold text-[#006A4E] dark:text-emerald-400">
                      {s.availableSpots} / {s.capacity} open ({pctOpen}%)
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-[#006A4E] rounded-full"
                      style={{ width: `${pctOpen}%` }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <div>
                    <p className="text-[10px] text-slate-500">Medical & Relief</p>
                    <p className="font-medium">
                      {s.hasMedicalAid ? 'First Aid' : 'Standard'} · {s.hasFoodWater ? 'Food & Water' : 'Water'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500">Accessibility</p>
                    <p className="font-medium">
                      {s.hasWheelchairAccess ? 'Wheelchair Ready' : 'Standard Entry'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <a
                    href={`tel:${s.contactPhone}`}
                    className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-mono hover:underline"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    {s.contactPhone}
                  </a>
                  <div className="flex items-center gap-1.5">
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${s.latitude},${s.longitude}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      Google Maps
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        onLocateOnMap({
                          lat: s.latitude,
                          lng: s.longitude,
                          label: s.name,
                          shelterId: s.id,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#006A4E] text-white text-xs font-semibold hover:opacity-90 whitespace-nowrap"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      Locate on Map
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {activeTab === 'appointments' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              {lang === 'bn' ? 'আমার বুক করা অ্যাপয়েন্টমেন্ট' : 'My Doctor Appointments'} ({appointments.length})
            </h2>
            <button
              type="button"
              onClick={() => setActiveTab('doctors')}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#006A4E] text-white hover:opacity-90"
            >
              Browse Specialists
            </button>
          </div>

          {appointments.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              No appointments booked yet. Open the Doctors tab to book an in-person chamber or video telemedicine visit.
            </p>
          ) : (
            <div className="space-y-3">
              {appointments.map((apt) => (
                <div
                  key={apt.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <p className="font-mono font-bold text-[#006A4E] dark:text-emerald-400">
                      {apt.bookingRef} · {apt.status} · {apt.visitType.replace('_', ' ')}
                    </p>
                    <p className="font-semibold text-sm text-slate-900 dark:text-white">
                      {lang === 'bn' && apt.doctorNameBn ? apt.doctorNameBn : apt.doctorName} ({apt.specialty})
                    </p>
                    <p className="text-slate-500">
                      {apt.hospitalName} · {apt.appointmentDate} at {apt.timeSlot} · Patient: {apt.patientName}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 tabular-nums">
                    <span className="font-bold text-sm text-slate-900 dark:text-white">
                      {formatBdt(apt.feeBdt)}
                    </span>
                    {apt.status === 'CONFIRMED' && (
                      <button
                        type="button"
                        onClick={() => void handleCancelAppointment(apt.id)}
                        className="px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 font-semibold hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function SosDispatchConsole({
  directory,
  emergencies,
  onRefresh,
}: {
  directory: DirectoryPayload;
  emergencies: EmergencyRequestItem[];
  onRefresh: () => void;
}) {
  const { user } = useAuth();
  const [patientName, setPatientName] = useState(user?.fullName || '');
  const [contactPhone, setContactPhone] = useState(user?.phone || '+8801711000000');
  const [category, setCategory] = useState('CARDIAC');
  const [hubIdx, setHubIdx] = useState(0);
  const [hospitalId, setHospitalId] = useState<number>(directory.hospitals[0]?.id || 1);
  const [ambulanceId, setAmbulanceId] = useState<number>(directory.ambulances[0]?.id || 1);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const canAssign = Boolean(user?.permissions.includes('emergency.assign'));
  const canAdvanceTrip = Boolean(
    user?.permissions.includes('emergency.update') || user?.permissions.includes('trip.manage'),
  );

  const handleCreateSos = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const hub = BANGLADESH_HUBS[hubIdx] || BANGLADESH_HUBS[0];
      const hospital = directory.hospitals.find((h) => h.id === hospitalId);
      const res = await apiRequest<{ trackingCode: string }>('/emergencies', {
        method: 'POST',
        body: JSON.stringify({
          patientName,
          contactPhone,
          category,
          pickupAddress: hub.name,
          pickupLat: hub.lat,
          pickupLng: hub.lng,
          destinationName: hospital?.name,
          destinationLat: hospital?.latitude,
          destinationLng: hospital?.longitude,
          ambulanceId: ambulanceId || undefined,
          hospitalId: hospitalId || undefined,
          notes: notes || undefined,
        }),
      });
      if (!res.success || !res.data) {
        setErr(res.error?.message || 'Failed to trigger SOS.');
        return;
      }
      setMsg(`Emergency SOS Created: ${res.data.trackingCode}`);
      setNotes('');
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleTransition = async (id: number, toStatus: string) => {
    const res = await apiRequest(`/emergencies/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ toStatus }),
    });
    if (res.success) {
      onRefresh();
    } else {
      setErr(res.error?.message || 'Status transition rejected.');
    }
  };

  const nextActionForStatus = (status: string): string | null => {
    const idx = EMERGENCY_STAGES.indexOf(status as (typeof EMERGENCY_STAGES)[number]);
    if (idx === -1 || idx >= EMERGENCY_STAGES.length - 1) return null;
    return EMERGENCY_STAGES[idx + 1];
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleCreateSos}
          className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <Activity className="w-4 h-4 text-red-600" />
              Trigger Emergency SOS
            </h2>
            <a href="tel:999" className="text-xs font-semibold text-red-600 hover:underline">
              Call 999
            </a>
          </div>

          {err && (
            <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
              {err}
            </div>
          )}
          {msg && (
            <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-700 dark:text-emerald-300">
              {msg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Patient Name</label>
              <input
                type="text"
                required
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Contact Phone</label>
              <input
                type="tel"
                required
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Emergency Type</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="CARDIAC">Cardiac Emergency</option>
                <option value="TRAUMA_ACCIDENT">Accident / Trauma</option>
                <option value="MATERNITY">Maternity Emergency</option>
                <option value="RESPIRATORY">Respiratory Distress</option>
                <option value="STROKE">Stroke</option>
                <option value="FIRE_DISASTER">Disaster / Rescue</option>
                <option value="OTHER">Other Medical</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Pickup Zone</label>
              <select
                value={hubIdx}
                onChange={(e) => setHubIdx(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {BANGLADESH_HUBS.map((h, i) => (
                  <option key={h.name} value={i}>
                    {h.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Target Hospital</label>
              <select
                value={hospitalId}
                onChange={(e) => setHospitalId(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {directory.hospitals.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Requested Ambulance</label>
              <select
                value={ambulanceId}
                onChange={(e) => setAmbulanceId(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {directory.ambulances.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.ambulanceType.replace(/_/g, ' ')} ({formatBdt(a.baseFareBdt)} + {formatBdt(a.perKmBdt)}/km)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Notes for Responder</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Floor number, landmark near mosque/gate, patient consciousness..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 px-4 text-xs font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
          >
            {busy ? 'Sending SOS...' : 'Send Live SOS Dispatch'}
          </button>
        </form>

        {/* Active Dispatches & 8-Stage State Machine Timeline */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="font-display text-base font-bold">
              Active Emergency Dispatches & Lifecycle ({emergencies.length})
            </h2>

            {emergencies.length === 0 ? (
              <p className="text-xs text-slate-500">
                No active SOS requests yet. Use the SOS form or Live Map Dispatch to create one.
              </p>
            ) : (
              <div className="space-y-4">
                {emergencies.map((em) => {
                  const nextStage = nextActionForStatus(em.status);
                  const canCancel = !['COMPLETED', 'CANCELLED', 'REJECTED'].includes(em.status);
                  return (
                    <div
                      key={em.id}
                      className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="font-mono text-xs font-bold text-red-600">
                            {em.trackingCode} · {em.status}
                          </p>
                          <p className="font-semibold text-sm text-slate-900 dark:text-white mt-0.5">
                            {em.patientName} ({em.category.replace(/_/g, ' ')})
                          </p>
                          <p className="text-xs text-slate-500">
                            {em.pickupAddress} → {em.destinationName || 'Nearest ER'}
                          </p>
                        </div>
                        <div className="text-right font-mono text-xs">
                          {em.estimatedFareBdt && (
                            <p className="font-bold">{formatBdt(em.estimatedFareBdt)} est.</p>
                          )}
                          {em.etaMinutes && (
                            <p className="text-[11px] text-slate-500">ETA ~{em.etaMinutes} min</p>
                          )}
                        </div>
                      </div>

                      {/* 8-Stage Visual Progress */}
                      <div className="grid grid-cols-4 sm:grid-cols-8 gap-1 pt-1">
                        {EMERGENCY_STAGES.map((stage) => {
                          const currentIdx = EMERGENCY_STAGES.indexOf(
                            em.status as (typeof EMERGENCY_STAGES)[number],
                          );
                          const stageIdx = EMERGENCY_STAGES.indexOf(stage);
                          const reached = currentIdx >= stageIdx;
                          return (
                            <div
                              key={stage}
                              className={`text-center py-1 px-1 rounded text-[9px] font-mono truncate ${
                                reached
                                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                              }`}
                              title={stage}
                            >
                              {stage}
                            </div>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                        {(canAdvanceTrip || canAssign) && nextStage && (
                          <button
                            type="button"
                            onClick={() => handleTransition(em.id, nextStage)}
                            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900"
                          >
                            Advance to {nextStage}
                          </button>
                        )}
                        {canCancel && (
                          <button
                            type="button"
                            onClick={() => handleTransition(em.id, 'CANCELLED')}
                            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            Cancel SOS
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function BloodAndRecordsView() {
  const { user } = useAuth();
  const [bloodList, setBloodList] = useState<BloodRequestItem[]>([]);
  const [ownRecords, setOwnRecords] = useState<MedicalRecordItem[]>([]);
  const [consents, setConsents] = useState<ConsentItem[]>([]);
  const [doctors, setDoctors] = useState<Array<{ id: number; fullName: string; email: string }>>([]);
  const [consentedRecords, setConsentedRecords] = useState<MedicalRecordItem[]>([]);

  // Forms
  const [bPatient, setBPatient] = useState('');
  const [bGroup, setBGroup] = useState('O+');
  const [bUnits, setBUnits] = useState(1);
  const [bHospital, setBHospital] = useState('Dhaka Medical College Hospital');
  const [bDistrict, setBDistrict] = useState('Dhaka');
  const [bPhone, setBPhone] = useState(user?.phone || '+8801711000000');

  const [rTitle, setRTitle] = useState('');
  const [rType, setRType] = useState('DIAGNOSIS');
  const [rSummary, setRSummary] = useState('');
  const [rDate, setRDate] = useState(new Date().toISOString().slice(0, 10));

  const [selectedDoctorId, setSelectedDoctorId] = useState<number>(0);
  const [consentHours, setConsentHours] = useState<number>(24);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadAll = async () => {
    const bloodRes = await apiRequest<BloodRequestItem[]>('/blood/requests');
    if (bloodRes.success && bloodRes.data) setBloodList(bloodRes.data);

    if (user?.permissions.includes('medical_records.read')) {
      const recRes = await apiRequest<{
        ownRecords: MedicalRecordItem[];
        myConsents: ConsentItem[];
        verifiedDoctors: Array<{ id: number; fullName: string; email: string }>;
        consentedPatientRecords: MedicalRecordItem[];
      }>('/records');
      if (recRes.success && recRes.data) {
        setOwnRecords(recRes.data.ownRecords);
        setConsents(recRes.data.myConsents);
        setDoctors(recRes.data.verifiedDoctors);
        setConsentedRecords(recRes.data.consentedPatientRecords);
        if (recRes.data.verifiedDoctors[0] && selectedDoctorId === 0) {
          setSelectedDoctorId(recRes.data.verifiedDoctors[0].id);
        }
      }
    }
  };

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const handlePostBlood = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiRequest('/blood/requests', {
      method: 'POST',
      body: JSON.stringify({
        patientName: bPatient,
        bloodGroup: bGroup,
        unitsNeeded: bUnits,
        hospitalName: bHospital,
        district: bDistrict,
        contactPhone: bPhone,
        urgency: 'URGENT',
      }),
    });
    if (res.success) {
      setBPatient('');
      setStatusMsg('Blood request posted to Bangladesh donor network.');
      void loadAll();
    }
  };

  const handleAddRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiRequest('/records', {
      method: 'POST',
      body: JSON.stringify({
        title: rTitle,
        recordType: rType,
        summary: rSummary,
        recordedDate: rDate,
      }),
    });
    if (res.success) {
      setRTitle('');
      setRSummary('');
      setStatusMsg('Medical record encrypted & saved.');
      void loadAll();
    }
  };

  const handleGrantConsent = async () => {
    if (!selectedDoctorId) return;
    const res = await apiRequest('/records/consent', {
      method: 'POST',
      body: JSON.stringify({ doctorUserId: selectedDoctorId, hours: consentHours }),
    });
    if (res.success) {
      setStatusMsg('Time-bound doctor consent granted.');
      void loadAll();
    }
  };

  const handleRevokeConsent = async (id: number) => {
    const res = await apiRequest(`/records/consent/${id}`, {
      method: 'DELETE',
    });
    if (res.success) {
      setStatusMsg('Doctor consent revoked immediately.');
      void loadAll();
    }
  };

  return (
    <div className="space-y-6">
      {statusMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Blood Requests */}
        <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <h2 className="font-display text-base font-bold flex items-center gap-2">
            <Droplets className="w-4 h-4 text-red-600" />
            Bangladesh Urgent Blood Network
          </h2>

          {user?.permissions.includes('blood.manage') && (
            <form onSubmit={handlePostBlood} className="space-y-3 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={bPatient}
                  onChange={(e) => setBPatient(e.target.value)}
                  placeholder="Patient Name"
                  className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <select
                  value={bGroup}
                  onChange={(e) => setBGroup(e.target.value)}
                  className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <input
                  type="text"
                  required
                  value={bHospital}
                  onChange={(e) => setBHospital(e.target.value)}
                  placeholder="Hospital"
                  className="col-span-2 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={bUnits}
                  onChange={(e) => setBUnits(Number(e.target.value))}
                  className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={bDistrict}
                  onChange={(e) => setBDistrict(e.target.value)}
                  placeholder="District"
                  className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  type="tel"
                  required
                  value={bPhone}
                  onChange={(e) => setBPhone(e.target.value)}
                  placeholder="Contact Phone"
                  className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2 px-4 text-xs font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700"
              >
                Post Urgent Blood Request
              </button>
            </form>
          )}

          <div className="space-y-2.5 max-h-80 overflow-y-auto">
            {bloodList.length === 0 ? (
              <p className="text-xs text-slate-500">No active blood requests right now.</p>
            ) : (
              bloodList.map((br) => (
                <div
                  key={br.id}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">
                      {br.bloodGroup} · {br.unitsNeeded} bag(s) · {br.patientName}
                    </p>
                    <p className="text-slate-500">
                      {br.hospitalName}, {br.district} · {br.contactPhone}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-[11px] font-semibold text-red-600">
                      {br.status.replace('_', ' ')}
                    </span>
                    {br.status === 'OPEN' && user?.permissions.includes('blood.manage') && (
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await apiRequest(`/blood/requests/${br.id}/status`, {
                            method: 'PATCH',
                            body: JSON.stringify({ status: 'DONOR_RESPONDING' }),
                          });
                          if (res.success) {
                            setStatusMsg(`Donor response recorded for ${br.patientName} (${br.bloodGroup}).`);
                            void loadAll();
                          }
                        }}
                        className="px-2.5 py-1 rounded bg-[#006A4E] text-white font-semibold hover:opacity-90"
                      >
                        I Can Donate
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Medical Records & Consent */}
        <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <h2 className="font-display text-base font-bold flex items-center gap-2">
            <FileText className="w-4 h-4 text-sky-600" />
            Medical Records & Time-Bound Doctor Consent
          </h2>

          {user?.permissions.includes('medical_records.update') && (
            <form onSubmit={handleAddRecord} className="space-y-3 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div className="grid grid-cols-3 gap-2.5">
                <input
                  type="text"
                  required
                  value={rTitle}
                  onChange={(e) => setRTitle(e.target.value)}
                  placeholder="Record Title (e.g. ECG Report)"
                  className="col-span-2 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <select
                  value={rType}
                  onChange={(e) => setRType(e.target.value)}
                  className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="DIAGNOSIS">Diagnosis</option>
                  <option value="PRESCRIPTION">Prescription</option>
                  <option value="LAB_REPORT">Lab Report</option>
                  <option value="ALLERGY">Allergy</option>
                  <option value="VACCINE">Vaccine</option>
                </select>
              </div>
              <textarea
                rows={2}
                required
                value={rSummary}
                onChange={(e) => setRSummary(e.target.value)}
                placeholder="Summary, medications, allergies..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={rDate}
                  onChange={(e) => setRDate(e.target.value)}
                  className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <button
                  type="submit"
                  className="flex-1 py-2 px-4 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900"
                >
                  Save Personal Record
                </button>
              </div>
            </form>
          )}

          {/* Consent Grant Controls */}
          {doctors.length > 0 && (
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
              <p className="font-semibold flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                Grant Time-Limited Doctor Access
              </p>
              <div className="flex flex-wrap gap-2">
                <select
                  value={selectedDoctorId}
                  onChange={(e) => setSelectedDoctorId(Number(e.target.value))}
                  className="flex-1 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  {doctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      Dr. {d.fullName}
                    </option>
                  ))}
                </select>
                <select
                  value={consentHours}
                  onChange={(e) => setConsentHours(Number(e.target.value))}
                  className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value={24}>24 Hours</option>
                  <option value={168}>7 Days</option>
                </select>
                <button
                  type="button"
                  onClick={handleGrantConsent}
                  className="px-3 py-1.5 rounded bg-emerald-600 text-white font-semibold"
                >
                  Grant Consent
                </button>
              </div>
            </div>
          )}

          <div className="space-y-2 max-h-60 overflow-y-auto">
            {ownRecords.map((rec) => (
              <div
                key={rec.id}
                className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs space-y-1"
              >
                <div className="flex justify-between font-semibold">
                  <span>{rec.title}</span>
                  <span className="font-mono text-[11px] text-slate-500">
                    {rec.recordType} · {rec.recordedDate}
                  </span>
                </div>
                <p className="text-slate-600 dark:text-slate-400">{rec.summary}</p>
              </div>
            ))}

            {consents
              .filter((c) => !c.revokedAt)
              .map((c) => (
                <div
                  key={c.id}
                  className="p-2.5 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/20 flex items-center justify-between text-xs"
                >
                  <span>
                    Consent: {c.doctorName || `Doctor #${c.doctorUserId}`} until{' '}
                    {new Date(c.expiresAt).toLocaleDateString()}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRevokeConsent(c.id)}
                    className="text-red-600 font-semibold hover:underline"
                  >
                    Revoke
                  </button>
                </div>
              ))}

            {consentedRecords.length > 0 && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <p className="text-xs font-bold flex items-center gap-1.5">
                  <Stethoscope className="w-3.5 h-3.5" />
                  Patient Consented Records (Doctor View)
                </p>
                {consentedRecords.map((rec) => (
                  <div
                    key={rec.id}
                    className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs"
                  >
                    <p className="font-semibold">
                      {rec.patientName} — {rec.title}
                    </p>
                    <p className="text-slate-600 dark:text-slate-400 mt-0.5">{rec.summary}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

export function AiEmergencyTriageView({
  onBookAmbulance,
}: {
  onBookAmbulance: () => void;
}) {
  const { lang } = useAuth();
  const [symptoms, setSymptoms] = useState('');
  const [district, setDistrict] = useState('Dhaka');
  const [ageGroup, setAgeGroup] = useState('Adult');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AiTriageResponse | null>(null);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await apiRequest<AiTriageResponse>('/ai/triage', {
        method: 'POST',
        body: JSON.stringify({ symptoms, district, ageGroup, lang }),
      });
      if (!res.success || !res.data) {
        setError(res.error?.message || 'Unable to run AI triage.');
        return;
      }
      setResult(res.data);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-5">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-lg font-bold flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-red-600" />
              {lang === 'bn'
                ? 'এআই জরুরি অবস্থা বিশ্লেষণ ও প্রাথমিক চিকিৎসা সহায়তা'
                : 'AI Emergency Triage & First-Aid Assistant'}
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              {lang === 'bn'
                ? 'রোগীর লক্ষণ লিখুন — কোন ধরনের অ্যাম্বুলেন্স লাগবে এবং অ্যাম্বুলেন্স আসার আগে কী করণীয় তা জানুন। গুরুতর অবস্থায় সরাসরি ৯৯৯-এ কল করুন।'
                : 'Describe symptoms to get recommended ambulance type (Basic, AC, ICU, NICU) and safe waiting steps. Always call 999 for life-threatening emergencies.'}
            </p>
          </div>
          <a
            href="tel:999"
            className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold whitespace-nowrap"
          >
            Call 999
          </a>
        </div>

        <form onSubmit={handleAnalyze} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
              placeholder="District (e.g. Dhaka, Chattogram)"
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <select
              value={ageGroup}
              onChange={(e) => setAgeGroup(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="Newborn / Infant">Newborn / Infant</option>
              <option value="Child">Child</option>
              <option value="Adult">Adult</option>
              <option value="Elderly (60+)">Elderly (60+)</option>
              <option value="Pregnant Mother">Pregnant Mother</option>
            </select>
          </div>
          <textarea
            rows={3}
            required
            value={symptoms}
            onChange={(e) => setSymptoms(e.target.value)}
            placeholder={
              lang === 'bn'
                ? 'উদাহরণ: হঠাৎ বুকে প্রচণ্ড ব্যথা, ঘাম হচ্ছে এবং শ্বাস নিতে কষ্ট হচ্ছে...'
                : 'e.g. Sudden chest pressure radiating to left arm, sweating, shortness of breath...'
            }
            className="w-full px-3 py-2.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 disabled:opacity-50"
          >
            {loading ? 'Analyzing...' : 'Get First-Aid & Ambulance Guidance'}
          </button>
        </form>

        {error && (
          <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {result && (
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono font-bold text-red-600">
                Urgency: {result.urgencyLevel} · Ambulance: {result.recommendedAmbulanceType.replace(/_/g, ' ')}
              </span>
              {result.call999Now && (
                <span className="font-bold text-red-600">CALL 999 IMMEDIATELY</span>
              )}
            </div>
            <p className="text-slate-800 dark:text-slate-200 leading-relaxed">{result.summary}</p>
            <div>
              <p className="font-semibold mb-1">Immediate Safe Steps:</p>
              <ul className="list-disc pl-5 space-y-1 text-slate-600 dark:text-slate-400">
                {result.immediateSteps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="font-semibold mb-1">Red Flags Requiring Instant ER:</p>
              <ul className="list-disc pl-5 space-y-1 text-slate-600 dark:text-slate-400">
                {result.redFlagsToWatch.map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
              <span className="text-slate-500">Focus: {result.recommendedHospitalFocus}</span>
              <button
                type="button"
                onClick={onBookAmbulance}
                className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold"
              >
                Open Live Map & Book Ambulance
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
