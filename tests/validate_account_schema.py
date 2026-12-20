import sqlite3
from pathlib import Path

db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys = ON")

for filename in (
    "schema.sql",
    "business-profile-migration.sql",
    "tenant-integrity-migration.sql",
    "account-foundation-migration.sql",
    "ai-studio-migration.sql",
):
    db.executescript(Path(filename).read_text(encoding="utf-8"))

db.execute("INSERT INTO businesses (id, name) VALUES (?, ?)", ("biz-a", "Business A"))
db.execute("INSERT INTO businesses (id, name) VALUES (?, ?)", ("biz-b", "Business B"))
db.execute(
    """INSERT INTO users
       (id, email, email_normalized, password_hash, status, email_verified_at)
       VALUES (?, ?, ?, ?, ?, ?)""",
    ("user-a", "Owner@example.com", "owner@example.com", "test-hash-a", "active", 100),
)
db.execute(
    """INSERT INTO users
       (id, email, email_normalized, password_hash, status, email_verified_at)
       VALUES (?, ?, ?, ?, ?, ?)""",
    ("user-b", "Other@example.com", "other@example.com", "test-hash-b", "active", 100),
)
db.execute(
    "INSERT INTO business_memberships (id, user_id, business_id, role) VALUES (?, ?, ?, ?)",
    ("membership-a", "user-a", "biz-a", "owner"),
)
db.execute(
    "INSERT INTO business_memberships (id, user_id, business_id, role) VALUES (?, ?, ?, ?)",
    ("membership-b", "user-b", "biz-b", "owner"),
)

def must_reject(label, operation):
    try:
        operation()
    except sqlite3.IntegrityError:
        print(label + ": correctly rejected")
    else:
        raise SystemExit(label + ": unexpectedly allowed")

must_reject(
    "Duplicate normalized email",
    lambda: db.execute(
        """INSERT INTO users
           (id, email, email_normalized, password_hash)
           VALUES (?, ?, ?, ?)""",
        ("user-c", "OWNER@example.com", "owner@example.com", "test-hash-c"),
    ),
)
must_reject(
    "Duplicate user/business membership",
    lambda: db.execute(
        "INSERT INTO business_memberships (id, user_id, business_id, role) VALUES (?, ?, ?, ?)",
        ("membership-duplicate", "user-a", "biz-a", "admin"),
    ),
)
must_reject(
    "Invalid membership role",
    lambda: db.execute(
        "INSERT INTO business_memberships (id, user_id, business_id, role) VALUES (?, ?, ?, ?)",
        ("membership-invalid-role", "user-a", "biz-b", "superuser"),
    ),
)
must_reject(
    "Session token hash with invalid format",
    lambda: db.execute(
        "INSERT INTO account_sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
        ("not-a-sha256-hash", "user-a", 100, 200),
    ),
)
must_reject(
    "Invalid account token purpose",
    lambda: db.execute(
        """INSERT INTO account_tokens
           (token_hash, user_id, purpose, created_at, expires_at)
           VALUES (?, ?, ?, ?, ?)""",
        ("a" * 64, "user-a", "magic_login", 100, 200),
    ),
)

db.execute(
    """INSERT INTO account_sessions
       (token_hash, user_id, created_at, expires_at)
       VALUES (?, ?, ?, ?)""",
    ("b" * 64, "user-a", 100, 200),
)
db.execute(
    """INSERT INTO account_tokens
       (token_hash, user_id, purpose, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?)""",
    ("c" * 64, "user-a", "verify_email", 100, 200),
)
db.execute(
    """INSERT INTO account_tokens
       (token_hash, user_id, purpose, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?)""",
    ("d" * 64, "user-a", "password_reset", 100, 200),
)

# Membership lookups must return only businesses explicitly linked to a user.
visible = {
    row[0]
    for row in db.execute(
        "SELECT business_id FROM business_memberships WHERE user_id = ?",
        ("user-a",),
    )
}
if visible != {"biz-a"}:
    raise SystemExit("Membership scope test failed: " + repr(visible))


# Account identity and membership timestamps use integer milliseconds,
# matching sessions and one-time tokens throughout the account model.
for table, columns in (
    ("users", ("created_at", "updated_at")),
    ("business_memberships", ("created_at",)),
):
    for column in columns:
        value = db.execute(
            f"SELECT {column} FROM {table} LIMIT 1"
        ).fetchone()[0]
        if not isinstance(value, int):
            raise SystemExit(f"{table}.{column} must be integer milliseconds")

must_reject(
    "Non-normalized account email",
    lambda: db.execute(
        """INSERT INTO users
           (id, email, email_normalized, password_hash)
           VALUES (?, ?, ?, ?)""",
        ("user-upper", "UPPER@example.com", "UPPER@example.com", "test-hash"),
    ),
)



# Account rate-limit subjects are stored only as SHA-256 hashes with bounded buckets.
db.execute(
    """INSERT INTO account_rate_limits
       (scope, subject_hash, window_start, window_end, attempt_count, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)""",
    ("login", "e" * 64, 1000, 61000, 1, 1000),
)
must_reject(
    "Invalid account rate-limit scope",
    lambda: db.execute(
        """INSERT INTO account_rate_limits
           (scope, subject_hash, window_start, window_end, attempt_count, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)""",
        ("unknown", "f" * 64, 1000, 61000, 1, 1000),
    ),
)
must_reject(
    "Invalid account rate-limit subject hash",
    lambda: db.execute(
        """INSERT INTO account_rate_limits
           (scope, subject_hash, window_start, window_end, attempt_count, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)""",
        ("login", "not-a-hash", 1000, 61000, 1, 1000),
    ),
)
must_reject(
    "Negative account rate-limit attempt count",
    lambda: db.execute(
        """INSERT INTO account_rate_limits
           (scope, subject_hash, window_start, window_end, attempt_count, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)""",
        ("login", "a" * 64, 1000, 61000, -1, 1000),
    ),
)
print("Account foundation schema and constraints passed.")

# AI Studio clones and knowledge sources must remain business- and membership-scoped.
db.execute(
    "INSERT INTO ai_clones (id, business_id, created_by_user_id, name) VALUES (?, ?, ?, ?)",
    ("clone-a", "biz-a", "user-a", "Assistant A"),
)
db.execute(
    """INSERT INTO ai_knowledge_sources
       (id, business_id, clone_id, source_type, title, content)
       VALUES (?, ?, ?, ?, ?, ?)""",
    ("knowledge-a", "biz-a", "clone-a", "manual", "Services", "Confirmed services"),
)

must_reject(
    "Clone cannot be created by a user without membership in that business",
    lambda: db.execute(
        "INSERT INTO ai_clones (id, business_id, created_by_user_id, name) VALUES (?, ?, ?, ?)",
        ("clone-cross", "biz-b", "user-a", "Cross-tenant clone"),
    ),
)
must_reject(
    "Knowledge source cannot be attached across businesses",
    lambda: db.execute(
        """INSERT INTO ai_knowledge_sources
           (id, business_id, clone_id, source_type, title, content)
           VALUES (?, ?, ?, ?, ?, ?)""",
        ("knowledge-cross", "biz-b", "clone-a", "manual", "Leak", "Should fail"),
    ),
)
must_reject(
    "Unsupported knowledge source type",
    lambda: db.execute(
        """INSERT INTO ai_knowledge_sources
           (id, business_id, clone_id, source_type, title, content)
           VALUES (?, ?, ?, ?, ?, ?)""",
        ("knowledge-invalid", "biz-a", "clone-a", "binary", "File", "No"),
    ),
)
must_reject(
    "Knowledge source exceeding 30 KB character limit",
    lambda: db.execute(
        """INSERT INTO ai_knowledge_sources
           (id, business_id, clone_id, source_type, title, content)
           VALUES (?, ?, ?, ?, ?, ?)""",
        ("knowledge-large", "biz-a", "clone-a", "text", "Large", "x" * 30001),
    ),
)
must_reject(
    "Clone name cannot be blank",
    lambda: db.execute(
        "INSERT INTO ai_clones (id, business_id, created_by_user_id, name) VALUES (?, ?, ?, ?)",
        ("clone-empty", "biz-a", "user-a", ""),
    ),
)
print("AI Studio schema tenant-isolation constraints passed.")
