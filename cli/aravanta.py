#!/usr/bin/env python3
"""
Aravanta Cloud OS CLI (`aravanta`)
First-class, API-first command-line interface for managing Aravanta Cloud infrastructure.
Communicates strictly via REST API; never connects to the database directly.
Supports Windows (CMD, PowerShell), macOS, and Linux out of the box.
"""
import sys
import os
import time
import json
import argparse
import getpass
import tempfile
import ntpath
import urllib.request
import urllib.error
import urllib.parse
import re
from pathlib import Path
from typing import Dict, Any, Optional, List

VERSION = "2.0.0"
CONFIG_DIR = Path.home() / ".aravanta"
CONFIG_FILE = CONFIG_DIR / "config.json"

DEFAULT_API_URL = "https://acos-api.yashbaviskar.me"

class CLIError(Exception):
    """A user-facing CLI error without a Python traceback."""


# ─── Color & Formatting Helpers ──────────────────────────────────────────────

def _supports_color():
    if "NO_COLOR" in os.environ or not sys.stdout.isatty():
        return False
    if os.environ.get("TERM", "").lower() == "dumb":
        return False
    if sys.platform == "win32":
        os.system("")
    return True

_USE_COLOR = _supports_color()

def _c(text, code):
    return f'\033[{code}m{text}\033[0m' if _USE_COLOR else str(text)

def green(t): return _c(t, '32')
def red(t): return _c(t, '31')
def yellow(t): return _c(t, '33')
def cyan(t): return _c(t, '36')
def bold(t): return _c(t, '1')
def dim(t): return _c(t, '2')

def strip_ansi(s):
    return re.sub(r'\033\[[0-9;]*m', '', str(s))

def colorize_status(status):
    s = str(status).upper()
    if s in ("RUNNING", "ACTIVE", "HEALTHY", "SUCCESS", "BILLED"):
        return green(status)
    elif s in ("STOPPED", "DISABLED", "ERROR", "FAILED"):
        return red(status)
    elif s in ("PENDING", "DEPLOYING", "SCALING", "OPEN"):
        return yellow(status)
    return str(status)

def print_table(headers, rows):
    if not rows:
        print('No records found.')
        return
    col_widths = [
        max(
            len(str(header)),
            max(
                (len(strip_ansi(str(row[i] if i < len(row) else ""))) for row in rows),
                default=0,
            ),
        )
        for i, header in enumerate(headers)
    ]
    
    header_str = '  '.join(f'{str(h):<{col_widths[i]}}' for i, h in enumerate(headers))
    print(header_str)
    print('-' * len(strip_ansi(header_str)))
    
    for row in rows:
        formatted_row = []
        for i in range(len(headers)):
            val = str(row[i])
            visible_len = len(strip_ansi(val))
            padding = " " * (col_widths[i] - visible_len)
            formatted_row.append(val + padding)
        print('  '.join(formatted_row))

# ─── Config & API ────────────────────────────────────────────────────────────

def load_config() -> Dict[str, Any]:
    env_api_url = os.environ.get("ARAVANTA_API_URL")
    default_url = env_api_url or DEFAULT_API_URL
    cfg: Dict[str, Any] = {
        "api_url": default_url,
        "token": None,
        "active_org_id": None,
        "active_project_id": None,
        "user_email": None
    }
    if CONFIG_FILE.exists():
        try:
            with open(CONFIG_FILE, "r", encoding="utf-8") as f:
                saved = json.load(f)
        except (OSError, json.JSONDecodeError) as exc:
            raise CLIError(f"Could not read CLI configuration at {CONFIG_FILE}: {exc}") from exc
        if not isinstance(saved, dict):
            raise CLIError(f"CLI configuration at {CONFIG_FILE} must contain a JSON object.")
        cfg.update(saved)

    # Environment variables take precedence over config file
    if env_api_url:
        cfg["api_url"] = env_api_url
    if os.environ.get("ARAVANTA_TOKEN"):
        cfg["token"] = os.environ["ARAVANTA_TOKEN"]
    if os.environ.get("ARAVANTA_ORG_ID"):
        cfg["active_org_id"] = os.environ["ARAVANTA_ORG_ID"]
    if os.environ.get("ARAVANTA_PROJECT_ID"):
        cfg["active_project_id"] = os.environ["ARAVANTA_PROJECT_ID"]
    return cfg


def save_config(cfg: Dict[str, Any]) -> None:
    temp_path = None
    try:
        CONFIG_DIR.mkdir(mode=0o700, parents=True, exist_ok=True)
        if os.name != "nt":
            CONFIG_DIR.chmod(0o700)
        fd, temp_name = tempfile.mkstemp(prefix="config-", suffix=".tmp", dir=str(CONFIG_DIR))
        temp_path = Path(temp_name)
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(cfg, f, indent=2)
        if os.name != "nt":
            temp_path.chmod(0o600)
        os.replace(temp_path, CONFIG_FILE)
    except OSError as exc:
        raise CLIError(f"Could not save CLI configuration to {CONFIG_FILE}: {exc}") from exc
    finally:
        if temp_path and temp_path.exists():
            temp_path.unlink()


def api_request(
    method: str,
    path: str,
    body: Optional[Any] = None,
    api_url: Optional[str] = None,
    token: Optional[str] = None
) -> Any:
    cfg = load_config()
    base_url = (api_url or cfg.get("api_url") or DEFAULT_API_URL).rstrip("/")
    try:
        parsed_url = urllib.parse.urlsplit(base_url)
        hostname = parsed_url.hostname
        parsed_url.port
    except ValueError as exc:
        raise CLIError(f"Invalid API URL: {base_url!r}. Use an http:// or https:// URL.") from exc
    if parsed_url.scheme not in ("http", "https") or not hostname or parsed_url.username or parsed_url.password:
        raise CLIError(f"Invalid API URL: {base_url!r}. Use an http:// or https:// URL without credentials.")
    auth_token = token or cfg.get("token")

    url = f"{base_url}{path}"
    headers = {
        "Accept": "application/json",
        "User-Agent": f"aravanta-cli/{VERSION}"
    }
    if auth_token:
        headers["Authorization"] = f"Bearer {auth_token}"
    if cfg.get("active_org_id"):
        headers["x-organization-id"] = cfg["active_org_id"]
    if cfg.get("active_project_id"):
        headers["x-project-id"] = cfg["active_project_id"]

    data_bytes = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        data_bytes = json.dumps(body).encode("utf-8")

    req = urllib.request.Request(url, data=data_bytes, headers=headers, method=method)

    retryable_method = method.upper() in ("GET", "HEAD", "OPTIONS")
    max_attempts = 3 if retryable_method else 1
    for attempt in range(max_attempts):
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                content = resp.read().decode("utf-8")
                if not content:
                    return None
                try:
                    return json.loads(content)
                except json.JSONDecodeError:
                    return content
        except urllib.error.HTTPError as err:
            err_body = err.read().decode("utf-8", errors="replace")
            try:
                parsed = json.loads(err_body)
            except json.JSONDecodeError:
                parsed = None

            if err.code >= 500:
                detail = f"Server returned HTTP {err.code} {err.reason or 'error'}."
            elif isinstance(parsed, dict):
                detail = parsed.get("detail") or parsed.get("message") or f"HTTP {err.code}"
                if isinstance(detail, list):
                    detail = "; ".join(
                        str(item.get("msg", item)) if isinstance(item, dict) else str(item)
                        for item in detail
                    )
            else:
                detail = err_body.strip() or f"HTTP {err.code} {err.reason or 'error'}"
            message = f"API request failed: {detail}"
            if err.code == 401:
                message += " Run 'aravanta auth login' to authenticate."
            raise CLIError(message) from err
        except urllib.error.URLError as err:
            if attempt < max_attempts - 1:
                time.sleep(0.5 * (2 ** attempt))
                continue
            raise CLIError(
                f"Could not reach Aravanta API at {base_url}: {err.reason}"
            ) from err
    raise CLIError("API request failed after retrying.")


def format_output(data: Any, format_type: str = "table") -> None:
    if format_type == "json":
        print(json.dumps(data, indent=2))
        return

    if format_type == "yaml":
        def _yaml_scalar(value):
            if value is None:
                return "null"
            if isinstance(value, bool):
                return "true" if value else "false"
            if isinstance(value, (int, float)):
                return json.dumps(value)
            if isinstance(value, (dict, list)):
                return json.dumps(value, ensure_ascii=False)
            return json.dumps(str(value), ensure_ascii=False)

        def _to_yaml(obj, indent=0):
            prefix = "  " * indent
            if isinstance(obj, dict):
                if not obj:
                    print(f"{prefix}{{}}")
                    return
                for k, v in obj.items():
                    key = json.dumps(str(k), ensure_ascii=False)
                    if isinstance(v, (dict, list)) and v:
                        print(f"{prefix}{key}:")
                        _to_yaml(v, indent + 1)
                    else:
                        print(f"{prefix}{key}: {_yaml_scalar(v)}")
            elif isinstance(obj, list):
                if not obj:
                    print(f"{prefix}[]")
                    return
                for item in obj:
                    if isinstance(item, (dict, list)) and item:
                        print(f"{prefix}-")
                        _to_yaml(item, indent + 1)
                    else:
                        print(f"{prefix}- {_yaml_scalar(item)}")
            else:
                print(f"{prefix}{_yaml_scalar(obj)}")
        _to_yaml(data)
        return

    # Table format
    if isinstance(data, list):
        if not data:
            print("No records found.")
            return
        if isinstance(data[0], dict):
            keys = [k for k in data[0].keys() if k not in ("spec", "metadata", "tags", "env_vars", "result")]
            
            # calculate widths
            col_widths = {}
            for k in keys:
                max_w = len(k)
                for row in data:
                    v = str(row.get(k, ""))
                    if k.lower() == 'status': v = colorize_status(v)
                    max_w = max(max_w, len(strip_ansi(v)))
                col_widths[k] = max_w
                
            header_str = "  ".join(f"{bold(k.upper()):<{col_widths[k] + (len(bold(k.upper())) - len(strip_ansi(bold(k.upper()))))}}" for k in keys)
            print(header_str)
            print("-" * len(strip_ansi(header_str)))
            for row in data:
                row_str_parts = []
                for k in keys:
                    v = str(row.get(k, ''))
                    if k.lower() == 'status': v = colorize_status(v)
                    pad = " " * (col_widths[k] - len(strip_ansi(v)))
                    row_str_parts.append(v + pad)
                print("  ".join(row_str_parts))
        else:
            for item in data:
                print(f"- {item}")
    elif isinstance(data, dict):
        if not data:
            print("No data returned.")
            return
        for k, v in data.items():
            if isinstance(v, (dict, list)):
                print(f"{bold(k)}: {json.dumps(v)}")
            else:
                disp_v = colorize_status(v) if k.lower() == 'status' else v
                print(f"{bold(k):<25}: {disp_v}")
    else:
        print(data)


# ─── Command Handlers ────────────────────────────────────────────────────────

def cmd_init(args, cfg):
    print(bold(cyan("Welcome to Aravanta Cloud OS!")))
    print("Let's set up your CLI environment.\n")
    
    url = input(f"API URL [{DEFAULT_API_URL}]: ").strip()
    cfg["api_url"] = url if url else DEFAULT_API_URL
        
    print("\n" + bold("Authentication"))
    token = getpass.getpass("Paste your Aravanta JWT token (leave empty to login via email/password): ").strip()
    if token:
        args.auth_action = "token"
        args.token = token
        cmd_auth(args, cfg)
    else:
        args.auth_action = "login"
        args.email = None
        cmd_auth(args, cfg)
        
    print(green("\nInitialization complete! Run 'aravanta --help' to see available commands."))


def _windows_path_without_install(path_value, install_dir):
    normalized_install_dir = ntpath.normcase(ntpath.normpath(str(install_dir)))
    return ";".join(
        entry for entry in path_value.split(";")
        if ntpath.normcase(ntpath.normpath(entry.strip().strip('"'))) != normalized_install_dir
    )


def _remove_windows_user_path_entry(install_dir):
    try:
        import winreg
    except ImportError as exc:
        raise CLIError("Could not access the Windows user PATH registry value.") from exc

    try:
        with winreg.OpenKey(
            winreg.HKEY_CURRENT_USER,
            "Environment",
            0,
            winreg.KEY_QUERY_VALUE | winreg.KEY_SET_VALUE,
        ) as key:
            path_value, value_type = winreg.QueryValueEx(key, "Path")
            if not isinstance(path_value, str):
                raise CLIError("The Windows user PATH registry value is not text.")
            cleaned_path = _windows_path_without_install(path_value, install_dir)
            if cleaned_path != path_value:
                winreg.SetValueEx(key, "Path", 0, value_type, cleaned_path)
    except FileNotFoundError:
        return
    except OSError as exc:
        raise CLIError(f"Could not update the Windows user PATH: {exc}") from exc


def _remove_posix_path_entries(install_dir, home):
    injected_entries = {
        'export PATH="$HOME/.aravanta/bin:$PATH"',
        "export PATH=$HOME/.aravanta/bin:$PATH",
        f'export PATH="{install_dir}:$PATH"',
        f"export PATH={install_dir}:$PATH",
    }
    for profile_name in (".zshrc", ".bashrc", ".profile"):
        profile = home / profile_name
        if not profile.is_file():
            continue
        try:
            lines = profile.read_text(encoding="utf-8").splitlines(keepends=True)
            cleaned_lines = [
                line for line in lines
                if line.rstrip("\r\n").strip() not in injected_entries
            ]
            if len(cleaned_lines) != len(lines):
                profile.write_text("".join(cleaned_lines), encoding="utf-8")
        except OSError as exc:
            raise CLIError(f"Could not update shell profile {profile}: {exc}") from exc


def _remove_posix_system_link(install_dir):
    link = Path("/usr/local/bin/aravanta")
    if not link.is_symlink():
        return
    try:
        if link.resolve(strict=False) == (install_dir / "aravanta").resolve(strict=False):
            link.unlink()
    except OSError as exc:
        raise CLIError(f"Could not remove CLI symlink {link}: {exc}") from exc


def cmd_uninstall(args):
    if not args.confirm:
        raise CLIError("Uninstall removes CLI files. Re-run with --confirm.")

    install_dir = CONFIG_DIR / "bin"
    if sys.platform == "win32":
        filenames = ("aravanta.py", "aravanta.cmd", "aravanta.ps1")
    else:
        filenames = ("aravanta",)
        _remove_posix_system_link(install_dir)

    for filename in filenames:
        target = install_dir / filename
        if target.is_file() or target.is_symlink():
            try:
                target.unlink()
            except OSError as exc:
                raise CLIError(f"Could not remove CLI file {target}: {exc}") from exc
        elif target.exists():
            raise CLIError(f"Refusing to remove non-file CLI path: {target}")

    if sys.platform == "win32":
        _remove_windows_user_path_entry(install_dir)
    else:
        _remove_posix_path_entries(install_dir, CONFIG_DIR.parent)

    if args.purge_config and CONFIG_FILE.exists():
        try:
            CONFIG_FILE.unlink()
            if not any(CONFIG_DIR.iterdir()):
                CONFIG_DIR.rmdir()
        except OSError as exc:
            raise CLIError(f"Could not remove CLI configuration {CONFIG_FILE}: {exc}") from exc

    print(green("Aravanta CLI uninstalled successfully."))
    if args.purge_config:
        print("CLI configuration and saved credentials were removed.")
    else:
        print(f"Configuration was kept at {CONFIG_FILE}.")
    print("Open a new terminal to apply PATH changes.")


def cmd_doctor(args, cfg):
    print(bold("Aravanta Cloud OS Diagnostics\n"))
    checks = []

    checks.append(("Configuration File", "OK" if CONFIG_FILE.exists() else "USING DEFAULTS"))
    import socket
    url = cfg.get("api_url", DEFAULT_API_URL)
    parsed = urllib.parse.urlparse(url)
    try:
        if not parsed.hostname or parsed.scheme not in ("http", "https"):
            raise CLIError(f"Invalid API URL: {url}")
        host = parsed.hostname
        port = parsed.port or (443 if parsed.scheme == "https" else 80)
        t0 = time.time()
        socket.create_connection((host, port), timeout=5)
        lat = int((time.time() - t0) * 1000)
        checks.append(("DNS & Connectivity", f"OK ({lat}ms)"))
    except (OSError, ValueError, CLIError) as e:
        checks.append(("DNS & Connectivity", f"FAILED ({e})"))

    try:
        health = api_request("GET", "/health", api_url=url)
        service_status = health.get("status", "UNKNOWN") if isinstance(health, dict) else "UNKNOWN"
        checks.append(("API Health", str(service_status)))
    except CLIError as exc:
        checks.append(("API Health", f"FAILED ({exc})"))

    if cfg.get("token"):
        try:
            api_request("GET", "/api/v1/auth/me", api_url=url, token=cfg["token"])
            checks.append(("Authentication", "OK (Token Valid)"))
        except CLIError as exc:
            checks.append(("Authentication", f"FAILED ({exc})"))
    else:
        checks.append(("Authentication", "NOT CONFIGURED"))
        
    for name, status in checks:
        if "FAILED" in status or status.upper() in ("DEGRADED", "ERROR", "UNKNOWN"):
            print(f"{name:<25}: {red(status)}")
        elif status in ("NOT CONFIGURED", "USING DEFAULTS"):
            print(f"{name:<25}: {yellow(status)}")
        else:
            print(f"{name:<25}: {green(status)}")


def cmd_logs(args, cfg):
    params = {"limit": args.lines}
    if args.service:
        params["service"] = args.service
    if args.level:
        params["level"] = args.level
    if args.query:
        params["query"] = args.query
    query = urllib.parse.urlencode(params)
    res = api_request("GET", f"/api/v1/operations/logs?{query}", api_url=args.api_url)
    if args.output != "table":
        format_output(res, args.output)
        return
    logs = res.get("logs", []) if isinstance(res, dict) else res
    if not logs:
        print("No logs found.")
        return
    for log in logs:
        ts = log.get("timestamp", "")
        lvl = log.get("level", "INFO")
        msg = log.get("message", "")
        color_lvl = red(lvl) if lvl == "ERROR" else yellow(lvl) if lvl == "WARN" else cyan(lvl)
        print(f"[{dim(ts)}] {color_lvl}: {msg}")


def cmd_completion(args, cfg):
    commands = "init uninstall doctor completion logs auth whoami status org project resource compute functions vault events dns lb workflows billing"
    if args.shell == "bash":
        print(f"""_aravanta_complete() {{
  local current="${{COMP_WORDS[COMP_CWORD]}}"
  COMPREPLY=( $(compgen -W "{commands}" -- "$current") )
}}
complete -F _aravanta_complete aravanta""")
    elif args.shell == "zsh":
        print(f"""#compdef aravanta
_aravanta() {{
  local -a commands
  commands=({commands})
  _describe 'command' commands
}}
compdef _aravanta aravanta""")
    else:
        print(f"""$aravantaCommands = @('{commands.replace(" ", "','")}')
Register-ArgumentCompleter -Native -CommandName aravanta -ScriptBlock {{
    param($wordToComplete, $commandAst, $cursorPosition)
    $aravantaCommands |
        Where-Object {{ $_ -like "$wordToComplete*" }} |
        ForEach-Object {{ [System.Management.Automation.CompletionResult]::new($_, $_, 'ParameterValue', $_) }}
}}""")


def cmd_auth(args, cfg):
    action = getattr(args, "auth_action", None)
    if action == "login":
        email = args.email or input("Email: ")
        password = getpass.getpass("Password: ")
        resp = api_request("POST", "/api/v1/auth/login", {"email": email, "password": password}, api_url=args.api_url)
        if not isinstance(resp, dict):
            raise CLIError("Login response was not a JSON object.")
        if resp.get("is_mfa_required"):
            raise CLIError("MFA is required. Complete MFA sign-in in the web console, then authenticate with a token.")
        token = resp.get("access_token")
        if not token:
            raise CLIError("Login response did not contain an access token.")
        cfg["token"] = token
        cfg["user_email"] = resp.get("email") or email
        save_config(cfg)
        print(green(f"[SUCCESS] Authenticated as {cfg['user_email']}"))

    elif action == "token":
        token = getattr(args, "token", None)
        if not token:
            token = sys.stdin.readline().strip() if getattr(args, "stdin", False) else getpass.getpass("Paste Aravanta JWT token: ").strip()
        if not token:
            raise CLIError("Token cannot be empty.")
        resp = api_request("GET", "/api/v1/auth/me", token=token, api_url=args.api_url)
        if not isinstance(resp, dict):
            raise CLIError("Identity response was not a JSON object.")
        cfg["token"] = token
        cfg["user_email"] = resp.get("email")
        save_config(cfg)
        print(green(f"[SUCCESS] Token validated. Authenticated as {resp.get('email')} ({resp.get('role')})"))

    elif action == "logout":
        cfg["token"] = None
        cfg["user_email"] = None
        cfg["active_org_id"] = None
        cfg["active_project_id"] = None
        save_config(cfg)
        print(green("Logged out successfully."))
    elif action == "whoami":
        cmd_whoami(args, cfg)


def cmd_whoami(args, cfg):
    if not cfg.get("token"):
        raise CLIError("Not logged in. Run 'aravanta auth login' or 'aravanta auth token'.")
    resp = api_request("GET", "/api/v1/auth/me", api_url=getattr(args, "api_url", None))
    if not isinstance(resp, dict):
        raise CLIError("Identity response was not a JSON object.")
    resp["active_org_id"] = cfg.get("active_org_id")
    resp["active_project_id"] = cfg.get("active_project_id")
    format_output(resp, getattr(args, "output", "table"))


def cmd_status(args, cfg):
    base_url = (getattr(args, "api_url", None) or cfg.get("api_url") or DEFAULT_API_URL).rstrip("/")
    t0 = time.time()
    health = api_request("GET", "/health", api_url=base_url)
    if not isinstance(health, dict) or not health.get("status"):
        raise CLIError("Health endpoint returned no status.")
    lat = int((time.time() - t0) * 1000)
    status_info = {
        "platform": "Aravanta Cloud OS",
        "backend_url": base_url,
        "status": health["status"],
        "database": health.get("database", "not reported"),
        "latency_ms": lat,
        "authenticated": bool(cfg.get("token")),
        "active_user": cfg.get("user_email") or "None",
        "active_org": cfg.get("active_org_id") or "None",
        "active_project": cfg.get("active_project_id") or "None",
    }
    format_output(status_info, getattr(args, "output", "table"))


def _require_confirmation(args, operation):
    if not getattr(args, "confirm", False):
        raise CLIError(f"{operation} can affect live resources. Re-run with --confirm.")


def _parse_json_argument(value, label):
    try:
        return json.loads(value)
    except json.JSONDecodeError as exc:
        raise CLIError(f"{label} must be valid JSON: {exc.msg} at column {exc.colno}.") from exc


def cmd_org(args, cfg):
    action = args.org_action
    if action in ("list", "ls"):
        orgs = api_request("GET", "/api/v1/organizations", api_url=args.api_url)
        for o in orgs:
            if o.get("id") == cfg.get("active_org_id"):
                o["active"] = "*"
        format_output(orgs, args.output)
    elif action == "create":
        org = api_request("POST", "/api/v1/organizations", {"name": args.name, "slug": args.slug}, api_url=args.api_url)
        print(green(f"Created organization {org['name']} ({org['id']})"))
        if not cfg.get("active_org_id"):
            cfg["active_org_id"] = org["id"]
            save_config(cfg)
    elif action == "switch":
        cfg["active_org_id"] = args.org_id
        save_config(cfg)
        print(green(f"Switched active organization to {args.org_id}"))


def cmd_project(args, cfg):
    action = args.project_action
    if action in ("list", "ls"):
        org_id = args.org_id or cfg.get("active_org_id")
        query = urllib.parse.urlencode({"organization_id": org_id}) if org_id else ""
        path = f"/api/v1/projects?{query}" if query else "/api/v1/projects"
        prjs = api_request("GET", path, api_url=args.api_url)
        for p in prjs:
            if p.get("id") == cfg.get("active_project_id"):
                p["active"] = "*"
        format_output(prjs, args.output)
    elif action == "create":
        org_id = args.org_id or cfg.get("active_org_id")
        if not org_id:
            raise CLIError("Missing --org-id and no active organization is set.")
        prj = api_request(
            "POST",
            "/api/v1/projects",
            {
                "organization_id": org_id,
                "name": args.name,
                "description": args.description or ""
            },
            api_url=args.api_url
        )
        print(green(f"Created project {prj['name']} ({prj['id']})"))
        if not cfg.get("active_project_id"):
            cfg["active_project_id"] = prj["id"]
            save_config(cfg)
    elif action == "switch":
        cfg["active_project_id"] = args.project_id
        save_config(cfg)
        print(green(f"Switched active project to {args.project_id}"))


def cmd_resource(args, cfg):
    action = args.res_action
    if action in ("list", "ls"):
        params = {}
        prj_id = args.project or cfg.get("active_project_id")
        if prj_id:
            params["project_id"] = prj_id
        if args.type:
            params["type"] = args.type
        if args.status:
            params["status"] = args.status
        query = urllib.parse.urlencode(params)
        path = f"/api/v1/resources?{query}" if query else "/api/v1/resources"
        res = api_request("GET", path, api_url=args.api_url)
        format_output(res, args.output)
    elif action == "get":
        resource_id = urllib.parse.quote(args.resource_id, safe="")
        res = api_request("GET", f"/api/v1/resources/{resource_id}", api_url=args.api_url)
        format_output(res, args.output)


def cmd_compute(args, cfg):
    action = args.compute_action
    if action in ("list", "ls"):
        params = {}
        if args.region:
            params["region"] = args.region
        if args.status:
            params["status"] = args.status
        query = urllib.parse.urlencode(params)
        path = "/api/v1/compute/instances" + (f"?{query}" if query else "")
        format_output(api_request("GET", path, api_url=args.api_url), args.output)
    elif action == "get":
        resource_id = urllib.parse.quote(args.resource_id, safe="")
        res = api_request("GET", f"/api/v1/compute/instances/{resource_id}", api_url=args.api_url)
        format_output(res, args.output)
    elif action == "create":
        if not args.confirm:
            raise CLIError("Compute creation may provision billable infrastructure. Re-run with --confirm.")
        body = {
            "name": args.name,
            "instance_type": args.instance_type,
            "os_image": args.image,
            "region": args.region or "arv-us-east-1",
            "disk_gb": args.disk_gb,
            "provider": args.provider,
        }
        res = api_request("POST", "/api/v1/compute/instances", body, api_url=args.api_url)
        format_output(res, args.output)
    elif action in ("start", "stop", "restart", "delete"):
        if not args.confirm:
            raise CLIError(f"Compute {action} may affect live infrastructure. Re-run with --confirm.")
        instance_action = "terminate" if action == "delete" else "reboot" if action == "restart" else action
        resource_id = urllib.parse.quote(args.resource_id, safe="")
        res = api_request(
            "POST",
            f"/api/v1/compute/instances/{resource_id}/action",
            {"action": instance_action},
            api_url=args.api_url,
        )
        format_output(res, args.output)


def cmd_functions(args, cfg):
    action = args.func_action
    if action == "list":
        res = api_request("GET", "/api/v1/functions", api_url=args.api_url)
        format_output(res, args.output)
    elif action == "create":
        _require_confirmation(args, "Creating a function")
        body = {
            "name": args.name, "runtime": args.runtime, "handler": args.handler,
            "memory_mb": args.memory, "timeout_seconds": args.timeout
        }
        res = api_request("POST", "/api/v1/functions", body, api_url=args.api_url)
        print(green(f"Created function {res.get('name')} ({res.get('id')})"))
    elif action == "get":
        function_id = urllib.parse.quote(args.function_id, safe="")
        res = api_request("GET", f"/api/v1/functions/{function_id}", api_url=args.api_url)
        format_output(res, args.output)
    elif action == "invoke":
        _require_confirmation(args, "Invoking a function")
        body = _parse_json_argument(args.payload, "Payload") if args.payload else {}
        function_id = urllib.parse.quote(args.function_id, safe="")
        res = api_request("POST", f"/api/v1/functions/{function_id}/invoke", body, api_url=args.api_url)
        format_output(res, args.output)
    elif action == "delete":
        _require_confirmation(args, "Deleting a function")
        function_id = urllib.parse.quote(args.function_id, safe="")
        api_request("DELETE", f"/api/v1/functions/{function_id}", api_url=args.api_url)
        print(green(f"Deleted function {args.function_id}"))
    elif action == "logs":
        function_id = urllib.parse.quote(args.function_id, safe="")
        res = api_request("GET", f"/api/v1/functions/{function_id}/invocations", api_url=args.api_url)
        format_output(res, args.output)
    elif action == "metrics":
        function_id = urllib.parse.quote(args.function_id, safe="")
        res = api_request("GET", f"/api/v1/functions/{function_id}/metrics", api_url=args.api_url)
        format_output(res, args.output)


def cmd_vault(args, cfg):
    action = args.vault_action
    if action == "secrets list":
        res = api_request("GET", "/api/v1/vault/secrets", api_url=args.api_url)
        format_output(res, args.output)
    elif action == "secrets create":
        _require_confirmation(args, "Creating a secret")
        value = getpass.getpass("Secret value: ")
        if not value:
            raise CLIError("Secret value cannot be empty.")
        body = {"name": args.name, "value": value}
        res = api_request("POST", "/api/v1/vault/secrets", body, api_url=args.api_url)
        print(green(f"Created secret {res.get('name')} ({res.get('id')})"))
    elif action == "secrets get":
        secret_id = urllib.parse.quote(args.secret_id, safe="")
        res = api_request("GET", f"/api/v1/vault/secrets/{secret_id}", api_url=args.api_url)
        format_output(res, args.output)
    elif action == "secrets rotate":
        _require_confirmation(args, "Rotating a secret")
        value = getpass.getpass("New secret value: ")
        if not value:
            raise CLIError("Secret value cannot be empty.")
        secret_id = urllib.parse.quote(args.secret_id, safe="")
        res = api_request("POST", f"/api/v1/vault/secrets/{secret_id}/rotate", {"value": value}, api_url=args.api_url)
        print(green(f"Rotated secret {args.secret_id}"))
    elif action == "secrets delete":
        _require_confirmation(args, "Deleting a secret")
        secret_id = urllib.parse.quote(args.secret_id, safe="")
        api_request("DELETE", f"/api/v1/vault/secrets/{secret_id}", api_url=args.api_url)
        print(green(f"Deleted secret {args.secret_id}"))
    elif action == "keys list":
        res = api_request("GET", "/api/v1/vault/keys", api_url=args.api_url)
        format_output(res, args.output)
    elif action == "keys create":
        _require_confirmation(args, "Creating an encryption key")
        body = {"name": args.name, "algorithm": args.algorithm}
        res = api_request("POST", "/api/v1/vault/keys", body, api_url=args.api_url)
        print(green(f"Created key {res.get('name')} ({res.get('id')})"))
    elif action == "keys encrypt":
        body = {"data": args.plaintext}
        key_id = urllib.parse.quote(args.key_id, safe="")
        res = api_request("POST", f"/api/v1/vault/keys/{key_id}/encrypt", body, api_url=args.api_url)
        format_output(res, args.output)
    elif action == "keys decrypt":
        body = {"data": args.ciphertext}
        key_id = urllib.parse.quote(args.key_id, safe="")
        res = api_request("POST", f"/api/v1/vault/keys/{key_id}/decrypt", body, api_url=args.api_url)
        format_output(res, args.output)
    elif action == "audit-log":
        res = api_request("GET", "/api/v1/vault/audit-log", api_url=args.api_url)
        format_output(res, args.output)


def cmd_events(args, cfg):
    action = args.events_action
    if action == "queues list":
        res = api_request("GET", "/api/v1/events/queues", api_url=args.api_url)
        format_output(res, args.output)
    elif action == "queues create":
        _require_confirmation(args, "Creating a queue")
        body = {"name": args.name, "queue_type": args.type}
        res = api_request("POST", "/api/v1/events/queues", body, api_url=args.api_url)
        print(green(f"Created queue {res.get('name')} ({res.get('id')})"))
    elif action == "queues send":
        body = {"body": json.dumps(_parse_json_argument(args.body, "Message body"))}
        queue_id = urllib.parse.quote(args.queue_id, safe="")
        res = api_request("POST", f"/api/v1/events/queues/{queue_id}/messages", body, api_url=args.api_url)
        format_output(res, args.output)
    elif action == "queues receive":
        queue_id = urllib.parse.quote(args.queue_id, safe="")
        res = api_request("GET", f"/api/v1/events/queues/{queue_id}/messages", api_url=args.api_url)
        format_output(res, args.output)
    elif action == "queues purge":
        _require_confirmation(args, "Purging a queue")
        queue_id = urllib.parse.quote(args.queue_id, safe="")
        api_request("POST", f"/api/v1/events/queues/{queue_id}/purge", api_url=args.api_url)
        print(green(f"Purged queue {args.queue_id}"))
    elif action == "queues delete":
        _require_confirmation(args, "Deleting a queue")
        queue_id = urllib.parse.quote(args.queue_id, safe="")
        api_request("DELETE", f"/api/v1/events/queues/{queue_id}", api_url=args.api_url)
        print(green(f"Deleted queue {args.queue_id}"))
    elif action == "topics list":
        res = api_request("GET", "/api/v1/events/topics", api_url=args.api_url)
        format_output(res, args.output)
    elif action == "topics create":
        _require_confirmation(args, "Creating a topic")
        res = api_request("POST", "/api/v1/events/topics", {"name": args.name}, api_url=args.api_url)
        print(green(f"Created topic {res.get('name')} ({res.get('id')})"))
    elif action == "topics publish":
        body = {"message": json.dumps(_parse_json_argument(args.message, "Topic message"))}
        topic_id = urllib.parse.quote(args.topic_id, safe="")
        res = api_request("POST", f"/api/v1/events/topics/{topic_id}/publish", body, api_url=args.api_url)
        format_output(res, args.output)


def cmd_dns(args, cfg):
    action = args.dns_action
    if action == "zones list":
        res = api_request("GET", "/api/v1/dns/zones", api_url=args.api_url)
        format_output(res, args.output)
    elif action == "zones create":
        _require_confirmation(args, "Creating a DNS zone")
        res = api_request("POST", "/api/v1/dns/zones", {"domain_name": args.domain}, api_url=args.api_url)
        format_output(res, args.output)
    elif action == "records list":
        zone_id = urllib.parse.quote(args.zone_id, safe="")
        res = api_request("GET", f"/api/v1/dns/zones/{zone_id}/records", api_url=args.api_url)
        format_output(res, args.output)
    elif action == "records create":
        _require_confirmation(args, "Creating a DNS record")
        body = {
            "record_type": args.type,
            "record_name": args.name,
            "record_value": args.value,
            "ttl": args.ttl,
        }
        zone_id = urllib.parse.quote(args.zone_id, safe="")
        res = api_request("POST", f"/api/v1/dns/zones/{zone_id}/records", body, api_url=args.api_url)
        format_output(res, args.output)
    elif action == "records delete":
        _require_confirmation(args, "Deleting a DNS record")
        record_id = urllib.parse.quote(args.record_id, safe="")
        api_request("DELETE", f"/api/v1/dns/records/{record_id}", api_url=args.api_url)
        print(green(f"Deleted record {args.record_id} from zone {args.zone_id}"))


def cmd_lb(args, cfg):
    action = args.lb_action
    if action == "list":
        res = api_request("GET", "/api/v1/network/load-balancers", api_url=args.api_url)
        format_output(res, args.output)
    elif action == "create":
        _require_confirmation(args, "Creating a load balancer registry entry")
        body = {
            "name": args.name,
            "lb_type": args.type,
            "protocol": args.protocol,
            "port": args.port,
            "target_port": args.target_port,
            "vpc_id": args.vpc_id,
        }
        format_output(
            api_request("POST", "/api/v1/network/load-balancers", body, api_url=args.api_url),
            args.output,
        )


def cmd_workflows(args, cfg):
    res = api_request("GET", "/api/v1/operations/automation/workflows", api_url=args.api_url)
    format_output(res, args.output)


def cmd_billing(args, cfg):
    action = args.billing_action
    if action == "account":
        res = api_request("GET", "/api/v1/billing/account", api_url=args.api_url)
        format_output(res, args.output)
    elif action == "usage":
        params = {}
        if args.project:
            params["project_id"] = args.project
        if getattr(args, "status", None):
            params["status"] = args.status
        query = urllib.parse.urlencode(params)
        query_str = f"?{query}" if query else ""
        res = api_request("GET", f"/api/v1/billing/usage{query_str}", api_url=args.api_url)
        format_output(res, args.output)
    elif action == "estimate":
        res = api_request("GET", "/api/v1/billing/estimate", api_url=args.api_url)
        format_output(res, args.output)
    elif action in ("invoices", "list"):
        res = api_request("GET", "/api/v1/billing/invoices", api_url=args.api_url)
        format_output(res, args.output)
    elif action == "pay":
        _require_confirmation(args, "Paying an invoice")
        body = {
            "invoice_id": args.invoice_id,
            "provider": args.provider,
            "payment_method": args.method
        }
        res = api_request("POST", "/api/v1/billing/pay", body, api_url=args.api_url)
        format_output(res, args.output)
    elif action == "close-period":
        _require_confirmation(args, "Closing a billing period")
        res = api_request(
            "POST",
            "/api/v1/billing/invoices/generate",
            {"payment_method": args.method},
            api_url=args.api_url,
        )
        format_output(res, args.output)


# ─── Parser Setup ────────────────────────────────────────────────────────────

class AravantaArgumentParser(argparse.ArgumentParser):
    def print_help(self, file=None):
        print(bold(cyan(f"Aravanta Cloud OS CLI (v{VERSION})")))
        print("First-class, API-first command-line interface for managing Aravanta Cloud.\n")
        print(bold("Core Commands:"))
        print(f"  {cyan('init'):<15} Initialize CLI and workspace")
        print(f"  {cyan('uninstall'):<15} Remove the CLI from this computer")
        print(f"  {cyan('auth'):<15} Manage authentication")
        print(f"  {cyan('whoami'):<15} Show active authenticated user")
        print(f"  {cyan('status'):<15} Inspect platform API connectivity")
        print(f"  {cyan('doctor'):<15} Connectivity diagnostics")
        print(f"  {cyan('completion'):<15} Generate shell completion scripts\n")
        
        print(bold("Infrastructure & Services:"))
        print(f"  {cyan('org'):<15} Manage organizations")
        print(f"  {cyan('project'):<15} Manage projects")
        print(f"  {cyan('resource'):<15} Inspect registry records")
        print(f"  {cyan('compute'):<15} Virtual machines and compute")
        print(f"  {cyan('functions'):<15} Serverless functions")
        print(f"  {cyan('lb'):<15} Load balancers")
        print(f"  {cyan('dns'):<15} DNS management\n")
        
        print(bold("Data & Messaging:"))
        print(f"  {cyan('events'):<15} Event bus, queues, and topics")
        print(f"  {cyan('vault'):<15} Secrets and key management")
        print(f"  {cyan('workflows'):<15} List automation workflows\n")
        
        print(bold("Operations:"))
        print(f"  {cyan('logs'):<15} View resource logs")
        print(f"  {cyan('billing'):<15} Invoices, usage, and payments\n")
        
        print(dim("Run 'aravanta <command> --help' for details on a specific command."))

def build_parser() -> argparse.ArgumentParser:
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--api-url", default=argparse.SUPPRESS, help="Override Aravanta API endpoint")
    common.add_argument("--output", choices=["table", "json", "yaml"], default=argparse.SUPPRESS, help="Output format")
    common.add_argument("--json", action="store_true", default=argparse.SUPPRESS, help="Shortcut for --output json")
    common.add_argument("--project", default=argparse.SUPPRESS, help="Target project ID")
    common.add_argument("--region", default=argparse.SUPPRESS, help="Target region")
    common.add_argument("--confirm", action="store_true", default=argparse.SUPPRESS, help="Confirm a live or destructive operation")

    parser = AravantaArgumentParser(
        prog="aravanta",
        description="Aravanta Cloud OS — First-Class Cloud Computing CLI",
        parents=[common]
    )
    parser.add_argument("--version", action="version", version=f"aravanta-cli {VERSION}")

    subparsers = parser.add_subparsers(dest="command", parser_class=argparse.ArgumentParser)

    # Core
    subparsers.add_parser("init", help="Initialize CLI and workspace", parents=[common])
    p_uninstall = subparsers.add_parser("uninstall", help="Uninstall the Aravanta CLI", parents=[common])
    p_uninstall.add_argument("--purge-config", action="store_true", help="Also remove saved configuration and credentials")
    subparsers.add_parser("doctor", help="Connectivity diagnostics", parents=[common])
    p_comp = subparsers.add_parser("completion", help="Generate shell completion scripts", parents=[common])
    p_comp.add_argument("shell", choices=["bash", "zsh", "powershell"], help="Target shell")

    p_logs = subparsers.add_parser("logs", help="View resource logs", parents=[common])
    p_logs.add_argument("--service", help="Filter by service name")
    p_logs.add_argument("--query", help="Filter log messages")
    p_logs.add_argument("--level", choices=["ERROR", "WARN", "INFO", "DEBUG"], help="Filter by level")
    p_logs.add_argument("--lines", type=int, default=100, help="Maximum number of log entries")

    # Auth
    p_auth = subparsers.add_parser("auth", help="Manage authentication and sessions", parents=[common])
    p_auth_sub = p_auth.add_subparsers(dest="auth_action", required=True)
    p_login = p_auth_sub.add_parser("login", help="Log in with email and password", parents=[common])
    p_login.add_argument("--email", help="Account email")
    p_tok = p_auth_sub.add_parser("token", help="Authenticate directly with a JWT token", parents=[common])
    p_tok.add_argument("--stdin", action="store_true", help="Read the token from standard input")
    p_auth_sub.add_parser("logout", help="Log out of the current session", parents=[common])
    p_auth_sub.add_parser("whoami", help="Show the current authenticated identity", parents=[common])

    subparsers.add_parser("whoami", help="Display active authenticated user and session", parents=[common])
    subparsers.add_parser("status", help="Inspect platform API connectivity and health", parents=[common])

    # Org
    p_org = subparsers.add_parser("org", help="Manage organizations", parents=[common])
    p_org_sub = p_org.add_subparsers(dest="org_action", required=True)
    p_org_sub.add_parser("list", help="List organizations", parents=[common])
    p_org_sub.add_parser("ls", help="List organizations (alias)", parents=[common])
    p_org_create = p_org_sub.add_parser("create", help="Create an organization", parents=[common])
    p_org_create.add_argument("--name", required=True, help="Organization name")
    p_org_create.add_argument("--slug", help="Organization slug")
    p_org_sw = p_org_sub.add_parser("switch", help="Switch active organization", parents=[common])
    p_org_sw.add_argument("--org-id", required=True, help="Organization ID")

    # Project
    p_prj = subparsers.add_parser("project", help="Manage projects", parents=[common])
    p_prj_sub = p_prj.add_subparsers(dest="project_action", required=True)
    p_prj_list = p_prj_sub.add_parser("list", help="List projects", parents=[common])
    p_prj_list.add_argument("--org-id", help="Organization ID")
    p_prj_sub.add_parser("ls", help="List projects (alias)", parents=[common])
    p_prj_create = p_prj_sub.add_parser("create", help="Create a project", parents=[common])
    p_prj_create.add_argument("--name", required=True, help="Project name")
    p_prj_create.add_argument("--org-id", help="Parent organization ID")
    p_prj_create.add_argument("--description", help="Project description")
    p_prj_sw = p_prj_sub.add_parser("switch", help="Switch active project", parents=[common])
    p_prj_sw.add_argument("--project-id", required=True, help="Project ID")

    # Resource
    p_res = subparsers.add_parser("resource", help="Inspect control-plane registry records (not provisioning)", parents=[common])
    p_res_sub = p_res.add_subparsers(dest="res_action", required=True)
    p_res_list = p_res_sub.add_parser("list", help="List cloud resources", parents=[common])
    p_res_list.add_argument("--type", help="Filter by type (compute, storage, database, etc.)")
    p_res_list.add_argument("--status", help="Filter by status")
    p_res_sub.add_parser("ls", help="List cloud resources (alias)", parents=[common])
    p_res_get = p_res_sub.add_parser("get", help="Get resource details", parents=[common])
    p_res_get.add_argument("resource_id", help="Resource ID")
    # Compute
    p_comp = subparsers.add_parser("compute", help="Manage compute instances and workloads", parents=[common])
    p_comp_sub = p_comp.add_subparsers(dest="compute_action", required=True)
    p_comp_list = p_comp_sub.add_parser("list", help="List compute instances", parents=[common])
    p_comp_list.add_argument("--status", help="Filter by actual instance status")
    p_comp_ls = p_comp_sub.add_parser("ls", help="List compute instances (alias)", parents=[common])
    p_comp_ls.add_argument("--status", help="Filter by actual instance status")
    p_comp_get = p_comp_sub.add_parser("get", help="Get compute instance details", parents=[common])
    p_comp_get.add_argument("resource_id", help="Compute instance ID")
    p_comp_create = p_comp_sub.add_parser("create", help="Launch a compute instance", parents=[common])
    p_comp_create.add_argument("--name", required=True, help="Instance name")
    p_comp_create.add_argument("--instance-type", default="arv.medium", help="Provider instance type")
    p_comp_create.add_argument("--image", default="Ubuntu 22.04 LTS", help="OS Image")
    p_comp_create.add_argument("--disk-gb", type=int, default=50, help="Root disk size in GB")
    p_comp_create.add_argument("--provider", choices=["aws", "docker", "local"], help="Use a configured provider")
    for act in ("start", "stop", "restart", "delete"):
        p_act = p_comp_sub.add_parser(act, help=f"{act.capitalize()} a compute instance", parents=[common])
        p_act.add_argument("resource_id", help="Compute instance ID")

    # Functions
    p_func = subparsers.add_parser("functions", help="Manage Serverless Functions", parents=[common])
    p_func_sub = p_func.add_subparsers(dest="func_action", required=True)
    p_func_sub.add_parser("list", help="List functions", parents=[common])
    p_func_c = p_func_sub.add_parser("create", help="Create function", parents=[common])
    p_func_c.add_argument("--name", required=True)
    p_func_c.add_argument("--runtime", required=True)
    p_func_c.add_argument("--handler", required=True)
    p_func_c.add_argument("--memory", type=int, default=128)
    p_func_c.add_argument("--timeout", type=int, default=15)
    p_func_g = p_func_sub.add_parser("get", help="Get function", parents=[common])
    p_func_g.add_argument("function_id")
    p_func_i = p_func_sub.add_parser("invoke", help="Invoke function", parents=[common])
    p_func_i.add_argument("function_id")
    p_func_i.add_argument("--payload", help="JSON payload")
    p_func_d = p_func_sub.add_parser("delete", help="Delete function", parents=[common])
    p_func_d.add_argument("function_id")
    p_func_l = p_func_sub.add_parser("logs", help="Function invocations", parents=[common])
    p_func_l.add_argument("function_id")
    p_func_m = p_func_sub.add_parser("metrics", help="Function metrics", parents=[common])
    p_func_m.add_argument("function_id")

    # Vault
    p_vault = subparsers.add_parser("vault", help="Secrets & Key Management", parents=[common])
    p_vault_sub = p_vault.add_subparsers(dest="vault_action", required=True)
    p_vault_sub.add_parser("secrets list", help="List secrets", parents=[common])
    p_v_sc = p_vault_sub.add_parser("secrets create", help="Create secret", parents=[common])
    p_v_sc.add_argument("--name", required=True)
    p_v_sg = p_vault_sub.add_parser("secrets get", help="Get secret metadata", parents=[common])
    p_v_sg.add_argument("secret_id")
    p_v_sr = p_vault_sub.add_parser("secrets rotate", help="Rotate secret", parents=[common])
    p_v_sr.add_argument("secret_id")
    p_v_sd = p_vault_sub.add_parser("secrets delete", help="Delete secret", parents=[common])
    p_v_sd.add_argument("secret_id")
    p_vault_sub.add_parser("keys list", help="List keys", parents=[common])
    p_v_kc = p_vault_sub.add_parser("keys create", help="Create key", parents=[common])
    p_v_kc.add_argument("--name", required=True)
    p_v_kc.add_argument("--algorithm", default="AES-256-GCM")
    p_v_ke = p_vault_sub.add_parser("keys encrypt", help="Encrypt with key", parents=[common])
    p_v_ke.add_argument("key_id")
    p_v_ke.add_argument("--plaintext", required=True)
    p_v_kd = p_vault_sub.add_parser("keys decrypt", help="Decrypt with key", parents=[common])
    p_v_kd.add_argument("key_id")
    p_v_kd.add_argument("--ciphertext", required=True)
    p_vault_sub.add_parser("audit-log", help="Vault audit log", parents=[common])

    # Events
    p_evt = subparsers.add_parser("events", help="Event Bus & Queues", parents=[common])
    p_evt_sub = p_evt.add_subparsers(dest="events_action", required=True)
    p_evt_sub.add_parser("queues list", help="List queues", parents=[common])
    p_e_qc = p_evt_sub.add_parser("queues create", help="Create queue", parents=[common])
    p_e_qc.add_argument("--name", required=True)
    p_e_qc.add_argument("--type", choices=["STANDARD", "FIFO"], default="STANDARD")
    p_e_qs = p_evt_sub.add_parser("queues send", help="Send to queue", parents=[common])
    p_e_qs.add_argument("queue_id")
    p_e_qs.add_argument("--body", required=True, help="JSON message body")
    p_e_qr = p_evt_sub.add_parser("queues receive", help="Receive from queue", parents=[common])
    p_e_qr.add_argument("queue_id")
    p_e_qp = p_evt_sub.add_parser("queues purge", help="Purge queue", parents=[common])
    p_e_qp.add_argument("queue_id")
    p_e_qd = p_evt_sub.add_parser("queues delete", help="Delete queue", parents=[common])
    p_e_qd.add_argument("queue_id")
    p_evt_sub.add_parser("topics list", help="List topics", parents=[common])
    p_e_tc = p_evt_sub.add_parser("topics create", help="Create topic", parents=[common])
    p_e_tc.add_argument("--name", required=True)
    p_e_tp = p_evt_sub.add_parser("topics publish", help="Publish to topic", parents=[common])
    p_e_tp.add_argument("topic_id")
    p_e_tp.add_argument("--message", required=True, help="JSON message")

    # DNS
    p_dns = subparsers.add_parser("dns", help="DNS Management", parents=[common])
    p_dns_sub = p_dns.add_subparsers(dest="dns_action", required=True)
    p_dns_sub.add_parser("zones list", help="List zones", parents=[common])
    p_d_zc = p_dns_sub.add_parser("zones create", help="Create zone", parents=[common])
    p_d_zc.add_argument("--domain", required=True)
    p_d_rl = p_dns_sub.add_parser("records list", help="List records", parents=[common])
    p_d_rl.add_argument("zone_id")
    p_d_rc = p_dns_sub.add_parser("records create", help="Create record", parents=[common])
    p_d_rc.add_argument("zone_id")
    p_d_rc.add_argument("--type", required=True)
    p_d_rc.add_argument("--name", required=True)
    p_d_rc.add_argument("--value", required=True)
    p_d_rc.add_argument("--ttl", type=int, default=300)
    p_d_rd = p_dns_sub.add_parser("records delete", help="Delete record", parents=[common])
    p_d_rd.add_argument("zone_id")
    p_d_rd.add_argument("record_id")

    # LB
    p_lb = subparsers.add_parser("lb", help="Load Balancers", parents=[common])
    p_lb_sub = p_lb.add_subparsers(dest="lb_action", required=True)
    p_lb_sub.add_parser("list", help="List load balancers", parents=[common])
    p_lb_c = p_lb_sub.add_parser("create", help="Create a load balancer registry record", parents=[common])
    p_lb_c.add_argument("--name", required=True)
    p_lb_c.add_argument("--type", choices=["APPLICATION", "NETWORK"], default="APPLICATION")
    p_lb_c.add_argument("--protocol", choices=["HTTP", "HTTPS", "TCP"], default="HTTPS")
    p_lb_c.add_argument("--port", type=int, default=443)
    p_lb_c.add_argument("--target-port", type=int, default=8080)
    p_lb_c.add_argument("--vpc-id")

    # Workflows
    p_wf = subparsers.add_parser("workflows", help="Workflow Orchestration", parents=[common])
    p_wf_sub = p_wf.add_subparsers(dest="wf_action", required=True)
    p_wf_sub.add_parser("list", help="List automation workflows", parents=[common])

    # Billing
    p_bill = subparsers.add_parser("billing", help="Inspect billing accounts, live estimates, meters, and invoices", parents=[common])
    p_bill_sub = p_bill.add_subparsers(dest="billing_action", required=True)
    p_bill_sub.add_parser("account", help="Inspect tenant billing account balance and status", parents=[common])
    p_bill_usage = p_bill_sub.add_parser("usage", help="List metered resource usage records", parents=[common])
    p_bill_usage.add_argument("--status", choices=["OPEN", "CLOSED", "BILLED"], help="Filter by meter status")
    p_bill_sub.add_parser("estimate", help="Get live cost estimate for current unbilled usage", parents=[common])
    p_bill_sub.add_parser("invoices", help="List finalized tenant invoices", parents=[common])
    p_bill_sub.add_parser("list", help="List finalized tenant invoices (alias)", parents=[common])
    p_bill_pay = p_bill_sub.add_parser("pay", help="Pay an invoice", parents=[common])
    p_bill_pay.add_argument("invoice_id", help="Invoice ID (e.g. INV-202609-ABCD)")
    p_bill_pay.add_argument("--provider", required=True, help="Configured payment provider")
    p_bill_pay.add_argument("--method", required=True, help="Payment method configured for the account")
    p_bill_close = p_bill_sub.add_parser("close-period", help="Close the current billing period and generate an invoice", parents=[common])
    p_bill_close.add_argument("--method", required=True, help="Payment method to record on the invoice")

    return parser


def main(argv=None):
    parser = build_parser()

    args_list = list(sys.argv[1:] if argv is None else argv)
    multi_word_commands = [
        ("vault", "secrets", "list"), ("vault", "secrets", "create"), ("vault", "secrets", "get"),
        ("vault", "secrets", "rotate"), ("vault", "secrets", "delete"), ("vault", "keys", "list"),
        ("vault", "keys", "create"), ("vault", "keys", "encrypt"), ("vault", "keys", "decrypt"),
        ("events", "queues", "list"), ("events", "queues", "create"), ("events", "queues", "send"),
        ("events", "queues", "receive"), ("events", "queues", "purge"), ("events", "queues", "delete"),
        ("events", "topics", "list"), ("events", "topics", "create"), ("events", "topics", "publish"),
        ("dns", "zones", "list"), ("dns", "zones", "create"), ("dns", "records", "list"),
        ("dns", "records", "create"), ("dns", "records", "delete")
    ]
    for index in range(len(args_list) - 2):
        for multi_word in multi_word_commands:
            if tuple(args_list[index:index + 3]) == multi_word:
                args_list[index + 1:index + 3] = [" ".join(multi_word[1:])]
                break
            
    args = parser.parse_args(args_list)

    args.api_url = getattr(args, "api_url", None)
    args.output = getattr(args, "output", "table")
    args.project = getattr(args, "project", None)
    args.region = getattr(args, "region", None)
    args.confirm = getattr(args, "confirm", False)
    if getattr(args, "json", False):
        args.output = "json"

    if not args.command:
        parser.print_help()
        return 0

    if args.command == "completion":
        cmd_completion(args, {})
        return 0

    try:
        if args.command == "uninstall":
            cmd_uninstall(args)
            return 0

        cfg = load_config()
        if args.command == "init":
            cmd_init(args, cfg)
        elif args.command == "doctor":
            cmd_doctor(args, cfg)
        elif args.command == "logs":
            cmd_logs(args, cfg)
        elif args.command == "auth":
            cmd_auth(args, cfg)
        elif args.command == "whoami":
            cmd_whoami(args, cfg)
        elif args.command == "status":
            cmd_status(args, cfg)
        elif args.command == "org":
            cmd_org(args, cfg)
        elif args.command == "project":
            cmd_project(args, cfg)
        elif args.command == "resource":
            cmd_resource(args, cfg)
        elif args.command == "compute":
            cmd_compute(args, cfg)
        elif args.command == "functions":
            cmd_functions(args, cfg)
        elif args.command == "vault":
            cmd_vault(args, cfg)
        elif args.command == "events":
            cmd_events(args, cfg)
        elif args.command == "dns":
            cmd_dns(args, cfg)
        elif args.command == "lb":
            cmd_lb(args, cfg)
        elif args.command == "workflows":
            cmd_workflows(args, cfg)
        elif args.command == "billing":
            cmd_billing(args, cfg)
        else:
            parser.print_help()
            return 2
    except CLIError as exc:
        print(red(f"Error: {exc}"), file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        print(red("Interrupted."), file=sys.stderr)
        return 130
    except EOFError:
        print(red("Error: input was closed before the prompt was completed."), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
