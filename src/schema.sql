-- All money is stored as INTEGER centavos (PHP 150.00 = 15000).
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner','cashier')),
  pin_hash TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS menu_items (
  id INTEGER PRIMARY KEY,
  category_id INTEGER NOT NULL REFERENCES categories(id),
  name TEXT NOT NULL,
  price INTEGER NOT NULL CHECK (price >= 0),
  raw_material_cost INTEGER CHECK (raw_material_cost IS NULL OR raw_material_cost >= 0),
  active INTEGER NOT NULL DEFAULT 1          -- soft delete: never remove, just hide
);

-- Raw stock: chicken, rice, soy sauce, bottled drinks...
CREATE TABLE IF NOT EXISTS ingredients (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  unit TEXT NOT NULL,                        -- g, ml, pc
  stock REAL NOT NULL DEFAULT 0,
  reorder_level REAL NOT NULL DEFAULT 0,
  cost_per_unit INTEGER NOT NULL DEFAULT 0,  -- centavos per unit
  active INTEGER NOT NULL DEFAULT 1
);

-- What one serving of a dish uses
CREATE TABLE IF NOT EXISTS recipe_items (
  menu_item_id INTEGER NOT NULL REFERENCES menu_items(id),
  ingredient_id INTEGER NOT NULL REFERENCES ingredients(id),
  qty REAL NOT NULL CHECK (qty > 0),
  PRIMARY KEY (menu_item_id, ingredient_id)
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY,
  order_type TEXT NOT NULL DEFAULT 'dine_in' CHECK (order_type IN ('dine_in','takeout','delivery')),
  table_no TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','preparing','served','paid','void')),
  discount INTEGER NOT NULL DEFAULT 0,       -- centavos
  total INTEGER NOT NULL DEFAULT 0,          -- centavos, final amount after discount
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  paid_at TEXT,
  void_reason TEXT
);

-- Name and price are copied at order time so later menu edits don't change history
CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  menu_item_id INTEGER NOT NULL REFERENCES menu_items(id),
  name TEXT NOT NULL,
  unit_price INTEGER NOT NULL,
  ingredient_cost INTEGER,                  -- centavos per serving, snapshotted when paid; NULL if no cost is configured
  qty INTEGER NOT NULL CHECK (qty > 0),
  note TEXT
);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  method TEXT NOT NULL CHECK (method IN ('cash','gcash','card','other')),
  amount INTEGER NOT NULL,
  paid_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

-- Every stock change gets a row, so you can always explain a number
CREATE TABLE IF NOT EXISTS stock_movements (
  id INTEGER PRIMARY KEY,
  ingredient_id INTEGER NOT NULL REFERENCES ingredients(id),
  change_qty REAL NOT NULL,                  -- negative = used/lost, positive = restock
  reason TEXT NOT NULL CHECK (reason IN ('sale','restock','adjustment','waste','void')),
  order_id INTEGER REFERENCES orders(id),
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE INDEX IF NOT EXISTS idx_orders_paid_at ON orders(paid_at);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_movements_ingredient ON stock_movements(ingredient_id);
