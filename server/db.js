// Database layer. Runs on SQLite by default (zero setup) and on PostgreSQL when
// DATABASE_URL=postgres://... is set, so the same code works locally and in production.
const path = require('path');
const fs = require('fs');
const knex = require('knex');

const url = process.env.DATABASE_URL || '';
const isPostgres = /^postgres(ql)?:\/\//i.test(url);

let config;
if (isPostgres) {
  // node-pg returns bigint (SUM of integers) and numeric as strings; make them numbers.
  const { types } = require('pg');
  types.setTypeParser(20, (v) => Number(v));
  types.setTypeParser(1700, (v) => Number(v));
  config = {
    client: 'pg',
    connection: {
      connectionString: url,
      ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : undefined,
    },
    pool: { min: 0, max: 10 },
  };
} else {
  const dataDir = path.join(__dirname, '..', 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  config = {
    client: 'better-sqlite3',
    connection: { filename: process.env.SQLITE_PATH || path.join(dataDir, 'resto.db') },
    useNullAsDefault: true,
    pool: {
      afterCreate(conn, done) {
        conn.pragma('foreign_keys = ON');
        conn.pragma('journal_mode = WAL');
        done();
      },
    },
  };
}

const db = knex(config);

// "YYYY-MM-DD HH:MM:SS" in the shop's local time. Stored as text so that date
// filtering (substr) behaves the same on SQLite and PostgreSQL.
const pad = (n) => String(n).padStart(2, '0');
function now() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
const today = () => now().slice(0, 10);

async function ensureSchema() {
  const has = (t) => db.schema.hasTable(t);
  await createTables(has);
  await ensureColumns();
}

async function createTables(has) {

  if (!(await has('users'))) {
    await db.schema.createTable('users', (t) => {
      t.increments('id');
      t.text('name').notNullable();
      t.text('role').notNullable().checkIn(['owner', 'cashier']);
      t.text('pin_hash').notNullable();
      t.integer('active').notNullable().defaultTo(1);
    });
  }
  if (!(await has('sessions'))) {
    await db.schema.createTable('sessions', (t) => {
      t.text('token_hash').primary();
      t.integer('user_id').notNullable().references('id').inTable('users');
      t.bigInteger('expires_at').notNullable();
    });
  }
  if (!(await has('categories'))) {
    await db.schema.createTable('categories', (t) => {
      t.increments('id');
      t.text('name').notNullable().unique();
      t.integer('sort_order').notNullable().defaultTo(0);
    });
  }
  if (!(await has('menu_items'))) {
    await db.schema.createTable('menu_items', (t) => {
      t.increments('id');
      t.integer('category_id').notNullable().references('id').inTable('categories');
      t.text('name').notNullable();
      t.integer('price').notNullable();                // centavos
      t.integer('raw_material_cost');                  // centavos per serving, optional manual override
      t.integer('active').notNullable().defaultTo(1);  // soft delete
    });
  }
  if (!(await has('ingredients'))) {
    await db.schema.createTable('ingredients', (t) => {
      t.increments('id');
      t.text('name').notNullable().unique();
      t.text('unit').notNullable();
      t.double('stock').notNullable().defaultTo(0);
      t.double('reorder_level').notNullable().defaultTo(0);
      t.integer('cost_per_unit').notNullable().defaultTo(0); // centavos per unit
      t.integer('active').notNullable().defaultTo(1);
    });
  }
  if (!(await has('recipe_items'))) {
    await db.schema.createTable('recipe_items', (t) => {
      t.integer('menu_item_id').notNullable().references('id').inTable('menu_items');
      t.integer('ingredient_id').notNullable().references('id').inTable('ingredients');
      t.double('qty').notNullable();
      t.primary(['menu_item_id', 'ingredient_id']);
    });
  }
  if (!(await has('orders'))) {
    await db.schema.createTable('orders', (t) => {
      t.increments('id');
      t.text('order_type').notNullable().defaultTo('dine_in').checkIn(['dine_in', 'takeout', 'delivery']);
      t.text('table_no');
      t.text('status').notNullable().defaultTo('open').checkIn(['open', 'preparing', 'served', 'paid', 'void']);
      t.integer('discount').notNullable().defaultTo(0);
      t.integer('total').notNullable().defaultTo(0);
      t.text('created_at').notNullable();
      t.text('paid_at');
      t.text('void_reason');
      t.text('voided_at');
      t.integer('paid_by').references('id').inTable('users'); // cashier who took payment
      t.index('paid_at', 'idx_orders_paid_at');
      t.index('status', 'idx_orders_status');
    });
  }
  if (!(await has('order_items'))) {
    await db.schema.createTable('order_items', (t) => {
      t.increments('id');
      t.integer('order_id').notNullable().references('id').inTable('orders');
      t.integer('menu_item_id').notNullable().references('id').inTable('menu_items');
      t.text('name').notNullable();                    // copied at order time
      t.integer('unit_price').notNullable();           // copied at order time
      t.integer('ingredient_cost');                    // snapshotted when paid; NULL = no cost configured
      t.integer('qty').notNullable();
      t.text('note');
      t.index('order_id', 'idx_order_items_order');
    });
  }
  if (!(await has('payments'))) {
    await db.schema.createTable('payments', (t) => {
      t.increments('id');
      t.integer('order_id').notNullable().references('id').inTable('orders');
      t.text('method').notNullable().checkIn(['cash', 'gcash', 'card', 'other']);
      t.integer('amount').notNullable();
      t.integer('tendered');                           // cash handed over, for reprinting receipts
      t.text('paid_at').notNullable();
    });
  }
  if (!(await has('stock_movements'))) {
    await db.schema.createTable('stock_movements', (t) => {
      t.increments('id');
      t.integer('ingredient_id').notNullable().references('id').inTable('ingredients');
      t.double('change_qty').notNullable();
      t.text('reason').notNullable().checkIn(['sale', 'restock', 'adjustment', 'waste', 'void']);
      t.integer('order_id').references('id').inTable('orders');
      t.text('note');
      t.text('created_at').notNullable();
      t.index('ingredient_id', 'idx_movements_ingredient');
    });
  }
}

// Databases created by earlier versions may lack newer columns. Add them in place so
// existing data keeps working (CREATE TABLE above only runs for tables that don't exist).
async function ensureColumns() {
  const wanted = [
    ['orders', 'voided_at', (t) => t.text('voided_at')],
    ['orders', 'paid_by', (t) => t.integer('paid_by')],
    ['payments', 'tendered', (t) => t.integer('tendered')],
    ['order_items', 'ingredient_cost', (t) => t.integer('ingredient_cost')],
    ['menu_items', 'raw_material_cost', (t) => t.integer('raw_material_cost')],
  ];
  for (const [table, column, build] of wanted) {
    if (!(await db.schema.hasColumn(table, column))) {
      await db.schema.alterTable(table, (t) => { build(t); });
    }
  }
}

module.exports = db;
module.exports.ensureColumns = ensureColumns;
module.exports.now = now;
module.exports.today = today;
module.exports.ensureSchema = ensureSchema;
module.exports.isPostgres = isPostgres;
