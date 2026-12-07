"""Storage failures must never be mistaken for missing player data."""


class StorageUnavailable(RuntimeError):
    """The remote source could not be read safely."""
