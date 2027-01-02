"""
Aravanta CloudOS — Telemetry Connectors
Pluggable connectors for Prometheus (metrics), Loki (logs), and eBPF kernel traces.

These connectors only ever surface REAL telemetry. When no live endpoint is
configured or reachable they return an explicit NO_TELEMETRY payload instead of
fabricated values (see /workspace/AGENTS.md invariant #1 — NO FABRICATED DATA).
"""
import os
from datetime import datetime, timezone
from typing import Dict, List, Any, Optional
import httpx


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class PrometheusConnector:
    """
    Queries a Prometheus server for infrastructure and application metrics.
    If PROMETHEUS_URL is unset or unreachable, no metrics are invented — the
    response is an explicit NO_TELEMETRY payload with empty results.
    """
    def __init__(self, base_url: Optional[str] = None):
        self.base_url = base_url or os.getenv("PROMETHEUS_URL")
        self.is_connected = False
        self.last_error: Optional[str] = None

    def _unavailable_reason(self) -> str:
        if not self.base_url:
            return "PROMETHEUS_URL not configured"
        return self.last_error or f"Prometheus endpoint {self.base_url} unreachable"

    async def query_instant(self, query: str) -> Dict[str, Any]:
        if self.base_url:
            try:
                async with httpx.AsyncClient(timeout=2.0) as client:
                    res = await client.get(f"{self.base_url}/api/v1/query", params={"query": query})
                    if res.status_code == 200:
                        self.is_connected = True
                        self.last_error = None
                        return res.json().get("data", {})
                    self.is_connected = False
                    self.last_error = f"Prometheus returned HTTP {res.status_code}"
            except Exception as exc:
                self.is_connected = False
                self.last_error = f"Prometheus request failed: {exc}"
        else:
            self.is_connected = False

        # No live Prometheus: return an honest empty vector, never simulated values.
        return {
            "source": "prometheus",
            "status": "NO_TELEMETRY",
            "available": False,
            "reason": self._unavailable_reason(),
            "observed_at": _utc_now_iso(),
            "resultType": "vector",
            "result": [],
        }

    async def _instant_value(self, query: str) -> Optional[float]:
        """Return the first scalar value from a real PromQL query, or None."""
        data = await self.query_instant(query)
        try:
            result = data.get("result") or []
            if result:
                return float(result[0]["value"][1])
        except (KeyError, IndexError, TypeError, ValueError):
            pass
        return None

    async def get_cluster_snapshot(self) -> Dict[str, Any]:
        """
        Structured metrics summary for rapid grounding. Every metric is pulled
        from a real PromQL query; when no live Prometheus is reachable all metric
        fields are None and status is NO_TELEMETRY.
        """
        # Probe connectivity (also populates is_connected / last_error).
        await self.query_instant("up")

        if self.is_connected:
            cluster_cpu = await self._instant_value(
                '100 - (avg(rate(node_cpu_seconds_total{mode="idle"}[5m])) * 100)'
            )
            cluster_ram = await self._instant_value(
                '(1 - avg(node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)) * 100'
            )
            active_nodes = await self._instant_value("count(up == 1)")
            total_pods = await self._instant_value("count(kube_pod_info)")
            unhealthy_pods = await self._instant_value(
                'count(kube_pod_status_phase{phase!="Running",phase!="Succeeded"} == 1)'
            )
            net_in = await self._instant_value(
                "sum(rate(node_network_receive_bytes_total[5m])) * 8 / 1000000"
            )
            net_out = await self._instant_value(
                "sum(rate(node_network_transmit_bytes_total[5m])) * 8 / 1000000"
            )
        else:
            cluster_cpu = cluster_ram = active_nodes = None
            total_pods = unhealthy_pods = net_in = net_out = None

        return {
            "source": "prometheus",
            "status": "REAL_DATA" if self.is_connected else "NO_TELEMETRY",
            "available": self.is_connected,
            "reason": None if self.is_connected else self._unavailable_reason(),
            "observed_at": _utc_now_iso(),
            "cluster_cpu_utilization_pct": cluster_cpu,
            "cluster_ram_utilization_pct": cluster_ram,
            # App-level p95 latency / error-rate depend on app-specific metric
            # names we cannot assume exist; left None rather than invented.
            "p95_latency_ms": None,
            "error_rate_pct": None,
            "active_nodes": int(active_nodes) if active_nodes is not None else None,
            "total_pods": int(total_pods) if total_pods is not None else None,
            "unhealthy_pods": int(unhealthy_pods) if unhealthy_pods is not None else None,
            "network_in_mbps": net_in,
            "network_out_mbps": net_out,
        }


class LokiConnector:
    """
    Queries a Loki log aggregation engine for application, audit, and system logs.
    When LOKI_URL is unset or unreachable an empty list is returned — log lines
    are never synthesized.
    """
    def __init__(self, base_url: Optional[str] = None):
        self.base_url = base_url or os.getenv("LOKI_URL")
        self.is_connected = False
        self.last_error: Optional[str] = None

    async def query_logs(self, query: str, limit: int = 20) -> List[Dict[str, Any]]:
        if self.base_url:
            try:
                async with httpx.AsyncClient(timeout=2.0) as client:
                    res = await client.get(f"{self.base_url}/loki/api/v1/query_range", params={"query": query, "limit": limit})
                    if res.status_code == 200:
                        self.is_connected = True
                        self.last_error = None
                        return res.json().get("data", {}).get("result", [])
                    self.is_connected = False
                    self.last_error = f"Loki returned HTTP {res.status_code}"
            except Exception as exc:
                self.is_connected = False
                self.last_error = f"Loki request failed: {exc}"
        else:
            self.is_connected = False

        # No live Loki: return no logs rather than fabricated log lines.
        return []


class EbpfTraceConnector:
    """
    Exposes eBPF kernel-level socket / syscall / network flow traces.
    No eBPF probe collector is configured in this deployment, so no synthetic
    connections are produced — an explicit NO_TELEMETRY payload is returned.
    """
    def __init__(self):
        self.is_connected = False

    async def get_active_traces(self) -> Dict[str, Any]:
        return {
            "source": "ebpf",
            "status": "NO_TELEMETRY",
            "available": False,
            "reason": "No eBPF kernel probe collector is configured",
            "observed_at": _utc_now_iso(),
            "monitored_sockets": None,
            "active_connections": [],
        }
