import React, { useEffect, useState } from 'react';
import { Database, RefreshCw, Search, ShieldCheck, Table2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';

interface TableSummary {
  key: string;
  label: string;
  count: number;
}

interface DbOverviewPayload {
  engine: string;
  databaseName: string;
  tables: TableSummary[];
}

export function DatabaseExplorerView() {
  const { lang } = useAuth();
  const [overview, setOverview] = useState<DbOverviewPayload | null>(null);
  const [selectedTable, setSelectedTable] = useState<string>('users');
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [filterText, setFilterText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = async () => {
    setError(null);
    const res = await apiRequest<DbOverviewPayload>('/rbac/db-overview');
    if (res.success && res.data) {
      setOverview(res.data);
    } else {
      setError(res.error?.message || 'Unable to load database overview.');
    }
  };

  const loadTable = async (tableKey: string) => {
    setSelectedTable(tableKey);
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ tableKey: string; rows: Array<Record<string, unknown>> }>(
        `/rbac/db-table/${encodeURIComponent(tableKey)}`,
      );
      if (res.success && res.data) {
        setRows(res.data.rows);
      } else {
        setRows([]);
        setError(res.error?.message || 'Unable to read table.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOverview();
    void loadTable('users');
  }, []);

  const filteredRows = rows.filter((row) => {
    if (!filterText.trim()) return true;
    const q = filterText.toLowerCase();
    return JSON.stringify(row).toLowerCase().includes(q);
  });

  const columns =
    filteredRows.length > 0
      ? Object.keys(filteredRows[0]).slice(0, 10)
      : rows.length > 0
        ? Object.keys(rows[0]).slice(0, 10)
        : [];

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Database className="w-5 h-5 text-[#006A4E] dark:text-emerald-400" />
              <h1 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {lang === 'bn'
                  ? 'লাইভ ডাটাবেস ও সেভ করা রেকর্ড (Cloud SQL)'
                  : 'Live Cloud SQL Database Explorer'}
              </h1>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {overview
                ? `${overview.engine} · Database: ${overview.databaseName}`
                : 'Connecting to PostgreSQL...'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void loadOverview();
              void loadTable(selectedTable);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {lang === 'bn' ? 'রিফ্রেশ করুন' : 'Refresh Data'}
          </button>
        </div>

        <div className="p-3.5 rounded-lg border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs text-emerald-950 dark:text-emerald-200 flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-[#006A4E] dark:text-emerald-400 shrink-0 mt-0.5" />
          <span>
            {lang === 'bn'
              ? 'Google Cloud Console-এ 2FA/MFA না থাকায় ব্রাউজারে Cloud SQL ব্লক দেখালেও আপনার অ্যাপটি ঠিকই Cloud SQL ডাটাবেসে সব ডেটা সেভ করছে। এখান থেকেই সরাসরি সব টেবিলের সেভ করা রেকর্ড দেখতে পারবেন।'
              : 'Even if Google Cloud Console prompts your browser for 2-Step Verification (MFA), your app is actively connected to Cloud SQL PostgreSQL and saving every record—inspect all live tables right here.'}
          </span>
        </div>

        {error && (
          <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {/* Table Selector Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {(overview?.tables || []).map((tbl) => {
            const active = selectedTable === tbl.key;
            return (
              <button
                key={tbl.key}
                type="button"
                onClick={() => void loadTable(tbl.key)}
                className={`text-left p-3 rounded-lg border transition-colors ${
                  active
                    ? 'border-[#006A4E] bg-[#006A4E]/10 dark:bg-emerald-950/50'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-slate-50/50 dark:bg-slate-950/50'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <Table2 className="w-3.5 h-3.5 text-[#006A4E] dark:text-emerald-400 shrink-0" />
                  <span className="text-sm font-bold font-mono text-slate-900 dark:text-white">
                    {tbl.count}
                  </span>
                </div>
                <p className="text-[11px] font-medium text-slate-700 dark:text-slate-300 mt-1.5 truncate">
                  {tbl.label}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Table Rows */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white font-mono">
              {selectedTable}
            </h2>
            <p className="text-xs text-slate-500">
              Showing latest {filteredRows.length} saved rows (sensitive password & token hashes omitted)
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filter rows..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
              <tr>
                {columns.map((col) => (
                  <th key={col} className="px-3 py-2.5 font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredRows.map((row, idx) => (
                <tr key={idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  {columns.map((col) => {
                    const val = row[col];
                    const formatted =
                      val === null || val === undefined
                        ? '—'
                        : typeof val === 'object'
                          ? JSON.stringify(val)
                          : String(val);
                    return (
                      <td
                        key={col}
                        className="px-3 py-2 text-slate-700 dark:text-slate-300 max-w-[240px] truncate font-mono text-[11px]"
                        title={formatted}
                      >
                        {formatted}
                      </td>
                    );
                  })}
                </tr>
              ))}
              {filteredRows.length === 0 && (
                <tr>
                  <td
                    colSpan={Math.max(columns.length, 1)}
                    className="px-4 py-8 text-center text-slate-500"
                  >
                    {loading ? 'Loading records...' : 'No records found in this table yet.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
