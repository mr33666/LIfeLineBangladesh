import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Ambulance,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Droplets,
  Eye,
  EyeOff,
  Home,
  KeyRound,
  Lock,
  Mail,
  MapPin,
  Megaphone,
  Phone,
  Pill,
  ShieldCheck,
  Stethoscope,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { BANGLADESH_DIVISIONS, formatBdt } from '../shared/bangladesh';
import type { AuthUser, RoleCatalogItem } from '../types/auth';
import { PublicGoogleMapPreview, type PublicMapPinItem } from './PublicGoogleMapPreview';
import { LifeLineLogo } from './LifeLineLogo';

type AuthScreen = 'login' | 'register' | 'forgot' | 'reset' | 'recovery' | 'bootstrap';
type PreviewTab =
  | 'ambulances'
  | 'hospitals'
  | 'doctors'
  | 'pharmacies'
  | 'shelters'
  | 'blood'
  | 'contacts'
  | 'disaster';

interface PublicDirectorySnapshot {
  hospitals: Array<{
    id: number;
    name: string;
    nameBn: string;
    division: string;
    district: string;
    hospitalType: string;
    icuBedsFree: number;
    generalBedsFree: number;
    erFeeBdt: number;
    icuDailyCostBdt: number;
    latitude: number;
    longitude: number;
    imageUrl: string | null;
  }>;
  doctors: Array<{
    id: number;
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
    availableToday: boolean;
  }>;
  pharmacies: Array<{
    id: number;
    name: string;
    nameBn: string;
    division: string;
    district: string;
    phone: string;
    is24Hours: boolean;
    hasOxygenRefill: boolean;
    hasInsulinColdChain: boolean;
    deliveryAvailable: boolean;
    deliveryFeeBdt: number;
    latitude: number;
    longitude: number;
    imageUrl: string | null;
  }>;
  shelters: Array<{
    id: number;
    name: string;
    nameBn: string;
    division: string;
    district: string;
    category: string;
    availableSpots: number;
    capacity: number;
    costPerNightBdt: number;
    hasMedicalAid: boolean;
    latitude: number;
    longitude: number;
  }>;
  ambulances: Array<{
    id: number;
    code: string;
    ambulanceType: string;
    operatorName: string;
    division: string;
    district: string;
    baseFareBdt: number;
    perKmBdt: number;
    availability: string;
    oxygenIncluded: boolean;
    currentLat: number;
    currentLng: number;
  }>;
  bloodRequests: Array<{
    id: number;
    patientName: string;
    bloodGroup: string;
    unitsNeeded: number;
    hospitalName: string;
    district: string;
    contactPhone: string;
    urgency: string;
  }>;
  emergencyContacts?: Array<{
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
  }>;
  disasterNotices?: Array<{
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
    helplineNumber: string;
    isActive: boolean;
    issuedAt: string;
  }>;
}

export function AuthViews() {
  const {
    lang,
    setLang,
    darkMode,
    toggleDarkMode,
    t,
    needsSuperAdminSetup,
    setAuthenticatedSession,
    signInWithGoogle,
  } = useAuth();

  const [screen, setScreen] = useState<AuthScreen>('login');
  const [previewTab, setPreviewTab] = useState<PreviewTab>('ambulances');
  const [networkMode, setNetworkMode] = useState<'list' | 'map'>('list');
  const [previewDivision, setPreviewDivision] = useState<string>('All');
  const [directory, setDirectory] = useState<PublicDirectorySnapshot | null>(null);

  const [rolesCatalog, setRolesCatalog] = useState<RoleCatalogItem[]>([]);
  const [selectedRoleSlug, setSelectedRoleSlug] = useState<string>('PATIENT');

  // Form fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [bloodGroup, setBloodGroup] = useState('');
  const [district, setDistrict] = useState('Dhaka');
  const [licenseNo, setLicenseNo] = useState('');
  const [orgName, setOrgName] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [instantVerify, setInstantVerify] = useState(true);

  // Reset / Recovery
  const [resetToken, setResetToken] = useState('');
  const [recoveryDetails, setRecoveryDetails] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const [rolesRes, dirRes] = await Promise.all([
        apiRequest<RoleCatalogItem[]>('/auth/roles-catalog'),
        apiRequest<PublicDirectorySnapshot>('/bd/directory'),
      ]);
      if (rolesRes.success && rolesRes.data) {
        setRolesCatalog(rolesRes.data.filter((r) => r.selfRegistrable));
      }
      if (dirRes.success && dirRes.data) {
        setDirectory(dirRes.data);
      }
    })();
  }, []);

  const selectedRole = rolesCatalog.find((r) => r.slug === selectedRoleSlug);

  const resetAlerts = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const performPasswordLogin = async (loginId: string, loginPass: string) => {
    resetAlerts();
    setSubmitting(true);
    try {
      const res = await apiRequest<{ accessToken: string; user: AuthUser }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: loginId, email: loginId, password: loginPass }),
      });
      if (!res.success || !res.data) {
        setErrorMsg(res.error?.message || 'Sign in failed.');
        return;
      }
      setAuthenticatedSession(res.data.accessToken, res.data.user);
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    await performPasswordLogin(email, password);
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    resetAlerts();
    if (!termsAccepted) {
      setErrorMsg('Please accept the Privacy Policy and Terms of Service.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ accessToken: string; user: AuthUser }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          email,
          phone,
          password,
          roleSlug: selectedRoleSlug,
          preferredLang: lang,
          bloodGroup: bloodGroup || undefined,
          district: district || undefined,
          professionalLicenseNo: licenseNo || undefined,
          organizationName: orgName || undefined,
          instantVerify,
          termsAccepted: true,
        }),
      });
      if (!res.success || !res.data) {
        setErrorMsg(res.error?.message || 'Registration failed.');
        return;
      }
      setAuthenticatedSession(res.data.accessToken, res.data.user);
    } finally {
      setSubmitting(false);
    }
  };

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    resetAlerts();
    setSubmitting(true);
    try {
      const res = await apiRequest<{ accessToken: string; user: AuthUser }>(
        '/auth/bootstrap-super-admin',
        {
          method: 'POST',
          body: JSON.stringify({ fullName, email, phone, password }),
        },
      );
      if (!res.success || !res.data) {
        setErrorMsg(res.error?.message || 'Failed to initialize administrator account.');
        return;
      }
      setAuthenticatedSession(res.data.accessToken, res.data.user);
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    resetAlerts();
    setSubmitting(true);
    try {
      const res = await apiRequest<{ message: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      if (!res.success) {
        setErrorMsg(res.error?.message || 'Request failed.');
        return;
      }
      setSuccessMsg(
        res.data?.message ||
          'If an email service is configured, your reset token has been sent. Otherwise submit Account Recovery or use Quick-Access credentials.',
      );
      setScreen('reset');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    resetAlerts();
    setSubmitting(true);
    try {
      const res = await apiRequest<{ message: string }>('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email, token: resetToken, newPassword: password }),
      });
      if (!res.success) {
        setErrorMsg(res.error?.message || 'Reset failed.');
        return;
      }
      setSuccessMsg(res.data?.message || 'Password reset complete.');
      setPassword('');
      setResetToken('');
      setScreen('login');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    resetAlerts();
    setSubmitting(true);
    try {
      const res = await apiRequest<{ message: string }>('/auth/recover-account', {
        method: 'POST',
        body: JSON.stringify({ email, phone, details: recoveryDetails }),
      });
      if (!res.success) {
        setErrorMsg(res.error?.message || 'Recovery request failed.');
        return;
      }
      setSuccessMsg(res.data?.message || 'Recovery request submitted.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    resetAlerts();
    setSubmitting(true);
    try {
      const result = await signInWithGoogle(screen === 'register' ? selectedRoleSlug : undefined);
      if (!result.ok) {
        setErrorMsg(result.error || 'Google sign-in failed.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const labelForAmbulanceType = (type: string) => {
    if (lang === 'bn') {
      if (type === 'ICU_CARDIAC') return 'আইসিইউ / কার্ডিয়াক অ্যাম্বুলেন্স';
      if (type === 'NICU_NEONATAL') return 'নবজাতক এনআইসিইউ অ্যাম্বুলেন্স';
      if (type === 'AC_STANDARD') return 'এসি স্ট্যান্ডার্ড অ্যাম্বুলেন্স';
      return 'নন-এসি বেসিক অ্যাম্বুলেন্স';
    }
    if (type === 'ICU_CARDIAC') return 'ICU / Cardiac Ambulance';
    if (type === 'NICU_NEONATAL') return 'Neonatal NICU Ambulance';
    if (type === 'AC_STANDARD') return 'AC Standard Ambulance';
    return 'Basic Non-AC Ambulance';
  };

  return (
    <div className="min-h-screen bg-[#FAFBF9] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Bar with subtle Bangladesh Emerald Accent */}
      <header className="w-full border-t-[3px] border-t-[#006A4E] border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 py-3.5 flex items-center justify-between gap-6">
        <LifeLineLogo size="md" lang={lang} />

        <div className="flex items-center gap-3 shrink-0">
          <a
            href="tel:999"
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 dark:text-red-400 border border-red-200 dark:border-red-900/60 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap shrink-0"
          >
            <Phone className="w-3.5 h-3.5" />
            {t.emergency999}
          </a>

          <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                lang === 'en'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => setLang('bn')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                lang === 'bn'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              বাংলা
            </button>
          </div>

          <button
            type="button"
            onClick={toggleDarkMode}
            className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            {darkMode ? 'Light' : 'Dark'}
          </button>
        </div>
      </header>

      {/* Main Split Container */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 max-w-[1400px] w-full mx-auto px-6 py-8 gap-8 items-start">
        {/* Left Bangladesh Healthcare Context & Live Snapshot */}
        <section className="lg:col-span-7 space-y-6">
          <div className="space-y-3">
            <p className="text-xs font-semibold text-[#006A4E] dark:text-emerald-400 tracking-wide">
              {lang === 'bn'
                ? 'বাংলাদেশ জাতীয় স্বাস্থ্যসেবা ও জরুরি সহায়তা নেটওয়ার্ক'
                : 'Bangladesh National Healthcare & Emergency Response Network'}
            </p>
            <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
              {lang === 'bn' ? 'লাইফলাইন বাংলাদেশ' : 'LifeLine Bangladesh'}
            </h1>
            <p className="font-display text-base sm:text-lg font-semibold text-[#F42A41] dark:text-red-400">
              {t.tagline}
            </p>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
              {lang === 'bn'
                ? 'ঢাকা, চট্টগ্রাম, সিলেট, রাজশাহী, খুলনা, বরিশাল, রংপুর ও ময়মনসিংহসহ বাংলাদেশের ৬৪ জেলায় লাইভ অ্যাম্বুলেন্স ট্র্যাকিং, স্বচ্ছ টাকা (৳) ভাড়া, সরকারি-বেসরকারি হাসপাতালের আইসিইউ আসন, দুর্যোগ ও স্বজন আশ্রয়কেন্দ্র এবং জরুরি ৯৯৯ সহায়তা।'
                : 'Connecting citizens, hospitals, verified ambulance fleets, blood donors, and relief shelters across all 8 divisions and 64 districts of Bangladesh — with transparent Taka (৳) ambulance & ICU costs and live GPS arrival tracking.'}
            </p>
          </div>

          {/* Generated Bangladesh Emergency Healthcare Hero Visual */}
          <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-200 dark:bg-slate-900 shadow-xs">
            <div className="aspect-[16/9] w-full relative">
              <img
                src="/src/assets/images/lifeline_bd_hero_1796550856251.jpg"
                alt={
                  lang === 'bn'
                    ? 'বাংলাদেশে জরুরি অ্যাম্বুলেন্স ও হাসপাতাল সেবা'
                    : 'Emergency ambulance arriving at a hospital triage bay in Dhaka, Bangladesh'
                }
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="px-4 py-3 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
              <span>
                {lang === 'bn'
                  ? '২৪/৭ লাইভ অ্যাম্বুলেন্স ও হাসপাতাল সমন্বয় · ঢাকা ও ৬৪ জেলা'
                  : '24/7 Bangladesh Emergency Coordination · Dhaka & All 64 Districts'}
              </span>
              <span className="font-mono font-semibold text-[#006A4E] dark:text-emerald-400">
                {lang === 'bn' ? 'জাতীয় হেল্পলাইন: ৯৯৯' : 'National Helpline: 999'}
              </span>
            </div>
          </div>

          {/* 4-Pillar LifeLine Bangladesh Platform Overview */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-y border-slate-200 dark:border-slate-800 py-4">
            <div>
              <p className="font-display text-base sm:text-lg font-bold text-[#F42A41] dark:text-red-400">
                {lang === 'bn' ? '২৪/৭ এসওএস' : '24/7 SOS'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                {lang === 'bn' ? 'জাতীয় ৯৯৯ ও তাৎক্ষণিক সাড়া' : 'National 999 & rapid dispatch'}
              </p>
            </div>
            <div>
              <p className="font-display text-base sm:text-lg font-bold text-[#006A4E] dark:text-emerald-400">
                {lang === 'bn' ? 'হাসপাতাল ও আইসিইউ' : 'Hospitals & ICU'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                {lang === 'bn' ? 'শয্যা, ডাক্তার ও নির্ধারিত খরচ' : 'Verified beds, doctors & Taka costs'}
              </p>
            </div>
            <div>
              <p className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                {lang === 'bn' ? 'অ্যাম্বুলেন্স ও রক্ত' : 'Ambulance & Blood'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                {lang === 'bn' ? 'লাইভ জিপিএস ভাড়া ও রক্তদাতা' : 'Live GPS fares & urgent donors'}
              </p>
            </div>
            <div>
              <p className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                {lang === 'bn' ? 'আশ্রয় ও ৬৪ জেলা' : 'Shelters & Care'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                {lang === 'bn' ? 'দুর্যোগ ও স্বজন আশ্রয়কেন্দ্র' : 'All 64 districts · Free & relief hubs'}
              </p>
            </div>
          </div>

          {/* LifeLine Bangladesh Live Service Directory & Google Maps */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="space-y-3 border-b border-slate-200 dark:border-slate-800 pb-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  {lang === 'bn'
                    ? 'লাইফলাইন বাংলাদেশ — লাইভ সেবা ও গুগল ম্যাপস'
                    : 'LifeLine Bangladesh Service Network'}
                </h2>
                <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg text-xs shrink-0">
                  <button
                    type="button"
                    onClick={() => setNetworkMode('list')}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
                      networkMode === 'list'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {lang === 'bn' ? 'তালিকা' : 'Directory List'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setNetworkMode('map')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
                      networkMode === 'map'
                        ? 'bg-[#006A4E] text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <MapPin className="w-3 h-3" />
                    {lang === 'bn' ? 'গুগল ম্যাপ' : 'Live Google Map'}
                  </button>
                </div>
              </div>

              {networkMode === 'list' && (
                <div className="flex flex-wrap items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg text-xs">
                  <button
                    type="button"
                    onClick={() => setPreviewTab('ambulances')}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                      previewTab === 'ambulances'
                        ? 'bg-[#006A4E] text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {lang === 'bn' ? 'অ্যাম্বুলেন্স' : 'Ambulances'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTab('hospitals')}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                      previewTab === 'hospitals'
                        ? 'bg-[#006A4E] text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {lang === 'bn' ? 'হাসপাতাল' : 'Hospitals'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTab('doctors')}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                      previewTab === 'doctors'
                        ? 'bg-[#006A4E] text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {lang === 'bn' ? 'ডাক্তার' : 'Doctors'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTab('pharmacies')}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                      previewTab === 'pharmacies'
                        ? 'bg-[#006A4E] text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {lang === 'bn' ? 'ফার্মেসি' : 'Pharmacies'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTab('shelters')}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                      previewTab === 'shelters'
                        ? 'bg-[#006A4E] text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {lang === 'bn' ? 'আশ্রয়কেন্দ্র' : 'Shelters'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTab('blood')}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                      previewTab === 'blood'
                        ? 'bg-[#006A4E] text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {lang === 'bn' ? 'রক্তের চাহিদা' : 'Blood'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTab('contacts')}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                      previewTab === 'contacts'
                        ? 'bg-[#006A4E] text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {lang === 'bn' ? 'জরুরি নম্বর' : 'Contacts'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTab('disaster')}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                      previewTab === 'disaster'
                        ? 'bg-[#F42A41] text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {lang === 'bn' ? 'দুর্যোগ নোটিশ' : 'Disaster Notices'}
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                {BANGLADESH_DIVISIONS.map((div) => (
                  <button
                    key={div}
                    type="button"
                    onClick={() => setPreviewDivision(div)}
                    className={`font-medium transition-colors ${
                      previewDivision === div
                        ? 'text-[#006A4E] dark:text-emerald-400 font-bold underline underline-offset-4'
                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {div === 'All' ? (lang === 'bn' ? 'সব বিভাগ' : 'All 8 Divisions') : div}
                  </button>
                ))}
              </div>

              {(directory?.disasterNotices || []).some(
                (n) =>
                  n.isActive &&
                  (previewDivision === 'All' ||
                    n.division.toLowerCase() === previewDivision.toLowerCase() ||
                    n.division === 'All'),
              ) && (
                <button
                  type="button"
                  onClick={() => {
                    setNetworkMode('list');
                    setPreviewTab('disaster');
                  }}
                  className="w-full text-left px-3 py-2 rounded-lg border border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/25 flex items-center justify-between gap-3 text-xs hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                    <span className="truncate font-medium text-amber-950 dark:text-amber-200">
                      {(() => {
                        const match = (directory?.disasterNotices || []).find(
                          (n) =>
                            n.isActive &&
                            (previewDivision === 'All' ||
                              n.division.toLowerCase() === previewDivision.toLowerCase() ||
                              n.division === 'All'),
                        );
                        if (!match) return '';
                        return `${match.severity} (${match.signalLevel}): ${
                          lang === 'bn' ? match.titleBn : match.title
                        }`;
                      })()}
                    </span>
                  </span>
                  <span className="text-[11px] font-semibold text-[#006A4E] dark:text-emerald-400 shrink-0 underline">
                    {lang === 'bn' ? 'বিস্তারিত' : 'View Alert'}
                  </span>
                </button>
              )}
            </div>

            {networkMode === 'map' && (
              <PublicGoogleMapPreview
                lang={lang}
                division={previewDivision}
                items={[
                  ...(directory?.hospitals || []).map((h): PublicMapPinItem => ({
                    key: `h-${h.id}`,
                    kind: 'hospital',
                    title: lang === 'bn' ? h.nameBn : h.name,
                    subtitle: `${h.hospitalType} · ${h.district}`,
                    meta: `${h.icuBedsFree} ICU free · ${h.generalBedsFree} beds open`,
                    priceLabel: `ER ${formatBdt(h.erFeeBdt)}`,
                    lat: h.latitude,
                    lng: h.longitude,
                    imageUrl: h.imageUrl,
                  })),
                  ...(directory?.pharmacies || []).map((ph): PublicMapPinItem => ({
                    key: `p-${ph.id}`,
                    kind: 'pharmacy',
                    title: lang === 'bn' ? ph.nameBn : ph.name,
                    subtitle: `${ph.is24Hours ? '24/7 Open' : 'Pharmacy'} · ${ph.district}`,
                    meta: ph.hasOxygenRefill ? 'Oxygen Refill · Cold-Chain' : 'Prescription Hub',
                    priceLabel: `Del. ${formatBdt(ph.deliveryFeeBdt)}`,
                    lat: ph.latitude,
                    lng: ph.longitude,
                    imageUrl: ph.imageUrl,
                    phone: ph.phone,
                  })),
                  ...(directory?.ambulances || []).map((a): PublicMapPinItem => ({
                    key: `a-${a.id}`,
                    kind: 'ambulance',
                    title: `${a.operatorName} (${a.code})`,
                    subtitle: `${a.ambulanceType.replace(/_/g, ' ')} · ${a.district}`,
                    meta: a.oxygenIncluded ? 'Oxygen Included' : 'Standard',
                    priceLabel: `${formatBdt(a.baseFareBdt)} + ${formatBdt(a.perKmBdt)}/km`,
                    lat: a.currentLat,
                    lng: a.currentLng,
                  })),
                  ...(directory?.shelters || []).map((s): PublicMapPinItem => ({
                    key: `s-${s.id}`,
                    kind: 'shelter',
                    title: lang === 'bn' ? s.nameBn : s.name,
                    subtitle: `${s.category.replace(/_/g, ' ')} · ${s.district}`,
                    meta: `${s.availableSpots}/${s.capacity} beds open`,
                    priceLabel: s.costPerNightBdt === 0 ? '৳0 Free' : `${formatBdt(s.costPerNightBdt)}/night`,
                    lat: s.latitude,
                    lng: s.longitude,
                  })),
                ].filter(
                  (pin) =>
                    previewDivision === 'All' ||
                    pin.subtitle.toLowerCase().includes(previewDivision.toLowerCase()),
                )}
              />
            )}

            {networkMode === 'list' && (
              <>

            {previewTab === 'ambulances' && (
              <div className="space-y-2.5">
                {(directory?.ambulances || [])
                  .filter(
                    (a) =>
                      previewDivision === 'All' ||
                      a.division.toLowerCase() === previewDivision.toLowerCase() ||
                      a.district.toLowerCase().includes(previewDivision.toLowerCase()),
                  )
                  .slice(0, 4)
                  .map((amb) => (
                    <div
                      key={amb.id}
                      className="flex items-center justify-between gap-3 py-2 border-b last:border-b-0 border-slate-100 dark:border-slate-800 text-xs"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <Ambulance className="w-4 h-4 text-[#F42A41] shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-white truncate">
                            {labelForAmbulanceType(amb.ambulanceType)}
                          </p>
                          <p className="text-slate-500 dark:text-slate-400 truncate">
                            {amb.operatorName} · {amb.district} ·{' '}
                            {amb.oxygenIncluded ? 'Oxygen Included' : 'Standard'}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {formatBdt(amb.baseFareBdt)} + {formatBdt(amb.perKmBdt)}/km
                        </p>
                        <p className="text-[11px] font-medium text-[#006A4E] dark:text-emerald-400">
                          {amb.availability === 'AVAILABLE'
                            ? lang === 'bn'
                              ? 'প্রস্তুত আছে'
                              : 'Ready Now'
                            : amb.availability}
                        </p>
                      </div>
                    </div>
                  ))}
              </div>
            )}

            {previewTab === 'hospitals' && (
              <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                {(directory?.hospitals || [])
                  .filter(
                    (h) =>
                      previewDivision === 'All' ||
                      h.division.toLowerCase() === previewDivision.toLowerCase() ||
                      h.district.toLowerCase().includes(previewDivision.toLowerCase()),
                  )
                  .slice(0, 8)
                  .map((h) => (
                    <div
                      key={h.id}
                      className="flex items-center justify-between gap-3 py-2 border-b last:border-b-0 border-slate-100 dark:border-slate-800 text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-16 h-11 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                          {h.imageUrl ? (
                            <img
                              src={h.imageUrl}
                              alt={h.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Building2 className="w-4 h-4 text-[#006A4E]" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-white truncate">
                            {lang === 'bn' ? h.nameBn : h.name}
                          </p>
                          <p className="text-slate-500 dark:text-slate-400 truncate">
                            {h.district} · {h.hospitalType} · {h.icuBedsFree} ICU open · {h.generalBedsFree} beds open
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          ER {formatBdt(h.erFeeBdt)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          ICU {formatBdt(h.icuDailyCostBdt)}/day
                        </p>
                      </div>
                    </div>
                  ))}
              </div>
            )}

            {previewTab === 'doctors' && (
              <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                {(directory?.doctors || [])
                  .filter(
                    (d) =>
                      previewDivision === 'All' ||
                      d.division.toLowerCase() === previewDivision.toLowerCase() ||
                      d.district.toLowerCase().includes(previewDivision.toLowerCase()),
                  )
                  .slice(0, 8)
                  .map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between gap-3 py-2 border-b last:border-b-0 border-slate-100 dark:border-slate-800 text-xs"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <Stethoscope className="w-4 h-4 text-[#006A4E] shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-white truncate">
                            {lang === 'bn' ? doc.fullNameBn : doc.fullName}
                          </p>
                          <p className="text-slate-500 dark:text-slate-400 truncate">
                            {lang === 'bn' ? doc.specialtyBn : doc.specialty} · {doc.hospitalName}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {formatBdt(doc.consultationFeeBdt)}
                        </p>
                        <p className="text-[11px] text-[#006A4E] dark:text-emerald-400">
                          {doc.availableToday
                            ? lang === 'bn'
                              ? 'আজ উপলব্ধ'
                              : 'Available Today'
                            : lang === 'bn'
                              ? 'সময়সূচি অনুযায়ী'
                              : 'By Schedule'}
                        </p>
                      </div>
                    </div>
                  ))}
              </div>
            )}

            {previewTab === 'pharmacies' && (
              <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                {(directory?.pharmacies || [])
                  .filter(
                    (ph) =>
                      previewDivision === 'All' ||
                      ph.division.toLowerCase() === previewDivision.toLowerCase() ||
                      ph.district.toLowerCase().includes(previewDivision.toLowerCase()),
                  )
                  .slice(0, 8)
                  .map((ph) => (
                    <div
                      key={ph.id}
                      className="flex items-center justify-between gap-3 py-2 border-b last:border-b-0 border-slate-100 dark:border-slate-800 text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-16 h-11 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                          {ph.imageUrl ? (
                            <img
                              src={ph.imageUrl}
                              alt={ph.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Pill className="w-4 h-4 text-[#006A4E]" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-white truncate">
                            {lang === 'bn' ? ph.nameBn : ph.name}
                          </p>
                          <p className="text-slate-500 dark:text-slate-400 truncate">
                            {ph.district} · {ph.is24Hours ? '24/7 Open' : 'Extended Hours'}
                            {ph.hasOxygenRefill ? ' · Oxygen Refill' : ''}
                            {ph.hasInsulinColdChain ? ' · Insulin Cold-Chain' : ''}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {ph.deliveryAvailable
                            ? `Delivery ${formatBdt(ph.deliveryFeeBdt)}`
                            : lang === 'bn'
                              ? 'কাউন্টার পিকআপ'
                              : 'Counter Pickup'}
                        </p>
                        <p className="text-[11px] text-[#006A4E] dark:text-emerald-400">
                          {ph.phone}
                        </p>
                      </div>
                    </div>
                  ))}
              </div>
            )}

            {previewTab === 'shelters' && (
              <div className="space-y-2.5">
                {(directory?.shelters || [])
                  .filter(
                    (s) =>
                      previewDivision === 'All' ||
                      s.division.toLowerCase() === previewDivision.toLowerCase() ||
                      s.district.toLowerCase().includes(previewDivision.toLowerCase()),
                  )
                  .slice(0, 4)
                  .map((sh) => (
                    <div
                      key={sh.id}
                      className="flex items-center justify-between gap-3 py-2 border-b last:border-b-0 border-slate-100 dark:border-slate-800 text-xs"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <Home className="w-4 h-4 text-[#006A4E] shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-white truncate">
                            {lang === 'bn' ? sh.nameBn : sh.name}
                          </p>
                          <p className="text-slate-500 dark:text-slate-400 truncate">
                            {sh.district} · {sh.availableSpots}/{sh.capacity} beds open
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {sh.costPerNightBdt === 0
                            ? lang === 'bn'
                              ? 'বিনামূল্যে (৳০)'
                              : 'Free (৳0)'
                            : `${formatBdt(sh.costPerNightBdt)}/night`}
                        </p>
                        <p className="text-[11px] text-[#006A4E] dark:text-emerald-400">
                          {sh.hasMedicalAid ? 'Medical Aid Ready' : 'Relief Ready'}
                        </p>
                      </div>
                    </div>
                  ))}
              </div>
            )}

            {previewTab === 'blood' && (
              <div className="space-y-2.5">
                {(directory?.bloodRequests || [])
                  .filter(
                    (b) =>
                      previewDivision === 'All' ||
                      b.district.toLowerCase().includes(previewDivision.toLowerCase()),
                  )
                  .slice(0, 4)
                  .map((br) => (
                    <div
                      key={br.id}
                      className="flex items-center justify-between gap-3 py-2 border-b last:border-b-0 border-slate-100 dark:border-slate-800 text-xs"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <Droplets className="w-4 h-4 text-[#F42A41] shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-white truncate">
                            {br.bloodGroup} · {br.unitsNeeded} bag(s) needed · {br.district}
                          </p>
                          <p className="text-slate-500 dark:text-slate-400 truncate">
                            {br.hospitalName} · {br.contactPhone}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-semibold text-[#F42A41]">
                          {br.urgency === 'CRITICAL'
                            ? lang === 'bn'
                              ? 'অতি জরুরি'
                              : 'Critical'
                            : lang === 'bn'
                              ? 'জরুরি'
                              : 'Urgent'}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {lang === 'bn' ? 'রক্তদাতা খুঁজুন' : 'Donor Needed'}
                        </p>
                      </div>
                    </div>
                  ))}
                {(directory?.bloodRequests || []).filter(
                  (b) =>
                    previewDivision === 'All' ||
                    b.district.toLowerCase().includes(previewDivision.toLowerCase()),
                ).length === 0 && (
                  <p className="text-xs text-slate-500 py-2">
                    {lang === 'bn'
                      ? 'এই বিভাগে এই মুহূর্তে কোনো জরুরি রক্তের অনুরোধ নেই।'
                      : 'No urgent blood requests in this division right now.'}
                  </p>
                )}
              </div>
            )}
            {previewTab === 'contacts' && (
              <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                {(directory?.emergencyContacts || [])
                  .filter(
                    (c) =>
                      previewDivision === 'All' ||
                      c.division === 'All' ||
                      c.division.toLowerCase() === previewDivision.toLowerCase(),
                  )
                  .slice(0, 10)
                  .map((contact) => (
                    <div
                      key={contact.id}
                      className="flex items-center justify-between gap-3 py-2 border-b last:border-b-0 border-slate-100 dark:border-slate-800 text-xs"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <Phone className="w-4 h-4 text-[#006A4E] shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-white truncate">
                            {lang === 'bn' ? contact.nameBn : contact.name}
                          </p>
                          <p className="text-slate-500 dark:text-slate-400 truncate">
                            {contact.district} · {contact.is24x7 ? '24/7' : 'Scheduled'}
                            {contact.isTollFree
                              ? lang === 'bn'
                                ? ' · টোল-ফ্রি'
                                : ' · Toll-Free'
                              : ''}
                          </p>
                        </div>
                      </div>
                      <a
                        href={`tel:${contact.hotlineNumber}`}
                        className="shrink-0 font-mono font-bold text-[#006A4E] dark:text-emerald-400 hover:underline tabular-nums"
                      >
                        {contact.hotlineNumber}
                      </a>
                    </div>
                  ))}
              </div>
            )}

            {previewTab === 'disaster' && (
              <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                {(directory?.disasterNotices || [])
                  .filter(
                    (n) =>
                      n.isActive &&
                      (previewDivision === 'All' ||
                        n.division === 'All' ||
                        n.division.toLowerCase() === previewDivision.toLowerCase()),
                  )
                  .slice(0, 6)
                  .map((notice) => (
                    <div
                      key={notice.id}
                      className="py-2.5 border-b last:border-b-0 border-slate-100 dark:border-slate-800 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1 font-bold text-[11px] ${
                            notice.severity === 'EMERGENCY'
                              ? 'text-red-700 dark:text-red-400'
                              : notice.severity === 'WARNING'
                                ? 'text-amber-700 dark:text-amber-300'
                                : 'text-sky-700 dark:text-sky-300'
                          }`}
                        >
                          <Megaphone className="w-3.5 h-3.5" />
                          {notice.severity} · {notice.signalLevel}
                        </span>
                        <a
                          href={`tel:${notice.helplineNumber}`}
                          className="font-mono font-semibold text-[#006A4E] dark:text-emerald-400 hover:underline tabular-nums"
                        >
                          Helpline {notice.helplineNumber}
                        </a>
                      </div>
                      <p className="font-semibold text-slate-900 dark:text-white">
                        {lang === 'bn' ? notice.titleBn : notice.title}
                      </p>
                      <p className="text-slate-600 dark:text-slate-400 line-clamp-2">
                        {lang === 'bn' ? notice.summaryBn : notice.summary}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {notice.affectedDistricts} · {lang === 'bn' ? notice.issuedByBn : notice.issuedBy}
                      </p>
                    </div>
                  ))}
                {(directory?.disasterNotices || []).filter(
                  (n) =>
                    n.isActive &&
                    (previewDivision === 'All' ||
                      n.division === 'All' ||
                      n.division.toLowerCase() === previewDivision.toLowerCase()),
                ).length === 0 && (
                  <p className="text-xs text-slate-500 py-2">
                    {lang === 'bn'
                      ? 'এই বিভাগে বর্তমানে কোনো সক্রিয় দুর্যোগ সতর্কতা নেই।'
                      : 'No active disaster notices in this division right now.'}
                  </p>
                )}
              </div>
            )}
              </>
            )}

            <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 pt-1">
              <MapPin className="w-3.5 h-3.5 text-red-600 shrink-0" />
              {lang === 'bn'
                ? 'লাইভ অ্যাম্বুলেন্স ম্যাপ, ভাড়া ক্যালকুলেটর, জরুরি এসওএস ও এআই প্রাথমিক চিকিৎসার জন্য সাইন ইন করুন।'
                : 'Switch to Live Google Map above or sign in to calculate exact routes, book appointments, and dispatch SOS.'}
            </p>
          </div>

          {needsSuperAdminSetup && screen !== 'bootstrap' && (
            <div className="p-5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 space-y-3">
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h2 className="font-display text-sm font-semibold text-amber-950 dark:text-amber-200">
                    {t.bootstrapTitle}
                  </h2>
                  <p className="text-xs text-amber-900/90 dark:text-amber-300/90 leading-relaxed">
                    {t.bootstrapDesc}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  resetAlerts();
                  setScreen('bootstrap');
                }}
                className="px-4 py-2 text-xs font-semibold bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded-lg hover:opacity-90 whitespace-nowrap"
              >
                {t.claimSuperAdmin}
              </button>
            </div>
          )}
        </section>

        {/* Right Interactive Auth Card */}
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 shadow-xs">
          {/* Mode Tabs for Login / Register */}
          {(screen === 'login' || screen === 'register') && (
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4 mb-6">
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    resetAlerts();
                    setScreen('login');
                  }}
                  className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    screen === 'login'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {t.signIn}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetAlerts();
                    setScreen('register');
                  }}
                  className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    screen === 'register'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {t.signUp}
                </button>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400 hidden sm:inline">
                {lang === 'bn' ? 'যাচাইকৃত স্বাস্থ্যসেবা অ্যাকাউন্ট' : 'Verified Healthcare Access'}
              </span>
            </div>
          )}

          {screen !== 'login' && screen !== 'register' && (
            <button
              type="button"
              onClick={() => {
                resetAlerts();
                setScreen('login');
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white mb-5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {t.backToLogin}
            </button>
          )}

          {errorMsg && (
            <div className="mb-5 p-3.5 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-800 dark:text-red-300 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="mb-5 p-3.5 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-800 dark:text-emerald-300 flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* LOGIN FORM */}
          {screen === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {t.loginIdentifier}
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="patient@lifelinebd.org / patient / +88017..."
                    className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-slate-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {t.password}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-10 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-slate-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label="Toggle password visibility"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs pt-1">
                <button
                  type="button"
                  onClick={() => {
                    resetAlerts();
                    setScreen('forgot');
                  }}
                  className="text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white underline"
                >
                  {t.forgotPassword}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetAlerts();
                    setScreen('recovery');
                  }}
                  className="text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white underline"
                >
                  {t.recoverAccount}
                </button>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-sm font-semibold rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-50 transition-opacity"
              >
                {submitting ? 'Signing in...' : t.signIn}
              </button>

              <div className="relative py-1">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200 dark:border-slate-800" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-white dark:bg-slate-900 px-3 text-slate-500">or</span>
                </div>
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={handleGoogle}
                className="w-full py-2.5 px-4 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                {t.continueGoogle}
              </button>

              {/* Persistent Quick-Access Credentials (Always Stored on Server DB) */}
              <div className="mt-4 p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/60 dark:bg-emerald-950/25 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-emerald-950 dark:text-emerald-200">
                    {lang === 'bn'
                      ? 'সবসময় সচল লগইন অ্যাকাউন্ট (OTP ছাড়াই)'
                      : 'Always-Ready Login Credentials (No OTP Needed)'}
                  </p>
                  <span className="text-[10px] font-mono text-[#006A4E] dark:text-emerald-400">
                    24/7 Cloud DB
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[
                    {
                      label: lang === 'bn' ? 'নাগরিক / রোগী' : 'Citizen / Patient',
                      user: 'patient',
                      email: 'patient@lifelinebd.org',
                      pass: 'LifeLine@2026',
                    },
                    {
                      label: lang === 'bn' ? 'ডাক্তার' : 'Doctor',
                      user: 'doctor',
                      email: 'doctor@lifelinebd.org',
                      pass: 'LifeLine@2026',
                    },
                    {
                      label: lang === 'bn' ? 'অ্যাম্বুলেন্স চালক' : 'Ambulance Driver',
                      user: 'driver',
                      email: 'driver@lifelinebd.org',
                      pass: 'LifeLine@2026',
                    },
                    {
                      label: lang === 'bn' ? 'সিস্টেম অ্যাডমিন' : 'Platform Admin',
                      user: 'admin',
                      email: 'admin@lifelinebd.org',
                      pass: 'AdminLife@2026',
                    },
                  ].map((acct) => (
                    <button
                      key={acct.user}
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        setEmail(acct.email);
                        setPassword(acct.pass);
                        void performPasswordLogin(acct.email, acct.pass);
                      }}
                      className="text-left p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-800/80 hover:border-[#006A4E] dark:hover:border-emerald-400 transition-colors group"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-semibold text-slate-900 dark:text-white">
                          {acct.label}
                        </span>
                        <span className="text-[10px] font-semibold text-[#006A4E] dark:text-emerald-400 group-hover:underline">
                          {lang === 'bn' ? 'প্রবেশ →' : 'Sign In →'}
                        </span>
                      </div>
                      <p className="text-[10px] font-mono text-slate-600 dark:text-slate-400 mt-0.5 truncate">
                        User: {acct.user} · Pass: {acct.pass}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            </form>
          )}

          {/* REGISTRATION + ROLE SELECTION FORM */}
          {screen === 'register' && (
            <form onSubmit={handleRegister} className="space-y-5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  {t.selectRole}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-56 overflow-y-auto pr-1">
                  {rolesCatalog.map((role) => {
                    const selected = selectedRoleSlug === role.slug;
                    return (
                      <button
                        key={role.slug}
                        type="button"
                        onClick={() => setSelectedRoleSlug(role.slug)}
                        className={`text-left p-3 rounded-lg border transition-colors ${
                          selected
                            ? 'border-slate-900 dark:border-white bg-slate-50 dark:bg-slate-800'
                            : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 dark:text-white">
                            {lang === 'bn' ? role.nameBn : role.name}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                          {role.requiresAdminApproval
                            ? 'Verification review · '
                            : 'Quick activation · '}
                          {role.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t.fullName}
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Ayesha Rahman"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t.phone}
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+8801711000000"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t.email}
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t.password}
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Min 8 chars, 1 uppercase, 1 number"
                      className="w-full pl-3 pr-9 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      aria-label="Toggle password visibility"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    District
                  </label>
                  <input
                    type="text"
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Blood Group (Optional)
                  </label>
                  <select
                    value={bloodGroup}
                    onChange={(e) => setBloodGroup(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="">Select blood group</option>
                    {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                      <option key={bg} value={bg}>
                        {bg}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {selectedRole?.requiresAdminApproval && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      License / Reg. ID (BMDC / BRTA / DGDA)
                    </label>
                    <input
                      type="text"
                      value={licenseNo}
                      onChange={(e) => setLicenseNo(e.target.value)}
                      placeholder="e.g. BMDC-A-48210"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Hospital / Organization / Fleet
                    </label>
                    <input
                      type="text"
                      value={orgName}
                      onChange={(e) => setOrgName(e.target.value)}
                      placeholder="e.g. Dhaka Medical Care"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                </div>
              )}

              <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={instantVerify}
                  onChange={(e) => setInstantVerify(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300"
                />
                <span>
                  {lang === 'bn'
                    ? 'ফোন এসএমএস ছাড়া ইন-অ্যাপ র‍্যান্ডম ওটিপি দিয়ে সাথে সাথে যাচাই করুন'
                    : 'Activate immediately in-app (no mobile SMS OTP required)'}
                </span>
              </label>

              <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={termsAccepted}
                  onChange={(e) => setTermsAccepted(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300"
                />
                <span>{t.termsLabel}</span>
              </label>

              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 px-4 text-sm font-semibold rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-50 inline-flex items-center justify-center gap-2"
                >
                  <UserPlus className="w-4 h-4" />
                  {submitting ? 'Creating account...' : t.signUp}
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleGoogle}
                  className="py-2.5 px-4 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  {t.continueGoogle}
                </button>
              </div>
            </form>
          )}

          {/* BOOTSTRAP SUPER ADMIN */}
          {screen === 'bootstrap' && (
            <form onSubmit={handleBootstrap} className="space-y-4">
              <div className="space-y-1 pb-2">
                <h2 className="font-display text-lg font-semibold">{t.bootstrapTitle}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">{t.bootstrapDesc}</p>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{t.fullName}</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">{t.email}</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">{t.phone}</label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+8801700000000"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  Password (min 10 chars, uppercase + number)
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-sm font-semibold rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90"
              >
                {submitting ? 'Initializing...' : t.claimSuperAdmin}
              </button>
            </form>
          )}

          {/* FORGOT PASSWORD */}
          {screen === 'forgot' && (
            <form onSubmit={handleForgot} className="space-y-4">
              <div className="space-y-1">
                <h2 className="font-display text-lg font-semibold">Forgot Password</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Request a single-use password reset token.
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{t.email}</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-sm font-semibold rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900"
              >
                {submitting ? 'Sending...' : 'Send Reset Token'}
              </button>
            </form>
          )}

          {/* RESET PASSWORD */}
          {screen === 'reset' && (
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div className="space-y-1">
                <h2 className="font-display text-lg font-semibold">Reset Password</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Enter the reset code and your new strong password.
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Reset Code</label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">New Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 8 chars, 1 uppercase, 1 number"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-sm font-semibold rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900"
              >
                Update Password
              </button>
            </form>
          )}

          {/* ACCOUNT RECOVERY */}
          {screen === 'recovery' && (
            <form onSubmit={handleRecovery} className="space-y-4">
              <div className="space-y-1">
                <h2 className="font-display text-lg font-semibold">{t.recoverAccount}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Lost access to your registered phone or email? Submit an identity recovery ticket for review.
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{t.email}</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{t.phone}</label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">NID / Reference & Notes</label>
                <textarea
                  rows={3}
                  value={recoveryDetails}
                  onChange={(e) => setRecoveryDetails(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-sm font-semibold rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900"
              >
                Submit Recovery Request
              </button>
            </form>
          )}
        </section>
      </main>
    </div>
  );
}
