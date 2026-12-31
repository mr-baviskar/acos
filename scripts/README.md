# Scripts

Automation helpers, setup utilities, and seed tooling belong here.

## One-time SuperAdmin bootstrap

The bootstrap command promotes an existing active account only. It never creates an account or stores a password:

```bash
export ARAVANTA_BOOTSTRAP_SUPERADMIN_EMAIL="the-existing-account-email"
python scripts/promote_superadmin.py --account-id "ARV-ACC-000000" --confirm
```

The account ID must match the email-matched account. Run this only from an operator environment connected to the intended database. The command records an IAM audit event; do not run it against an unconfirmed database.
