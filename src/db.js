// Uses Node's built-in SQLite (no native compiling needed). Requires Node 22.13+.
const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

const dataDir = path.join(__dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });

const db = new DatabaseSync(path.join(dataDir, 'resto.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

const orderItemColumns = db.prepare('PRAGMA table_info(order_items)').all();
if (!orderItemColumns.some((column) => column.name === 'ingredient_cost')) {
  db.exec('ALTER TABLE order_items ADD COLUMN ingredient_cost INTEGER');
}
const menuItemColumns = db.prepare('PRAGMA table_info(menu_items)').all();
if (!menuItemColumns.some((column) => column.name === 'raw_material_cost')) {
  db.exec('ALTER TABLE menu_items ADD COLUMN raw_material_cost INTEGER CHECK (raw_material_cost IS NULL OR raw_material_cost >= 0)');
}

// Run fn inside a transaction: all changes save together, or none do.
function transaction(fn) {
  return (...args) => {
    db.exec('BEGIN');
    try {
      const result = fn(...args);
      db.exec('COMMIT');
      return result;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  };
}

const migrateRefreshments = transaction(() => {
  const legacyCategories = db.prepare(
    "SELECT id, sort_order FROM categories WHERE name IN ('Milk Tea', 'Iced Coffee', 'Ice Blended')"
  ).all();
  const currentCategory = db.prepare("SELECT id, sort_order FROM categories WHERE name = 'Refreshments'").get();
  if (legacyCategories.length) {
    const sortOrder = Math.min(
      ...legacyCategories.map((category) => category.sort_order),
      currentCategory ? currentCategory.sort_order : Number.POSITIVE_INFINITY
    );
    const categoryId = currentCategory
      ? currentCategory.id
      : Number(db.prepare('INSERT INTO categories (name, sort_order) VALUES (?, ?)').run('Refreshments', sortOrder).lastInsertRowid);
    db.prepare('UPDATE categories SET sort_order = ? WHERE id = ?').run(sortOrder, categoryId);
    const moveItem = db.prepare('UPDATE menu_items SET category_id = ? WHERE category_id = ?');
    for (const category of legacyCategories) moveItem.run(categoryId, category.id);
    const removeCategory = db.prepare('DELETE FROM categories WHERE id = ?');
    for (const category of legacyCategories) removeCategory.run(category.id);
  }

  db.prepare(`
    INSERT INTO menu_items (category_id, name, price)
    SELECT c.id, 'Matcha Ice Blended', 10000
    FROM categories c
    WHERE c.name = 'Refreshments'
      AND NOT EXISTS (
        SELECT 1 FROM menu_items m
        WHERE m.category_id = c.id AND m.name = 'Matcha Ice Blended'
      )
  `).run();
})();

db.prepare(`
  INSERT INTO menu_items (category_id, name, price)
  SELECT c.id, 'Extra Rice', 2000
  FROM categories c
  WHERE c.name = 'Add-ons'
    AND NOT EXISTS (
      SELECT 1 FROM menu_items m
      WHERE m.category_id = c.id AND m.name = 'Extra Rice'
    )
`).run();

module.exports = db;
module.exports.transaction = transaction;
