import React, { useEffect, useState } from 'react';
import { Bell, CheckCircle2, Key, Laptop, Shield, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import type { AuditLogItem, AuthUser, NotificationItem, SessionItem } from '../types/auth';

export function ProfileSecurityPanel({
  tab,
}: {
  tab: 'profile' | 'security' | 'notifications' | 'activity';
}) {
  const { user, refreshSession, setLang } = useAuth();

  // Profile fields
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [bloodGroup, setBloodGroup] = useState(user?.profile?.bloodGroup || '');
  const [district, setDistrict] = useState(user?.profile?.district || '');
  const [division, setDivision] = useState(user?.profile?.division || '');
  const [address, setAddress] = useState(user?.profile?.address || '');
  const [nidNumber, setNidNumber] = useState(user?.profile?.nidNumber || '');
  const [licenseNo, setLicenseNo] = useState(user?.profile?.professionalLicenseNo || '');
  const [orgName, setOrgName] = useState(user?.profile?.organizationName || '');
  const [emergencyNotes, setEmergencyNotes] = useState(user?.profile?.emergencyNotes || '');
  const [preferredLang, setPreferredLang] = useState<'en' | 'bn'>(user?.preferredLang || 'en');

  // Password change
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  // Security & Activity state
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setFullName(user.fullName);
    setPhone(user.phone || '');
    setBloodGroup(user.profile?.bloodGroup || '');
    setDistrict(user.profile?.district || '');
    setDivision(user.profile?.division || '');
    setAddress(user.profile?.address || '');
    setNidNumber(user.profile?.nidNumber || '');
    setLicenseNo(user.profile?.professionalLicenseNo || '');
    setOrgName(user.profile?.organizationName || '');
    setEmergencyNotes(user.profile?.emergencyNotes || '');
    setPreferredLang(user.preferredLang);
  }, [user?.id]);

  const loadTabData = async () => {
    if (tab === 'security') {
      const res = await apiRequest<SessionItem[]>('/auth/sessions');
      if (res.success && res.data) setSessions(res.data);
    } else if (tab === 'notifications') {
      const res = await apiRequest<NotificationItem[]>('/notifications');
      if (res.success && res.data) setNotifications(res.data);
    } else if (tab === 'activity') {
      const res = await apiRequest<AuditLogItem[]>('/audit');
      if (res.success && res.data) setAuditLogs(res.data);
    }
  };

  useEffect(() => {
    void loadTabData();
  }, [tab]);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    const res = await apiRequest<{ user: AuthUser }>('/auth/me', {
      method: 'PATCH',
      body: JSON.stringify({
        fullName,
        phone,
        preferredLang,
        bloodGroup,
        district,
        division,
        address,
        nidNumber,
        professionalLicenseNo: licenseNo,
        organizationName: orgName,
        emergencyNotes,
      }),
    });
    if (res.success) {
      setLang(preferredLang);
      await refreshSession();
      setStatusMsg('Profile updated.');
    } else {
      setErrorMsg(res.error?.message || 'Profile update failed.');
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    const res = await apiRequest<{ message: string }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    if (res.success) {
      setCurrentPassword('');
      setNewPassword('');
      setStatusMsg(res.data?.message || 'Password updated.');
    } else {
      setErrorMsg(res.error?.message || 'Password update failed.');
    }
  };

  const revokeSession = async (id: number) => {
    const res = await apiRequest(`/auth/sessions/${id}`, { method: 'DELETE' });
    if (res.success) {
      setStatusMsg('Session revoked.');
      await loadTabData();
    }
  };

  const markRead = async (id: number) => {
    await apiRequest(`/notifications/${id}/read`, { method: 'PATCH' });
    await loadTabData();
  };

  return (
    <div className="space-y-6">
      {statusMsg && (
        <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-xs text-red-800 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {tab === 'profile' && (
        <form
          onSubmit={saveProfile}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5"
        >
          <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
            <h2 className="font-display text-lg font-bold">Personal & Medical Profile</h2>
            <p className="text-xs text-slate-500">
              Keep your identity, district, and emergency medical metadata current.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Full Name</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Mobile Number</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Preferred Language</label>
              <select
                value={preferredLang}
                onChange={(e) => setPreferredLang(e.target.value as 'en' | 'bn')}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="en">English</option>
                <option value="bn">বাংলা (Bangla)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Blood Group</label>
              <select
                value={bloodGroup}
                onChange={(e) => setBloodGroup(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="">Not specified</option>
                {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                  <option key={bg} value={bg}>
                    {bg}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Division</label>
              <input
                type="text"
                value={division}
                onChange={(e) => setDivision(e.target.value)}
                placeholder="Dhaka"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">District</label>
              <input
                type="text"
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                placeholder="Dhaka"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">National ID (NID)</label>
              <input
                type="text"
                value={nidNumber}
                onChange={(e) => setNidNumber(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Professional License No.</label>
              <input
                type="text"
                value={licenseNo}
                onChange={(e) => setLicenseNo(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Organization / Facility</label>
              <input
                type="text"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Residential / Dispatch Address</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Allergies / Critical Medical Notes</label>
              <input
                type="text"
                value={emergencyNotes}
                onChange={(e) => setEmergencyNotes(e.target.value)}
                placeholder="e.g. Penicillin allergy, Type-2 Diabetes"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="px-5 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900"
            >
              Save Profile
            </button>
          </div>
        </form>
      )}

      {tab === 'security' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={changePassword}
            className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
          >
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <Key className="w-4 h-4 text-slate-500" />
              Password Management
            </h2>
            <div>
              <label className="block text-xs font-medium mb-1">Current Password</label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                New Password (8+ chars, uppercase + number)
              </label>
              <input
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2 px-4 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900"
            >
              Update Password
            </button>
          </form>

          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <Laptop className="w-4 h-4 text-slate-500" />
              Active Devices & Sessions ({sessions.length})
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {sessions.map((s) => (
                <div key={s.id} className="py-3 flex items-center justify-between gap-4 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-white truncate">
                      {s.isCurrent ? 'Current Session' : 'Authenticated Device'} ·{' '}
                      <span className="font-mono text-slate-500">{s.ipAddress}</span>
                    </p>
                    <p className="text-slate-500 truncate mt-0.5">{s.userAgent}</p>
                    <p className="font-mono text-[11px] text-slate-400 mt-0.5">
                      Last active: {new Date(s.lastActiveAt).toLocaleString()}
                    </p>
                  </div>
                  {!s.isCurrent && (
                    <button
                      type="button"
                      onClick={() => void revokeSession(s.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 rounded-lg shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                      Revoke
                    </button>
                  )}
                </div>
              ))}
              {sessions.length === 0 && (
                <p className="text-xs text-slate-500 py-4">No active sessions recorded.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'notifications' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-base font-bold flex items-center gap-2">
            <Bell className="w-4 h-4 text-slate-500" />
            Notification Center
          </h2>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {notifications.map((n) => (
              <div key={n.id} className="py-3 flex items-start justify-between gap-4 text-xs">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {n.title}{' '}
                    <span className="font-mono font-normal text-slate-400">
                      · {n.category} · {new Date(n.createdAt).toLocaleString()}
                    </span>
                  </p>
                  <p className="text-slate-600 dark:text-slate-400 mt-1">{n.message}</p>
                </div>
                {!n.isRead && (
                  <button
                    type="button"
                    onClick={() => void markRead(n.id)}
                    className="px-2.5 py-1 text-[11px] font-medium border border-slate-200 dark:border-slate-700 rounded shrink-0"
                  >
                    Mark read
                  </button>
                )}
              </div>
            ))}
            {notifications.length === 0 && (
              <p className="text-xs text-slate-500 py-6 text-center">No notifications yet.</p>
            )}
          </div>
        </div>
      )}

      {tab === 'activity' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-base font-bold flex items-center gap-2">
            <Shield className="w-4 h-4 text-slate-500" />
            Security & Activity History
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 pr-4 font-medium">Timestamp</th>
                  <th className="py-2 pr-4 font-medium">Action</th>
                  <th className="py-2 pr-4 font-medium">Resource</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                  <th className="py-2 font-medium">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2 pr-4 font-mono text-slate-500 whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2 pr-4 font-mono font-semibold">{log.action}</td>
                    <td className="py-2 pr-4 font-mono text-slate-600 dark:text-slate-400">
                      {log.resourceType}
                      {log.resourceId ? `:${log.resourceId}` : ''}
                    </td>
                    <td className="py-2 pr-4 font-mono">{log.status}</td>
                    <td className="py-2 font-mono text-slate-500">{log.ipAddress || '—'}</td>
                  </tr>
                ))}
                {auditLogs.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500">
                      No audit records visible for your current permission scope.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
