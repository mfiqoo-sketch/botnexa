-- BotNexa business operations schema (PREPARATION ONLY).
-- Do not apply to production until account authentication, verified business
-- membership, owner-scoped APIs, backup/rollback, and privacy controls are ready.
-- No customer, order, inventory, or financial data is created by this migration.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS business_customers (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  CHECK (length(name) BETWEEN 1 AND 160),
  CHECK (length(email) <= 320),
  CHECK (length(phone) <= 40),
  CHECK (length(notes) <= 4000),
  UNIQUE (business_id, id),
  FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by_user_id, business_id)
    REFERENCES business_memberships(user_id, business_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_business_customers_business_updated
  ON business_customers(business_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS business_services (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price_minor INTEGER,
  currency TEXT NOT NULL DEFAULT 'PKR',
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  CHECK (length(name) BETWEEN 1 AND 160),
  CHECK (length(description) <= 4000),
  CHECK (price_minor IS NULL OR price_minor >= 0),
  CHECK (length(currency) = 3 AND currency = upper(currency)),
  UNIQUE (business_id, id),
  FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by_user_id, business_id)
    REFERENCES business_memberships(user_id, business_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_business_services_business_active
  ON business_services(business_id, active, name COLLATE NOCASE);

CREATE TABLE IF NOT EXISTS business_inventory (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  sku TEXT NOT NULL DEFAULT '',
  quantity REAL NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT 'pcs',
  unit_price_minor INTEGER,
  currency TEXT NOT NULL DEFAULT 'PKR',
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  CHECK (length(name) BETWEEN 1 AND 160),
  CHECK (length(sku) <= 80),
  CHECK (quantity >= 0),
  CHECK (length(unit) BETWEEN 1 AND 24),
  CHECK (unit_price_minor IS NULL OR unit_price_minor >= 0),
  CHECK (length(currency) = 3 AND currency = upper(currency)),
  UNIQUE (business_id, id),
  FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by_user_id, business_id)
    REFERENCES business_memberships(user_id, business_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_business_inventory_business_name
  ON business_inventory(business_id, name COLLATE NOCASE);
CREATE UNIQUE INDEX IF NOT EXISTS idx_business_inventory_business_sku
  ON business_inventory(business_id, sku) WHERE sku <> '';

CREATE TABLE IF NOT EXISTS business_orders (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL,
  customer_id TEXT,
  order_number TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'confirmed', 'in_progress', 'completed', 'cancelled')),
  total_minor INTEGER NOT NULL DEFAULT 0 CHECK (total_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'PKR'
    CHECK (length(currency) = 3 AND currency = upper(currency)),
  notes TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  CHECK (length(order_number) BETWEEN 1 AND 64),
  CHECK (length(notes) <= 4000),
  UNIQUE (business_id, id),
  UNIQUE (business_id, order_number),
  FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by_user_id, business_id)
    REFERENCES business_memberships(user_id, business_id) ON DELETE RESTRICT,
  FOREIGN KEY (business_id, customer_id)
    REFERENCES business_customers(business_id, id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_business_orders_business_created
  ON business_orders(business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_business_orders_business_status
  ON business_orders(business_id, status, updated_at DESC);

-- Order progress is monotonic. Terminal orders cannot be reopened, and an
-- order cannot skip operational stages through a direct database/API update.
CREATE TRIGGER IF NOT EXISTS business_orders_validate_status_transition
BEFORE UPDATE OF status ON business_orders
WHEN NEW.status <> OLD.status AND NOT (
  (OLD.status = 'new' AND NEW.status IN ('confirmed', 'cancelled')) OR
  (OLD.status = 'confirmed' AND NEW.status IN ('in_progress', 'cancelled')) OR
  (OLD.status = 'in_progress' AND NEW.status IN ('completed', 'cancelled'))
)
BEGIN
  SELECT RAISE(ABORT, 'invalid_order_status_transition');
END;

CREATE TABLE IF NOT EXISTS business_order_items (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  inventory_id TEXT,
  description TEXT NOT NULL,
  quantity REAL NOT NULL CHECK (quantity > 0),
  unit_price_minor INTEGER NOT NULL CHECK (unit_price_minor >= 0),
  line_total_minor INTEGER NOT NULL CHECK (line_total_minor >= 0),
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  CHECK (length(description) BETWEEN 1 AND 240),
  UNIQUE (business_id, order_id, id),
  FOREIGN KEY (business_id, order_id)
    REFERENCES business_orders(business_id, id) ON DELETE CASCADE,
  FOREIGN KEY (business_id, inventory_id)
    REFERENCES business_inventory(business_id, id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_business_order_items_order
  ON business_order_items(business_id, order_id);

-- Order line items are historical snapshots. They may only disappear as part
-- of deleting their parent order; direct edits or deletion would rewrite history.
CREATE TRIGGER IF NOT EXISTS business_order_items_prevent_update
BEFORE UPDATE ON business_order_items
BEGIN
  SELECT RAISE(ABORT, 'order_items_are_immutable');
END;

CREATE TRIGGER IF NOT EXISTS business_order_items_prevent_delete
BEFORE DELETE ON business_order_items
WHEN EXISTS (
  SELECT 1 FROM business_orders o
  WHERE o.business_id = OLD.business_id AND o.id = OLD.order_id
)
BEGIN
  SELECT RAISE(ABORT, 'order_items_are_immutable');
END;

CREATE TABLE IF NOT EXISTS business_finance_entries (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('income', 'expense')),
  category TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL DEFAULT 'PKR'
    CHECK (length(currency) = 3 AND currency = upper(currency)),
  reference TEXT NOT NULL DEFAULT '',
  occurred_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  CHECK (length(category) BETWEEN 1 AND 80),
  CHECK (length(description) <= 1000),
  CHECK (length(reference) <= 120),
  UNIQUE (business_id, id),
  FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by_user_id, business_id)
    REFERENCES business_memberships(user_id, business_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_business_finance_business_occurred
  ON business_finance_entries(business_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_business_finance_business_type
  ON business_finance_entries(business_id, entry_type, occurred_at DESC);

-- Projects are tenant-scoped and created by an active business member.
CREATE TABLE IF NOT EXISTS business_projects (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'planned'
    CHECK (status IN ('planned', 'in_progress', 'on_hold', 'completed')),
  due_date TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  CHECK (length(name) BETWEEN 1 AND 160),
  CHECK (length(description) <= 4000),
  CHECK (due_date = '' OR (length(due_date) = 10 AND due_date GLOB '????-??-??')),
  UNIQUE (business_id, id),
  FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by_user_id, business_id)
    REFERENCES business_memberships(user_id, business_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_business_projects_business_updated
  ON business_projects(business_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_business_projects_business_status
  ON business_projects(business_id, status, due_date);

-- Invoice and payment schema (preparation only; APIs and isolated D1 validation
-- must be completed before this migration is applied to any live database).
-- Invoice lines snapshot their descriptions and prices so later catalogue edits
-- cannot rewrite issued financial documents.
CREATE TABLE IF NOT EXISTS business_invoices (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL,
  customer_id TEXT,
  order_id TEXT,
  invoice_number TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'issued', 'void')),
  currency TEXT NOT NULL DEFAULT 'PKR'
    CHECK (length(currency) = 3 AND currency = upper(currency)),
  subtotal_minor INTEGER NOT NULL DEFAULT 0 CHECK (subtotal_minor >= 0),
  discount_minor INTEGER NOT NULL DEFAULT 0 CHECK (discount_minor >= 0),
  tax_minor INTEGER NOT NULL DEFAULT 0 CHECK (tax_minor >= 0),
  total_minor INTEGER NOT NULL DEFAULT 0 CHECK (total_minor >= 0),
  notes TEXT NOT NULL DEFAULT '',
  issued_at INTEGER,
  due_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  CHECK (length(invoice_number) BETWEEN 1 AND 64),
  CHECK (length(notes) <= 4000),
  CHECK (discount_minor <= subtotal_minor),
  CHECK (total_minor = subtotal_minor - discount_minor + tax_minor),
  CHECK ((status = 'draft' AND issued_at IS NULL) OR
         (status IN ('issued', 'void') AND issued_at IS NOT NULL)),
  UNIQUE (business_id, id),
  UNIQUE (business_id, invoice_number),
  FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by_user_id, business_id)
    REFERENCES business_memberships(user_id, business_id) ON DELETE RESTRICT,
  FOREIGN KEY (business_id, customer_id)
    REFERENCES business_customers(business_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (business_id, order_id)
    REFERENCES business_orders(business_id, id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_business_invoices_business_issued
  ON business_invoices(business_id, issued_at DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_business_invoices_business_status
  ON business_invoices(business_id, status, due_at);

CREATE TABLE IF NOT EXISTS business_invoice_items (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  invoice_id TEXT NOT NULL,
  description TEXT NOT NULL,
  quantity REAL NOT NULL CHECK (quantity > 0),
  unit_price_minor INTEGER NOT NULL CHECK (unit_price_minor >= 0),
  line_total_minor INTEGER NOT NULL CHECK (line_total_minor >= 0),
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  CHECK (length(description) BETWEEN 1 AND 240),
  UNIQUE (business_id, invoice_id, id),
  FOREIGN KEY (business_id, invoice_id)
    REFERENCES business_invoices(business_id, id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_business_invoice_items_invoice
  ON business_invoice_items(business_id, invoice_id);

-- Finance ledger entries are append-only. Corrections and refunds must be
-- represented by compensating entries so linked payment receipts stay auditable.
CREATE TRIGGER IF NOT EXISTS business_finance_entries_prevent_update
BEFORE UPDATE ON business_finance_entries
BEGIN
  SELECT RAISE(ABORT, 'finance_entries_are_immutable');
END;
CREATE TRIGGER IF NOT EXISTS business_finance_entries_prevent_delete
BEFORE DELETE ON business_finance_entries
BEGIN
  SELECT RAISE(ABORT, 'finance_entries_are_immutable');
END;

-- Payments are immutable captured receipts. A linked finance entry is written
-- in the same D1 batch by the future API to avoid double-counted income.
-- Refunds/corrections must use compensating finance entries, not mutate receipts.
CREATE TABLE IF NOT EXISTS business_payments (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  invoice_id TEXT NOT NULL,
  finance_entry_id TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL DEFAULT 'PKR'
    CHECK (length(currency) = 3 AND currency = upper(currency)),
  payment_method TEXT NOT NULL
    CHECK (payment_method IN ('cash', 'card', 'bank_transfer', 'mobile_wallet', 'other')),
  external_reference TEXT NOT NULL DEFAULT '',
  paid_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  CHECK (length(external_reference) <= 120),
  UNIQUE (business_id, id),
  UNIQUE (business_id, finance_entry_id),
  FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE,
  FOREIGN KEY (business_id, invoice_id)
    REFERENCES business_invoices(business_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (business_id, finance_entry_id)
    REFERENCES business_finance_entries(business_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (created_by_user_id, business_id)
    REFERENCES business_memberships(user_id, business_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_business_payments_invoice_paid
  ON business_payments(business_id, invoice_id, paid_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_business_payments_external_reference
  ON business_payments(business_id, external_reference)
  WHERE external_reference <> '';

-- Enforce payment invariants inside SQLite as well as in the API. This closes
-- overpayment races between concurrent requests and guarantees the linked
-- finance entry is an income row for the exact same amount and currency.
CREATE TRIGGER IF NOT EXISTS business_payments_validate_insert
BEFORE INSERT ON business_payments
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM business_invoices i
    WHERE i.id = NEW.invoice_id
      AND i.business_id = NEW.business_id
      AND i.status = 'issued'
      AND i.currency = NEW.currency
  ) THEN RAISE(ABORT, 'payment_invoice_not_payable') END;

  SELECT CASE WHEN COALESCE((
    SELECT SUM(p.amount_minor)
    FROM business_payments p
    WHERE p.business_id = NEW.business_id
      AND p.invoice_id = NEW.invoice_id
  ), 0) + NEW.amount_minor > (
    SELECT i.total_minor
    FROM business_invoices i
    WHERE i.id = NEW.invoice_id AND i.business_id = NEW.business_id
  ) THEN RAISE(ABORT, 'payment_exceeds_invoice_balance') END;

  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM business_finance_entries f
    WHERE f.id = NEW.finance_entry_id
      AND f.business_id = NEW.business_id
      AND f.entry_type = 'income'
      AND f.amount_minor = NEW.amount_minor
      AND f.currency = NEW.currency
  ) THEN RAISE(ABORT, 'payment_finance_entry_mismatch') END;
END;

-- Issued invoices are immutable financial documents, including their
-- customer/order references, numbering, terms, notes, and line-item snapshots.
CREATE TRIGGER IF NOT EXISTS business_invoices_prevent_issued_content_changes
BEFORE UPDATE OF invoice_number, customer_id, order_id, currency,
  subtotal_minor, discount_minor, tax_minor, total_minor, notes, due_at
ON business_invoices
WHEN OLD.status <> 'draft' AND (
  NEW.invoice_number IS NOT OLD.invoice_number OR
  NEW.customer_id IS NOT OLD.customer_id OR
  NEW.order_id IS NOT OLD.order_id OR
  NEW.currency IS NOT OLD.currency OR
  NEW.subtotal_minor IS NOT OLD.subtotal_minor OR
  NEW.discount_minor IS NOT OLD.discount_minor OR
  NEW.tax_minor IS NOT OLD.tax_minor OR
  NEW.total_minor IS NOT OLD.total_minor OR
  NEW.notes IS NOT OLD.notes OR
  NEW.due_at IS NOT OLD.due_at
)
BEGIN
  SELECT RAISE(ABORT, 'issued_invoice_is_immutable');
END;

CREATE TRIGGER IF NOT EXISTS business_invoice_items_prevent_issued_insert
BEFORE INSERT ON business_invoice_items
WHEN EXISTS (
  SELECT 1 FROM business_invoices i
  WHERE i.business_id = NEW.business_id AND i.id = NEW.invoice_id
    AND i.status <> 'draft'
)
BEGIN
  SELECT RAISE(ABORT, 'issued_invoice_items_are_immutable');
END;

CREATE TRIGGER IF NOT EXISTS business_invoices_prevent_reopen
BEFORE UPDATE OF status ON business_invoices
WHEN (OLD.status <> 'draft' AND NEW.status = 'draft')
  OR (OLD.status = 'void' AND NEW.status = 'issued')
  OR (OLD.status = 'draft' AND NEW.status = 'void')
BEGIN
  SELECT RAISE(ABORT, 'invalid_invoice_status_transition');
END;

CREATE TRIGGER IF NOT EXISTS business_invoice_items_prevent_issued_update
BEFORE UPDATE ON business_invoice_items
WHEN EXISTS (
  SELECT 1 FROM business_invoices i
  WHERE i.business_id = OLD.business_id AND i.id = OLD.invoice_id
    AND i.status <> 'draft'
)
BEGIN
  SELECT RAISE(ABORT, 'issued_invoice_items_are_immutable');
END;

CREATE TRIGGER IF NOT EXISTS business_invoice_items_prevent_issued_delete
BEFORE DELETE ON business_invoice_items
WHEN EXISTS (
  SELECT 1 FROM business_invoices i
  WHERE i.business_id = OLD.business_id AND i.id = OLD.invoice_id
    AND i.status <> 'draft'
)
BEGIN
  SELECT RAISE(ABORT, 'issued_invoice_items_are_immutable');
END;

-- Once any payment is captured, freeze the invoice's monetary snapshot.
-- This prevents direct database updates from making receipts exceed the invoice.
CREATE TRIGGER IF NOT EXISTS business_invoices_prevent_paid_amount_changes
BEFORE UPDATE OF currency, subtotal_minor, discount_minor, tax_minor, total_minor
ON business_invoices
WHEN EXISTS (
  SELECT 1 FROM business_payments p
  WHERE p.business_id = OLD.business_id AND p.invoice_id = OLD.id
) AND (
  NEW.currency <> OLD.currency OR
  NEW.subtotal_minor <> OLD.subtotal_minor OR
  NEW.discount_minor <> OLD.discount_minor OR
  NEW.tax_minor <> OLD.tax_minor OR
  NEW.total_minor <> OLD.total_minor
)
BEGIN
  SELECT RAISE(ABORT, 'invoice_has_payments');
END;

-- An issued invoice with captured payments cannot be voided, even if a
-- future API path bypasses the application-level balance check.
CREATE TRIGGER IF NOT EXISTS business_invoices_prevent_void_with_payments
BEFORE UPDATE OF status ON business_invoices
WHEN NEW.status = 'void' AND OLD.status <> 'void'
BEGIN
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM business_payments p
    WHERE p.business_id = OLD.business_id AND p.invoice_id = OLD.id
  ) THEN RAISE(ABORT, 'invoice_has_payments') END;
END;

-- Receipts are append-only. Corrections/refunds must use compensating ledger
-- entries rather than rewriting payment history.
CREATE TRIGGER IF NOT EXISTS business_payments_prevent_update
BEFORE UPDATE ON business_payments
BEGIN
  SELECT RAISE(ABORT, 'payments_are_immutable');
END;
CREATE TRIGGER IF NOT EXISTS business_payments_prevent_delete
BEFORE DELETE ON business_payments
BEGIN
  SELECT RAISE(ABORT, 'payments_are_immutable');
END;


-- Tenant-scoped inbound lead records. This is an internal CRM foundation only:
-- it does not send outreach or connect external lead providers.
CREATE TABLE IF NOT EXISTS business_leads (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'manual',
  status TEXT NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'contacted', 'qualified', 'converted', 'lost')),
  notes TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  CHECK (length(name) BETWEEN 1 AND 160),
  CHECK (length(email) <= 320),
  CHECK (length(phone) <= 40),
  CHECK (length(source) BETWEEN 1 AND 80),
  CHECK (length(notes) <= 4000),
  UNIQUE (business_id, id),
  FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by_user_id, business_id)
    REFERENCES business_memberships(user_id, business_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_business_leads_business_status_updated
  ON business_leads(business_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_business_leads_business_created
  ON business_leads(business_id, created_at DESC);


-- Immutable audit trail for each page of a business data export. Store only
-- collection row counts and paging metadata, never exported customer content.
CREATE TABLE IF NOT EXISTS business_data_export_events (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  page_offset INTEGER NOT NULL DEFAULT 0 CHECK (page_offset BETWEEN 0 AND 1000000),
  page_size INTEGER NOT NULL DEFAULT 500 CHECK (page_size = 500),
  collection_counts_json TEXT NOT NULL
    CHECK (length(collection_counts_json) <= 2000 AND json_valid(collection_counts_json)),
  created_at INTEGER NOT NULL,
  FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_business_data_export_events_business_created
  ON business_data_export_events(business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_business_data_export_events_actor_created
  ON business_data_export_events(user_id, created_at DESC);

CREATE TRIGGER IF NOT EXISTS business_data_export_events_prevent_update
BEFORE UPDATE ON business_data_export_events
BEGIN
  SELECT RAISE(ABORT, 'business_export_audit_events_are_immutable');
END;
CREATE TRIGGER IF NOT EXISTS business_data_export_events_prevent_delete
BEFORE DELETE ON business_data_export_events
BEGIN
  SELECT RAISE(ABORT, 'business_export_audit_events_are_immutable');
END;
