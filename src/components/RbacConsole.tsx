import React, { useEffect, useState } from 'react';
import { Check, Plus, Search, Shield, UserCheck, UserX } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import type { AuthUser, PermissionItem, RoleCatalogItem } from '../types/auth';

interface PermissionHistoryEntry {
  id: number;
  actorUserId: number | null;
  targetType: string;
  targetId: string;
  action: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export function RbacConsole({ mode }: { mode: 'users' | 'rbac' }) {
  const { user: currentUser } = useAuth();
  const [roles, setRoles] = useState<RoleCatalogItem[]>([]);
  const [permissions, setPermissions] = useState<PermissionItem[]>([]);
  const [usersList, setUsersList] = useState<AuthUser[]>([]);
  const [history, setHistory] = useState<PermissionHistoryEntry[]>([]);
  const [search, setSearch] = useState('');
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Create Role Form
  const [newRoleSlug, setNewRoleSlug] = useState('');
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleNameBn, setNewRoleNameBn] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');

  // Create Permission Form
  const [newPermKey, setNewPermKey] = useState('');
  const [newPermModule, setNewPermModule] = useState('custom');
  const [newPermDesc, setNewPermDesc] = useState('');

  const canManageRoles = currentUser?.permissions.includes('roles.manage') ?? false;
  const canManagePerms = currentUser?.permissions.includes('permissions.manage') ?? false;

  const loadAll = async () => {
    const [rRes, pRes, uRes, hRes] = await Promise.all([
      apiRequest<RoleCatalogItem[]>('/rbac/roles'),
      apiRequest<PermissionItem[]>('/rbac/permissions'),
      apiRequest<AuthUser[]>(`/users${search ? `?q=${encodeURIComponent(search)}` : ''}`),
      apiRequest<PermissionHistoryEntry[]>('/rbac/permission-history'),
    ]);
    if (rRes.success && rRes.data) {
      setRoles(rRes.data);
      if (!selectedRoleId && rRes.data.length > 0) {
        setSelectedRoleId(rRes.data[0].id);
      }
    }
    if (pRes.success && pRes.data) setPermissions(pRes.data);
    if (uRes.success && uRes.data) setUsersList(uRes.data);
    if (hRes.success && hRes.data) setHistory(hRes.data);
  };

  useEffect(() => {
    void loadAll();
  }, [search]);

  const togglePermission = async (roleId: number, permissionKey: string, hasPerm: boolean) => {
    const res = await apiRequest(`/rbac/roles/${roleId}/permissions`, {
      method: 'POST',
      body: JSON.stringify({
        permissionKey,
        action: hasPerm ? 'REVOKE' : 'GRANT',
      }),
    });
    if (res.success) {
      setFeedback(`${hasPerm ? 'Revoked' : 'Granted'} ${permissionKey}`);
      await loadAll();
    } else {
      setFeedback(res.error?.message || 'Permission update failed.');
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiRequest('/rbac/roles', {
      method: 'POST',
      body: JSON.stringify({
        slug: newRoleSlug.toUpperCase(),
        name: newRoleName,
        nameBn: newRoleNameBn || newRoleName,
        description: newRoleDesc,
        requiresAdminApproval: true,
        selfRegistrable: false,
      }),
    });
    if (res.success) {
      setNewRoleSlug('');
      setNewRoleName('');
      setNewRoleNameBn('');
      setNewRoleDesc('');
      setFeedback('Custom role created.');
      await loadAll();
    } else {
      setFeedback(res.error?.message || 'Failed to create role.');
    }
  };

  const handleToggleRoleActive = async (role: RoleCatalogItem) => {
    const res = await apiRequest(`/rbac/roles/${role.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !role.isActive }),
    });
    if (res.success) {
      setFeedback(`${role.name} ${role.isActive ? 'disabled' : 'enabled'}.`);
      await loadAll();
    } else {
      setFeedback(res.error?.message || 'Failed to update role.');
    }
  };

  const handleCreatePermission = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiRequest('/rbac/permissions', {
      method: 'POST',
      body: JSON.stringify({
        key: newPermKey.toLowerCase(),
        module: newPermModule,
        description: newPermDesc,
      }),
    });
    if (res.success) {
      setNewPermKey('');
      setNewPermDesc('');
      setFeedback('Custom permission created.');
      await loadAll();
    } else {
      setFeedback(res.error?.message || 'Failed to create permission.');
    }
  };

  const handleUserRoleAction = async (
    targetUserId: number,
    roleSlug: string,
    action: 'ASSIGN' | 'APPROVE' | 'REJECT' | 'REMOVE',
  ) => {
    const res = await apiRequest(`/users/${targetUserId}/roles`, {
      method: 'POST',
      body: JSON.stringify({ roleSlug, action }),
    });
    if (res.success) {
      setFeedback(`Updated role ${roleSlug} (${action}) for user #${targetUserId}.`);
      await loadAll();
    } else {
      setFeedback(res.error?.message || 'Action failed.');
    }
  };

  const handleUserStatus = async (targetUserId: number, status: 'ACTIVE' | 'SUSPENDED') => {
    const res = await apiRequest(`/users/${targetUserId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({
        status,
        reason: status === 'SUSPENDED' ? 'Suspended by administrator' : undefined,
      }),
    });
    if (res.success) {
      setFeedback(`User #${targetUserId} status set to ${status}.`);
      await loadAll();
    } else {
      setFeedback(res.error?.message || 'Status update failed.');
    }
  };

  const selectedRole = roles.find((r) => r.id === selectedRoleId) || roles[0];

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-slate-500 underline">
            Dismiss
          </button>
        </div>
      )}

      {mode === 'users' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold">Users & Professional Approvals</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Verify doctors, hospitals, drivers, and pharmacies · Assign multiple roles · Manage account status
              </p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, email, phone..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">User</th>
                  <th className="py-2.5 pr-4 font-medium">Status & Verification</th>
                  <th className="py-2.5 pr-4 font-medium">Assigned Roles</th>
                  <th className="py-2.5 pr-4 font-medium">Credentials</th>
                  <th className="py-2.5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {usersList.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 pr-4 align-top">
                      <p className="font-semibold text-slate-900 dark:text-white">{u.fullName}</p>
                      <p className="text-slate-500 font-mono">{u.email}</p>
                      {u.phone && <p className="text-slate-500 font-mono">{u.phone}</p>}
                    </td>
                    <td className="py-3 pr-4 align-top space-y-1">
                      <p className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                        {u.status}
                      </p>
                      <p className="text-slate-500">
                        Email: {u.emailVerified ? 'Verified' : 'Pending'} · OTP:{' '}
                        {u.phoneVerified ? 'Verified' : 'Pending'}
                      </p>
                    </td>
                    <td className="py-3 pr-4 align-top space-y-1.5">
                      {u.roles.map((r) => (
                        <div key={r.roleId} className="flex items-center gap-2">
                          <span className="font-medium text-slate-800 dark:text-slate-200">
                            {r.name}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span
                            className={`font-mono ${
                              r.approvalStatus === 'PENDING'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {r.approvalStatus}
                          </span>
                          {r.approvalStatus === 'PENDING' && (
                            <button
                              type="button"
                              onClick={() => void handleUserRoleAction(u.id, r.slug, 'APPROVE')}
                              className="px-2 py-0.5 text-[11px] font-semibold bg-emerald-600 text-white rounded hover:bg-emerald-700"
                            >
                              Approve
                            </button>
                          )}
                          {r.approvalStatus === 'PENDING' && (
                            <button
                              type="button"
                              onClick={() => void handleUserRoleAction(u.id, r.slug, 'REJECT')}
                              className="px-2 py-0.5 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded"
                            >
                              Reject
                            </button>
                          )}
                        </div>
                      ))}
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          if (e.target.value) {
                            void handleUserRoleAction(u.id, e.target.value, 'ASSIGN');
                            e.target.value = '';
                          }
                        }}
                        className="mt-1 px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        <option value="">+ Assign extra role...</option>
                        {roles.map((r) => (
                          <option key={r.slug} value={r.slug}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 pr-4 align-top text-slate-600 dark:text-slate-400">
                      <p className="font-mono">{u.profile?.professionalLicenseNo || '—'}</p>
                      <p>{u.profile?.organizationName || u.profile?.district || '—'}</p>
                    </td>
                    <td className="py-3 align-top text-right space-x-2 whitespace-nowrap">
                      {u.status !== 'ACTIVE' ? (
                        <button
                          type="button"
                          onClick={() => void handleUserStatus(u.id, 'ACTIVE')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded"
                        >
                          <UserCheck className="w-3 h-3" />
                          Activate
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleUserStatus(u.id, 'SUSPENDED')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 rounded hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <UserX className="w-3 h-3" />
                          Suspend
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {mode === 'rbac' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Roles List */}
            <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold flex items-center gap-2">
                  <Shield className="w-4 h-4 text-slate-600 dark:text-slate-400" />
                  Platform Roles ({roles.length})
                </h2>
              </div>
              <div className="space-y-1.5 max-h-[420px] overflow-y-auto">
                {roles.map((role) => (
                  <div
                    key={role.id}
                    className={`p-3 rounded-lg border cursor-pointer transition-colors ${
                      selectedRole?.id === role.id
                        ? 'border-slate-900 dark:border-white bg-slate-50 dark:bg-slate-800'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50/50 dark:hover:bg-slate-800/50'
                    }`}
                    onClick={() => setSelectedRoleId(role.id)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold">{role.name}</span>
                      {canManageRoles && role.slug !== 'SUPER_ADMIN' && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleToggleRoleActive(role);
                          }}
                          className="text-[11px] font-mono underline text-slate-500"
                        >
                          {role.isActive ? 'Disable' : 'Enable'}
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {role.slug} · {role.permissions?.length ?? 0} perms ·{' '}
                      {role.isActive ? 'Active' : 'Disabled'}
                    </p>
                  </div>
                ))}
              </div>

              {canManageRoles && (
                <form
                  onSubmit={handleCreateRole}
                  className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5"
                >
                  <p className="text-xs font-semibold">Create Custom Role</p>
                  <input
                    type="text"
                    required
                    placeholder="SLUG (e.g. LAB_TECHNICIAN)"
                    value={newRoleSlug}
                    onChange={(e) => setNewRoleSlug(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Display Name"
                    value={newRoleName}
                    onChange={(e) => setNewRoleName(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    type="text"
                    placeholder="Bangla Name (বাংলা)"
                    value={newRoleNameBn}
                    onChange={(e) => setNewRoleNameBn(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Description"
                    value={newRoleDesc}
                    onChange={(e) => setNewRoleDesc(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <button
                    type="submit"
                    className="w-full py-1.5 px-3 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 inline-flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Role
                  </button>
                </form>
              )}
            </div>

            {/* Permission Matrix for Selected Role */}
            <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
              {selectedRole && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-3">
                    <div>
                      <h3 className="font-display text-base font-bold">
                        Permissions for {selectedRole.name}
                      </h3>
                      <p className="text-xs text-slate-500">{selectedRole.description}</p>
                    </div>
                    <span className="font-mono text-xs text-slate-500">
                      {selectedRole.permissions?.length ?? 0} / {permissions.length} granted
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[380px] overflow-y-auto pr-1">
                    {permissions.map((perm) => {
                      const granted = selectedRole.permissions?.includes(perm.key) ?? false;
                      return (
                        <button
                          key={perm.id}
                          type="button"
                          disabled={!canManagePerms}
                          onClick={() => void togglePermission(selectedRole.id, perm.key, granted)}
                          className={`flex items-start gap-3 p-3 rounded-lg border text-left transition-colors ${
                            granted
                              ? 'border-slate-900 dark:border-slate-300 bg-slate-50 dark:bg-slate-800/70'
                              : 'border-slate-200 dark:border-slate-800 opacity-75 hover:opacity-100'
                          }`}
                        >
                          <div
                            className={`w-4 h-4 rounded flex items-center justify-center shrink-0 mt-0.5 border ${
                              granted
                                ? 'bg-slate-900 dark:bg-white border-slate-900 dark:border-white text-white dark:text-slate-900'
                                : 'border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            {granted && <Check className="w-3 h-3" />}
                          </div>
                          <div>
                            <p className="font-mono text-xs font-semibold text-slate-900 dark:text-white">
                              {perm.key}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {perm.description}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              {canManagePerms && (
                <form
                  onSubmit={handleCreatePermission}
                  className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-4 gap-2.5"
                >
                  <input
                    type="text"
                    required
                    placeholder="module.action"
                    value={newPermKey}
                    onChange={(e) => setNewPermKey(e.target.value)}
                    className="px-2.5 py-1.5 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Module"
                    value={newPermModule}
                    onChange={(e) => setNewPermModule(e.target.value)}
                    className="px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Permission description"
                    value={newPermDesc}
                    onChange={(e) => setNewPermDesc(e.target.value)}
                    className="px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <button
                    type="submit"
                    className="py-1.5 px-3 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900"
                  >
                    + Add Permission
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* Permission History Ledger */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="font-display text-sm font-bold">Permission & Role Change History</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-4 font-medium">Time</th>
                    <th className="py-2 pr-4 font-medium">Action</th>
                    <th className="py-2 pr-4 font-medium">Target</th>
                    <th className="py-2 font-medium">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {history.slice(0, 15).map((h) => (
                    <tr key={h.id}>
                      <td className="py-2 pr-4 font-mono text-slate-500 whitespace-nowrap">
                        {new Date(h.createdAt).toLocaleString()}
                      </td>
                      <td className="py-2 pr-4 font-mono font-semibold">{h.action}</td>
                      <td className="py-2 pr-4 font-mono">
                        {h.targetType}:{h.targetId}
                      </td>
                      <td className="py-2 font-mono text-slate-500">
                        {JSON.stringify(h.details)}
                      </td>
                    </tr>
                  ))}
                  {history.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-4 text-center text-slate-500">
                        No permission changes recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
