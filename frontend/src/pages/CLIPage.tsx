import React, { useState, useRef, useEffect, useCallback } from 'react';
import { 
  Terminal, Copy, Check, Trash2, Search, Download, 
  Sparkles, RefreshCw, CornerDownLeft, 
  Laptop, Monitor, Server, Code2
} from 'lucide-react';
import { apiFetch } from '../config/api';
import { getCliInstallCommand } from '../utils/cliInstall';

interface CLIPageProps {
  token: string | null;
  user?: any;
  activeView?: 'terminal' | 'install' | 'reference';
  onViewChange?: (view: 'terminal' | 'install' | 'reference') => void;
  hideTopCard?: boolean;
  terminalHeightClass?: string;
}

interface CommandLog {
  id: string;
  command: string;
  output: string;
  isError?: boolean;
  timestamp: string;
}

const WELCOME_HEADER_DESKTOP = `
  █████╗ ██████╗  █████╗ ██╗   ██╗ █████╗ ███╗   ██╗████████╗ █████╗ 
 ██╔══██╗██╔══██╗██╔══██╗██║   ██║██╔══██╗████╗  ██║╚══██╔══╝██╔══██╗
 ███████║██████╔╝███████║██║   ██║███████║██╔██╗ ██║   ██║   ███████║
 ██╔══██║██╔══██╗██╔══██║╚██╗ ██╔╝██╔══██║██║╚██╗██║   ██║   ██╔══██║
 ██║  ██║██║  ██║██║  ██║ ╚████╔╝ ██║  ██║██║ ╚████║   ██║   ██║  ██║
 ╚═╝  ╚═╝╚═╝  ╚═╝╚═╝  ╚═╝  ╚═══╝  ╚═╝  ╚═╝╚═╝  ╚═══╝   ╚═╝   ╚═╝  ╚═╝
 ──────────────────────────────────────────────────────────────────────────
 Aravanta Cloud OS — Dashboard API Command Console
 API Endpoint    : https://acos-api.yashbaviskar.me
 Mode           : Supported commands call the Control Plane API
 Note           : This is not a shell on your computer
 ──────────────────────────────────────────────────────────────────────────
 Type 'help' to list available API commands.`;

const WELCOME_HEADER_MOBILE = `
========================================
 ARAVANTA CLOUD OS — WEB TERMINAL
========================================
 API     : https://acos-api.yashbaviskar.me
 Mode    : Dashboard API command console
 Note    : Not a local OS shell
========================================
 Type 'help' for API commands.`;

export const CLIPage: React.FC<CLIPageProps> = ({ 
  token, 
  user,
  activeView: controlledView,
  onViewChange,
  hideTopCard = false,
  terminalHeightClass = 'h-[520px] sm:h-[620px] max-h-[calc(100dvh-180px)] min-h-[460px]',
}) => {
  const [internalView, setInternalView] = useState<'terminal' | 'install' | 'reference'>('terminal');
  const activeView = controlledView !== undefined ? controlledView : internalView;

  const setActiveView = (view: 'terminal' | 'install' | 'reference') => {
    setInternalView(view);
    onViewChange?.(view);
  };

  const [logs, setLogs] = useState<CommandLog[]>([
    {
      id: 'init',
      command: 'system::init',
      output: WELCOME_HEADER_DESKTOP,
      timestamp: new Date().toLocaleTimeString()
    }
  ]);
  const [inputVal, setInputVal] = useState('');
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState<number>(-1);
  const [loading, setLoading] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://acos.yashbaviskar.me';
  const [selectedOS, setSelectedOS] = useState<'windows' | 'mac' | 'linux'>(
    () => getCliInstallCommand()?.platform ?? 'windows',
  );

  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const username = user?.email ? user.email.split('@')[0] : 'cloud-operator';

  useEffect(() => {
    if (activeView === 'terminal') {
      inputRef.current?.focus();
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeView, logs]);

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const pushLog = useCallback((command: string, output: string, isError = false) => {
    setLogs(prev => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        command,
        output,
        isError,
        timestamp: new Date().toLocaleTimeString()
      }
    ]);
  }, []);

  const runCommand = async (rawCmd: string) => {
    const cmd = rawCmd.trim();
    if (!cmd) return;

    setCmdHistory(prev => [...prev, cmd]);
    setHistoryIdx(-1);
    setInputVal('');

    const lower = cmd.toLowerCase();
    const parts = cmd.split(/\s+/);
    const base = parts[0].toLowerCase();

    if (lower === 'clear' || lower === 'cls') {
      setLogs([]);
      return;
    }

    if (lower === 'help' || lower === '?' || lower === 'aravanta --help' || lower === 'aravanta -h') {
      const help = `
ARAVANTA CLOUD OS — DASHBOARD API COMMANDS

  aravanta status                 Check Control Plane API health
  aravanta whoami                 Show the signed-in identity
  aravanta org list               List organizations
  aravanta project list           List projects
  aravanta resource list          List registry resources
  aravanta compute list           List compute instances
  clear, cls                      Clear terminal output

This dashboard console is not your computer's shell. Use the Install CLI tab
for native installation, authentication, and resource lifecycle commands.`;
      pushLog(cmd, help.trim());
      return;
    }

    if (base === 'echo') {
      pushLog(cmd, parts.slice(1).join(' '));
      return;
    }

    if (lower === 'status' || lower === 'aravanta status') {
      setLoading(true);
      const start = Date.now();
      try {
        const health = await apiFetch('/health', { skipRetry: true });
        const lat = Date.now() - start;
        const out = `
+─────────────────────────────────────────────────────────────+
|               ARAVANTA CLOUD OS — SYSTEM STATUS             |
+─────────────────────────────────────────────────────────────+
  Control Plane:   ${health?.status || 'UNKNOWN'} (latency: ${lat}ms)
  Active Backend:  https://acos-api.yashbaviskar.me
  Source:          Control Plane API
  Observed At:     ${new Date().toISOString()}
  Session User:    ${user?.email || 'unavailable'} [${user?.role || 'unavailable'}]
  Account ID:      ${user?.account_id || 'unavailable'}
  Auth Token:      ${token ? 'present; validity not checked here' : 'not configured'}
+─────────────────────────────────────────────────────────────+`;
        pushLog(cmd, out.trim());
      } catch (e: any) {
        pushLog(cmd, `Error checking status: ${e?.message || 'Host unreachable'}`, true);
      } finally {
        setLoading(false);
      }
      return;
    }

    // Supported read-only Control Plane API commands
    const norm = lower.startsWith('aravanta ') ? lower.replace('aravanta ', '') : lower;
    setLoading(true);

    try {
      if (norm === 'whoami' || norm === 'auth whoami') {
        const identity = await apiFetch('/api/v1/auth/me', { token });
        pushLog(cmd, JSON.stringify(identity, null, 2));
      } else if (norm === 'org list' || norm === 'orgs') {
        const orgs = await apiFetch<any[]>('/api/v1/organizations', { token });
        pushLog(cmd, JSON.stringify(orgs, null, 2));
      } else if (norm === 'project list' || norm === 'projects') {
        const projects = await apiFetch<any[]>('/api/v1/projects', { token });
        pushLog(cmd, JSON.stringify(projects, null, 2));
      } else if (norm === 'compute list' || norm === 'vms' || norm === 'compute ls') {
        const instances = await apiFetch<any[]>('/api/v1/compute/instances', { token });
        pushLog(cmd, JSON.stringify(instances, null, 2));
      } else if (norm === 'resource list' || norm === 'resources') {
        const resources = await apiFetch('/api/v1/resources', { token });
        pushLog(cmd, JSON.stringify(resources, null, 2));
      } else {
        pushLog(cmd, `Unsupported in the dashboard API console: ${cmd}. Use the installed CLI for other commands.`, true);
      }
    } catch (err: any) {
      pushLog(cmd, `Error: ${err?.message || 'Execution failed'}. Run 'help' for syntax.`, true);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      runCommand(inputVal);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (cmdHistory.length === 0) return;
      const nextIdx = historyIdx === -1 ? cmdHistory.length - 1 : Math.max(0, historyIdx - 1);
      setHistoryIdx(nextIdx);
      setInputVal(cmdHistory[nextIdx]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIdx === -1) return;
      const nextIdx = historyIdx + 1;
      if (nextIdx >= cmdHistory.length) {
        setHistoryIdx(-1);
        setInputVal('');
      } else {
        setHistoryIdx(nextIdx);
        setInputVal(cmdHistory[nextIdx]);
      }
    }
  };

  const filteredLogs = logs.filter(l => 
    !searchFilter || l.command.toLowerCase().includes(searchFilter.toLowerCase()) || l.output.toLowerCase().includes(searchFilter.toLowerCase())
  );

  return (
    <div className={`space-y-4 sm:space-y-5 w-full font-sans ${hideTopCard ? 'pb-2' : 'pb-10'}`}>
      {/* Top Banner & Mode Selector */}
      {!hideTopCard && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 bg-white dark:bg-[#0F2038] border border-slate-200 dark:border-slate-800 p-4 sm:p-5 rounded-2xl shadow-sm">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shrink-0">
                <Terminal className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h1 className="text-sm sm:text-lg font-black text-slate-900 dark:text-white tracking-tight truncate">
                  Developer Tools — Aravanta CLI
                </h1>
                <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400 font-mono mt-0.5 truncate">
                  Native CLI setup, command reference, and dashboard API console
                </p>
              </div>
            </div>
          </div>

          {/* View Switcher Tabs - Responsive Segmented Control */}
          <div className="grid grid-cols-3 sm:flex sm:items-center p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full sm:w-auto shrink-0 gap-1 sm:gap-0">
            <button
              onClick={() => setActiveView('terminal')}
              className={`px-2 sm:px-3 py-2 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1 sm:gap-1.5 text-center ${
                activeView === 'terminal'
                  ? 'bg-white dark:bg-[#152744] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Terminal className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span className="truncate">API Console</span>
            </button>
            <button
              onClick={() => setActiveView('install')}
              className={`px-2 sm:px-3 py-2 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1 sm:gap-1.5 text-center ${
                activeView === 'install'
                  ? 'bg-white dark:bg-[#152744] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Download className="w-3.5 h-3.5 text-blue-500 shrink-0" />
              <span className="truncate">Install CLI</span>
            </button>
            <button
              onClick={() => setActiveView('reference')}
              className={`px-2 sm:px-3 py-2 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1 sm:gap-1.5 text-center ${
                activeView === 'reference'
                  ? 'bg-white dark:bg-[#152744] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Code2 className="w-3.5 h-3.5 text-brandGold-500 shrink-0" />
              <span className="truncate">Reference</span>
            </button>
          </div>
        </div>
      )}

      {/* VIEW 1: WEB TERMINAL */}
      {activeView === 'terminal' && (
        <div className={`bg-[#070B14] border border-slate-800 rounded-2xl shadow-xl overflow-hidden flex flex-col ${terminalHeightClass}`}>
          {/* Terminal Window Header */}
          <div className="h-10 sm:h-11 bg-[#0C1220] border-b border-slate-800 px-3 sm:px-4 flex items-center justify-between shrink-0 select-none">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                <span className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-rose-500/80 inline-block" />
                <span className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-amber-500/80 inline-block" />
                <span className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-emerald-500/80 inline-block" />
              </div>
              <span className="text-xs font-mono font-bold text-slate-200 flex items-center gap-1.5 truncate">
                <Terminal className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="hidden sm:inline">dashboard-api-console</span>
                <span className="inline sm:hidden">api-console</span>
              </span>
              <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                API commands
              </span>
            </div>

            {/* Terminal Actions */}
            <div className="flex items-center gap-2 shrink-0">
              <div className="relative hidden md:block">
                <Search className="w-3 h-3 absolute left-2 top-2 text-slate-500" />
                <input
                  type="text"
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  placeholder="Filter output..."
                  className="w-36 pl-7 pr-2 py-1 bg-slate-900 border border-slate-700/60 rounded-lg text-[11px] text-white font-mono placeholder-slate-500 focus:outline-none focus:border-brandGold-500/50"
                />
              </div>
              <button
                onClick={() => setLogs([])}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
                title="Clear Output (clear)"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Terminal Output Body */}
          <div 
            className="flex-1 overflow-y-auto p-3 sm:p-4 font-mono text-xs text-slate-200 space-y-2 select-text"
            onClick={() => inputRef.current?.focus()}
          >
            {filteredLogs.map((log) => (
              <div key={log.id} className="group space-y-1 relative">
                {log.command !== 'system::init' && (
                  <div className="flex items-center justify-between text-emerald-400 font-bold">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-emerald-500 truncate">{username}@dashboard</span>
                      <span className="text-slate-500">:</span>
                      <span className="text-blue-400">api</span>
                      <span className="text-slate-400">&gt;</span>
                      <span className="text-white font-normal break-all">{log.command}</span>
                    </div>
                    <button
                      onClick={() => copyToClipboard(log.command, `cmd-${log.id}`)}
                      className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-white rounded text-[10px] flex items-center gap-1 transition-opacity cursor-pointer shrink-0"
                      title="Copy command"
                    >
                      {copiedId === `cmd-${log.id}` ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    </button>
                  </div>
                )}
                {log.command === 'system::init' ? (
                  <div className="text-brandGold-400 font-bold overflow-x-auto select-text scrollbar-none py-1">
                    <pre className="hidden sm:block whitespace-pre font-mono text-[11px] md:text-xs leading-tight">
                      {WELCOME_HEADER_DESKTOP}
                    </pre>
                    <pre className="block sm:hidden whitespace-pre font-mono text-[10px] leading-tight">
                      {WELCOME_HEADER_MOBILE}
                    </pre>
                  </div>
                ) : (
                  <div className="relative">
                    <pre className={`whitespace-pre-wrap font-mono leading-relaxed overflow-x-auto ${
                      log.isError 
                        ? 'text-rose-400 bg-rose-950/20 p-2 rounded border border-rose-900/40' 
                        : 'text-slate-300'
                    }`}>
                      {log.output}
                    </pre>
                    {log.output && (
                      <button
                        onClick={() => copyToClipboard(log.output, `out-${log.id}`)}
                        className="opacity-0 group-hover:opacity-100 absolute top-1 right-1 p-1 text-slate-400 hover:text-white rounded bg-slate-800/80 text-[10px] flex items-center gap-1 transition-opacity cursor-pointer"
                        title="Copy output"
                      >
                        {copiedId === `out-${log.id}` ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
            {loading && (
              <div className="flex items-center gap-2 text-brandGold-400 text-xs py-1">
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Executing on Aravanta Control Plane...</span>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Quick Suggestions Bar */}
          <div className="px-3 sm:px-4 py-2 bg-[#0A0F1D] border-t border-slate-800 flex items-center gap-2 overflow-x-auto text-[11px] font-mono shrink-0 scrollbar-none">
            <span className="text-brandGold-400 shrink-0 flex items-center gap-1 text-[10px] uppercase font-bold tracking-wider">
              <Sparkles className="w-3.5 h-3.5" /> Quick:
            </span>
            {[
              { label: 'whoami', cmd: 'aravanta whoami' },
              { label: 'compute list', cmd: 'aravanta compute list' },
              { label: 'org list', cmd: 'aravanta org list' },
              { label: 'project list', cmd: 'aravanta project list' },
              { label: 'status', cmd: 'aravanta status' },
              { label: 'help', cmd: 'help' },
              { label: 'clear', cmd: 'clear' },
            ].map((item) => (
              <button
                key={item.label}
                onClick={() => runCommand(item.cmd)}
                className="px-2.5 py-1 rounded-md bg-slate-850 hover:bg-brandGold-500/20 text-slate-200 hover:text-brandGold-300 border border-slate-700 hover:border-brandGold-500/50 shrink-0 transition-colors cursor-pointer text-[11px] font-mono font-medium"
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Input Prompt */}
          <div className="h-11 sm:h-12 bg-[#050810] px-3 sm:px-4 flex items-center gap-2 border-t border-slate-800 shrink-0">
            <span className="font-mono text-xs font-bold text-emerald-400 shrink-0 flex items-center gap-1">
              <span className="hidden sm:inline">{username}@dashboard:</span>api&gt;
            </span>
            <input
              ref={inputRef}
              type="text"
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Type an aravanta command or 'help' (Enter to run)..."
              disabled={loading}
              className="flex-1 min-w-0 bg-transparent border-none outline-none font-mono text-xs text-white placeholder-slate-400 caret-emerald-400"
              autoComplete="off"
              spellCheck="false"
            />
            <button
              onClick={() => runCommand(inputVal)}
              disabled={loading || !inputVal.trim()}
              className="px-2.5 py-1 text-xs font-mono font-bold text-slate-300 hover:text-white bg-slate-800 hover:bg-emerald-600 disabled:opacity-30 rounded-lg transition-colors cursor-pointer shrink-0 flex items-center gap-1 border border-slate-700 hover:border-emerald-500"
              title="Execute Command"
            >
              <span className="hidden sm:inline text-[11px]">Run</span>
              <CornerDownLeft className="w-3.5 h-3.5 text-emerald-400" />
            </button>
          </div>
        </div>
      )}

      {/* VIEW 2: LOCAL CLI INSTALLATION & SETUP */}
      {activeView === 'install' && (
        <div className="space-y-6">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Choose your operating system. The installer requires Python 3.8 or newer; macOS/Linux installs are user-scoped and do not need sudo.
            Open a new terminal if the <code className="font-mono">aravanta</code> command is not found after installation.
          </p>

          {/* OS Selector Tabs */}
          <div className="grid grid-cols-3 sm:flex sm:items-center gap-1.5 sm:gap-3">
            {[
              { id: 'windows', label: 'Windows', sub: 'PowerShell / CMD', icon: Monitor },
              { id: 'mac', label: 'macOS', sub: 'Apple Silicon & Intel', icon: Laptop },
              { id: 'linux', label: 'Linux', sub: 'Ubuntu, Debian, RHEL', icon: Server },
            ].map((os) => (
              <button
                key={os.id}
                onClick={() => setSelectedOS(os.id as any)}
                className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 px-2 sm:px-4 py-2 sm:py-2.5 rounded-xl border text-[11px] sm:text-xs font-bold transition-all cursor-pointer text-center ${
                  selectedOS === os.id
                    ? 'bg-blue-50 dark:bg-blue-500/15 border-blue-300 dark:border-blue-500/30 text-blue-700 dark:text-blue-300 shadow-sm'
                    : 'bg-white dark:bg-[#0F2038] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                <os.icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{os.label}</span>
                <span className="hidden md:inline text-[10px] opacity-70">({os.sub})</span>
              </button>
            ))}
          </div>

          {/* Windows Instructions */}
          {selectedOS === 'windows' && (
            <div className="bg-white dark:bg-[#0F2038] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 space-y-5">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Monitor className="w-4 h-4 text-blue-500" />
                  Running Aravanta CLI on Windows
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Installs globally in seconds. Works in Windows Terminal, PowerShell, or Command Prompt (CMD) from any directory.
                </p>
              </div>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-mono font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                    <span>Step 1: One-Line Global Install (PowerShell)</span>
                    <span className="text-[10px] text-emerald-500 uppercase tracking-wide">Recommended</span>
                  </label>
                  <div className="relative">
                    <pre className="p-3 bg-slate-900 text-emerald-400 font-mono text-xs rounded-xl overflow-x-auto border border-slate-800">
                      [Net.ServicePointManager]::SecurityProtocol = 3072; irm {origin}/install.ps1 | iex
                    </pre>
                    <button
                      onClick={() => copyToClipboard(`[Net.ServicePointManager]::SecurityProtocol = 3072; irm ${origin}/install.ps1 | iex`, 'w-install')}
                      className="absolute right-2 top-2 p-1.5 bg-slate-800 hover:bg-slate-700 rounded text-slate-300 text-xs"
                    >
                      {copiedId === 'w-install' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Alternatively with native curl: <code className="text-brandGold-400 font-mono">curl.exe -fsSL {origin}/install.ps1 | Out-String | iex</code>
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    From Command Prompt: <code className="text-brandGold-400 font-mono">powershell.exe -NoProfile -ExecutionPolicy Bypass -Command &quot;irm '{origin}/install.ps1' | iex&quot;</code>
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-mono font-bold text-slate-700 dark:text-slate-300">
                    Step 2: Verify Status from Any Directory
                  </label>
                  <div className="relative">
                    <pre className="p-3 bg-slate-900 text-emerald-400 font-mono text-xs rounded-xl overflow-x-auto border border-slate-800">
{`aravanta --version
aravanta status`}
                    </pre>
                    <button
                      onClick={() => copyToClipboard('aravanta --version\naravanta status', 'w-status')}
                      className="absolute right-2 top-2 p-1.5 bg-slate-800 hover:bg-slate-700 rounded text-slate-300 text-xs"
                    >
                      {copiedId === 'w-status' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-mono font-bold text-slate-700 dark:text-slate-300">
                    Step 3: Sign in securely
                  </label>
                  <div className="relative">
                    <pre className="p-3 bg-slate-900 text-emerald-400 font-mono text-xs rounded-xl overflow-x-auto border border-slate-800">
{`# Option A: Login with your email and password
aravanta auth login --email ${user?.email || 'your-email@example.com'}

# Option B: Enter a token at the hidden prompt (never paste it in this dashboard)
aravanta auth token`}
                    </pre>
                    <button
                      onClick={() => copyToClipboard(`aravanta auth login --email ${user?.email || 'your-email@example.com'}`, 'w-auth')}
                      className="absolute right-2 top-2 p-1.5 bg-slate-800 hover:bg-slate-700 rounded text-slate-300 text-xs"
                    >
                      {copiedId === 'w-auth' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-mono font-bold text-slate-700 dark:text-slate-300">
                    Step 4: Inspect resources and run a confirmed operation
                  </label>
                  <div className="relative">
                    <pre className="p-3 bg-slate-900 text-emerald-400 font-mono text-xs rounded-xl overflow-x-auto border border-slate-800">
{`# Inspect who you are logged in as
aravanta whoami

# List cloud compute instances
aravanta compute list

# Requires a configured provider and may incur charges
aravanta compute create --name api-worker-01 --instance-type arv.medium --disk-gb 50 --confirm

# List cloud projects
aravanta project list

# Lifecycle operations also need --confirm
aravanta compute stop <instance-id> --confirm`}
                    </pre>
                    <button
                      onClick={() => copyToClipboard('aravanta compute list', 'w-run')}
                      className="absolute right-2 top-2 p-1.5 bg-slate-800 hover:bg-slate-700 rounded text-slate-300 text-xs"
                    >
                      {copiedId === 'w-run' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </div>

              {/* Contributor Section */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="font-bold text-slate-700 dark:text-slate-300">Open-Source Contributor? </span>
                If developing in the private source repo, run <code className="px-1 py-0.5 bg-slate-100 dark:bg-slate-800 rounded font-mono text-brandGold-500">pip install -e cli</code> to link your local changes.
              </div>
            </div>
          )}

          {/* macOS Instructions */}
          {selectedOS === 'mac' && (
            <div className="bg-white dark:bg-[#0F2038] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 space-y-5">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Laptop className="w-4 h-4 text-purple-500" />
                  Running Aravanta CLI on macOS
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Works in macOS Terminal, iTerm2, and VS Code terminal on both Apple Silicon (M1/M2/M3/M4) and Intel.
                </p>
              </div>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-mono font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                    <span>Step 1: One-Line Global Install (Terminal)</span>
                    <span className="text-[10px] text-emerald-500 uppercase tracking-wide">Recommended</span>
                  </label>
                  <div className="relative">
                    <pre className="p-3 bg-slate-900 text-emerald-400 font-mono text-xs rounded-xl overflow-x-auto border border-slate-800">
                      curl -fsSL {origin}/install.sh | bash
                    </pre>
                    <button
                      onClick={() => copyToClipboard(`curl -fsSL ${origin}/install.sh | bash`, 'm-install')}
                      className="absolute right-2 top-2 p-1.5 bg-slate-800 hover:bg-slate-700 rounded text-slate-300 text-xs"
                    >
                      {copiedId === 'm-install' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-mono font-bold text-slate-700 dark:text-slate-300">
                    Step 2: Verify Status & Connect
                  </label>
                  <div className="relative">
                    <pre className="p-3 bg-slate-900 text-emerald-400 font-mono text-xs rounded-xl overflow-x-auto border border-slate-800">
{`aravanta --version
aravanta status`}
                    </pre>
                    <button
                      onClick={() => copyToClipboard('aravanta --version\naravanta status', 'm-status')}
                      className="absolute right-2 top-2 p-1.5 bg-slate-800 hover:bg-slate-700 rounded text-slate-300 text-xs"
                    >
                      {copiedId === 'm-status' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-mono font-bold text-slate-700 dark:text-slate-300">
                    Step 3: Sign in and use the CLI
                  </label>
                  <div className="relative">
                    <pre className="p-3 bg-slate-900 text-emerald-400 font-mono text-xs rounded-xl overflow-x-auto border border-slate-800">
{`# Authenticate
aravanta auth login --email ${user?.email || 'your-email@example.com'}

# List and create virtual machines
aravanta compute list

# A create request can incur charges and requires a configured provider
aravanta compute create --name prod-api-01 --instance-type arv.medium --disk-gb 50 --confirm
aravanta project list`}
                    </pre>
                    <button
                      onClick={() => copyToClipboard(`aravanta auth login --email ${user?.email || 'your-email@example.com'}`, 'm-auth')}
                      className="absolute right-2 top-2 p-1.5 bg-slate-800 hover:bg-slate-700 rounded text-slate-300 text-xs"
                    >
                      {copiedId === 'm-auth' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </div>

              {/* Contributor Section */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="font-bold text-slate-700 dark:text-slate-300">Source Contributor? </span>
                In the clone repo, use <code className="px-1 py-0.5 bg-slate-100 dark:bg-slate-800 rounded font-mono text-brandGold-500">pip install -e cli</code>.
              </div>
            </div>
          )}

          {/* Linux Instructions */}
          {selectedOS === 'linux' && (
            <div className="bg-white dark:bg-[#0F2038] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 space-y-5">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Server className="w-4 h-4 text-emerald-500" />
                  Running Aravanta CLI on Linux & CI/CD
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Linux distributions and CI runners with Bash and Python 3.8 or newer.
                </p>
              </div>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-mono font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                    <span>Step 1: One-Line Global Install</span>
                    <span className="text-[10px] text-emerald-500 uppercase tracking-wide">Recommended</span>
                  </label>
                  <div className="relative">
                    <pre className="p-3 bg-slate-900 text-emerald-400 font-mono text-xs rounded-xl overflow-x-auto border border-slate-800">
                      curl -fsSL {origin}/install.sh | bash
                    </pre>
                    <button
                      onClick={() => copyToClipboard(`curl -fsSL ${origin}/install.sh | bash`, 'l-install')}
                      className="absolute right-2 top-2 p-1.5 bg-slate-800 hover:bg-slate-700 rounded text-slate-300 text-xs"
                    >
                      {copiedId === 'l-install' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-mono font-bold text-slate-700 dark:text-slate-300">
                    Step 2: Verify the install
                  </label>
                  <pre className="p-3 bg-slate-900 text-emerald-400 font-mono text-xs rounded-xl overflow-x-auto border border-slate-800">
{`aravanta --version
aravanta status`}
                  </pre>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-mono font-bold text-slate-700 dark:text-slate-300">
                    Step 3: Sign in
                  </label>
                  <div className="relative">
                    <pre className="p-3 bg-slate-900 text-emerald-400 font-mono text-xs rounded-xl overflow-x-auto border border-slate-800">
{`aravanta auth login --email ${user?.email || 'your-email@example.com'}
aravanta whoami
aravanta compute list`}
                    </pre>
                    <button
                      onClick={() => copyToClipboard(`aravanta auth login --email ${user?.email || 'your-email@example.com'}`, 'l-auth')}
                      className="absolute right-2 top-2 p-1.5 bg-slate-800 hover:bg-slate-700 rounded text-slate-300 text-xs"
                    >
                      {copiedId === 'l-auth' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-mono font-bold text-slate-700 dark:text-slate-300">
                    Step 4: Optional CI/CD usage
                  </label>
                  <pre className="p-3 bg-slate-900 text-emerald-400 font-mono text-xs rounded-xl overflow-x-auto border border-slate-800">
{`# Configure ARAVANTA_TOKEN in your CI provider's secret store.
# Inject it as an environment variable; do not commit or print it.
export ARAVANTA_API_URL="https://acos-api.yashbaviskar.me"
aravanta whoami
aravanta compute list --output json
aravanta project list --output json`}
                  </pre>
                </div>
              </div>

              {/* Contributor Section */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="font-bold text-slate-700 dark:text-slate-300">Developer / Contributor: </span>
                In the clone repo: <code className="px-1 py-0.5 bg-slate-100 dark:bg-slate-800 rounded font-mono text-brandGold-500">pip install -e cli</code>.
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F2038] p-4 sm:p-5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Uninstall (all operating systems)</h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Run in the same terminal after installation. Configuration and saved credentials are kept unless you explicitly purge them.
            </p>
            <div className="relative mt-3">
              <pre className="p-3 pr-12 bg-slate-900 text-emerald-400 font-mono text-xs rounded-xl overflow-x-auto border border-slate-800">
{`aravanta uninstall --confirm
# Optional: also remove saved configuration and credentials
aravanta uninstall --confirm --purge-config`}
              </pre>
              <button
                onClick={() => copyToClipboard('aravanta uninstall --confirm', 'uninstall-cli')}
                className="absolute right-2 top-2 p-1.5 bg-slate-800 hover:bg-slate-700 rounded text-slate-300 text-xs"
                title="Copy uninstall command"
              >
                {copiedId === 'uninstall-cli' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 3: COMMAND REFERENCE */}
      {activeView === 'reference' && (
        <div className="bg-white dark:bg-[#0F2038] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-6">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Code2 className="w-4 h-4 text-brandGold-500" />
              Common Aravanta CLI Commands
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Commands that return data support table, <code className="px-1 py-0.5 bg-slate-100 dark:bg-slate-800 rounded text-brandGold-500">--output json</code>, or <code className="px-1 py-0.5 bg-slate-100 dark:bg-slate-800 rounded text-brandGold-500">--output yaml</code>.
              Replace placeholders like <code className="font-mono">&lt;id&gt;</code> with values from your account.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              {
                category: 'Authentication & Session',
                commands: [
                  { cmd: 'aravanta auth login --email <email>', desc: 'Log in with credentials' },
                  { cmd: 'aravanta auth token', desc: 'Enter a token at the hidden prompt' },
                  { cmd: 'aravanta auth token --stdin', desc: 'Read a token from standard input' },
                  { cmd: 'aravanta whoami', desc: 'Display active user, role, and tenant' },
                  { cmd: 'aravanta status', desc: 'Check backend latency and connection health' },
                  { cmd: 'aravanta auth logout', desc: 'Clear local credentials' },
                ]
              },
              {
                category: 'Compute & Workloads',
                commands: [
                  { cmd: 'aravanta compute list', desc: 'List compute instances returned by the API' },
                  { cmd: 'aravanta compute create --name <name> --instance-type arv.medium --disk-gb 50 --confirm', desc: 'Request compute provisioning; provider setup required' },
                  { cmd: 'aravanta compute stop <id> --confirm', desc: 'Request stopping an instance' },
                  { cmd: 'aravanta compute start <id> --confirm', desc: 'Request starting an instance' },
                  { cmd: 'aravanta compute restart <id> --confirm', desc: 'Request rebooting an instance' },
                  { cmd: 'aravanta compute delete <id> --confirm', desc: 'Request instance deletion' },
                ]
              },
              {
                category: 'Organizations & Projects',
                commands: [
                  { cmd: 'aravanta org list', desc: 'List accessible organizations' },
                  { cmd: 'aravanta org create --name <name>', desc: 'Create a new cloud organization' },
                  { cmd: 'aravanta org switch --org-id <id>', desc: 'Set default organization' },
                  { cmd: 'aravanta project list', desc: 'List cloud projects' },
                  { cmd: 'aravanta project create --name <name>', desc: 'Create a new project' },
                ]
              },
              {
                category: 'Unified Resources & Formats',
                commands: [
                  { cmd: 'aravanta resource list', desc: 'List control-plane registry records' },
                  { cmd: 'aravanta resource list --type compute', desc: 'Filter registry records by type' },
                  { cmd: 'aravanta compute list --output json', desc: 'Output in raw JSON format' },
                  { cmd: 'aravanta compute list --output yaml', desc: 'Output in YAML format' },
                  { cmd: 'aravanta --version', desc: 'Print CLI version' },
                  { cmd: 'aravanta uninstall --confirm', desc: 'Remove the CLI; keeps config unless --purge-config is added' },
                ]
              },
              {
                category: 'Explore every command group',
                commands: [
                  { cmd: 'aravanta --help', desc: 'Show all top-level command groups' },
                  { cmd: 'aravanta <group> --help', desc: 'Show the commands and options for compute, org, project, functions, vault, events, DNS, billing, and more' },
                  { cmd: 'aravanta functions --help', desc: 'Show serverless commands and options' },
                  { cmd: 'aravanta vault --help', desc: 'Show secrets and key commands' },
                  { cmd: 'aravanta events --help', desc: 'Show queue and topic commands' },
                  { cmd: 'aravanta dns --help', desc: 'Show DNS command groups' },
                  { cmd: 'aravanta billing --help', desc: 'Show account, usage, invoice, and payment commands' },
                ]
              },
            ].map((section) => (
              <div key={section.category} className="p-4 bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2.5">
                <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800 pb-1.5">
                  {section.category}
                </h4>
                <div className="space-y-2">
                  {section.commands.map((item) => (
                    <div key={item.cmd} className="space-y-0.5">
                      <div className="flex items-center justify-between">
                        <code className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">
                          {item.cmd}
                        </code>
                        <button
                          onClick={() => copyToClipboard(item.cmd, item.cmd)}
                          className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                          title="Copy command"
                        >
                          {copiedId === item.cmd ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{item.desc}</p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
