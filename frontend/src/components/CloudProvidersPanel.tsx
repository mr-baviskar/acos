import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Cloud,
  Plug,
  RefreshCw,
  Trash2,
  Plus,
  X,
  ShieldCheck,
  AlertTriangle,
  Info,
} from 'lucide-react';
import { apiFetch } from '../config/api';
import { StatusBadge } from './StatusBadge';

/**
 * Cloud Providers management panel.
 *
 * Every value shown comes from the backend, which in turn performs a real
 * authenticated provider call on "Test Connection". Nothing here is derived
 * or guessed: an unconfigured provider legitimately reads NOT_CONFIGURED, and
 * providers this build has no driver for are listed as unsupported.
 */

interface CatalogField {
  key: string;
  label: string;
  required?: boolean;
  secret?: boolean;
  default?: string;
}

interface CatalogProvider {
  provider: string;
  label: string;
  capabilities: string[];
  fields: CatalogField[];
  note?: string;
}

interface Catalog {
  supported: CatalogProvider[];
  unsupported: { provider: string; reason: string }[];
}

interface ProviderStatus {
  provider: string;
  configured: boolean;
  status: string;
  supported: boolean;
  last_checked_at: string | null;
  credential_id?: string;
  name?: string;
}

interface CredentialSummary {
  id: string;
  provider: string;
  name: string;
  status: string;
  last_checked_at: string | null;
  details?: Record<string, unknown>;
}

const STATUS_ORDER = ['AWS', 'CLOUDFLARE', 'GITHUB', 'KUBERNETES', 'DOCKER', 'SANDBOX'];

const fmtAge = (iso: string | null): string => {
  if (!iso) return 'never checked';
  const then = new Date(iso.endsWith('Z') || iso.includes('+') ? iso : `${iso}Z`).getTime();
  if (Number.isNaN(then)) return 'never checked';
  const secs = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (secs < 60) return `${secs}s ago`;
  if (secs < 3600) return `${Math.floor(secs / 60)}m ago`;
  if (secs < 86400) return `${Math.floor(secs / 3600)}h ago`;
  return `${Math.floor(secs / 86400)}d ago`;
};

export const CloudProvidersPanel: React.FC<{ token: string | null }> = ({ token }) => {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [statusMap, setStatusMap] = useState<Record<string, ProviderStatus>>({});
  const [credentials, setCredentials] = useState<CredentialSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState<{ provider: CatalogProvider } | null>(null);
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [formName, setFormName] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState<{ variant: 'success' | 'error' | 'info'; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [cat, status, creds] = await Promise.all([
        apiFetch<Catalog>('/api/v1/providers/catalog', { token }),
        apiFetch<Record<string, ProviderStatus>>('/api/v1/providers/status', { token }),
        apiFetch<CredentialSummary[]>('/api/v1/providers/credentials', { token }),
      ]);
      setCatalog(cat);
      setStatusMap(status || {});
      setCredentials(creds || []);
    } catch (err: any) {
      setBanner({ variant: 'error', text: err?.message || 'Could not load cloud providers.' });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const testConnection = async (credId: string) => {
    setBusy(credId);
    setBanner(null);
    try {
      const res = await apiFetch<any>(`/api/v1/providers/credentials/${credId}/test`, {
        token,
        method: 'POST',
        skipRetry: true,
      });
      setBanner({
        variant: res?.success ? 'success' : 'error',
        text: res?.success
          ? `${res.provider} connection verified (${res.status}).`
          : `${res?.provider || 'Provider'} test failed: ${res?.status || 'UNKNOWN'}.`,
      });
      await load();
    } catch (err: any) {
      setBanner({ variant: 'error', text: err?.message || 'Test connection failed.' });
    } finally {
      setBusy(null);
    }
  };

  const removeCredential = async (credId: string) => {
    setBusy(credId);
    setBanner(null);
    try {
      await apiFetch(`/api/v1/providers/credentials/${credId}`, { token, method: 'DELETE', skipRetry: true });
      setBanner({ variant: 'info', text: 'Credentials removed. Dependent services will return to AWAITING_PROVIDER_SETUP.' });
      await load();
    } catch (err: any) {
      setBanner({ variant: 'error', text: err?.message || 'Could not remove credentials.' });
    } finally {
      setBusy(null);
    }
  };

  const openForm = (provider: CatalogProvider) => {
    const initial: Record<string, string> = {};
    provider.fields.forEach((f) => {
      initial[f.key] = f.default || '';
    });
    setFormValues(initial);
    setFormName(`${provider.label} default`);
    setFormError('');
    setForm({ provider });
  };

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setFormError('');
    setSubmitting(true);
    try {
      const payload: Record<string, string> = {};
      Object.entries(formValues).forEach(([k, v]) => {
        if (String(v).trim()) payload[k] = String(v).trim();
      });
      await apiFetch('/api/v1/providers/credentials', {
        token,
        method: 'POST',
        skipRetry: true,
        body: JSON.stringify({ provider: form.provider.provider, name: formName, credentials: payload }),
      });
      setBanner({ variant: 'success', text: `${form.provider.label} credentials saved. Run Test Connection to verify them.` });
      setForm(null);
      await load();
    } catch (err: any) {
      setFormError(err?.message || 'Could not save credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  const credentialByProvider = useMemo(() => {
    const map: Record<string, CredentialSummary> = {};
    credentials.forEach((c) => {
      const key = c.provider.toUpperCase();
      if (!map[key]) map[key] = c;
    });
    return map;
  }, [credentials]);

  const rows = STATUS_ORDER.map((p) => statusMap[p]).filter(Boolean);
  const unsupported = catalog?.unsupported || [];

  return (
    <div className="bg-white dark:bg-[#0F2038] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-4 animate-fadeIn">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <Cloud className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-black text-slate-900 dark:text-white">Cloud Providers</h3>
            <p className="text-slate-500 text-[11px] mt-0.5">
              Real, encrypted credentials. Test Connection makes an authenticated provider API call.
            </p>
          </div>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="p-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl transition-colors cursor-pointer"
          title="Refresh providers"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {banner && (
        <div
          className={[
            'flex items-start gap-2.5 p-3 rounded-xl border text-[11px]',
            banner.variant === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : banner.variant === 'error'
                ? 'bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300'
                : 'bg-blue-50 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/30 text-blue-700 dark:text-blue-300',
          ].join(' ')}
        >
          {banner.variant === 'success' ? (
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
          ) : banner.variant === 'error' ? (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span className="leading-relaxed">{banner.text}</span>
        </div>
      )}

      {loading && rows.length === 0 ? (
        <div className="py-8 text-center text-slate-400">
          <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-blue-500" />
          <span>Loading provider registry...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {rows.map((row) => {
            const meta = catalog?.supported.find((s) => s.provider === row.provider);
            const cred = credentialByProvider[row.provider];
            return (
              <div
                key={row.provider}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 dark:text-white">{meta?.label || row.provider}</span>
                      {meta?.capabilities?.length ? (
                        <span className="text-[10px] text-slate-400">
                          {meta.capabilities.join(' · ')}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-[10px] text-slate-500 mt-1">
                      {cred ? `Credential: ${cred.name} · verified ${fmtAge(row.last_checked_at)}` : 'No credentials stored'}
                    </p>
                  </div>
                  <StatusBadge status={row.status} size="sm" />
                </div>

                {meta?.note && <p className="text-[10px] text-slate-400">{meta.note}</p>}

                <div className="flex items-center gap-2 flex-wrap">
                  {row.credential_id && (
                    <button
                      onClick={() => testConnection(row.credential_id as string)}
                      disabled={busy === row.credential_id}
                      className="px-3 py-1.5 bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 rounded-lg font-bold hover:bg-blue-100 dark:hover:bg-blue-500/25 transition-colors flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <Plug className="w-3.5 h-3.5" />
                      {busy === row.credential_id ? 'Testing...' : 'Test Connection'}
                    </button>
                  )}
                  {meta && meta.fields.length > 0 && (
                    <button
                      onClick={() => openForm(meta)}
                      className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-lg font-bold hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {row.configured ? 'Add another' : 'Configure'}
                    </button>
                  )}
                  {row.credential_id && (
                    <button
                      onClick={() => removeCredential(row.credential_id as string)}
                      disabled={busy === row.credential_id}
                      className="px-3 py-1.5 bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 rounded-lg font-bold hover:bg-rose-100 dark:hover:bg-rose-500/20 transition-colors flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  )}
                  {!meta && (
                    <span className="text-[10px] text-slate-400">
                      No setup required — this provider is detected from the host environment.
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {unsupported.length > 0 && (
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Not available in this build
          </span>
          {unsupported.map((u) => (
            <div
              key={u.provider}
              className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800"
            >
              <span className="font-bold text-slate-500 dark:text-slate-400">{u.provider}</span>
              <span className="text-[10px] text-slate-400 text-right">{u.reason}</span>
            </div>
          ))}
        </div>
      )}

      {form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fadeIn font-sans">
          <form
            onSubmit={submitForm}
            className="bg-white dark:bg-[#0F2038] border border-slate-200 dark:border-slate-800 w-full max-w-md rounded-2xl shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-black text-slate-900 dark:text-white">
                Configure {form.provider.label}
              </h4>
              <button
                type="button"
                onClick={() => setForm(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-[10px] text-slate-500 leading-relaxed">
              Credentials are encrypted with ArvVault (AES-256-GCM) before storage and are never returned by the API.
            </p>

            <label className="block space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Display name</span>
              <input
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white outline-none focus:border-blue-500"
              />
            </label>

            {form.provider.fields.map((f) => (
              <label key={f.key} className="block space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {f.label}{f.required ? ' *' : ''}
                </span>
                <input
                  type={f.secret ? 'password' : 'text'}
                  autoComplete="off"
                  required={f.required}
                  value={formValues[f.key] || ''}
                  onChange={(e) => setFormValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white outline-none focus:border-blue-500"
                />
              </label>
            ))}

            {formError && (
              <div className="flex items-start gap-2 p-2.5 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-[11px]">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setForm(null)}
                className="px-3 py-2 rounded-lg font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded-lg font-bold bg-blue-600 text-white hover:bg-blue-700 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Saving...' : 'Save credentials'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
