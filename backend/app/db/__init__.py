"""Database repository package (Firestore with local SQLite WAL fallback)."""

from .firestore_repo import WorkspaceRepository

__all__ = ["WorkspaceRepository"]
