import React, { useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Building2,
  Check,
  CloudLightning,
  Copy,
  Flame,
  HeartPulse,
  Info,
  MapPin,
  Megaphone,
  Mountain,
  Phone,
  Plus,
  Radio,
  Search,
  Shield,
  ThermometerSun,
  Waves,
  Wind,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { BANGLADESH_DIVISIONS } from '../shared/bangladesh';
import type {
  DirectoryPayload,
  DisasterNoticeItem,
  EmergencyContactItem,
} from '../types/bangladesh';

const CONTACT_CATEGORIES = [
  { id: 'ALL', en: 'All Contacts', bn: 'সব নম্বর' },
  { id: 'NATIONAL_HOTLINE', en: 'National & 999', bn: 'জাতীয় হটলাইন' },
  { id: 'HEALTH_AMBULANCE', en: 'Health & Ambulance', bn: 'স্বাস্থ্য ও অ্যাম্বুলেন্স' },
  { id: 'FIRE_RESCUE', en: 'Fire & Rescue', bn: 'ফায়ার ও উদ্ধার' },
  { id: 'DISASTER_RELIEF', en: 'Disaster & Weather', bn: 'দুর্যোগ ও আবহাওয়া' },
  { id: 'POLICE_SECURITY', en: 'Police & Security', bn: 'পুলিশ ও নিরাপত্তা' },
  { id: 'COAST_HIGHWAY_RAIL', en: 'Coast, Highway & Rail', bn: 'উপকূল, মহাসড়ক ও রেল' },
  { id: 'WOMEN_CHILD_HELPLINE', en: 'Women & Child', bn: 'নারী ও শিশু' },
  { id: 'UTILITY_GAS_POWER', en: 'Gas, Power & Water', bn: 'গ্যাস, বিদ্যুৎ ও পানি' },
] as const;

const HAZARD_TYPES = [
  { id: 'ALL', en: 'All Hazards', bn: 'সব ধরনের দুর্যোগ' },
  { id: 'FLOOD', en: 'Flood', bn: 'বন্যা' },
  { id: 'CYCLONE', en: 'Cyclone & Tidal', bn: 'ঘূর্ণিঝড় ও জলোচ্ছ্বাস' },
  { id: 'HEATWAVE', en: 'Heatwave', bn: 'তাপদাহ' },
  { id: 'LIGHTNING', en: 'Storm & Lightning', bn: 'ঝড় ও বজ্রপাত' },
  { id: 'LANDSLIDE', en: 'Landslide', bn: 'পাহাড়ধস' },
  { id: 'FIRE_INDUSTRIAL', en: 'Fire & Hazmat', bn: 'অগ্নিকাণ্ড' },
  { id: 'HEALTH_OUTBREAK', en: 'Health Outbreak', bn: 'স্বাস্থ্য সতর্কতা' },
] as const;

function getHazardIcon(hazardType: string) {
  switch (hazardType) {
    case 'FLOOD':
      return Waves;
    case 'CYCLONE':
      return Wind;
    case 'HEATWAVE':
      return ThermometerSun;
    case 'LIGHTNING':
      return CloudLightning;
    case 'LANDSLIDE':
      return Mountain;
    case 'FIRE_INDUSTRIAL':
      return Flame;
    case 'HEALTH_OUTBREAK':
      return HeartPulse;
    default:
      return AlertTriangle;
  }
}

function getSeverityStyle(severity: string, isActive: boolean) {
  if (!isActive) {
    return {
      container: 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 opacity-80',
      labelClass: 'text-slate-600 dark:text-slate-400',
      Icon: Info,
    };
  }
  switch (severity) {
    case 'EMERGENCY':
      return {
        container: 'border-red-200 dark:border-red-900/70 bg-red-50/45 dark:bg-red-950/20',
        labelClass: 'text-red-700 dark:text-red-400',
        Icon: AlertOctagon,
      };
    case 'WARNING':
      return {
        container: 'border-amber-200 dark:border-amber-900/70 bg-amber-50/45 dark:bg-amber-950/20',
        labelClass: 'text-amber-800 dark:text-amber-300',
        Icon: AlertTriangle,
      };
    case 'WATCH':
      return {
        container: 'border-sky-200 dark:border-sky-900/70 bg-sky-50/40 dark:bg-sky-950/20',
        labelClass: 'text-sky-800 dark:text-sky-300',
        Icon: Radio,
      };
    default:
      return {
        container: 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900',
        labelClass: 'text-[#006A4E] dark:text-emerald-400',
        Icon: Info,
      };
  }
}

export function EmergencyContactsAndDisasterView({
  directory,
  onRefresh,
  onOpenShelters,
  onOpenMap,
}: {
  directory: DirectoryPayload;
  onRefresh: () => void;
  onOpenShelters: () => void;
  onOpenMap: () => void;
}) {
  const { user, lang } = useAuth();
  const [sectionMode, setSectionMode] = useState<'all' | 'notices' | 'contacts'>('all');
  const [division, setDivision] = useState<string>('All');
  const [hazardFilter, setHazardFilter] = useState<string>('ALL');
  const [severityFilter, setSeverityFilter] = useState<string>('ALL');
  const [showResolved, setShowResolved] = useState<boolean>(false);
  const [contactCategory, setContactCategory] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [expandedNoticeId, setExpandedNoticeId] = useState<number | null>(null);

  // Publish Disaster Notice Form State (for Operators / Admins with emergency.assign)
  const canManageNotices = Boolean(user?.permissions.includes('emergency.assign'));
  const [showPublishForm, setShowPublishForm] = useState(false);
  const [publishBusy, setPublishBusy] = useState(false);
  const [publishMsg, setPublishMsg] = useState<string | null>(null);
  const [publishErr, setPublishErr] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newTitleBn, setNewTitleBn] = useState('');
  const [newHazard, setNewHazard] = useState('FLOOD');
  const [newSeverity, setNewSeverity] = useState('WARNING');
  const [newSignal, setNewSignal] = useState('');
  const [newDivision, setNewDivision] = useState('Dhaka');
  const [newDistricts, setNewDistricts] = useState('');
  const [newAgency, setNewAgency] = useState('DDM & LifeLine BD Control');
  const [newSummary, setNewSummary] = useState('');
  const [newInstructions, setNewInstructions] = useState('');
  const [newHelpline, setNewHelpline] = useState('1090');

  const notices: DisasterNoticeItem[] = directory.disasterNotices || [];
  const contacts: EmergencyContactItem[] = directory.emergencyContacts || [];
  const q = search.trim().toLowerCase();

  const handleCopy = (code: string, numberText: string) => {
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(numberText);
    }
    setCopiedCode(code);
    window.setTimeout(() => {
      setCopiedCode((prev) => (prev === code ? null : prev));
    }, 2000);
  };

  const handlePublishNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    setPublishBusy(true);
    setPublishErr(null);
    setPublishMsg(null);
    try {
      const res = await apiRequest<DisasterNoticeItem>('/disaster-notices', {
        method: 'POST',
        body: JSON.stringify({
          title: newTitle,
          titleBn: newTitleBn || undefined,
          hazardType: newHazard,
          severity: newSeverity,
          signalLevel: newSignal,
          division: newDivision,
          affectedDistricts: newDistricts,
          issuedBy: newAgency,
          summary: newSummary,
          safetyInstructions: newInstructions,
          helplineNumber: newHelpline || '1090',
        }),
      });
      if (!res.success) {
        setPublishErr(res.error?.message || 'Failed to publish notice.');
        return;
      }
      setPublishMsg(
        lang === 'bn'
          ? 'নতুন দুর্যোগ সতর্কবার্তা প্রকাশিত হয়েছে।'
          : 'Live disaster notice published across Bangladesh network.',
      );
      setNewTitle('');
      setNewTitleBn('');
      setNewSignal('');
      setNewDistricts('');
      setNewSummary('');
      setNewInstructions('');
      setShowPublishForm(false);
      onRefresh();
    } finally {
      setPublishBusy(false);
    }
  };

  const handleToggleNoticeStatus = async (id: number) => {
    const res = await apiRequest(`/disaster-notices/${id}/toggle`, { method: 'PATCH' });
    if (res.success) {
      onRefresh();
    }
  };

  const filteredNotices = notices.filter((n) => {
    if (!showResolved && !n.isActive) return false;
    if (division !== 'All' && n.division !== division && n.division !== 'All') return false;
    if (hazardFilter !== 'ALL' && n.hazardType !== hazardFilter) return false;
    if (severityFilter !== 'ALL' && n.severity !== severityFilter) return false;
    if (
      q &&
      !n.title.toLowerCase().includes(q) &&
      !n.titleBn.toLowerCase().includes(q) &&
      !n.affectedDistricts.toLowerCase().includes(q) &&
      !n.summary.toLowerCase().includes(q) &&
      !n.issuedBy.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  const filteredContacts = contacts.filter((c) => {
    if (contactCategory !== 'ALL' && c.category !== contactCategory) return false;
    if (division !== 'All' && c.division !== 'All' && c.division !== division) return false;
    if (
      q &&
      !c.name.toLowerCase().includes(q) &&
      !c.nameBn.toLowerCase().includes(q) &&
      !c.hotlineNumber.toLowerCase().includes(q) &&
      !c.district.toLowerCase().includes(q) &&
      !c.description.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  const activeCount = notices.filter((n) => n.isActive).length;
  const criticalCount = notices.filter(
    (n) => n.isActive && (n.severity === 'EMERGENCY' || n.severity === 'WARNING'),
  ).length;

  const quickDials = [
    {
      code: 'quick-999',
      number: '999',
      title: lang === 'bn' ? 'জাতীয় জরুরি সেবা' : 'National Emergency',
      subtitle: lang === 'bn' ? 'পুলিশ · ফায়ার · অ্যাম্বুলেন্স' : 'Police · Fire · Ambulance',
      accent: 'text-red-700 dark:text-red-400',
    },
    {
      code: 'quick-1090',
      number: '1090',
      title: lang === 'bn' ? 'আবহাওয়া ও দুর্যোগ' : 'Weather & Disaster',
      subtitle: lang === 'bn' ? 'ঘূর্ণিঝড় ও বন্যা সংকেত' : 'BMD Cyclone & Flood IVR',
      accent: 'text-amber-700 dark:text-amber-300',
    },
    {
      code: 'quick-16263',
      number: '16263',
      title: lang === 'bn' ? 'স্বাস্থ্য বাতায়ন' : 'Shastho Batayon',
      subtitle: lang === 'bn' ? '২৪/৭ ডাক্তার পরামর্শ' : '24/7 DGHS Doctor Line',
      accent: 'text-[#006A4E] dark:text-emerald-400',
    },
    {
      code: 'quick-16163',
      number: '16163',
      title: lang === 'bn' ? 'ফায়ার ও উদ্ধার' : 'Fire & Civil Defence',
      subtitle: lang === 'bn' ? 'অগ্নিনির্বাপণ ও রেসকিউ' : 'Firefighting & Rescue',
      accent: 'text-orange-700 dark:text-orange-400',
    },
    {
      code: 'quick-109',
      number: '109',
      title: lang === 'bn' ? 'নারী ও শিশু সুরক্ষা' : 'Women & Child',
      subtitle: lang === 'bn' ? 'টোল-ফ্রি সহিংসতা রোধ' : 'Toll-Free Crisis Line',
      accent: 'text-sky-700 dark:text-sky-400',
    },
    {
      code: 'quick-333',
      number: '333',
      title: lang === 'bn' ? 'তথ্য ও ত্রাণ সহায়তা' : 'Relief & District Desk',
      subtitle: lang === 'bn' ? 'জরুরি খাদ্য ও আশ্রয়' : 'DC Relief & Shelter Info',
      accent: 'text-slate-900 dark:text-white',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Mode Switcher */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-[#006A4E] dark:text-emerald-400">
            <Megaphone className="w-3.5 h-3.5" />
            <span>
              {lang === 'bn'
                ? 'জাতীয় দুর্যোগ সতর্কবার্তা ও জরুরি হটলাইন কেন্দ্র'
                : 'Bangladesh National Emergency & Disaster Intelligence'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {activeCount} {lang === 'bn' ? 'সক্রিয় নোটিশ' : 'active notices'} ({criticalCount}{' '}
              {lang === 'bn' ? 'জরুরি/সতর্কতা' : 'high-priority'})
            </span>
          </div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            {lang === 'bn'
              ? 'বাংলাদেশ জরুরি যোগাযোগ ও দুর্যোগ নোটিশ'
              : 'All-Bangladesh Emergency Contacts & Disaster Notices'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            {lang === 'bn'
              ? 'সারা বাংলাদেশের ৯৯৯, ফায়ার সার্ভিস, কোস্ট গার্ড, স্বাস্থ্য বাতায়ন ও তিতাস গ্যাস নম্বর এবং লাইভ ঘূর্ণিঝড়, বন্যা ও তাপদাহের সতর্কবার্তা দেখুন।'
              : 'Instant one-tap national hotlines (999, 1090, 16263, 16163, Coast Guard) paired with live BMD/FFWC/DGHS disaster advisories across all 8 divisions.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setSectionMode('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                sectionMode === 'all'
                  ? 'bg-[#006A4E] text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {lang === 'bn' ? 'সবগুলো একসাথে' : 'Combined View'}
            </button>
            <button
              type="button"
              onClick={() => setSectionMode('notices')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                sectionMode === 'notices'
                  ? 'bg-[#006A4E] text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {lang === 'bn' ? 'দুর্যোগ নোটিশ' : 'Disaster Notices'} ({filteredNotices.length})
            </button>
            <button
              type="button"
              onClick={() => setSectionMode('contacts')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                sectionMode === 'contacts'
                  ? 'bg-[#006A4E] text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {lang === 'bn' ? 'জরুরি নম্বর' : 'Emergency Contacts'} ({filteredContacts.length})
            </button>
          </div>

          {canManageNotices && (
            <button
              type="button"
              onClick={() => setShowPublishForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#F42A41] text-white hover:opacity-90 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {lang === 'bn' ? 'নতুন দুর্যোগ নোটিশ' : 'Publish Notice'}
            </button>
          )}
        </div>
      </div>

      {/* Quick-Dial Priority Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-5 py-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          {quickDials.map((qItem) => (
            <div
              key={qItem.code}
              className="flex flex-col justify-between gap-2 pb-1 sm:border-r last:border-r-0 sm:pr-4 border-slate-100 dark:border-slate-800"
            >
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className={`font-mono text-2xl font-bold tabular-nums ${qItem.accent}`}>
                    {qItem.number}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(qItem.code, qItem.number)}
                    className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 inline-flex items-center gap-1"
                    title="Copy number"
                  >
                    {copiedCode === qItem.code ? (
                      <>
                        <Check className="w-3 h-3 text-[#006A4E]" />
                        {lang === 'bn' ? 'কপি' : 'Copied'}
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        {lang === 'bn' ? 'কপি' : 'Copy'}
                      </>
                    )}
                  </button>
                </div>
                <p className="text-xs font-semibold text-slate-900 dark:text-white mt-0.5">
                  {qItem.title}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  {qItem.subtitle}
                </p>
              </div>
              <a
                href={`tel:${qItem.number}`}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <Phone className="w-3 h-3 text-[#006A4E]" />
                {lang === 'bn' ? `কল ${qItem.number}` : `Dial ${qItem.number}`}
              </a>
            </div>
          ))}
        </div>
      </div>

      {/* Feedback & Operator Notice Publisher */}
      {publishMsg && (
        <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-2">
          <span>{publishMsg}</span>
          <button type="button" onClick={() => setPublishMsg(null)} className="underline font-semibold">
            Dismiss
          </button>
        </div>
      )}

      {showPublishForm && canManageNotices && (
        <form
          onSubmit={(e) => void handlePublishNotice(e)}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {lang === 'bn'
                  ? 'সরকারি/অপারেটর দুর্যোগ সতর্কবার্তা প্রকাশ করুন'
                  : 'Broadcast Live Disaster Notice'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Updates all connected citizens, responders, and the public landing directory in real time.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPublishForm(false)}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500"
              aria-label="Close publish form"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {publishErr && (
            <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
              {publishErr}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-2">
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Notice Title (English)
              </label>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g., Cyclonic Storm Signal No. 6 — Chattogram Coast"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Title (বাংলা — Optional)
              </label>
              <input
                type="text"
                value={newTitleBn}
                onChange={(e) => setNewTitleBn(e.target.value)}
                placeholder="বাংলা শিরোনাম"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Hazard Type</label>
              <select
                value={newHazard}
                onChange={(e) => setNewHazard(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                {HAZARD_TYPES.filter((h) => h.id !== 'ALL').map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.en}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Severity</label>
              <select
                value={newSeverity}
                onChange={(e) => setNewSeverity(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                <option value="EMERGENCY">EMERGENCY</option>
                <option value="WARNING">WARNING</option>
                <option value="WATCH">WATCH</option>
                <option value="ADVISORY">ADVISORY</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Signal / Level</label>
              <input
                type="text"
                required
                value={newSignal}
                onChange={(e) => setNewSignal(e.target.value)}
                placeholder="e.g., Danger Signal No. 6"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Division</label>
              <select
                value={newDivision}
                onChange={(e) => setNewDivision(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                {BANGLADESH_DIVISIONS.map((div) => (
                  <option key={div} value={div}>
                    {div === 'All' ? 'Nationwide (All 8 Divisions)' : div}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Affected Districts
              </label>
              <input
                type="text"
                required
                value={newDistricts}
                onChange={(e) => setNewDistricts(e.target.value)}
                placeholder="e.g., Cox's Bazar, Teknaf, Chattogram"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Helpline Number
              </label>
              <input
                type="text"
                required
                value={newHelpline}
                onChange={(e) => setNewHelpline(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Issuing Authority
              </label>
              <input
                type="text"
                required
                value={newAgency}
                onChange={(e) => setNewAgency(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Situation Summary
              </label>
              <textarea
                rows={2}
                required
                value={newSummary}
                onChange={(e) => setNewSummary(e.target.value)}
                placeholder="Describe current conditions, river/wind status, and immediate shelter readiness..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Safety Checklist / Instructions
              </label>
              <textarea
                rows={2}
                required
                value={newInstructions}
                onChange={(e) => setNewInstructions(e.target.value)}
                placeholder="1. Evacuate low areas... 2. Carry essential medicines..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowPublishForm(false)}
              className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={publishBusy}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#006A4E] text-white hover:opacity-90 disabled:opacity-50"
            >
              {publishBusy ? 'Publishing...' : 'Publish Live Notice'}
            </button>
          </div>
        </form>
      )}

      {/* Shared Search & Division Filter */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              lang === 'bn'
                ? 'খুঁজুন: ৯৯৯, ফায়ার সার্ভিস, কোস্ট গার্ড, তিতাস, বন্যা, ঘূর্ণিঝড়, সিলেট...'
                : 'Search 999, Fire Service, Coast Guard, Titas Gas, Flood, Cyclone, Sylhet...'
            }
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          />
        </div>

        <select
          value={division}
          onChange={(e) => setDivision(e.target.value)}
          className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
        >
          {BANGLADESH_DIVISIONS.map((div) => (
            <option key={div} value={div}>
              {div === 'All'
                ? lang === 'bn'
                  ? 'সব বিভাগ (৮টি বিভাগ)'
                  : 'All 8 Divisions'
                : div}
            </option>
          ))}
        </select>
      </div>

      {/* SECTION 1: LIVE BANGLADESH DISASTER NOTICES */}
      {(sectionMode === 'all' || sectionMode === 'notices') && (
        <section className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {lang === 'bn'
                  ? 'লাইভ বাংলাদেশ দুর্যোগ ও আবহাওয়া নোটিশ'
                  : 'Live Bangladesh Disaster & Hazard Bulletins'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'bn'
                  ? 'আবহাওয়া অধিদপ্তর (BMD), বন্যা পূর্বাভাস কেন্দ্র (FFWC), ফায়ার সার্ভিস ও স্বাস্থ্য অধিদপ্তরের সমন্বিত সতর্কবার্তা'
                  : 'Coordinated advisories from BMD, FFWC / BWDB, FSCD, DDM, and DGHS with shelter & ambulance links'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={hazardFilter}
                onChange={(e) => setHazardFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                {HAZARD_TYPES.map((h) => (
                  <option key={h.id} value={h.id}>
                    {lang === 'bn' ? h.bn : h.en}
                  </option>
                ))}
              </select>

              <select
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value="ALL">{lang === 'bn' ? 'সব মাত্রা' : 'All Severities'}</option>
                <option value="EMERGENCY">EMERGENCY</option>
                <option value="WARNING">WARNING</option>
                <option value="WATCH">WATCH</option>
                <option value="ADVISORY">ADVISORY</option>
              </select>

              <button
                type="button"
                onClick={() => setShowResolved((v) => !v)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                  showResolved
                    ? 'border-[#006A4E] text-[#006A4E] dark:text-emerald-400 bg-emerald-50/60 dark:bg-emerald-950/30'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 bg-white dark:bg-slate-900'
                }`}
              >
                {showResolved
                  ? lang === 'bn'
                    ? 'নিরাপদ ঘোষিতসহ দেখাচ্ছে'
                    : 'Including Resolved'
                  : lang === 'bn'
                    ? 'নিরাপদ ঘোষিত দেখুন'
                    : 'Show Resolved'}
              </button>
            </div>
          </div>

          {filteredNotices.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-center text-xs text-slate-500">
              {lang === 'bn'
                ? 'নির্বাচিত ফিল্টারে কোনো সক্রিয় দুর্যোগ সতর্কবার্তা নেই।'
                : 'No disaster notices match the selected division or hazard filters.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredNotices.map((notice) => {
                const HazardIcon = getHazardIcon(notice.hazardType);
                const sevStyle = getSeverityStyle(notice.severity, notice.isActive);
                const SevIcon = sevStyle.Icon;
                const isExpanded = expandedNoticeId === notice.id;
                const instructions =
                  lang === 'bn' ? notice.safetyInstructionsBn : notice.safetyInstructions;

                return (
                  <article
                    key={notice.id}
                    className={`border rounded-xl p-5 flex flex-col justify-between gap-4 transition-colors ${sevStyle.container}`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2 text-xs font-bold">
                          <SevIcon className={`w-4 h-4 shrink-0 ${sevStyle.labelClass}`} />
                          <span className={sevStyle.labelClass}>
                            {notice.isActive ? notice.severity : `${notice.severity} (RESOLVED)`}
                          </span>
                          <span aria-hidden="true" className="text-slate-400">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {notice.signalLevel}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                          <HazardIcon className="w-3.5 h-3.5" />
                          <span>{notice.division}</span>
                        </div>
                      </div>

                      <div>
                        <h3 className="font-display text-base font-bold text-slate-900 dark:text-white leading-snug">
                          {lang === 'bn' ? notice.titleBn : notice.title}
                        </h3>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                          <strong className="font-semibold text-slate-700 dark:text-slate-300">
                            {lang === 'bn' ? 'আক্রান্ত এলাকা:' : 'Affected Districts:'}
                          </strong>{' '}
                          {notice.affectedDistricts}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {lang === 'bn' ? notice.issuedByBn : notice.issuedBy} ·{' '}
                          <span className="tabular-nums">
                            {new Date(notice.issuedAt).toLocaleString()}
                          </span>
                        </p>
                      </div>

                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                        {lang === 'bn' ? notice.summaryBn : notice.summary}
                      </p>

                      <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => setExpandedNoticeId(isExpanded ? null : notice.id)}
                          className="text-xs font-semibold text-[#006A4E] dark:text-emerald-400 hover:underline"
                        >
                          {isExpanded
                            ? lang === 'bn'
                              ? 'নিরাপত্তা নির্দেশিকা লুকান'
                              : 'Hide Safety Checklist'
                            : lang === 'bn'
                              ? 'করণীয় ও নিরাপত্তা নির্দেশিকা দেখুন'
                              : 'Read Action & Safety Checklist'}
                        </button>
                        {isExpanded && (
                          <pre className="mt-2 whitespace-pre-wrap font-sans text-xs text-slate-700 dark:text-slate-300 leading-relaxed bg-white/80 dark:bg-slate-950/60 p-3 rounded-lg border border-slate-200/80 dark:border-slate-800">
                            {instructions}
                          </pre>
                        )}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={`tel:${notice.helplineNumber}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#006A4E] text-white text-xs font-semibold hover:opacity-90 whitespace-nowrap"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          {lang === 'bn'
                            ? `হেল্পলাইন ${notice.helplineNumber}`
                            : `Helpline ${notice.helplineNumber}`}
                        </a>
                        <button
                          type="button"
                          onClick={onOpenShelters}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                        >
                          <Building2 className="w-3.5 h-3.5 text-[#006A4E]" />
                          {lang === 'bn' ? 'আশ্রয়কেন্দ্র খুঁজুন' : 'Find Shelters'}
                        </button>
                        <button
                          type="button"
                          onClick={onOpenMap}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                        >
                          <MapPin className="w-3.5 h-3.5 text-[#F42A41]" />
                          {lang === 'bn' ? 'লাইভ ম্যাপ' : 'Live Map'}
                        </button>
                      </div>

                      {canManageNotices && (
                        <button
                          type="button"
                          onClick={() => void handleToggleNoticeStatus(notice.id)}
                          className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white underline"
                        >
                          {notice.isActive ? 'Mark Resolved' : 'Re-activate'}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* SECTION 2: ALL-BANGLADESH EMERGENCY CONTACTS DIRECTORY */}
      {(sectionMode === 'all' || sectionMode === 'contacts') && (
        <section className="space-y-4">
          <div className="flex flex-col gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {lang === 'bn'
                  ? 'সারা বাংলাদেশের জরুরি হটলাইন ও নিয়ন্ত্রণ কক্ষ ডিরেক্টরি'
                  : 'Complete Bangladesh Emergency Contacts Directory'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'bn'
                  ? 'পুলিশ, ফায়ার সার্ভিস, হাসপাতাল, ব্লাড ব্যাংক, কোস্ট গার্ড, তিতাস গ্যাস, বিদ্যুৎ ও নারী-শিশু সহায়তা নম্বর'
                  : 'Verified 24/7 hotlines for Police, Fire Service, Hospitals, Blood Banks, Coast Guard, Highway Police, Gas & Power.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {CONTACT_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setContactCategory(cat.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    contactCategory === cat.id
                      ? 'bg-[#006A4E] text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {lang === 'bn' ? cat.bn : cat.en}
                </button>
              ))}
            </div>
          </div>

          {filteredContacts.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-center text-xs text-slate-500">
              {lang === 'bn'
                ? 'কোনো জরুরি যোগাযোগ খুঁজে পাওয়া যায়নি।'
                : 'No emergency contacts matched your search.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredContacts.map((contact) => (
                <div
                  key={contact.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          <Shield className="w-3.5 h-3.5 text-[#006A4E] shrink-0" />
                          <span>{contact.district}</span>
                          <span aria-hidden="true">·</span>
                          <span>{contact.is24x7 ? '24/7' : 'Scheduled'}</span>
                          {contact.isTollFree && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#006A4E] dark:text-emerald-400 font-semibold">
                                {lang === 'bn' ? 'টোল-ফ্রি' : 'Toll-Free'}
                              </span>
                            </>
                          )}
                        </div>
                        <h3 className="font-display font-bold text-sm text-slate-900 dark:text-white mt-1 leading-snug">
                          {lang === 'bn' ? contact.nameBn : contact.name}
                        </h3>
                      </div>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {lang === 'bn' ? contact.descriptionBn : contact.description}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <div>
                        <p className="font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                          {contact.hotlineNumber}
                        </p>
                        {contact.alternatePhone && (
                          <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                            Alt: {contact.alternatePhone}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleCopy(contact.code, contact.hotlineNumber)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          {copiedCode === contact.code ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-[#006A4E]" />
                              {lang === 'bn' ? 'কপি' : 'Copied'}
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              {lang === 'bn' ? 'কপি' : 'Copy'}
                            </>
                          )}
                        </button>
                        <a
                          href={`tel:${contact.hotlineNumber}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#006A4E] text-white text-xs font-semibold hover:opacity-90 whitespace-nowrap"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          {lang === 'bn' ? 'কল করুন' : 'Call'}
                        </a>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
