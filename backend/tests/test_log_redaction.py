"""Invariant #5 test: credentials must never reach logs."""
import io
import logging

from app.core.log_redaction import RedactionFilter, redact, REDACTION


def test_redact_dsn_credentials():
    dsn = "postgresql://neondb_owner:sup3rSecret@ep-host.neon.tech/neondb?sslmode=require"
    out = redact(dsn)
    assert "sup3rSecret" not in out
    assert REDACTION in out


def test_redact_key_value_secrets():
    out = redact("connection failed secret_key=abc123 password: hunter2")
    assert "abc123" not in out
    assert "hunter2" not in out


def test_redact_aws_access_key_and_bearer():
    out = redact("key AKIAIOSFODNN7EXAMPLE auth Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9")
    assert "AKIAIOSFODNN7EXAMPLE" not in out
    assert "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9" not in out


def test_log_record_is_redacted_end_to_end():
    stream = io.StringIO()
    handler = logging.StreamHandler(stream)
    handler.addFilter(RedactionFilter())
    test_logger = logging.getLogger("aravanta.redaction.test")
    test_logger.handlers = [handler]
    test_logger.propagate = False
    test_logger.setLevel(logging.INFO)

    test_logger.info("connecting with %s", "postgresql://user:leaky-password@db.internal:5432/prod")

    emitted = stream.getvalue()
    assert "leaky-password" not in emitted
    assert REDACTION in emitted
