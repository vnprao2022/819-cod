"""Persistent custom-player storage for Vercel deployments.

On Vercel, imported snapshots and custom values live in the project's private
Blob store. Local development uses ``data/`` because production Functions
cannot persist writes to their deployment filesystem.
"""

import asyncio
import json
import os
import sys
from pathlib import Path

from lib.storage_errors import StorageUnavailable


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


async def _read(server_id: str) -> dict | None:
    from vercel.blob import AsyncBlobClient

    async with AsyncBlobClient() as client:
        # Read the just-saved value instead of a CDN-cached copy.  Older SDK
        # releases do not support use_cache, so retain a compatible fallback.
        try:
            result = await client.get(
                _pathname(server_id), access="private", use_cache=False
            )
        except TypeError:
            result = await client.get(_pathname(server_id), access="private")
        if result is None or result.status_code == 404:
            return None
        if result.status_code != 200 or result.content is None:
            raise StorageUnavailable("Invalid custom data response from Vercel Blob.")
    return json.loads(result.content.decode("utf-8"))


async def _write(server_id: str, data: dict) -> None:
    from vercel.blob import AsyncBlobClient

    payload = json.dumps(data, ensure_ascii=False, indent=2).encode("utf-8")
    async with AsyncBlobClient() as client:
        await client.put(
            _pathname(server_id),
            payload,
            access="private",
            content_type="application/json",
            overwrite=True,
            cache_control_max_age=0,
        )


def read_custom(server_id: str) -> dict | None:
    """Read custom data from Blob; ``None`` means there is no remote copy yet."""
    if not enabled():
        return None
    try:
        return asyncio.run(_read(server_id))
    except Exception as exc:
        raise StorageUnavailable("Could not read custom data from Vercel Blob.") from exc


def write_custom(server_id: str, data: dict) -> bool:
    """Write custom data to Blob and return whether Blob storage was used."""
    if not enabled():
        return False
    try:
        asyncio.run(_write(server_id, data))
    except Exception as exc:
        raise RuntimeError("Could not save custom data to Vercel Blob.") from exc
    return True
