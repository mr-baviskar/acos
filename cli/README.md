# Aravanta Cloud OS CLI (`aravanta`)

The official command-line interface for **Aravanta Cloud OS**.

Operates directly against the Aravanta Control Plane REST API (`https://acos-api.yashbaviskar.me`). Designed for DevOps engineers, platform teams, and automated CI/CD pipelines.

> **Zero Repository Dependency**: End users do NOT need to clone this repository, run `cd acos`, or install Node/Python workspace packages. The `aravanta` binary runs globally from any directory on Windows, macOS, and Linux.

---

## 1. Quick Installation (End Users)

### Windows (PowerShell)
```powershell
# Option A (Recommended - PowerShell 5.1 & Core):
[Net.ServicePointManager]::SecurityProtocol = 3072; irm https://acos.yashbaviskar.me/install.ps1 | iex

# Option B (Using Windows built-in curl):
curl.exe -fsSL https://acos.yashbaviskar.me/install.ps1 | Out-String | iex
```

### macOS & Linux (Terminal)
```bash
curl -fsSL https://acos.yashbaviskar.me/install.sh | bash
```

Run the user-installed CLI without `sudo`. If `aravanta` is not found immediately after installation, reload the shell profile named by the installer (for zsh, `source ~/.zshrc`) or open a new terminal.

### Direct Python Script (Zero Install / Any OS)
```bash
python -c "import urllib.request; urllib.request.urlretrieve('https://acos.yashbaviskar.me/aravanta.py', 'aravanta.py')" && python aravanta.py status
```

---

## 2. Verify Installation (Any Directory)

You can run `aravanta` anywhere (e.g. `C:\Users\Username`, `/home/user`, `/tmp`):

```bash
aravanta --version
# Output: aravanta-cli 2.0.0

aravanta status
# Shows the status and fields returned by the API health endpoint.
```

---

## 3. Authentication & Sessions

```bash
# Interactive login with email and password
aravanta auth login --email admin@aravanta.com

# Or enter a token securely at the prompt
aravanta auth token

# Or read a token from standard input
printf '%s' "$ARAVANTA_TOKEN" | aravanta auth token --stdin

# Verify active session identity & tenant
aravanta whoami

# Logout
aravanta auth logout
```

Configuration and credentials are automatically stored in standard user directory:
- Windows: `%USERPROFILE%\.aravanta\config.json`
- macOS / Linux: `~/.aravanta/config.json`

---

## 4. Uninstall

Run this from any terminal on Windows, macOS, or Linux:

```bash
aravanta uninstall --confirm
```

This removes the installed CLI files and its PATH entry. Saved configuration and credentials are kept by default; remove those too with:

```bash
aravanta uninstall --confirm --purge-config
```

Open a new terminal after uninstalling so the updated PATH takes effect.

---

## 5. Core Cloud Operations

### Virtual Machines & Compute
```bash
# List all running compute instances
aravanta compute list

# Launch a new virtual machine instance
aravanta compute create --name api-worker-01 --instance-type arv.medium --disk-gb 50 --confirm

# Stop an instance
aravanta compute stop <instance-id>

# Start a stopped instance
aravanta compute start <instance-id>

# Reboot an instance
aravanta compute restart <instance-id>

# All compute creates and lifecycle changes require --confirm.
# The configured provider must be available; registry records alone are not proof of provisioning.
```

### Organizations & Projects
```bash
# List cloud organizations
aravanta org list

# List cloud projects
aravanta project list

# Create a new project
aravanta project create --name staging-environment
```

### Automation & CI/CD Non-Interactive Mode
```bash
export ARAVANTA_TOKEN="your-api-token"
export ARAVANTA_API_URL="https://acos-api.yashbaviskar.me"

# Output structured JSON for jq / pipelines
aravanta compute list --output json
aravanta project list --output json
```

Use `--confirm` for commands that create, delete, pay, or otherwise change live resources. The CLI reports API errors directly and does not retry write requests.

---

## 6. Development & Contributing (Source Repo Only)

If you are a contributor working directly inside the private `acos` developer source repository:

```bash
cd acos
pip install -e cli
```

This installs the package in editable development mode so your local modifications to `cli/aravanta.py` are immediately reflected when running `aravanta`.
