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
    "business-operations-migration.sql",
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

# Conversation and message records must remain bound to the same tenant.
db.execute(
    "INSERT INTO conversations (id, business_id) VALUES (?, ?)",
    ("conversation-a", "biz-a"),
)
db.execute(
    "INSERT INTO conversations (id, business_id) VALUES (?, ?)",
    ("conversation-b", "biz-b"),
)
db.execute(
    """INSERT INTO messages (id, business_id, conversation_id, role, content)
       VALUES (?, ?, ?, ?, ?)""",
    ("message-a", "biz-a", "conversation-a", "user", "Tenant A message"),
)

must_reject(
    "Message cannot be inserted into another business conversation",
    lambda: db.execute(
        """INSERT INTO messages (id, business_id, conversation_id, role, content)
           VALUES (?, ?, ?, ?, ?)""",
        ("message-cross", "biz-b", "conversation-a", "user", "Cross-tenant"),
    ),
)
must_reject(
    "Message tenant cannot be changed to a different business",
    lambda: db.execute(
        "UPDATE messages SET business_id = ? WHERE id = ?",
        ("biz-b", "message-a"),
    ),
)
must_reject(
    "Conversation tenant cannot change while retaining another tenant's messages",
    lambda: db.execute(
        "UPDATE conversations SET business_id = ? WHERE id = ?",
        ("biz-b", "conversation-a"),
    ),
)
must_reject(
    "Conversation identity cannot be changed away from existing message references",
    lambda: db.execute(
        "UPDATE conversations SET id = ? WHERE id = ?",
        ("conversation-renamed", "conversation-a"),
    ),
)
print("Conversation and message tenant-integrity triggers passed.")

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
must_reject(
    "Clone business cannot be reassigned away from its creator membership",
    lambda: db.execute(
        "UPDATE ai_clones SET business_id = ? WHERE id = ?",
        ("biz-b", "clone-a"),
    ),
)
db.execute(
    "INSERT INTO ai_clones (id, business_id, created_by_user_id, name) VALUES (?, ?, ?, ?)",
    ("clone-b", "biz-b", "user-b", "Assistant B"),
)
must_reject(
    "Knowledge source business cannot be reassigned away from its clone",
    lambda: db.execute(
        "UPDATE ai_knowledge_sources SET business_id = ? WHERE id = ?",
        ("biz-b", "knowledge-a"),
    ),
)
must_reject(
    "Knowledge source cannot be moved to another business clone",
    lambda: db.execute(
        "UPDATE ai_knowledge_sources SET clone_id = ? WHERE id = ?",
        ("clone-b", "knowledge-a"),
    ),
)
must_reject(
    "Creator membership cannot be deleted while its AI clone exists",
    lambda: db.execute(
        "DELETE FROM business_memberships WHERE user_id = ? AND business_id = ?",
        ("user-a", "biz-a"),
    ),
)
print("AI Studio schema tenant-isolation constraints passed.")


# Business operations records are isolated by business and creator membership.
db.execute(
    """INSERT INTO business_customers
       (id, business_id, created_by_user_id, name)
       VALUES (?, ?, ?, ?)""",
    ("customer-a", "biz-a", "user-a", "Customer A"),
)
db.execute(
    """INSERT INTO business_services
       (id, business_id, created_by_user_id, name, price_minor)
       VALUES (?, ?, ?, ?, ?)""",
    ("service-a", "biz-a", "user-a", "Repair service", 250000),
)
db.execute(
    """INSERT INTO business_inventory
       (id, business_id, created_by_user_id, name, sku, quantity)
       VALUES (?, ?, ?, ?, ?, ?)""",
    ("stock-a", "biz-a", "user-a", "Inverter", "SKU-A-1", 4),
)
db.execute(
    """INSERT INTO business_inventory
       (id, business_id, created_by_user_id, name, quantity)
       VALUES (?, ?, ?, ?, ?)""",
    ("stock-b", "biz-a", "user-a", "Battery", 2),
)
db.execute(
    """INSERT INTO business_customers
       (id, business_id, created_by_user_id, name)
       VALUES (?, ?, ?, ?)""",
    ("customer-b", "biz-b", "user-b", "Customer B"),
)
db.execute(
    """INSERT INTO business_inventory
       (id, business_id, created_by_user_id, name, sku, quantity)
       VALUES (?, ?, ?, ?, ?, ?)""",
    ("stock-biz-b", "biz-b", "user-b", "Other inverter", "SKU-B-1", 1),
)
db.execute(
    """INSERT INTO business_orders
       (id, business_id, created_by_user_id, customer_id, order_number, total_minor)
       VALUES (?, ?, ?, ?, ?, ?)""",
    ("order-a", "biz-a", "user-a", "customer-a", "A-001", 250000),
)
db.execute(
    """INSERT INTO business_order_items
       (id, business_id, order_id, inventory_id, description, quantity, unit_price_minor, line_total_minor)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
    ("order-item-a", "biz-a", "order-a", "stock-a", "Inverter", 1, 250000, 250000),
)
db.execute(
    """INSERT INTO business_finance_entries
       (id, business_id, created_by_user_id, entry_type, category, amount_minor, occurred_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)""",
    ("finance-a", "biz-a", "user-a", "income", "Sales", 250000, 1000),
)

db.execute(
    """INSERT INTO business_projects
       (id, business_id, created_by_user_id, name, description, status, due_date)
       VALUES (?, ?, ?, ?, ?, ?, ?)""",
    ("project-a", "biz-a", "user-a", "Website refresh", "Prepare new pages", "in_progress", "2027-01-15"),
)

must_reject(
    "Customer cannot be created by a non-member",
    lambda: db.execute(
        "INSERT INTO business_customers (id, business_id, created_by_user_id, name) VALUES (?, ?, ?, ?)",
        ("customer-cross", "biz-b", "user-a", "Cross tenant"),
    ),
)
must_reject(
    "Order cannot reference another business customer",
    lambda: db.execute(
        """INSERT INTO business_orders
           (id, business_id, created_by_user_id, customer_id, order_number)
           VALUES (?, ?, ?, ?, ?)""",
        ("order-cross", "biz-b", "user-b", "customer-a", "B-001"),
    ),
)
must_reject(
    "Order item cannot reference another business inventory item",
    lambda: db.execute(
        """INSERT INTO business_order_items
           (id, business_id, order_id, inventory_id, description, quantity, unit_price_minor, line_total_minor)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
        ("item-cross", "biz-a", "order-a", "stock-other", "Invalid", 1, 100, 100),
    ),
)
must_reject(
    "Order item cannot reference a real inventory item owned by another business",
    lambda: db.execute(
        """INSERT INTO business_order_items
           (id, business_id, order_id, inventory_id, description, quantity, unit_price_minor, line_total_minor)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
        ("item-cross-real", "biz-a", "order-a", "stock-biz-b", "Cross-tenant stock", 1, 100, 100),
    ),
)
must_reject(
    "Order cannot reference a real customer owned by another business",
    lambda: db.execute(
        """INSERT INTO business_orders
           (id, business_id, created_by_user_id, customer_id, order_number)
           VALUES (?, ?, ?, ?, ?)""",
        ("order-cross-real", "biz-a", "user-a", "customer-b", "A-CROSS"),
    ),
)
must_reject(
    "Service cannot be created by a user without membership in its business",
    lambda: db.execute(
        """INSERT INTO business_services
           (id, business_id, created_by_user_id, name)
           VALUES (?, ?, ?, ?)""",
        ("service-cross", "biz-b", "user-a", "Unauthorized service"),
    ),
)
must_reject(
    "Duplicate inventory SKU within the same business",
    lambda: db.execute(
        """INSERT INTO business_inventory
           (id, business_id, created_by_user_id, name, sku)
           VALUES (?, ?, ?, ?, ?)""",
        ("stock-duplicate-sku", "biz-a", "user-a", "Duplicate SKU", "SKU-A-1"),
    ),
)
must_reject(
    "Finance entry cannot be created by a non-member",
    lambda: db.execute(
        """INSERT INTO business_finance_entries
           (id, business_id, created_by_user_id, entry_type, category, amount_minor, occurred_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)""",
        ("finance-cross", "biz-b", "user-a", "expense", "Supplies", 100, 1000),
    ),
)
must_reject(
    "Invalid order status",
    lambda: db.execute(
        """INSERT INTO business_orders
           (id, business_id, created_by_user_id, order_number, status)
           VALUES (?, ?, ?, ?, ?)""",
        ("order-invalid", "biz-a", "user-a", "A-002", "shipped"),
    ),
)

# Order status changes follow the allowed forward-only lifecycle.
db.execute(
    """INSERT INTO business_orders
       (id, business_id, created_by_user_id, order_number, status)
       VALUES (?, ?, ?, ?, ?)""",
    ("order-lifecycle", "biz-a", "user-a", "A-LIFE", "new"),
)
must_reject(
    "Order cannot skip directly from new to completed",
    lambda: db.execute("UPDATE business_orders SET status = 'completed' WHERE id = 'order-lifecycle'"),
)
db.execute("UPDATE business_orders SET status = 'confirmed' WHERE id = 'order-lifecycle'")
db.execute("UPDATE business_orders SET status = 'in_progress' WHERE id = 'order-lifecycle'")
db.execute("UPDATE business_orders SET status = 'completed' WHERE id = 'order-lifecycle'")
must_reject(
    "Completed order cannot be reopened",
    lambda: db.execute("UPDATE business_orders SET status = 'in_progress' WHERE id = 'order-lifecycle'"),
)
db.execute(
    """INSERT INTO business_orders
       (id, business_id, created_by_user_id, order_number, status)
       VALUES (?, ?, ?, ?, ?)""",
    ("order-cancelled", "biz-a", "user-a", "A-CANCEL", "new"),
)
db.execute("UPDATE business_orders SET status = 'cancelled' WHERE id = 'order-cancelled'")
must_reject(
    "Cancelled order cannot be reopened",
    lambda: db.execute("UPDATE business_orders SET status = 'confirmed' WHERE id = 'order-cancelled'"),
)
must_reject(
    "Negative inventory quantity",
    lambda: db.execute(
        """INSERT INTO business_inventory
           (id, business_id, created_by_user_id, name, quantity)
           VALUES (?, ?, ?, ?, ?)""",
        ("stock-invalid", "biz-a", "user-a", "Invalid stock", -1),
    ),
)
must_reject(
    "Negative finance amount",
    lambda: db.execute(
        """INSERT INTO business_finance_entries
           (id, business_id, created_by_user_id, entry_type, category, amount_minor, occurred_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)""",
        ("finance-invalid", "biz-a", "user-a", "expense", "Supplies", -1, 1000),
    ),
)

must_reject(
    "Project cannot be created by a non-member",
    lambda: db.execute(
        "INSERT INTO business_projects (id, business_id, created_by_user_id, name) VALUES (?, ?, ?, ?)",
        ("project-cross", "biz-b", "user-a", "Cross tenant"),
    ),
)
must_reject(
    "Invalid project status",
    lambda: db.execute(
        "INSERT INTO business_projects (id, business_id, created_by_user_id, name, status) VALUES (?, ?, ?, ?, ?)",
        ("project-invalid", "biz-a", "user-a", "Invalid status", "started"),
    ),
)
must_reject(
    "Customer cannot be reassigned to another business",
    lambda: db.execute(
        "UPDATE business_customers SET business_id = ? WHERE id = ?",
        ("biz-b", "customer-a"),
    ),
)
must_reject(
    "Order cannot be reassigned to a business that does not own its customer",
    lambda: db.execute(
        "UPDATE business_orders SET customer_id = ? WHERE id = ?",
        ("customer-b", "order-a"),
    ),
)
must_reject(
    "Order item cannot be reassigned to another business inventory item",
    lambda: db.execute(
        "UPDATE business_order_items SET inventory_id = ? WHERE id = ?",
        ("stock-biz-b", "order-item-a"),
    ),
)
must_reject(
    "Service cannot be reassigned to another business",
    lambda: db.execute(
        "UPDATE business_services SET business_id = ? WHERE id = ?",
        ("biz-b", "service-a"),
    ),
)
must_reject(
    "Inventory cannot be reassigned to another business",
    lambda: db.execute(
        "UPDATE business_inventory SET business_id = ? WHERE id = ?",
        ("biz-b", "stock-a"),
    ),
)
must_reject(
    "Order cannot be reassigned away from its customer tenant",
    lambda: db.execute(
        "UPDATE business_orders SET business_id = ? WHERE id = ?",
        ("biz-b", "order-a"),
    ),
)
must_reject(
    "Order item cannot be reassigned to another business",
    lambda: db.execute(
        "UPDATE business_order_items SET business_id = ? WHERE id = ?",
        ("biz-b", "order-item-a"),
    ),
)
must_reject(
    "Order item cannot be moved to another business order",
    lambda: db.execute(
        "UPDATE business_order_items SET order_id = ? WHERE id = ?",
        ("order-b", "order-item-a"),
    ),
)
must_reject(
    "Finance entry cannot be reassigned to another business",
    lambda: db.execute(
        "UPDATE business_finance_entries SET business_id = ? WHERE id = ?",
        ("biz-b", "finance-a"),
    ),
)
must_reject(
    "Project cannot be reassigned to another business",
    lambda: db.execute(
        "UPDATE business_projects SET business_id = ? WHERE id = ?",
        ("biz-b", "project-a"),
    ),
)
must_reject(
    "Creator membership cannot be deleted while business records depend on it",
    lambda: db.execute(
        "DELETE FROM business_memberships WHERE user_id = ? AND business_id = ?",
        ("user-a", "biz-a"),
    ),
)
print("Business operations schema and tenant-isolation constraints passed.")


# Invoice and payment records enforce financial integrity at the database layer.
db.execute(
    """INSERT INTO business_invoices
       (id, business_id, created_by_user_id, invoice_number, status, currency,
        subtotal_minor, discount_minor, tax_minor, total_minor, issued_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
    ("invoice-a", "biz-a", "user-a", "INV-A-001", "issued", "PKR",
     2000, 0, 0, 2000, 1000),
)
db.execute(
    """INSERT INTO business_invoices
       (id, business_id, created_by_user_id, invoice_number, status, currency,
        subtotal_minor, total_minor, issued_at, notes, due_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
    ("invoice-issued-no-payment", "biz-a", "user-a", "INV-A-002", "draft",
     "PKR", 3000, 3000, None, "Original terms", 9000),
)
db.execute(
    """INSERT INTO business_invoice_items
       (id, business_id, invoice_id, description, quantity, unit_price_minor, line_total_minor)
       VALUES (?, ?, ?, ?, ?, ?, ?)""",
    ("invoice-item-a", "biz-a", "invoice-issued-no-payment", "Consultation", 1, 3000, 3000),
)
db.execute(
    "UPDATE business_invoices SET status = 'issued', issued_at = ? WHERE id = ?",
    (1050, "invoice-issued-no-payment"),
)

db.execute(
    """INSERT INTO business_finance_entries
       (id, business_id, created_by_user_id, entry_type, category,
        amount_minor, currency, occurred_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
    ("finance-payment-a", "biz-a", "user-a", "income", "invoice_payment",
     1200, "PKR", 1100),
)
db.execute(
    """INSERT INTO business_payments
       (id, business_id, invoice_id, finance_entry_id, created_by_user_id,
        amount_minor, currency, payment_method, external_reference, paid_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
    ("payment-a", "biz-a", "invoice-a", "finance-payment-a", "user-a",
     1200, "PKR", "cash", "receipt-a", 1100),
)
must_reject(
    "Payment cannot overpay an issued invoice",
    lambda: db.execute(
        """INSERT INTO business_payments
           (id, business_id, invoice_id, finance_entry_id, created_by_user_id,
            amount_minor, currency, payment_method, external_reference, paid_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        ("payment-over", "biz-a", "invoice-a", "finance-over", "user-a",
         801, "PKR", "cash", "receipt-over", 1200),
    ),
)
def insert_payment_for_draft_invoice():
    db.execute(
        """INSERT INTO business_invoices
           (id, business_id, created_by_user_id, invoice_number, status, currency,
            subtotal_minor, total_minor)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
        ("invoice-draft", "biz-a", "user-a", "INV-A-DRAFT", "draft", "PKR", 500, 500),
    )
    db.execute(
        """INSERT INTO business_payments
           (id, business_id, invoice_id, finance_entry_id, created_by_user_id,
            amount_minor, currency, payment_method, paid_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        ("payment-draft", "biz-a", "invoice-draft", "finance-payment-a", "user-a",
         100, "PKR", "cash", 1300),
    )

must_reject(
    "Payment cannot be recorded against a draft invoice",
    insert_payment_for_draft_invoice,
)
must_reject(
    "Payment must match its linked finance income amount",
    lambda: db.execute(
        """INSERT INTO business_payments
           (id, business_id, invoice_id, finance_entry_id, created_by_user_id,
            amount_minor, currency, payment_method, paid_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        ("payment-mismatch", "biz-a", "invoice-a", "finance-payment-a", "user-a",
         100, "PKR", "cash", 1400),
    ),
)
must_reject(
    "Issued invoice terms and references cannot be changed",
    lambda: db.execute("UPDATE business_invoices SET notes = 'Changed terms' WHERE id = 'invoice-issued-no-payment'"),
)
must_reject(
    "Issued invoice cannot be reopened as draft",
    lambda: db.execute("UPDATE business_invoices SET status = 'draft', issued_at = NULL WHERE id = 'invoice-issued-no-payment'"),
)
must_reject(
    "Cannot add line items to an issued invoice",
    lambda: db.execute(
        """INSERT INTO business_invoice_items
           (id, business_id, invoice_id, description, quantity, unit_price_minor, line_total_minor)
           VALUES (?, ?, ?, ?, ?, ?, ?)""",
        ("invoice-item-late", "biz-a", "invoice-issued-no-payment", "Late item", 1, 100, 100),
    ),
)
must_reject(
    "Issued invoice line-item snapshot cannot be updated",
    lambda: db.execute("UPDATE business_invoice_items SET unit_price_minor = 1 WHERE id = 'invoice-item-a'"),
)
must_reject(
    "Issued invoice line-item snapshot cannot be deleted",
    lambda: db.execute("DELETE FROM business_invoice_items WHERE id = 'invoice-item-a'"),
)
db.execute("UPDATE business_invoices SET status = 'void' WHERE id = 'invoice-issued-no-payment'")
must_reject(
    "Voided invoice cannot be reissued",
    lambda: db.execute("UPDATE business_invoices SET status = 'issued' WHERE id = 'invoice-issued-no-payment'"),
)
must_reject(
    "Paid invoice monetary snapshot cannot be changed",
    lambda: db.execute("UPDATE business_invoices SET total_minor = 1000 WHERE id = 'invoice-a'"),
)
must_reject(
    "Paid invoice cannot be voided",
    lambda: db.execute("UPDATE business_invoices SET status = 'void' WHERE id = 'invoice-a'"),
)
must_reject(
    "Payment receipt cannot be updated",
    lambda: db.execute("UPDATE business_payments SET amount_minor = 1100 WHERE id = 'payment-a'"),
)
must_reject(
    "Payment receipt cannot be deleted",
    lambda: db.execute("DELETE FROM business_payments WHERE id = 'payment-a'"),
)
must_reject(
    "Finance ledger entries cannot be updated",
    lambda: db.execute("UPDATE business_finance_entries SET amount_minor = 999 WHERE id = 'finance-payment-a'"),
)
must_reject(
    "Finance ledger entries cannot be deleted",
    lambda: db.execute("DELETE FROM business_finance_entries WHERE id = 'finance-payment-a'"),
)

print("Invoice and payment financial-integrity constraints passed.")


def insert_duplicate_payment_reference():
    db.execute(
        """INSERT INTO business_finance_entries
           (id, business_id, created_by_user_id, entry_type, category,
            amount_minor, currency, occurred_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
        ("finance-payment-duplicate", "biz-a", "user-a", "income",
         "invoice_payment", 100, "PKR", 1500),
    )
    db.execute(
        """INSERT INTO business_payments
           (id, business_id, invoice_id, finance_entry_id, created_by_user_id,
            amount_minor, currency, payment_method, external_reference, paid_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        ("payment-duplicate-ref", "biz-a", "invoice-a",
         "finance-payment-duplicate", "user-a", 100, "PKR", "cash",
         "receipt-a", 1500),
    )


must_reject(
    "Duplicate external payment reference within one business",
    insert_duplicate_payment_reference,
)
print("Payment duplicate-reference constraint passed.")


must_reject(
    "Inventory item referenced by order history cannot be deleted",
    lambda: db.execute("DELETE FROM business_inventory WHERE id = 'stock-a'"),
)
print("Inventory order-history protection passed.")

must_reject(
    "Order line-item history cannot be directly updated",
    lambda: db.execute("UPDATE business_order_items SET unit_price_minor = 1 WHERE id = 'order-item-a'"),
)
must_reject(
    "Order line-item history cannot be directly deleted",
    lambda: db.execute("DELETE FROM business_order_items WHERE id = 'order-item-a'"),
)
# Parent-order deletion remains possible and performs the intended cascade.
db.execute("DELETE FROM business_orders WHERE id = 'order-a'")
if db.execute("SELECT COUNT(*) FROM business_order_items WHERE order_id = 'order-a'").fetchone()[0] != 0:
    raise AssertionError("Deleting an order must cascade its line items.")
print("Order line-item history protection passed.")



# Inbound leads remain tenant-bound to the business membership that created them.
db.execute(
    """INSERT INTO business_leads
       (id, business_id, created_by_user_id, name, email, source, status)
       VALUES (?, ?, ?, ?, ?, ?, ?)""",
    ("lead-a", "biz-a", "user-a", "Potential customer", "lead@example.test", "website", "new"),
)
must_reject(
    "Lead cannot be reassigned to another business",
    lambda: db.execute(
        "UPDATE business_leads SET business_id = ? WHERE id = ?",
        ("biz-b", "lead-a"),
    ),
)
must_reject(
    "Lead creator must belong to the same business",
    lambda: db.execute(
        """INSERT INTO business_leads
           (id, business_id, created_by_user_id, name)
           VALUES (?, ?, ?, ?)""",
        ("lead-cross", "biz-a", "user-b", "Cross-tenant creator"),
    ),
)
must_reject(
    "Lead status must be a supported pipeline state",
    lambda: db.execute(
        """INSERT INTO business_leads
           (id, business_id, created_by_user_id, name, status)
           VALUES (?, ?, ?, ?, ?)""",
        ("lead-invalid-status", "biz-a", "user-a", "Invalid status", "spam"),
    ),
)
print("Inbound lead tenant-isolation and pipeline constraints passed.")


# Business export access is auditable without copying exported customer data.
db.execute(
    """INSERT INTO business_data_export_events
       (id, business_id, user_id, page_offset, page_size, collection_counts_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)""",
    ("export-event-a", "biz-a", "user-a", 0, 500,
     '{"customers":12,"orders":4}', 1700000000000),
)
if db.execute(
    "SELECT collection_counts_json FROM business_data_export_events WHERE id = ?",
    ("export-event-a",),
).fetchone()[0] != '{"customers":12,"orders":4}':
    raise SystemExit("Business export audit event was not persisted.")

must_reject(
    "Export audit event cannot reference another business",
    lambda: db.execute(
        """INSERT INTO business_data_export_events
           (id, business_id, user_id, page_offset, page_size, collection_counts_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)""",
        ("export-event-cross", "biz-missing", "user-a", 0, 500, '{}', 1700000000001),
    ),
)
must_reject(
    "Export audit event page size must be fixed at 500",
    lambda: db.execute(
        """INSERT INTO business_data_export_events
           (id, business_id, user_id, page_offset, page_size, collection_counts_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)""",
        ("export-event-size", "biz-a", "user-a", 0, 1000, '{}', 1700000000002),
    ),
)
must_reject(
    "Export audit event offset must be bounded",
    lambda: db.execute(
        """INSERT INTO business_data_export_events
           (id, business_id, user_id, page_offset, page_size, collection_counts_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)""",
        ("export-event-offset", "biz-a", "user-a", 1000001, 500, '{}', 1700000000003),
    ),
)
must_reject(
    "Export audit event collection counts must be valid JSON",
    lambda: db.execute(
        """INSERT INTO business_data_export_events
           (id, business_id, user_id, page_offset, page_size, collection_counts_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)""",
        ("export-event-json", "biz-a", "user-a", 0, 500, 'not-json', 1700000000004),
    ),
)
must_reject(
    "Export audit events cannot be updated",
    lambda: db.execute(
        "UPDATE business_data_export_events SET page_offset = 500 WHERE id = 'export-event-a'"
    ),
)
must_reject(
    "Export audit events cannot be deleted",
    lambda: db.execute(
        "DELETE FROM business_data_export_events WHERE id = 'export-event-a'"
    ),
)
print("Business data export audit and immutability constraints passed.")
