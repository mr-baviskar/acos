"""Log redaction.

Invariant #5: secrets and credentials must never be logged. This module
provides a logging filter that rewrites log messages, arguments, and
exception text to strip credentials before any handler emits them.
"""
import logging
import re

REDACTION = "***REDACTED***"

# user:password@host  (URL / DSN credentials)
_DSN_CREDS = re.compile(r"([a-zA-Z][a-zA-Z0-9+.\-]*://[^/\s:@]+):([^@\s/]+)@")

# key=value / key: value style secrets
_KV_SECRET = re.compile(
    r"(?i)\b(secret_key|secret|password|passwd|pwd|token|api_key|apikey|"
    r"access_key|aws_secret_access_key|private_key|client_secret)\b"
    r"(\s*[:=]\s*)([^\s,;'\"]+)"
)

# AWS access key ids
_AWS_KEY = re.compile(r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b")

# Authorization: Bearer <token>
_BEARER = re.compile(r"(?i)\bbearer\s+[A-Za-z0-9\-._~+/]+=*")


def redact(text: str) -> str:
    """Return ``text`` with credentials replaced by a placeholder."""
    if not text or not isinstance(text, str):
        return text
    out = _DSN_CREDS.sub(lambda m: f"{m.group(1)}:{REDACTION}@", text)
    out = _KV_SECRET.sub(lambda m: f"{m.group(1)}{m.group(2)}{REDACTION}", out)
    out = _AWS_KEY.sub(REDACTION, out)
    out = _BEARER.sub(lambda m: f"Bearer {REDACTION}", out)
    return out


class RedactionFilter(logging.Filter):
    """Redacts credentials from every log record before it is emitted."""

    def filter(self, record: logging.LogRecord) -> bool:
        try:
            if isinstance(record.msg, str):
                record.msg = redact(record.msg)
            if record.args:
                if isinstance(record.args, dict):
                    record.args = {
                        k: (redact(v) if isinstance(v, str) else v)
                        for k, v in record.args.items()
                    }
                elif isinstance(record.args, tuple):
                    record.args = tuple(
                        redact(a) if isinstance(a, str) else a for a in record.args
                    )
            if record.exc_text:
                record.exc_text = redact(record.exc_text)
        except Exception:
            # Never let redaction break logging.
            pass
        return True


def install_redaction_filter() -> None:
    """Attach the redaction filter to the root logger and all its handlers."""
    root = logging.getLogger()
    if not root.handlers:
        logging.basicConfig(level=logging.INFO)
    redaction_filter = RedactionFilter()
    root.addFilter(redaction_filter)
    for handler in root.handlers:
        handler.addFilter(redaction_filter)
