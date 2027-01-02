import React, { useState, useEffect } from 'react';
import { 
  Activity, 
  ShieldCheck, 
  RefreshCw, 
  ExternalLink,
  Code
} from 'lucide-react';
import { apiFetch } from '../config/api';
import { StatusBadge } from '../components/StatusBadge';
import { CloudProvidersPanel } from '../components/CloudProvidersPanel';

interface ServiceHealthItem {
  name: string;
  status: string;
  latency_ms: number;
}

interface MonitoringMetrics {
  p95_latency_ms: number | null;
  error_rate_percent: number | null;
  uptime_percent: number | null;
}

export const Settings: React.FC<{ token: string | null }> = ({ token }) => {
  const [healthData, setHealthData] = useState<{ overall: string; services: ServiceHealthItem[]; checked_at: string } | null>(null);
  const [metrics, setMetrics] = useState<MonitoringMetrics | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchHealth = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<any>('/api/v1/monitoring/health', { token });
      setHealthData(data);
    } catch (err) {
      console.error('Failed to fetch system health:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchMetrics = async () => {
    try {
      const data = await apiFetch<MonitoringMetrics>('/api/v1/monitoring/metrics', { token });
      setMetrics(data);
    } catch (err) {
      console.error('Failed to fetch monitoring metrics:', err);
      setMetrics(null);
    }
  };

  useEffect(() => {
    fetchHealth();
    fetchMetrics();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  return (
    <div className="space-y-6 font-mono text-xs">
      {/* Cloud Providers — real credentials + authenticated connection tests */}
      <CloudProvidersPanel token={token} />

      {/* SRE Health Matrix Banner */}
      <div className="bg-white dark:bg-[#0F2038] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900 dark:text-white">Microservices Health & Cluster Matrix</h3>
              <p className="text-slate-500 text-[11px] mt-0.5">Real-time heartbeat probes across internal cloud services</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <StatusBadge status={healthData?.overall || 'OPERATIONAL'} size="md" />
            <button
              onClick={fetchHealth}
              disabled={loading}
              className="p-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl transition-colors cursor-pointer"
              title="Refresh health matrix"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Services Health Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
          {loading ? (
            <div className="col-span-full py-8 text-center text-slate-400">
              <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-blue-500" />
              <span>Querying microservices health matrix...</span>
            </div>
          ) : (
            (healthData?.services || []).map((svc) => (
              <div 
                key={svc.name}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 flex items-center justify-between"
              >
                <div>
                  <span className="font-bold text-slate-900 dark:text-white">{svc.name}</span>
                  <p className="text-[10px] text-slate-400 mt-0.5">Latency: <strong className="text-emerald-600 dark:text-emerald-400">{svc.latency_ms}ms</strong></p>
                </div>
                <StatusBadge status={svc.status} size="sm" />
              </div>
            ))
          )}
        </div>
      </div>

      {/* Platform & Telemetry Endpoints */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#0F2038] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2.5">
            <Code className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h3 className="text-sm font-black text-slate-900 dark:text-white">API Surfaces & Telemetry Endpoints</h3>
          </div>

          <div className="space-y-3">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <span className="font-bold text-slate-900 dark:text-white">OpenAPI Interactive Docs (Swagger UI)</span>
                <p className="text-[11px] text-slate-500">FastAPI interactive documentation</p>
              </div>
              <a 
                href="https://acos-api.yashbaviskar.me/docs"
                target="_blank" 
                rel="noreferrer"
                className="px-3 py-1.5 bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 rounded-lg font-bold hover:bg-blue-100 transition-colors flex items-center gap-1"
              >
                Open Docs <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <span className="font-bold text-slate-900 dark:text-white">Prometheus Standard Metrics</span>
                <p className="text-[11px] text-slate-500">Live Prometheus scrape target</p>
              </div>
              <a 
                href="https://acos-api.yashbaviskar.me/metrics"
                target="_blank" 
                rel="noreferrer"
                className="px-3 py-1.5 bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 rounded-lg font-bold hover:bg-blue-100 transition-colors flex items-center gap-1"
              >
                /metrics <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <span className="font-bold text-slate-900 dark:text-white">Backend Health Probe</span>
                <p className="text-[11px] text-slate-500">Synthetic health check endpoint</p>
              </div>
              <a 
                href="https://acos-api.yashbaviskar.me/api/v1/health"
                target="_blank" 
                rel="noreferrer"
                className="px-3 py-1.5 bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 rounded-lg font-bold hover:bg-blue-100 transition-colors flex items-center gap-1"
              >
                /health <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </div>

        {/* SRE Reliability Service Level Objectives (SLOs) */}
        <div className="bg-white dark:bg-[#0F2038] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            <h3 className="text-sm font-black text-slate-900 dark:text-white">SRE Service Level Objectives (SLOs)</h3>
          </div>

          <div className="space-y-3">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 flex justify-between items-center">
              <span className="text-slate-600 dark:text-slate-400">Monthly Availability:</span>
              <strong className={typeof metrics?.uptime_percent === 'number' ? 'text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400'}>
                {typeof metrics?.uptime_percent === 'number' ? `${metrics.uptime_percent}%` : 'Not measured'}
              </strong>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 flex justify-between items-center">
              <span className="text-slate-600 dark:text-slate-400">P95 Latency:</span>
              <strong className={typeof metrics?.p95_latency_ms === 'number' ? 'text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400'}>
                {typeof metrics?.p95_latency_ms === 'number' ? `${metrics.p95_latency_ms}ms` : 'Not measured'}
              </strong>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 flex justify-between items-center">
              <span className="text-slate-600 dark:text-slate-400">HTTP 5xx Error Rate:</span>
              <strong className={typeof metrics?.error_rate_percent === 'number' ? 'text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400'}>
                {typeof metrics?.error_rate_percent === 'number' ? `${metrics.error_rate_percent}%` : 'Not measured'}
              </strong>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
