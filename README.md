# Aravanta CloudOS 

Aravanta CloudOS is a cloud operations project with a React dashboard, a FastAPI control-plane API, and a cross-platform `aravanta` CLI. The repository also contains service-specific verification notes and deployment/operations configuration.

## Configured URLs

| Component | URL |
|---|---|
| Dashboard | https://acos.yashbaviskar.me |
| Backend API | https://acos-api.yashbaviskar.me |
| API documentation | https://acos-api.yashbaviskar.me/docs |

These are the URLs configured by the project. A URL or registry record alone does not establish that a provider-backed resource exists. See [`docs/verification/`](docs/verification/) for service evidence and verification status.

## Architecture

```text
Browser
  └── React + TypeScript dashboard (Vite)
       └── /api requests → FastAPI application
                            ├── API service modules
                            ├── SQLAlchemy
                            └── SQLite for local development or configured PostgreSQL
```

The backend is one FastAPI application that includes modular service routers; the service folders are not separate processes by default. The dashboard's Vite development proxy is currently configured to send `/api` requests to the configured backend URL. To test the dashboard against a local API, point the proxy in [`frontend/vite.config.ts`](frontend/vite.config.ts) at `http://localhost:8000`.

## Repository layout

| Path | Contents |
|---|---|
| [`frontend/`](frontend/) | React, TypeScript, and Vite dashboard |
| [`backend/`](backend/) | FastAPI application, service modules, database models, and tests |
| [`cli/`](cli/) | Cross-platform `aravanta` CLI and user guide |
| [`scripts/`](scripts/) | Operator and maintenance scripts |
| [`docs/verification/`](docs/verification/) | Service-specific verification evidence |
| [`terraform/`](terraform/) | Terraform configuration and modules |
| [`kubernetes/`](kubernetes/) | Kubernetes and Helm configuration |
| [`docker/`](docker/) | Docker-related configuration |
| [`monitoring/`](monitoring/) | Monitoring configuration |

The backend includes modules for identity, compute, Kubernetes, databases, storage, registry, networking, DNS, edge, CI/CD, operations, observability, governance, billing, community, and the control plane. Their implementation and provider-backed capabilities vary; consult the corresponding verification document before treating an operation as live.

## Local development

### Requirements

- Python 3.11 or newer
- Node.js and npm
- PostgreSQL only if you choose PostgreSQL for local development; SQLite can be used locally

### Backend

From the repository root:

```bash
cd backend
python -m venv .venv
```

Activate the environment:

```bash
# macOS / Linux
source .venv/bin/activate

# Windows PowerShell
.\.venv\Scripts\Activate.ps1
```

Install dependencies and configure the backend:

```bash
python -m pip install -r requirements.txt
cp .env.example .env
python -c "import secrets; print(secrets.token_urlsafe(64))"
```

On Windows PowerShell, use `Copy-Item .env.example .env` instead of `cp`. Put the generated value in `SECRET_KEY` in `backend/.env`. For a local SQLite database, set `DATABASE_URL=sqlite:///./aravanta_dev.db`; otherwise use a PostgreSQL connection string for a database you control. Never commit `.env` or paste credentials into source code.

Start the API from the `backend/` directory:

```bash
uvicorn app.main:app --reload --port 8000
```

The local API provides `/health` and `/docs` at `http://localhost:8000`. Health output includes database connectivity; a healthy HTTP response should not be mistaken for verification of every service or provider.

### Frontend

In another terminal:

```bash
cd frontend
npm ci
npm run dev
```

The dashboard runs at `http://localhost:3000`. As noted above, its development proxy currently targets the configured backend URL unless you change the target in `frontend/vite.config.ts`.

## Tests and build

Run backend tests:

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

The `aravanta` CLI supports Windows, macOS, and Linux. Installation, authentication, command examples, and uninstall instructions are in the [CLI guide](cli/README.md).

## Operator script: SuperAdmin bootstrap

[`scripts/promote_superadmin.py`](scripts/promote_superadmin.py) promotes an existing, active account; it does not create an account or set a password. It requires the target email in `ARAVANTA_BOOTSTRAP_SUPERADMIN_EMAIL`, the matching account ID, and the explicit `--confirm` flag. Run it only from an operator environment connected to the intended database. See [`scripts/README.md`](scripts/README.md) for usage.

## Provider and verification notes

The control-plane registry is metadata; a database row is not proof of an infrastructure resource. Provider-backed actions require the relevant provider to be configured and verified. Each available service verification note uses one of the project verification labels (`VERIFIED_LIVE`, `VERIFIED_LOCAL`, `CODE_COMPLETE_UNVERIFIED`, or `BLOCKED`) and records what was actually checked.

## Security

- Keep `SECRET_KEY`, database credentials, provider credentials, and tokens out of Git.
- Use a unique, high-entropy `SECRET_KEY` for each environment.
- Do not run privileged bootstrap or infrastructure operations against an unconfirmed database or cloud account.
- Treat provider operations as live changes; follow each service's verification and safety documentation.
