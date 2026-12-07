"""Persistent custom-player storage for Vercel deployments.

On Vercel, imported snapshots and custom values live in the project's private
Blob store. Local development uses ``data/`` because production Functions
cannot persist writes to their deployment filesystem.
"""

import os
import sys
from pathlib import Path

from lib.storage_errors import StorageUnavailable
from lib.blob_json import read_json, write_json


def is_vercel() -> bool:
    """Return whether the code is running inside a Vercel deployment."""
    # BLOB_STORE_ID is injected whenever this project is connected to Blob.
    # It is the most reliable signal for Python functions across Vercel runtimes.
    return bool(
        os.environ.get("VERCEL")
        or os.environ.get("VERCEL_ENV")
        or os.environ.get("VERCEL_URL")
        or os.environ.get("VERCEL_REGION")
        or os.environ.get("BLOB_STORE_ID")
        or os.environ.get("AWS_LAMBDA_FUNCTION_NAME")
        or Path("/var/task").exists()
        # This project is maintained locally on Windows; Vercel Functions run
        # on Linux even when the usual VERCEL_* variables are unavailable.
        or sys.platform.startswith("linux")
    )


def enabled() -> bool:
    """Return whether this request can use the connected Vercel Blob store.

    Connected private stores use Vercel's short-lived OIDC credentials in a
    deployed Function. A BLOB_READ_WRITE_TOKEN is therefore optional there.
    """
    return is_vercel()


def _pathname(server_id: str) -> str:
    return f"cod-stat/custom/{server_id}.json"


def read_custom(server_id: str) -> dict | None:
    """Read custom data from Blob; ``None`` means there is no remote copy yet."""
    if not enabled():
        return None
    try:
        return read_json(_pathname(server_id))
    except Exception as exc:
        raise StorageUnavailable("Could not read custom data from Vercel Blob.") from exc


def write_custom(server_id: str, data: dict) -> bool:
    """Write custom data to Blob and return whether Blob storage was used."""
    if not enabled():
        return False
    try:
        write_json(_pathname(server_id), data)
    except Exception as exc:
        raise RuntimeError("Could not save custom data to Vercel Blob.") from exc
    return True
