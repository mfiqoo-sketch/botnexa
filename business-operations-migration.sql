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
