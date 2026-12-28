"""Unified WorkspaceRepository supporting Google Cloud Firestore with automatic local SQLite (WAL) fallback."""

from __future__ import annotations

import json
import logging
import os
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from app.config import GOOGLE_APPLICATION_CREDENTIALS, GOOGLE_CLOUD_PROJECT, SQLITE_DB_PATH

logger = logging.getLogger(__name__)

VALID_COLLECTIONS = ("cases", "conversations", "fir_reports", "tracked_cases", "feedback")


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


class WorkspaceRepository:
    """User-isolated persistence layer backed by Firestore (when ADC is available) or local SQLite (WAL)."""

    def __init__(self, sqlite_path: Optional[Path] = None, project_id: Optional[str] = None) -> None:
        self.sqlite_path = Path(sqlite_path or SQLITE_DB_PATH)
        self.project_id = project_id or GOOGLE_CLOUD_PROJECT
        self._firestore_client: Any = None
        self._sqlite_conn: Optional[sqlite3.Connection] = None
        self._lock = threading.RLock()
        self.backend_type: str = "sqlite"

        if not self._try_init_firestore():
            self._init_sqlite()

    def _try_init_firestore(self) -> bool:
        """Attempt to initialize Google Cloud Firestore only when credentials/ADC are present."""
        creds_path = os.getenv("GOOGLE_APPLICATION_CREDENTIALS", GOOGLE_APPLICATION_CREDENTIALS).strip()
        explicit_firestore = os.getenv("USE_FIRESTORE", "").strip().lower() in ("1", "true", "yes")

        if not creds_path and not explicit_firestore:
            # Avoid slow metadata-server timeouts on local developer laptops when no ADC is configured.
            try:
                import google.auth  # type: ignore

                _, detected_project = google.auth.default()
                if not detected_project:
                    return False
            except Exception:
                return False

        if creds_path and not Path(creds_path).exists():
            logger.warning("GOOGLE_APPLICATION_CREDENTIALS points to missing file %s; falling back to SQLite.", creds_path)
            return False

        try:
            from google.cloud import firestore  # type: ignore

            client = firestore.Client(project=self.project_id)
            self._firestore_client = client
            self.backend_type = "firestore"
            logger.info("WorkspaceRepository connected to Google Cloud Firestore (project=%s).", self.project_id)
            return True
        except Exception as exc:
            logger.info("Firestore unavailable (%s); using local SQLite WAL fallback.", exc)
            self._firestore_client = None
            return False

    def _init_sqlite(self) -> None:
        self.sqlite_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(str(self.sqlite_path), check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA synchronous=NORMAL;")
        conn.execute("PRAGMA busy_timeout=5000;")

        with conn:
            for table in VALID_COLLECTIONS:
                conn.execute(
                    f"""
                    CREATE TABLE IF NOT EXISTS {table} (
                        id TEXT PRIMARY KEY,
                        user_id TEXT NOT NULL,
                        case_id TEXT,
                        created_at TEXT NOT NULL,
                        updated_at TEXT NOT NULL,
                        payload TEXT NOT NULL
                    );
                    """
                )
                conn.execute(
                    f"CREATE INDEX IF NOT EXISTS idx_{table}_user_updated ON {table} (user_id, updated_at DESC);"
                )
                conn.execute(
                    f"CREATE INDEX IF NOT EXISTS idx_{table}_user_case ON {table} (user_id, case_id);"
                )

        self._sqlite_conn = conn
        self.backend_type = "sqlite"
        logger.info("WorkspaceRepository initialized with local SQLite WAL at %s.", self.sqlite_path)

    def _validate_collection(self, collection: str) -> str:
        if collection not in VALID_COLLECTIONS:
            raise ValueError(f"Unsupported collection '{collection}'. Must be one of {VALID_COLLECTIONS}.")
        return collection

    def _sanitize_user(self, user_id: Optional[str]) -> str:
        uid = (user_id or "default_user").strip()
        return uid if uid else "default_user"

    # ------------------------------------------------------------------
    # Generic user-isolated CRUD
    # ------------------------------------------------------------------

    def create_record(
        self,
        collection: str,
        user_id: str,
        data: Dict[str, Any],
        record_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        col = self._validate_collection(collection)
        uid = self._sanitize_user(user_id)
        now = _utc_now()
        rid = record_id or str(uuid.uuid4())

        record = dict(data)
        record["id"] = rid
        record["user_id"] = uid
        record.setdefault("created_at", now)
        record["updated_at"] = now

        if self.backend_type == "firestore" and self._firestore_client is not None:
            doc_ref = (
                self._firestore_client.collection("users")
                .document(uid)
                .collection(col)
                .document(rid)
            )
            doc_ref.set(record)
            return record

        case_id = record.get("case_id")
        with self._lock:
            assert self._sqlite_conn is not None
            with self._sqlite_conn:
                self._sqlite_conn.execute(
                    f"""
                    INSERT OR REPLACE INTO {col} (id, user_id, case_id, created_at, updated_at, payload)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (rid, uid, case_id, record["created_at"], record["updated_at"], json.dumps(record)),
                )
        return record

    def get_record(self, collection: str, user_id: str, record_id: str) -> Optional[Dict[str, Any]]:
        col = self._validate_collection(collection)
        uid = self._sanitize_user(user_id)

        if self.backend_type == "firestore" and self._firestore_client is not None:
            snap = (
                self._firestore_client.collection("users")
                .document(uid)
                .collection(col)
                .document(record_id)
                .get()
            )
            if not snap.exists:
                return None
            item = snap.to_dict() or {}
            if item.get("user_id") != uid:
                return None
            return item

        with self._lock:
            assert self._sqlite_conn is not None
            row = self._sqlite_conn.execute(
                f"SELECT payload FROM {col} WHERE id = ? AND user_id = ?",
                (record_id, uid),
            ).fetchone()
        return json.loads(row["payload"]) if row else None

    def list_records(
        self,
        collection: str,
        user_id: str,
        case_id: Optional[str] = None,
        limit: int = 100,
    ) -> List[Dict[str, Any]]:
        col = self._validate_collection(collection)
        uid = self._sanitize_user(user_id)

        if self.backend_type == "firestore" and self._firestore_client is not None:
            query = self._firestore_client.collection("users").document(uid).collection(col)
            if case_id:
                query = query.where("case_id", "==", case_id)
            docs = [d.to_dict() for d in query.stream() if d.exists]
            docs.sort(key=lambda x: x.get("updated_at", ""), reverse=True)
            return docs[:limit]

        with self._lock:
            assert self._sqlite_conn is not None
            if case_id:
                rows = self._sqlite_conn.execute(
                    f"SELECT payload FROM {col} WHERE user_id = ? AND case_id = ? ORDER BY updated_at DESC LIMIT ?",
                    (uid, case_id, limit),
                ).fetchall()
            else:
                rows = self._sqlite_conn.execute(
                    f"SELECT payload FROM {col} WHERE user_id = ? ORDER BY updated_at DESC LIMIT ?",
                    (uid, limit),
                ).fetchall()
        return [json.loads(r["payload"]) for r in rows]

    def update_record(
        self,
        collection: str,
        user_id: str,
        record_id: str,
        updates: Dict[str, Any],
    ) -> Optional[Dict[str, Any]]:
        existing = self.get_record(collection, user_id, record_id)
        if not existing:
            return None
        merged = dict(existing)
        for key, value in updates.items():
            if value is not None and key not in ("id", "user_id", "created_at"):
                merged[key] = value
        merged["updated_at"] = _utc_now()
        return self.create_record(collection, user_id, merged, record_id=record_id)

    def delete_record(self, collection: str, user_id: str, record_id: str) -> bool:
        col = self._validate_collection(collection)
        uid = self._sanitize_user(user_id)

        if self.backend_type == "firestore" and self._firestore_client is not None:
            doc_ref = (
                self._firestore_client.collection("users")
                .document(uid)
                .collection(col)
                .document(record_id)
            )
            if not doc_ref.get().exists:
                return False
            doc_ref.delete()
            return True

        with self._lock:
            assert self._sqlite_conn is not None
            with self._sqlite_conn:
                cur = self._sqlite_conn.execute(
                    f"DELETE FROM {col} WHERE id = ? AND user_id = ?",
                    (record_id, uid),
                )
            return cur.rowcount > 0

    # ------------------------------------------------------------------
    # Domain convenience methods
    # ------------------------------------------------------------------

    def create_case(self, user_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.create_record("cases", user_id, data)

    def list_cases(self, user_id: str, limit: int = 100) -> List[Dict[str, Any]]:
        return self.list_records("cases", user_id, limit=limit)

    def get_case(self, user_id: str, case_id: str) -> Optional[Dict[str, Any]]:
        return self.get_record("cases", user_id, case_id)

    def update_case(self, user_id: str, case_id: str, updates: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        return self.update_record("cases", user_id, case_id, updates)

    def delete_case(self, user_id: str, case_id: str) -> bool:
        return self.delete_record("cases", user_id, case_id)

    def save_conversation_turn(
        self,
        user_id: str,
        conversation_id: Optional[str],
        user_message: str,
        assistant_message: str,
        interaction_id: Optional[str] = None,
        case_id: Optional[str] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        cid = conversation_id or str(uuid.uuid4())
        existing = self.get_record("conversations", user_id, cid) or {
            "id": cid,
            "case_id": case_id,
            "title": user_message[:80],
            "messages": [],
            "last_interaction_id": None,
        }
        now = _utc_now()
        messages = list(existing.get("messages", []))
        messages.append({"role": "user", "content": user_message, "timestamp": now})
        messages.append(
            {
                "role": "assistant",
                "content": assistant_message,
                "interaction_id": interaction_id,
                "timestamp": now,
                "metadata": metadata or {},
            }
        )
        existing["messages"] = messages
        existing["last_interaction_id"] = interaction_id or existing.get("last_interaction_id")
        if case_id:
            existing["case_id"] = case_id
        return self.create_record("conversations", user_id, existing, record_id=cid)

    def get_conversation(self, user_id: str, conversation_id: str) -> Optional[Dict[str, Any]]:
        return self.get_record("conversations", user_id, conversation_id)

    def list_conversations(
        self,
        user_id: str,
        case_id: Optional[str] = None,
        limit: int = 50,
    ) -> List[Dict[str, Any]]:
        return self.list_records("conversations", user_id, case_id=case_id, limit=limit)

    def save_fir_report(self, user_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.create_record("fir_reports", user_id, data)

    def list_fir_reports(self, user_id: str, case_id: Optional[str] = None, limit: int = 50) -> List[Dict[str, Any]]:
        return self.list_records("fir_reports", user_id, case_id=case_id, limit=limit)

    def save_tracked_case(self, user_id: str, data: Dict[str, Any], record_id: Optional[str] = None) -> Dict[str, Any]:
        return self.create_record("tracked_cases", user_id, data, record_id=record_id)

    def list_tracked_cases(self, user_id: str, limit: int = 50) -> List[Dict[str, Any]]:
        return self.list_records("tracked_cases", user_id, limit=limit)

    def save_feedback(self, user_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.create_record("feedback", user_id, data)

    def status(self) -> Dict[str, Any]:
        return {
            "backend": self.backend_type,
            "project_id": self.project_id if self.backend_type == "firestore" else None,
            "sqlite_path": str(self.sqlite_path) if self.backend_type == "sqlite" else None,
        }
