"""
Aravanta Cloud OS — Cloud Providers Management Router
Encrypted via ArvVault (AES-256-GCM), with a real authenticated TEST CONNECTION.
"""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import Dict, Any, Optional
import uuid
import json
from datetime import datetime
from pydantic import BaseModel

from app.core.database import get_db
from app.core.crypto import encrypt_aes256gcm, decrypt_aes256gcm, PLATFORM_MASTER_KEY
from app.core.providers import get_provider
from app.services.arvgate.models import User
from app.services.arvgate.dependencies import get_current_user
from .models import CloudProviderCredential

router = APIRouter(prefix="/api/v1/providers", tags=["Cloud Providers"])

# Providers that have a real driver in app/core/providers. Anything not listed here
# is reported as unsupported rather than offered as a working integration.
SUPPORTED_PROVIDERS: Dict[str, Dict[str, Any]] = {
    "AWS": {
        "label": "Amazon Web Services",
        "capabilities": ["compute", "network", "dns"],
        "fields": [
            {"key": "aws_access_key_id", "label": "Access Key ID", "required": True},
            {"key": "aws_secret_access_key", "label": "Secret Access Key", "required": True, "secret": True},
            {"key": "aws_session_token", "label": "Session Token (optional)", "required": False, "secret": True},
            {"key": "region", "label": "Region", "required": True, "default": "ap-south-1"},
        ],
        "note": "Verified with a real AWS STS GetCallerIdentity call.",
    },
    "CLOUDFLARE": {
        "label": "Cloudflare",
        "capabilities": ["dns"],
        "fields": [
            {"key": "api_token", "label": "API Token", "required": True, "secret": True},
            {"key": "token", "label": "API Token (alt)", "required": False, "secret": True},
            {"key": "zone_id", "label": "Zone ID", "required": False},
        ],
        "note": "Verified against GET /user/tokens/verify.",
    },
    "GITHUB": {
        "label": "GitHub",
        "capabilities": ["git"],
        "fields": [
            {"key": "token", "label": "Personal Access Token", "required": True, "secret": True},
        ],
        "note": "Verified against GET https://api.github.com/user.",
    },
    "KUBERNETES": {
        "label": "Kubernetes",
        "capabilities": ["kubernetes"],
        "fields": [
            {"key": "kubeconfig_yaml", "label": "Kubeconfig (YAML)", "required": False, "secret": True},
            {"key": "endpoint", "label": "API Endpoint", "required": False},
            {"key": "bearer_token", "label": "Bearer Token", "required": False, "secret": True},
        ],
        "note": "Verified by calling the cluster's /version endpoint.",
    },
    "DOCKER": {
        "label": "Docker / Local engine",
        "capabilities": ["compute"],
        "fields": [],
        "note": "Uses the local Docker daemon; no credentials are required.",
    },
}

UNSUPPORTED_PROVIDERS: Dict[str, str] = {
    "GCP": "No Google Cloud driver is implemented in this build.",
    "AZURE": "No Microsoft Azure driver is implemented in this build.",
}

# Maps a stored credential's provider to the overview key returned by /status.
_PROVIDER_ALIASES = {
    "EC2": "AWS", "ROUTE53": "AWS", "AWS": "AWS",
    "CF": "CLOUDFLARE", "CLOUDFLARE": "CLOUDFLARE",
    "GH": "GITHUB", "GITHUB": "GITHUB",
    "K8S": "KUBERNETES", "KUBERNETES": "KUBERNETES",
    "LOCAL": "DOCKER", "DOCKER": "DOCKER",
    "SANDBOX": "SANDBOX", "WASM": "SANDBOX", "SOVEREIGN": "SANDBOX",
}

_OVERVIEW_KEYS = ["AWS", "CLOUDFLARE", "GITHUB", "KUBERNETES", "DOCKER", "SANDBOX", "GCP", "AZURE"]


class RegisterCredentialRequest(BaseModel):
    provider: str
    name: str
    credentials: Dict[str, Any]
    workspace_id: Optional[str] = None


def _owned_credential(db: Session, cred_id: str, user: User) -> CloudProviderCredential:
    cred = db.query(CloudProviderCredential).filter(CloudProviderCredential.id == cred_id).first()
    if not cred:
        raise HTTPException(status_code=404, detail="Credential not found")
    role = (user.role or "").strip().lower()
    if role in ("superadmin", "admin"):
        return cred
    if cred.user_id != user.id and (not cred.workspace_id or cred.workspace_id != user.workspace_id):
        raise HTTPException(status_code=403, detail="Access denied to this credential")
    return cred


def _user_credentials(db: Session, user: User):
    query = db.query(CloudProviderCredential)
    role = (user.role or "").strip().lower()
    if role in ("superadmin", "admin"):
        return query.all()
    return query.filter(
        (CloudProviderCredential.user_id == user.id) |
        (CloudProviderCredential.workspace_id == user.workspace_id)
    ).all()


@router.get("/catalog")
def get_catalog():
    """Providers this build can actually talk to, plus the ones it cannot."""
    return {
        "supported": [
            {"provider": key, **value} for key, value in SUPPORTED_PROVIDERS.items()
        ],
        "unsupported": [
            {"provider": key, "reason": reason} for key, reason in UNSUPPORTED_PROVIDERS.items()
        ],
    }


@router.get("/credentials")
def list_credentials(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return [c.to_dict() for c in _user_credentials(db, current_user)]


@router.post("/credentials", status_code=201)
def register_credential(
    req: RegisterCredentialRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    provider_name = req.provider.upper().strip()
    if provider_name in UNSUPPORTED_PROVIDERS:
        raise HTTPException(status_code=400, detail=UNSUPPORTED_PROVIDERS[provider_name])
    if provider_name not in SUPPORTED_PROVIDERS and provider_name not in _PROVIDER_ALIASES:
        raise HTTPException(status_code=400, detail=f"Unknown provider '{req.provider}'.")

    missing = [
        f["key"] for f in SUPPORTED_PROVIDERS.get(provider_name, {}).get("fields", [])
        if f.get("required") and not str(req.credentials.get(f["key"]) or "").strip()
    ]
    if missing:
        raise HTTPException(status_code=400, detail=f"Missing required credential field(s): {', '.join(missing)}")

    cred_id = f"cred-{str(uuid.uuid4())[:12]}"
    encrypted = encrypt_aes256gcm(PLATFORM_MASTER_KEY, json.dumps(req.credentials))

    new_cred = CloudProviderCredential(
        id=cred_id,
        user_id=current_user.id,
        workspace_id=req.workspace_id or current_user.workspace_id,
        provider=provider_name,
        name=req.name,
        encrypted_credentials=encrypted,
        status="NOT_CONFIGURED",
    )
    db.add(new_cred)
    db.commit()
    db.refresh(new_cred)
    return new_cred.to_dict()


@router.post("/credentials/{cred_id}/test")
def test_credential(
    cred_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    cred = _owned_credential(db, cred_id, current_user)

    try:
        raw_creds = json.loads(decrypt_aes256gcm(PLATFORM_MASTER_KEY, cred.encrypted_credentials))
    except Exception:
        raise HTTPException(status_code=400, detail="Failed to decrypt credentials using ArvVault master key")

    try:
        driver = get_provider(cred.provider, raw_creds)
        success, status, details = driver.test_connection(raw_creds)
    except Exception as e:
        success = False
        status = "NETWORK_ERROR"
        details = {"error": str(e)}

    # Never persist or return raw secrets in details
    safe_details = {
        k: v for k, v in (details or {}).items()
        if not any(marker in k.lower() for marker in ("secret", "token", "private_key", "password"))
    }

    cred.status = status
    cred.details = json.dumps(safe_details)
    cred.last_checked_at = datetime.utcnow()
    db.commit()
    db.refresh(cred)

    result = cred.to_dict()
    result["success"] = bool(success)
    return result


@router.delete("/credentials/{cred_id}")
def delete_credential(
    cred_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    cred = _owned_credential(db, cred_id, current_user)
    db.delete(cred)
    db.commit()
    return {"status": "deleted", "id": cred_id}


@router.get("/status")
def get_status(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Per-provider connection overview, honestly defaulting to NOT_CONFIGURED."""
    overview: Dict[str, Dict[str, Any]] = {
        key: {
            "provider": key,
            "configured": False,
            "status": "NOT_CONFIGURED",
            "supported": key in SUPPORTED_PROVIDERS,
            "last_checked_at": None,
        }
        for key in _OVERVIEW_KEYS
    }

    for c in _user_credentials(db, current_user):
        mapped_key = _PROVIDER_ALIASES.get(c.provider.upper())
        if not mapped_key or mapped_key not in overview:
            continue
        overview[mapped_key]["configured"] = True
        overview[mapped_key]["status"] = c.status
        overview[mapped_key]["credential_id"] = c.id
        overview[mapped_key]["name"] = c.name
        overview[mapped_key]["last_checked_at"] = c.last_checked_at.isoformat() if c.last_checked_at else None

    return overview
