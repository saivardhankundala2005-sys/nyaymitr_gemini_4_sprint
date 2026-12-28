import os
import json
import hmac
import hashlib
import secrets

_APP_DIR = os.path.dirname(os.path.abspath(__file__))
USERS_FILE = os.path.join(_APP_DIR, ".users.json")
WORKSPACES_DIR = os.path.join(_APP_DIR, ".workspaces")


def _load_users():
    if os.path.exists(USERS_FILE):
        try:
            with open(USERS_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
            if isinstance(data, dict):
                return data
        except Exception:
            pass
    return {}


def _save_users(users):
    with open(USERS_FILE, "w", encoding="utf-8") as f:
        json.dump(users, f, indent=2)


def _hash_password(password: str, salt: str = None):
    if not salt:
        salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000).hex()
    return f"{salt}${digest}"


def _verify_password(password: str, stored: str) -> bool:
    try:
        salt, _ = stored.split("$", 1)
        return hmac.compare_digest(_hash_password(password, salt), stored)
    except Exception:
        return False


def register_user(email: str, password: str, full_name: str, role: str):
    email_clean = email.strip().lower()
    if not email_clean or "@" not in email_clean:
        return False, "Please enter a valid email address."
    if len(password) < 6:
        return False, "Password must be at least 6 characters."
    users = _load_users()
    if email_clean in users:
        return False, "An account with this email already exists."

    users[email_clean] = {
        "email": email_clean,
        "name": full_name.strip() or email_clean.split("@")[0].title(),
        "role": role,
        "password_hash": _hash_password(password),
    }
    _save_users(users)
    return True, users[email_clean]


def authenticate_user(email: str, password: str):
    email_clean = email.strip().lower()
    users = _load_users()
    user = users.get(email_clean)
    if not user or not _verify_password(password, user.get("password_hash", "")):
        return False, "Invalid email or password."
    return True, user


def get_user_workspace_path(email: str) -> str:
    os.makedirs(WORKSPACES_DIR, exist_ok=True)
    safe_id = hashlib.sha256(email.strip().lower().encode("utf-8")).hexdigest()[:16]
    return os.path.join(WORKSPACES_DIR, f"ws_{safe_id}.json")
