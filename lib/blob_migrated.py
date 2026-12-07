"""Persistent migrated-player storage for Vercel deployments."""

from lib.blob_custom import enabled
from lib.storage_errors import StorageUnavailable
from lib.blob_json import read_json, write_json


def _pathname(server_id: str) -> str:
    return f"cod-stat/migrated/{server_id}.json"


def read_migrated(server_id: str) -> dict | None:
    if not enabled():
        return None
    try:
        return read_json(_pathname(server_id))
    except Exception as exc:
        raise StorageUnavailable("Could not read migrated players from Vercel Blob.") from exc


def write_migrated(server_id: str, data: dict) -> bool:
    if not enabled():
        return False
    try:
        write_json(_pathname(server_id), data)
    except Exception as exc:
        raise RuntimeError("Could not save migrated players to Vercel Blob.") from exc
    return True
