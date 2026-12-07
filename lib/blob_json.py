"""JSON operations using the current Vercel SDK's synchronous OIDC API."""

import json


def read_json(pathname: str) -> dict | None:
    from vercel.api import session
    from vercel.blob import sync as blob

    with session():
        try:
            result = blob.get_blob(pathname, access="private")
        except blob.BlobNotFoundError:
            return None
        return json.loads(result.body.decode("utf-8"))


def write_json(pathname: str, data: dict) -> None:
    from vercel.api import session
    from vercel.blob import sync as blob

    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    with session():
        blob.put_blob(
            pathname, payload, access="private", content_type="application/json",
            allow_overwrite=True, add_random_suffix=False, cache_control_max_age=0,
        )


def delete_json(pathname: str) -> None:
    from vercel.api import session
    from vercel.blob import sync as blob

    with session():
        blob.delete_blob(pathname)
