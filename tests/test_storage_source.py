"""Regression coverage for SDK import failures hiding live data after deploy."""

import json
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from lib import blob_custom, blob_datasets, blob_migrated, blob_json, data_store
from lib.storage_errors import StorageUnavailable
from server import app


class BlobReadTests(unittest.TestCase):
    def read_operations(self):
        return [
            (blob_custom, "read_json", lambda: blob_custom.read_custom("819")),
            (blob_datasets, "read_json", lambda: blob_datasets.read_index("819")),
            (blob_datasets, "read_json", lambda: blob_datasets.read_dataset("819", "live")),
            (blob_migrated, "read_json", lambda: blob_migrated.read_migrated("819")),
        ]

    def test_sdk_api_used_by_app_still_exists(self):
        # Import the real pinned SDK, rather than mocking an API that was removed.
        from vercel.blob import sync as blob
        self.assertTrue(callable(blob.get_blob))
        self.assertTrue(callable(blob.put_blob))

    def test_read_failures_are_not_reported_as_missing(self):
        for module, operation, read in self.read_operations():
            with self.subTest(read=read), patch.object(module, "enabled", return_value=True):
                for error in (ImportError("SDK API removed"), PermissionError("credentials"), OSError("network")):
                    with patch.object(module, operation, side_effect=error):
                        with self.assertRaises(StorageUnavailable):
                            read()

    def test_remote_data_and_missing_files_are_distinct(self):
        for module, operation, read in self.read_operations():
            with self.subTest(module=module.__name__), patch.object(module, "enabled", return_value=True):
                for result in ({"live": True}, None):
                    with patch.object(module, operation, return_value=result):
                        self.assertEqual(read(), result)

    def test_sdk_response_and_missing_blob_are_distinct(self):
        from vercel.blob import sync as blob
        payload = {"players": [{"role_id": "remote"}]}
        with patch.object(blob, "get_blob", return_value=SimpleNamespace(body=json.dumps(payload).encode())) as get:
            self.assertEqual(blob_json.read_json("cod-stat/datasets/819/live.json"), payload)
            get.assert_called_once_with("cod-stat/datasets/819/live.json", access="private")
        with patch.object(blob, "get_blob", side_effect=blob.BlobNotFoundError("missing")):
            self.assertIsNone(blob_json.read_json("missing"))
        for effect in [PermissionError("denied"), ValueError("invalid JSON")]:
            with patch.object(blob, "get_blob", side_effect=effect), patch.object(blob_datasets, "enabled", return_value=True):
                with self.assertRaises(StorageUnavailable):
                    blob_datasets.read_dataset("819", "live")

    def test_write_preserves_path_and_unicode_with_current_sdk(self):
        from vercel.blob import sync as blob
        with patch.object(blob, "put_blob") as put:
            blob_json.write_json("cod-stat/custom/819.json", {"name": "Tiếng Việt"})
            args, kwargs = put.call_args
            self.assertEqual(args[0], "cod-stat/custom/819.json")
            self.assertEqual(json.loads(args[1]), {"name": "Tiếng Việt"})
            self.assertTrue(kwargs["allow_overwrite"])
            self.assertFalse(kwargs["add_random_suffix"])
            self.assertEqual(kwargs["access"], "private")
            self.assertEqual(kwargs["cache_control_max_age"], 0)

    def test_request_headers_are_available_to_oidc_and_cleared(self):
        from vercel.headers import get_headers
        captured = []
        with patch("server.list_datasets", side_effect=lambda _: captured.append(get_headers()) or []):
            app.test_client().get("/api/servers/819/datasets", headers={"x-vercel-oidc-token": "test-only"})
        self.assertEqual(next(v for k, v in captured[0].items() if k.lower() == "x-vercel-oidc-token"), "test-only")
        self.assertFalse(get_headers())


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
            self.assertEqual(response.get_json()["reason"], "StorageUnavailable")
            self.assertNotIn("private details", response.get_data(as_text=True))
        for path in ("/kvk.html", "/data/kvk-current.json"):
            with client.get(path) as response:
                self.assertEqual(response.status_code, 200)


if __name__ == "__main__":
    unittest.main()
