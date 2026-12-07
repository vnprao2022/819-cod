"""Persistent dataset JSON storage for Vercel deployments."""

from lib.blob_custom import enabled
from lib.storage_errors import StorageUnavailable
from lib.blob_json import read_json, write_json, delete_json


def _dataset_path(server_id: str, dataset_key: str) -> str:
    return f"cod-stat/datasets/{server_id}/{dataset_key}.json"


def _index_path(server_id: str) -> str:
    return f"cod-stat/datasets/{server_id}/index.json"


def read_dataset(server_id: str, dataset_key: str) -> dict | None:
    if not enabled():
        return None
    try:
        return read_json(_dataset_path(server_id, dataset_key))
    except Exception as exc:
        raise StorageUnavailable("Could not read dataset from Vercel Blob.") from exc


def write_dataset(server_id: str, dataset_key: str, data: dict) -> str:
    if not enabled():
        raise RuntimeError("Vercel Blob is not connected to this deployment.")
    try:
        pathname = _dataset_path(server_id, dataset_key)
        write_json(pathname, data)
        return pathname
    except Exception as exc:
        raise RuntimeError("Could not save dataset to Vercel Blob.") from exc


def delete_dataset(server_id: str, dataset_key: str) -> None:
    if not enabled():
        raise RuntimeError("Vercel Blob is not connected to this deployment.")
    try:
        delete_json(_dataset_path(server_id, dataset_key))
    except Exception:
        # A dataset bundled with the deployment has no corresponding Blob.
        # The index tombstone still hides it after deletion.
        return


def read_index(server_id: str) -> dict | None:
    if not enabled():
        return None
    try:
        return read_json(_index_path(server_id))
    except Exception as exc:
        raise StorageUnavailable("Could not read dataset index from Vercel Blob.") from exc


def write_index(server_id: str, data: dict) -> None:
    if not enabled():
        raise RuntimeError("Vercel Blob is not connected to this deployment.")
    try:
        write_json(_index_path(server_id), data)
    except Exception as exc:
        raise RuntimeError("Could not update the dataset index in Vercel Blob.") from exc
