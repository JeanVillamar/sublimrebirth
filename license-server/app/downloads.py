"""Signed, expiring installer download links.

The installers live in a read-only directory (DOWNLOADS_DIR) next to a manifest, downloads.json:
    {"latest": {"version": "0.9.3", "file": "<name>.exe", "sha256": "<hex>", "illustrator": "2023"}}
A link carries only the manifest file name, an expiry and a purpose, signed with HMAC-SHA256. The served path is
always taken from the manifest entry (never from the token or the URL), so traversal is impossible by construction.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import logging
import os

from .errors import ApiError
from .util import b64u_decode, b64u_encode

log = logging.getLogger("license.downloads")
MANIFEST_NAME = "downloads.json"
_verified: dict[tuple, bool] = {}  # (path, mtime_ns, size, sha256) -> hash matched


def load_manifest(downloads_dir: str) -> dict | None:
    try:
        with open(os.path.join(downloads_dir, MANIFEST_NAME), encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, ValueError):
        return None
    return data if isinstance(data, dict) else None


def _entries(manifest: dict):
    for entry in manifest.values():
        if isinstance(entry, dict) and isinstance(entry.get("file"), str) and isinstance(entry.get("sha256"), str):
            yield entry


def _sign(settings, payload_b64: str) -> str:
    return b64u_encode(hmac.new(settings.download_secret_bytes(), payload_b64.encode(), hashlib.sha256).digest())


def make_token(settings, file: str, now: int, purpose: str, ttl: int | None = None) -> str:
    ttl = settings.download_link_ttl_seconds if ttl is None else ttl
    payload = b64u_encode(json.dumps({"f": file, "exp": int(now) + ttl, "p": purpose}, sort_keys=True).encode())
    return f"{payload}.{_sign(settings, payload)}"


def parse_token(settings, token: str, now: int) -> dict:
    invalid = ApiError("download_invalid", "enlace de descarga no válido")
    if not isinstance(token, str) or len(token) > 1024 or token.count(".") != 1:
        raise invalid
    payload_b64, sig = token.split(".")
    if not hmac.compare_digest(_sign(settings, payload_b64), sig):
        raise invalid
    try:
        payload = json.loads(b64u_decode(payload_b64))
        file, exp = payload["f"], int(payload["exp"])
    except (ValueError, KeyError, TypeError):
        raise invalid from None
    if not isinstance(file, str):
        raise invalid
    if exp <= int(now):
        raise ApiError("download_expired", "el enlace de descarga expiró; solicita uno nuevo desde sublimrebirth.com")
    return payload


def latest_entry(settings) -> dict | None:
    manifest = load_manifest(settings.downloads_dir)
    if not manifest:
        return None
    entry = manifest.get("latest")
    return entry if any(entry is e for e in _entries(manifest)) else None


def download_url(settings, now: int, purpose: str) -> str | None:
    """Absolute link to the latest installer, or None when no installer is published yet."""
    entry = latest_entry(settings)
    if entry is None:
        return None
    return f"{settings.public_base_url}/v1/downloads/{make_token(settings, entry['file'], now, purpose)}"


def resolve_file(settings, file: str) -> tuple[str, str]:
    """(absolute path, download name) for a manifest file; refuses missing, unlisted or hash-mismatching files."""
    def unavailable():
        return ApiError("downloads_unavailable", "la descarga no está disponible por ahora; intenta más tarde")
    manifest = load_manifest(settings.downloads_dir)
    if not manifest:
        raise unavailable()
    entry = next((e for e in _entries(manifest) if e["file"] == file), None)
    if entry is None or os.path.basename(file) != file or file in ("", ".", ".."):
        raise ApiError("download_invalid", "enlace de descarga no válido")
    path = os.path.join(settings.downloads_dir, file)
    try:
        st = os.stat(path)
    except OSError:
        raise unavailable() from None
    cache_key = (path, st.st_mtime_ns, st.st_size, entry["sha256"])
    if not _verified.get(cache_key):
        h = hashlib.sha256()
        try:
            with open(path, "rb") as fh:
                for chunk in iter(lambda: fh.read(1 << 20), b""):
                    h.update(chunk)
        except OSError:
            log.error("installer %s cannot be read; refusing to serve it", file)
            raise unavailable() from None
        if not hmac.compare_digest(h.hexdigest(), entry["sha256"].lower()):
            log.error("installer %s does not match its manifest sha256; refusing to serve it", file)
            raise unavailable()
        _verified[cache_key] = True
    return path, file


def verify_at_startup(settings) -> None:
    """Log (never crash) when the published installer is missing or does not match its manifest."""
    entry = latest_entry(settings)
    if entry is None:
        log.warning("no downloads manifest/latest entry in %s; download links are disabled", settings.downloads_dir)
        return
    try:
        resolve_file(settings, entry["file"])
    except ApiError as exc:
        log.error("latest installer is not servable: %s", exc.code)
