"""
Aravanta CloudOS — Telemetry Connectors
Pluggable connectors for Prometheus (metrics), Loki (logs), and eBPF kernel traces.

HONESTY CONTRACT (AGENTS.md invariant #1/#4):
- These connectors never invent values. If the backing endpoint is not configured
  or unreachable, they return an explicit NO_TELEMETRY payload with null readings
  and a provenance block {source, observed_at}. They never fabricate numbers.
"""
import os
from datetime import datetime
from typing import Dict, List, Any, Optional
import httpx


def _no_telemetry(source: str, error: Optional[str] = None) -> Dict[str, Any]:
    """Honest unavailable-telemetry envelope used across all connectors."""
    return {
        "source": source,
        "status": "NO_TELEMETRY",
        "reachable": False,
        "observed_at": None,
        "error": error,
    }


class PrometheusConnector:
    """
    Queries a real Prometheus server for infrastructure and application metrics.
    Returns NO_TELEMETRY when PROMETHEUS_URL is not set or unreachable.
    """
    def __init__(self, base_url: Optional[str] = None):
        self.base_url = (base_url or os.getenv("PROMETHEUS_URL") or "").rstrip("/")
        self.is_connected = False
        self.last_error: Optional[str] = None

    async def query_instant(self, query: str) -> Optional[Dict[str, Any]]:
        """Run an instant PromQL query. Returns None when Prometheus is unavailable."""
        if not self.base_url:
            self.last_error = "PROMETHEUS_URL not configured"
            return None
        try:
            async with httpx.AsyncClient(timeout=2.0) as client:
                res = await client.get(f"{self.base_url}/api/v1/query", params={"query": query})
                if res.status_code == 200:
                    self.is_connected = True
                    self.last_error = None
                    return res.json().get("data", {})
                self.last_error = f"HTTP {res.status_code}"
        except Exception as exc:  # network / timeout / DNS
            self.last_error = str(exc)
        return None

    @staticmethod
    def _scalar(data: Optional[Dict[str, Any]]) -> Optional[float]:
        """Extract a scalar from a Prometheus vector response, or None."""
        try:
            return float(data["result"][0]["value"][1])
        except Exception:
            return None

    async def get_cluster_snapshot(self) -> Dict[str, Any]:
        """Structured metrics summary sourced from live Prometheus only.

        The key set is always present; when Prometheus is unavailable every
        reading is null and `status` is NO_TELEMETRY (honesty contract).
        """
        if not self.base_url:
            return {
                **_no_telemetry("prometheus", "PROMETHEUS_URL not configured"),
                "cluster_cpu_utilization_pct": None,
                "cluster_ram_utilization_pct": None,
                "p95_latency_ms": None,
                "error_rate_pct": None,
                "active_nodes": None,
                "total_pods": None,
                "unhealthy_pods": None,
                "network_in_mbps": None,
                "network_out_mbps": None,
            }

        cpu = self._scalar(await self.query_instant('100 - (avg(rate(node_cpu_seconds_total{mode="idle"}[5m])) * 100)'))
        ram = self._scalar(await self.query_instant('(1 - (node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)) * 100'))
        p95 = self._scalar(await self.query_instant('histogram_quantile(0.95, sum(rate(http_request_duration_seconds_bucket[5m])) by (le)) * 1000'))
        err = self._scalar(await self.query_instant('sum(rate(http_requests_total{status=~"5.."}[5m])) / sum(rate(http_requests_total[5m])) * 100'))
        nodes = self._scalar(await self.query_instant('count(up{job="node"} == 1)'))

        if not self.is_connected:
            return {
                **_no_telemetry("prometheus", self.last_error),
                "cluster_cpu_utilization_pct": None,
                "cluster_ram_utilization_pct": None,
                "p95_latency_ms": None,
                "error_rate_pct": None,
                "active_nodes": None,
                "total_pods": None,
                "unhealthy_pods": None,
                "network_in_mbps": None,
                "network_out_mbps": None,
            }

        observed_at = datetime.utcnow().isoformat() + "Z"
        return {
            "source": "prometheus",
            "status": "active",
            "reachable": True,
            "observed_at": observed_at,
            "cluster_cpu_utilization_pct": cpu,
            "cluster_ram_utilization_pct": ram,
            "p95_latency_ms": p95,
            "error_rate_pct": err,
            "active_nodes": int(nodes) if nodes is not None else None,
            "total_pods": None,
            "unhealthy_pods": None,
            "network_in_mbps": None,
            "network_out_mbps": None,
        }


class LokiConnector:
    """Queries a real Loki log aggregation engine. Returns [] when unavailable."""
    def __init__(self, base_url: Optional[str] = None):
        self.base_url = (base_url or os.getenv("LOKI_URL") or "").rstrip("/")
        self.is_connected = False
        self.last_error: Optional[str] = None

    async def query_logs(self, query: str, limit: int = 20) -> List[Dict[str, Any]]:
        """Run a real Loki range query. Returns an empty list when Loki is unavailable."""
        if not self.base_url:
            self.last_error = "LOKI_URL not configured"
            return []
        try:
            async with httpx.AsyncClient(timeout=2.0) as client:
                res = await client.get(
                    f"{self.base_url}/loki/api/v1/query_range",
                    params={"query": query, "limit": limit},
                )
                if res.status_code == 200:
                    self.is_connected = True
                    self.last_error = None
                    return res.json().get("data", {}).get("result", [])
                self.last_error = f"HTTP {res.status_code}"
        except Exception as exc:
            self.last_error = str(exc)
        return []


class EbpfTraceConnector:
    """
    Kernel-level socket/syscall tracing. Aravanta does not embed an eBPF agent
    in-process, so this honestly reports NO_TELEMETRY unless an external agent
    endpoint is configured (ARAVANTA_EBPF_URL).
    """
    def __init__(self):
        self.base_url = (os.getenv("ARAVANTA_EBPF_URL") or "").rstrip("/")

    async def get_active_traces(self) -> Dict[str, Any]:
        if not self.base_url:
            return {
                **_no_telemetry("host", "No eBPF agent configured (ARAVANTA_EBPF_URL unset)"),
                "monitored_sockets": None,
                "dropped_tcp_packets": None,
                "dns_p99_latency_ms": None,
                "syscall_overhead_pct": None,
                "active_connections": [],
            }
        try:
            async with httpx.AsyncClient(timeout=2.0) as client:
                res = await client.get(f"{self.base_url}/traces")
                if res.status_code == 200:
                    payload = res.json()
                    payload.setdefault("source", "host")
                    payload.setdefault("status", "active")
                    payload.setdefault("observed_at", datetime.utcnow().isoformat() + "Z")
                    return payload
        except Exception as exc:
            err = str(exc)
        else:
            err = "unreachable"
        return {
            **_no_telemetry("host", err),
            "monitored_sockets": None,
            "dropped_tcp_packets": None,
            "dns_p99_latency_ms": None,
            "syscall_overhead_pct": None,
            "active_connections": [],
        }
