<div align="center">

# Aravanta CloudOS

**Cloud operations dashboard, control-plane API, and cross-platform CLI**

[Dashboard](https://acos.yashbaviskar.me) ·
[API](https://acos-api.yashbaviskar.me) ·
[API docs](https://acos-api.yashbaviskar.me/docs) ·
[CLI guide](cli/README.md)

</div>

---

Aravanta CloudOS is a cloud operations project built with a React dashboard, a FastAPI backend, and the `aravanta` command-line client. This repository also contains service verification records and deployment and operations configuration.

> **Resource state is evidence-based.** The control-plane registry stores metadata; a registry row does not prove that infrastructure exists. Check the service verification documents before relying on provider-backed operations.

## Contents

- [Architecture](#architecture)
- [Repository map](#repository-map)
- [Local development](#local-development)
- [Tests and build](#tests-and-build)
- [CLI](#cli)
- [Operator scripts](#operator-scripts)
- [Verification and security](#verification-and-security)

## Architecture

```mermaid
flowchart LR
    Browser["Browser"]
    Frontend["React + TypeScript dashboard<br/>Vite"]
    API["FastAPI application<br/>modular service routers"]
    DB["SQLite for local development<br/>or configured PostgreSQL"]
    Providers["Configured provider drivers"]

    Browser --> Frontend
    Frontend -->|"/api"| API
    API --> DB
    API -. "only when configured" .-> Providers
```

The backend runs as one FastAPI application with modular service routers; service directories are not separate processes by default. The dashboard's Vite development proxy currently sends `/api` requests to the configured backend URL. To use a local backend, change the target in [`frontend/vite.config.ts`](frontend/vite.config.ts) to `http://localhost:8000`.

### Project endpoints

| Component | Configured endpoint |
|---|---|
| Dashboard | [acos.yashbaviskar.me](https://acos.yashbaviskar.me) |
| Backend API | [acos-api.yashbaviskar.me](https://acos-api.yashbaviskar.me) |
| OpenAPI documentation | [API docs](https://acos-api.yashbaviskar.me/docs) |

These are configured URLs, not a claim that every service or provider operation is available.

## Repository map

| Directory | Purpose |
|---|---|
| [`frontend/`](frontend/) | React, TypeScript, and Vite dashboard |
| [`backend/`](backend/) | FastAPI app, service modules, database models, and tests |
| [`cli/`](cli/) | Cross-platform `aravanta` CLI and user guide |
| [`scripts/`](scripts/) | Operator and maintenance scripts |
| [`docs/verification/`](docs/verification/) | Service verification evidence and status |
| [`terraform/`](terraform/) | Terraform configuration and modules |
| [`kubernetes/`](kubernetes/) | Kubernetes and Helm configuration |
| [`docker/`](docker/) | Docker configuration |
| [`monitoring/`](monitoring/) | Monitoring configuration |

Backend modules cover identity, compute, Kubernetes, databases, storage, registry, networking, DNS, edge, CI/CD, operations, observability, governance, billing, community, and the control plane. Provider-backed capabilities vary by service; use the corresponding verification document for current evidence.

## Local development

### Prerequisites

- Python 3.11 or newer
- Node.js and npm
- PostgreSQL for local PostgreSQL development; SQLite is also available

### Backend

From the repository root:

```bash
cd backend
python -m venv .venv
```

Activate the virtual environment:

```bash
# macOS and Linux
source .venv/bin/activate

# Windows PowerShell
.\.venv\Scripts\Activate.ps1
```

Install dependencies, create local configuration, and generate a signing key:

```bash
python -m pip install -r requirements.txt
cp .env.example .env
python -c "import secrets; print(secrets.token_urlsafe(64))"
```

On Windows PowerShell, create the environment file with `Copy-Item .env.example .env`. Set the generated value as `SECRET_KEY` in `backend/.env`. For a local SQLite database, set `DATABASE_URL=sqlite:///./aravanta_dev.db`; otherwise use a PostgreSQL connection string for a database you control. Never commit `.env` or credentials.

Start the API from the `backend/` directory:

```bash
uvicorn app.main:app --reload --port 8000
```

Local endpoints: `http://localhost:8000/health` and `http://localhost:8000/docs`. Health reports API and database connectivity; it does not verify each service or provider.

### Frontend

In another terminal:

```bash
cd frontend
npm ci
npm run dev
```

The dashboard runs at `http://localhost:3000`. Its development proxy targets the configured backend URL until changed in `frontend/vite.config.ts`.

## Tests and build

Run the backend test suite:

```bash
cd backend
pytest tests -q
```

Build the frontend:

```bash
cd frontend
npm ci
npm run build
```

## CLI

The `aravanta` CLI supports Windows, macOS, and Linux. The [CLI guide](cli/README.md) covers installation, authentication, commands, and uninstalling.

## Operator scripts

[`scripts/promote_superadmin.py`](scripts/promote_superadmin.py) promotes an existing active account. It does not create an account or set a password. The operator must provide the target email through `ARAVANTA_BOOTSTRAP_SUPERADMIN_EMAIL`, the matching account ID, and the explicit `--confirm` flag. Run it only from an operator environment connected to the intended database. See [`scripts/README.md`](scripts/README.md) for usage and safeguards.

## Verification and security

Service verification documents use the project labels `VERIFIED_LIVE`, `VERIFIED_LOCAL`, `CODE_COMPLETE_UNVERIFIED`, or `BLOCKED` and describe the evidence for each status. Missing provider configuration or infrastructure is a valid unavailable state.

- Keep `SECRET_KEY`, database credentials, provider credentials, and tokens out of Git.
- Use a unique, high-entropy `SECRET_KEY` for each environment.
- Confirm the target database and cloud account before privileged or infrastructure operations.
- Treat provider operations as live changes and follow the relevant service safety documentation.
