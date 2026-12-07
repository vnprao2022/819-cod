"""Regression coverage for SDK import failures hiding live data after deploy."""

import json
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from lib import blob_custom, blob_datasets, blob_migrated, data_store
from lib.storage_errors import StorageUnavailable
from server import app


class BlobReadTests(unittest.TestCase):
    def read_operations(self):
        return [
            (blob_custom, "_read", lambda: blob_custom.read_custom("819")),
            (blob_datasets, "_read_json", lambda: blob_datasets.read_index("819")),
            (blob_datasets, "_read_json", lambda: blob_datasets.read_dataset("819", "live")),
            (blob_migrated, "_read", lambda: blob_migrated.read_migrated("819")),
        ]

    def test_sdk_api_used_by_app_still_exists(self):
        # Import the real pinned SDK, rather than mocking an API that was removed.
        from vercel.blob import AsyncBlobClient
        self.assertTrue(callable(AsyncBlobClient.get))
        self.assertTrue(callable(AsyncBlobClient.put))

    def test_read_failures_are_not_reported_as_missing(self):
        for module, operation, read in self.read_operations():
            with self.subTest(read=read), patch.object(module, "enabled", return_value=True):
                for error in (ImportError("SDK API removed"), PermissionError("credentials"), OSError("network")):
                    with patch.object(module, operation, new=AsyncMock(side_effect=error)):
                        with self.assertRaises(StorageUnavailable):
                            read()

    def test_remote_data_and_missing_files_are_distinct(self):
        for module, operation, read in self.read_operations():
            with self.subTest(module=module.__name__), patch.object(module, "enabled", return_value=True):
                for result in ({"live": True}, None):
                    with patch.object(module, operation, new=AsyncMock(return_value=result)):
                        self.assertEqual(read(), result)

    def test_sdk_response_status_and_json_are_checked(self):
        payload = {"players": [{"role_id": "remote"}]}
        for response, expected in [
            (SimpleNamespace(status_code=200, content=json.dumps(payload).encode()), payload),
            (None, None),
            (SimpleNamespace(status_code=404, content=None), None),
        ]:
            client = AsyncMock()
            client.get.return_value = response
            with patch("vercel.blob.AsyncBlobClient") as constructor, patch.object(blob_datasets, "enabled", return_value=True):
                constructor.return_value.__aenter__.return_value = client
                self.assertEqual(blob_datasets.read_dataset("819", "live"), expected)
                client.get.assert_awaited_once_with("cod-stat/datasets/819/live.json", access="private", use_cache=False)
        for response in [SimpleNamespace(status_code=403, content=b"{}"), SimpleNamespace(status_code=200, content=b"invalid")]:
            client = AsyncMock()
            client.get.return_value = response
            with patch("vercel.blob.AsyncBlobClient") as constructor, patch.object(blob_datasets, "enabled", return_value=True):
                constructor.return_value.__aenter__.return_value = client
                with self.assertRaises(StorageUnavailable):
                    blob_datasets.read_dataset("819", "live")


class ProductionSourceTests(unittest.TestCase):
    def test_vercel_never_substitutes_bundled_snapshots(self):
        with (
            patch.object(data_store, "is_vercel", return_value=True),
            patch.object(data_store, "read_blob_dataset_index", return_value=None),
            patch.object(data_store, "read_blob_dataset", return_value=None),
            patch.object(data_store, "read_custom", return_value=None),
            patch.object(data_store, "read_migrated", return_value=None),
            patch.object(data_store, "_read_json", side_effect=AssertionError("Local snapshot used")),
            patch.object(data_store, "_list_local_datasets", side_effect=AssertionError("Local index used")),
        ):
            self.assertEqual(data_store.list_datasets("819"), [])
            self.assertIsNone(data_store.get_dataset("819", "local"))
            self.assertEqual(data_store.get_custom("819"), {})
            self.assertEqual(data_store.get_migrated("819")["players"], {})

    def test_live_api_data_is_preserved_and_failure_is_503(self):
        client = app.test_client()
        live = [{"key": "current-live", "player_count": 123}]
        with patch("server.list_datasets", return_value=live):
            self.assertEqual(client.get("/api/servers/819/datasets").get_json(), live)
        with patch("server.list_datasets", side_effect=StorageUnavailable("private details")), self.assertLogs(app.logger, level="ERROR"):
            response = client.get("/api/servers/819/datasets")
            self.assertEqual(response.status_code, 503)
            self.assertEqual(response.get_json()["code"], "storage_unavailable")
            self.assertNotIn("private details", response.get_data(as_text=True))
        for path in ("/kvk.html", "/data/kvk-current.json"):
            with client.get(path) as response:
                self.assertEqual(response.status_code, 200)


if __name__ == "__main__":
    unittest.main()
