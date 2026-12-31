"""
Aravanta Cloud OS — CLI Unit & Integration Tests
Tests CLI argument parsing, formatters, and command execution.
"""
import sys
import subprocess
from pathlib import Path
import re
import pytest

CLI_PATH = Path(__file__).resolve().parent.parent.parent / "cli" / "aravanta.py"


def test_cli_version_flag():
    result = subprocess.run([sys.executable, str(CLI_PATH), "--version"], capture_output=True, text=True)
    assert result.returncode == 0
    assert re.fullmatch(r"aravanta-cli \d+\.\d+\.\d+\n?", result.stdout)


def test_cli_help_flag():
    result = subprocess.run([sys.executable, str(CLI_PATH), "--help"], capture_output=True, text=True)
    assert result.returncode == 0
    assert "Aravanta Cloud OS CLI" in result.stdout
    assert "auth" in result.stdout
    assert "org" in result.stdout
    assert "project" in result.stdout
    assert "compute" in result.stdout
    assert "resource" in result.stdout
    assert "uninstall" in result.stdout


def test_cli_parser_subcommands():
    sys.path.insert(0, str(CLI_PATH.parent))
    import aravanta

    parser = aravanta.build_parser()
    
    with pytest.raises(SystemExit) as exc_info:
        parser.parse_args(["--version"])
    assert exc_info.value.code == 0

    # Test org create
    args = parser.parse_args(["org", "create", "--name", "Test Org", "--slug", "test-org"])
    assert args.command == "org"
    assert args.org_action == "create"
    assert args.name == "Test Org"

    # Test compute create
    args = parser.parse_args([
        "compute", "create", "--name", "worker-01",
        "--instance-type", "c6i.large", "--disk-gb", "80",
        "--confirm", "--json"
    ])
    assert args.command == "compute"
    assert args.compute_action == "create"
    assert args.name == "worker-01"
    assert args.instance_type == "c6i.large"
    assert args.disk_gb == 80
    assert args.confirm is True
    assert args.json is True

    args = parser.parse_args(["--json", "--api-url", "https://api.example.test", "compute", "list"])
    assert args.json is True
    assert args.api_url == "https://api.example.test"


def test_uninstall_requires_confirmation_and_preserves_config(monkeypatch, tmp_path, capsys):
    sys.path.insert(0, str(CLI_PATH.parent))
    import aravanta

    config_dir = tmp_path / ".aravanta"
    install_dir = config_dir / "bin"
    install_dir.mkdir(parents=True)
    cli_file = install_dir / "aravanta"
    cli_file.write_text("cli", encoding="utf-8")
    config_file = config_dir / "config.json"
    config_file.write_text('{"token": "saved"}', encoding="utf-8")
    profile = tmp_path / ".profile"
    profile.write_text(
        'export PATH=$HOME/.aravanta/bin:$PATH\nexport PATH="$HOME/custom:$PATH"\n',
        encoding="utf-8",
    )
    monkeypatch.setattr(aravanta, "CONFIG_DIR", config_dir)
    monkeypatch.setattr(aravanta, "CONFIG_FILE", config_file)

    assert aravanta.main(["uninstall"]) == 1
    assert cli_file.exists()
    assert "--confirm" in capsys.readouterr().err

    assert aravanta.main(["uninstall", "--confirm"]) == 0
    assert not cli_file.exists()
    assert config_file.exists()
    assert profile.read_text(encoding="utf-8") == 'export PATH="$HOME/custom:$PATH"\n'


def test_uninstall_can_purge_configuration(monkeypatch, tmp_path):
    sys.path.insert(0, str(CLI_PATH.parent))
    import aravanta

    config_dir = tmp_path / ".aravanta"
    config_dir.mkdir()
    config_file = config_dir / "config.json"
    config_file.write_text('{"token": "saved"}', encoding="utf-8")
    monkeypatch.setattr(aravanta, "CONFIG_DIR", config_dir)
    monkeypatch.setattr(aravanta, "CONFIG_FILE", config_file)

    assert aravanta.main(["uninstall", "--confirm", "--purge-config"]) == 0
    assert not config_file.exists()
    assert not config_dir.exists()


def test_windows_uninstall_path_match_is_exact():
    sys.path.insert(0, str(CLI_PATH.parent))
    import aravanta

    cleaned = aravanta._windows_path_without_install(
        r"C:\Tools;C:\Users\Tester\.aravanta\bin;C:\Users\Tester\.aravanta\bin-extra",
        r"c:\users\tester\.aravanta\bin\\",
    )
    assert cleaned == r"C:\Tools;C:\Users\Tester\.aravanta\bin-extra"


def test_windows_uninstall_updates_user_path_registry(monkeypatch):
    sys.path.insert(0, str(CLI_PATH.parent))
    import aravanta

    class RegistryKey:
        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

    class FakeWinreg:
        HKEY_CURRENT_USER = object()
        KEY_QUERY_VALUE = 1
        KEY_SET_VALUE = 2
        REG_EXPAND_SZ = 3

        def __init__(self):
            self.path = r"C:\Tools;C:\Users\Tester\.aravanta\bin;C:\MoreTools"

        def OpenKey(self, *_args):
            return RegistryKey()

        def QueryValueEx(self, _key, _name):
            return self.path, self.REG_EXPAND_SZ

        def SetValueEx(self, _key, _name, _reserved, _value_type, value):
            self.path = value

    winreg = FakeWinreg()
    monkeypatch.setitem(sys.modules, "winreg", winreg)
    aravanta._remove_windows_user_path_entry(r"C:\Users\Tester\.aravanta\bin")
    assert winreg.path == r"C:\Tools;C:\MoreTools"


def test_uninstall_removes_windows_shims(monkeypatch, tmp_path):
    sys.path.insert(0, str(CLI_PATH.parent))
    import aravanta

    config_dir = tmp_path / ".aravanta"
    install_dir = config_dir / "bin"
    install_dir.mkdir(parents=True)

    class RegistryKey:
        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

    class FakeWinreg:
        HKEY_CURRENT_USER = object()
        KEY_QUERY_VALUE = 1
        KEY_SET_VALUE = 2
        REG_EXPAND_SZ = 3

        def __init__(self):
            self.path = str(install_dir)

        def OpenKey(self, *_args):
            return RegistryKey()

        def QueryValueEx(self, _key, _name):
            return self.path, self.REG_EXPAND_SZ

        def SetValueEx(self, _key, _name, _reserved, _value_type, value):
            self.path = value

    winreg = FakeWinreg()
    for filename in ("aravanta.py", "aravanta.cmd", "aravanta.ps1"):
        (install_dir / filename).write_text("cli", encoding="utf-8")
    monkeypatch.setattr(aravanta, "CONFIG_DIR", config_dir)
    monkeypatch.setattr(aravanta, "CONFIG_FILE", config_dir / "config.json")
    monkeypatch.setattr(aravanta.sys, "platform", "win32")
    monkeypatch.setitem(sys.modules, "winreg", winreg)

    assert aravanta.main(["uninstall", "--confirm"]) == 0
    assert not any((install_dir / name).exists() for name in (
        "aravanta.py", "aravanta.cmd", "aravanta.ps1"
    ))
    assert winreg.path == ""


def test_main_handles_missing_confirmation(monkeypatch, capsys):
    sys.path.insert(0, str(CLI_PATH.parent))
    import aravanta

    monkeypatch.setattr(aravanta, "load_config", lambda: {})
    assert aravanta.main(["compute", "stop", "instance-1"]) == 1
    assert "--confirm" in capsys.readouterr().err


def test_compute_get_encodes_resource_id(monkeypatch):
    sys.path.insert(0, str(CLI_PATH.parent))
    import aravanta

    args = aravanta.build_parser().parse_args([
        "compute", "get", "id/with/slash", "--output", "table",
        "--api-url", "https://api.example.test"
    ])
    paths = []
    monkeypatch.setattr(aravanta, "api_request", lambda method, path, **kwargs: paths.append(path) or {})
    aravanta.cmd_compute(args, {})
    assert paths == ["/api/v1/compute/instances/id%2Fwith%2Fslash"]


def test_function_create_uses_backend_field_names(monkeypatch):
    sys.path.insert(0, str(CLI_PATH.parent))
    import aravanta

    args = aravanta.build_parser().parse_args([
        "functions", "create", "--name", "worker", "--runtime", "python3.11",
        "--handler", "main.handler", "--memory", "256", "--timeout", "20",
        "--confirm", "--api-url", "https://api.example.test"
    ])
    requests = []
    monkeypatch.setattr(aravanta, "api_request", lambda method, path, body=None, **kwargs: requests.append(body) or {})
    aravanta.cmd_functions(args, {})
    assert requests == [{
        "name": "worker",
        "runtime": "python3.11",
        "handler": "main.handler",
        "memory_mb": 256,
        "timeout_seconds": 20,
    }]


def test_event_queue_create_uses_backend_field_name(monkeypatch):
    sys.path.insert(0, str(CLI_PATH.parent))
    import aravanta

    requests = []
    monkeypatch.setattr(aravanta, "load_config", lambda: {})
    monkeypatch.setattr(aravanta, "api_request", lambda method, path, body=None, **kwargs: requests.append(body) or {})
    assert aravanta.main([
        "--json", "events", "queues", "create", "--name", "jobs", "--type", "FIFO", "--confirm"
    ]) == 0
    assert requests == [{"name": "jobs", "queue_type": "FIFO"}]


def test_dns_zone_create_uses_backend_field_name(monkeypatch):
    sys.path.insert(0, str(CLI_PATH.parent))
    import aravanta

    requests = []
    monkeypatch.setattr(aravanta, "load_config", lambda: {})
    monkeypatch.setattr(aravanta, "api_request", lambda method, path, body=None, **kwargs: requests.append(body) or {})
    assert aravanta.main([
        "dns", "zones", "create", "--domain", "example.test", "--confirm"
    ]) == 0
    assert requests == [{"domain_name": "example.test"}]


def test_write_request_is_not_retried(monkeypatch):
    sys.path.insert(0, str(CLI_PATH.parent))
    import aravanta

    calls = []

    def fail_request(request, timeout):
        calls.append(request.get_method())
        raise aravanta.urllib.error.URLError("offline")

    monkeypatch.setattr(aravanta, "load_config", lambda: {"api_url": "https://example.invalid"})
    monkeypatch.setattr(aravanta.urllib.request, "urlopen", fail_request)
    with pytest.raises(aravanta.CLIError):
        aravanta.api_request("POST", "/api/v1/test", {})
    assert calls == ["POST"]


def test_cli_format_output(capsys):
    sys.path.insert(0, str(CLI_PATH.parent))
    import aravanta

    test_data = [{"id": "res-1", "name": "web-node", "status": "RUNNING"}]

    # Test JSON formatting
    aravanta.format_output(test_data, "json")
    captured = capsys.readouterr()
    assert '"id": "res-1"' in captured.out
    assert '"name": "web-node"' in captured.out

    # Test Table formatting
    aravanta.format_output(test_data, "table")
    captured = capsys.readouterr()
    assert "ID" in captured.out
    assert "NAME" in captured.out
    assert "STATUS" in captured.out
    assert "web-node" in captured.out

    # Test YAML formatting
    aravanta.format_output(test_data[0], "yaml")
    captured = capsys.readouterr()
    assert '"id": "res-1"' in captured.out
    assert '"status": "RUNNING"' in captured.out
