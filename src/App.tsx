import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Ambulance,
  Bell,
  Building2,
  Database,
  Droplets,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Phone,
  Shield,
  ShieldAlert,
  Sparkles,
  UserCheck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { io as createSocketClient } from 'socket.io-client';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AuthViews } from './components/AuthViews';
import { LifeLineLogo } from './components/LifeLineLogo';
import { BangladeshMapTracker } from './components/BangladeshMapTracker';
import {
  AiEmergencyTriageView,
  BloodAndRecordsView,
  HospitalsAndSheltersView,
  SosDispatchConsole,
} from './components/BangladeshServicesHub';
import { VerificationCenter } from './components/VerificationCenter';
import { RbacConsole } from './components/RbacConsole';
import { ProfileSecurityPanel } from './components/ProfileSecurityPanel';
import { RoleDashboardOverview, ROLE_WORKSPACES } from './components/RoleDashboardOverview';
import { EmergencyContactsAndDisasterView } from './components/EmergencyContactsAndDisasterView';
import { DatabaseExplorerView } from './components/DatabaseExplorerView';
import { apiRequest, getInMemoryToken } from './lib/api';
import type { DirectoryPayload, EmergencyRequestItem } from './types/bangladesh';

type ActiveSection =
  | 'dashboard'
  | 'tracking'
  | 'directory'
  | 'emergency-alerts'
  | 'sos'
  | 'blood-records'
  | 'ai'
  | 'profile'
  | 'security'
  | 'notifications'
  | 'activity'
  | 'users'
  | 'rbac'
  | 'database'
  | 'verify'
  | 'unauthorized';

function MainShell() {
  const {
    user,
    loading,
    lang,
    setLang,
    darkMode,
    toggleDarkMode,
    t,
    activeRoleSlug,
    setActiveRoleSlug,
    logout,
  } = useAuth();

  const [section, setSection] = useState<ActiveSection>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  const [directory, setDirectory] = useState<DirectoryPayload>({
    hospitals: [],
    doctors: [],
    pharmacies: [],
    shelters: [],
    ambulances: [],
  });
  const [emergencies, setEmergencies] = useState<EmergencyRequestItem[]>([]);
  const [mapFocus, setMapFocus] = useState<{
    lat: number;
    lng: number;
    label?: string;
    hospitalId?: number;
    pharmacyId?: number;
    shelterId?: number;
  } | null>(null);

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const loadDirectory = useCallback(async () => {
    const res = await apiRequest<DirectoryPayload>('/bd/directory');
    if (res.success && res.data) {
      setDirectory(res.data);
    }
  }, []);

  const loadEmergencies = useCallback(async () => {
    const token = getInMemoryToken();
    if (!token || user?.status !== 'ACTIVE') return;
    const res = await apiRequest<EmergencyRequestItem[]>('/emergencies');
    if (res.success && res.data) {
      setEmergencies(res.data);
    }
  }, [user?.status]);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  useEffect(() => {
    void loadEmergencies();
  }, [loadEmergencies]);

  // Real-Time Socket.IO updates for Live Ambulance Locations & SOS State Machine
  useEffect(() => {
    const token = getInMemoryToken();
    if (!token || user?.status !== 'ACTIVE') return;
    const socket = createSocketClient({ auth: { token } });

    socket.on('ambulance:location_updated', () => {
      void loadDirectory();
    });
    socket.on('emergency:created', () => {
      void loadEmergencies();
    });
    socket.on('emergency:status_changed', () => {
      void loadEmergencies();
      void loadDirectory();
    });
    socket.on('disaster:notice_updated', () => {
      void loadDirectory();
    });

    return () => {
      socket.disconnect();
    };
  }, [user?.status, loadDirectory, loadEmergencies]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 text-sm">
        Loading LifeLine Bangladesh...
      </div>
    );
  }

  if (!user) {
    return <AuthViews />;
  }

  if (user.status === 'SUSPENDED') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-3 text-red-600 dark:text-red-400">
            <ShieldAlert className="w-6 h-6" />
            <h1 className="font-display text-lg font-bold">{t.suspendedTitle}</h1>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {user.suspendedReason || 'Your account access has been suspended by an administrator.'}
          </p>
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full py-2 px-4 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900"
          >
            {t.signOut}
          </button>
        </div>
      </div>
    );
  }

  if (user.status === 'PENDING_VERIFICATION') {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
        <VerificationCenter onComplete={() => setSection('dashboard')} />
      </div>
    );
  }

  const canManageUsers = user.permissions.includes('users.read');
  const canManageRbac =
    user.permissions.includes('roles.manage') || user.permissions.includes('permissions.manage');
  const canViewDatabase = user.permissions.includes('system.settings');

  const navigateWithGuard = (target: string) => {
    setSidebarOpen(false);
    if (target === 'users' && !canManageUsers) {
      setSection('unauthorized');
      return;
    }
    if (target === 'rbac' && !canManageRbac) {
      setSection('unauthorized');
      return;
    }
    if (target === 'database' && !canViewDatabase) {
      setSection('unauthorized');
      return;
    }
    setSection(target as ActiveSection);
  };

  const navItems: Array<{
    id: ActiveSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
  }> = [
    { id: 'dashboard', label: t.dashboard, icon: LayoutDashboard, visible: true },
    { id: 'tracking', label: t.liveTracking, icon: Ambulance, visible: true },
    { id: 'directory', label: t.hospitalsShelters, icon: Building2, visible: true },
    { id: 'emergency-alerts', label: t.emergencyNotices, icon: Megaphone, visible: true },
    { id: 'sos', label: t.sosDispatch, icon: Activity, visible: true },
    { id: 'blood-records', label: t.bloodRecords, icon: Droplets, visible: true },
    { id: 'ai', label: t.aiAssistant, icon: Sparkles, visible: true },
    { id: 'users', label: t.userVerification, icon: Users, visible: canManageUsers },
    { id: 'rbac', label: t.rolePermissions, icon: Shield, visible: canManageRbac },
    { id: 'database', label: t.databaseViewer, icon: Database, visible: canViewDatabase },
    { id: 'notifications', label: t.notifications, icon: Bell, visible: true },
    { id: 'activity', label: t.activityHistory, icon: Activity, visible: true },
    { id: 'profile', label: t.profileSettings, icon: UserCog, visible: true },
    { id: 'security', label: t.securitySessions, icon: UserCheck, visible: true },
  ];

  const currentWorkspace =
    (activeRoleSlug && ROLE_WORKSPACES[activeRoleSlug]) || ROLE_WORKSPACES.PATIENT;

  return (
    <div className="min-h-screen bg-[#FAFBF9] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex border-t-[3px] border-t-[#006A4E]">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="px-4 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <LifeLineLogo size="sm" lang={lang} />
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1 text-slate-500 shrink-0"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Multi-Role Switcher */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 space-y-1.5">
          <label className="block text-[11px] font-medium text-slate-500">{t.activeRole}</label>
          <select
            value={activeRoleSlug || ''}
            onChange={(e) => {
              setActiveRoleSlug(e.target.value);
              setSection('dashboard');
            }}
            className="w-full px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          >
            {user.roles.map((r) => (
              <option key={r.roleId} value={r.slug}>
                {lang === 'bn' ? r.nameBn : r.name}
                {r.approvalStatus !== 'APPROVED' ? ` (${r.approvalStatus})` : ''}
              </option>
            ))}
          </select>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems
            .filter((item) => item.visible)
            .map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateWithGuard(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#006A4E] text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="text-xs">
            <p className="font-semibold truncate">{user.fullName}</p>
            <p className="text-slate-500 font-mono truncate text-[11px]">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t.signOut}</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {mapsQuotaExceeded && (
          <div className="bg-amber-50 dark:bg-amber-950/60 border-b border-amber-300 dark:border-amber-800 px-6 py-2.5 flex items-center justify-between gap-3 text-xs text-amber-950 dark:text-amber-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
              <span>
                Google Maps demo key quota reached — Taka fare estimator, hospitals, shelters, and SOS dispatch remain fully operational. Add your own Google Cloud Maps key to lift demo limits.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMapsQuotaExceeded(false)}
              className="text-xs font-semibold underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 rounded-lg border border-slate-200 dark:border-slate-700"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <p className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-400 truncate">
              {currentWorkspace.title} <span aria-hidden="true">/</span>{' '}
              <span className="text-slate-900 dark:text-white font-semibold capitalize">
                {section.replace('-', ' & ')}
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <a
              href="tel:999"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 dark:text-red-400 border border-red-200 dark:border-red-900/60 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap"
            >
              <Phone className="w-3.5 h-3.5" />
              999
            </a>

            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'bn' : 'en')}
              className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {lang === 'en' ? 'বাংলা' : 'EN'}
            </button>

            <button
              type="button"
              onClick={toggleDarkMode}
              className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {darkMode ? 'Light' : 'Dark'}
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-[1320px] w-full mx-auto">
          {section === 'dashboard' && (
            <RoleDashboardOverview onNavigate={navigateWithGuard} directory={directory} />
          )}
          {section === 'tracking' && (
            <BangladeshMapTracker
              directory={directory}
              onDirectoryRefresh={() => void loadDirectory()}
              initialFocus={mapFocus}
              onDispatchCreated={() => {
                void loadEmergencies();
                void loadDirectory();
              }}
            />
          )}
          {section === 'directory' && (
            <HospitalsAndSheltersView
              directory={directory}
              onLocateOnMap={(focus) => {
                setMapFocus(focus);
                setSection('tracking');
              }}
            />
          )}
          {section === 'emergency-alerts' && (
            <EmergencyContactsAndDisasterView
              directory={directory}
              onRefresh={() => void loadDirectory()}
              onOpenShelters={() => setSection('directory')}
              onOpenMap={() => setSection('tracking')}
            />
          )}
          {section === 'sos' && (
            <SosDispatchConsole
              directory={directory}
              emergencies={emergencies}
              onRefresh={() => {
                void loadEmergencies();
                void loadDirectory();
              }}
            />
          )}
          {section === 'blood-records' && <BloodAndRecordsView />}
          {section === 'ai' && (
            <AiEmergencyTriageView onBookAmbulance={() => setSection('tracking')} />
          )}
          {section === 'users' && <RbacConsole mode="users" />}
          {section === 'rbac' && <RbacConsole mode="rbac" />}
          {section === 'database' && <DatabaseExplorerView />}
          {(section === 'profile' ||
            section === 'security' ||
            section === 'notifications' ||
            section === 'activity') && <ProfileSecurityPanel tab={section} />}
          {section === 'verify' && (
            <VerificationCenter onComplete={() => setSection('dashboard')} />
          )}
          {section === 'unauthorized' && (
            <div className="max-w-lg mx-auto bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900 rounded-xl p-6 space-y-3 text-center">
              <ShieldAlert className="w-8 h-8 text-red-600 mx-auto" />
              <h2 className="font-display text-lg font-bold">{t.unauthorizedTitle}</h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">{t.unauthorizedDesc}</p>
              <button
                type="button"
                onClick={() => setSection('dashboard')}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900"
              >
                Return to Dashboard
              </button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <MainShell />
    </AuthProvider>
  );
}
