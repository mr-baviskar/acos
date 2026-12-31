#!/usr/bin/env python3
"""Promote one existing account to SuperAdmin through an explicit operator action."""
import argparse
import os
import sys
import uuid

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))

from sqlalchemy import func
from sqlalchemy.exc import SQLAlchemyError

from app.core.database import SessionLocal
from app.services.arvgate.models import AuditLog, User


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--confirm", action="store_true", required=True, help="Confirm this privileged role change")
    parser.add_argument("--account-id", required=True, help="Expected account ID for the email-matched account")
    args = parser.parse_args()
    email = os.environ.get("ARAVANTA_BOOTSTRAP_SUPERADMIN_EMAIL", "").strip().lower()
    if not email:
        parser.error("Set ARAVANTA_BOOTSTRAP_SUPERADMIN_EMAIL to an existing account email.")

    db = SessionLocal()
    try:
        user = db.query(User).filter(func.lower(User.email) == email).with_for_update().first()
        if not user:
            print("No existing account matches ARAVANTA_BOOTSTRAP_SUPERADMIN_EMAIL.", file=sys.stderr)
            return 1
        if user.account_id != args.account_id:
            print("The target account ID does not match the email-matched account.", file=sys.stderr)
            return 1
        if not user.is_active:
            print("The target account is inactive; refusing to promote it.", file=sys.stderr)
            return 1
        if user.role == "SuperAdmin":
            print("The target account is already SuperAdmin.")
            return 0

        old_role = user.role
        user.role = "SuperAdmin"
        db.add(AuditLog(
            id=str(uuid.uuid4()),
            workspace_id=user.workspace_id,
            user_email=email,
            action="SUPERADMIN_BOOTSTRAP",
            resource="IAM",
            details=f"Operator bootstrap changed role from '{old_role}' to 'SuperAdmin'.",
        ))
        db.commit()
        print("Existing account promoted to SuperAdmin.")
        return 0
    except SQLAlchemyError as exc:
        db.rollback()
        print(f"SuperAdmin bootstrap failed: {exc}", file=sys.stderr)
        return 1
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
