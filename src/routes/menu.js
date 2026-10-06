const router = require('express').Router();
const db = require('../db');
const { bad, int, num, str, found, idParam } = require('../util');

function parseRecipe(items) {
  if (!Array.isArray(items)) throw bad('recipe must be an array');
  const seen = new Set();
  return items.map((item) => {
    const ingredient_id = int(item.ingredient_id, 'ingredient_id', 1);
    const qty = num(item.qty, 'qty', 0.000001);
    if (seen.has(ingredient_id)) throw bad('Duplicate ingredient in recipe');
    seen.add(ingredient_id);
    found(db.prepare('SELECT id FROM ingredients WHERE id = ?').get(ingredient_id), `Ingredient ${ingredient_id}`);
    return { ingredient_id, qty };
  });
}

function replaceRecipe(menuItemId, items) {
  db.prepare('DELETE FROM recipe_items WHERE menu_item_id = ?').run(menuItemId);
  const insert = db.prepare('INSERT INTO recipe_items (menu_item_id, ingredient_id, qty) VALUES (?,?,?)');
  for (const item of items) insert.run(menuItemId, item.ingredient_id, item.qty);
}

// ---------- Categories ----------
router.get('/categories', (req, res) => {
  res.json(db.prepare('SELECT * FROM categories ORDER BY sort_order, name').all());
});

router.post('/categories', (req, res) => {
  const name = str(req.body.name, 'name');
  const sort = req.body.sort_order === undefined ? 0 : int(req.body.sort_order, 'sort_order', 0);
  const r = db.prepare('INSERT INTO categories (name, sort_order) VALUES (?, ?)').run(name, sort);
  res.status(201).json({ id: Number(r.lastInsertRowid), name, sort_order: sort });
});

// ---------- Menu items ----------
// Active items only: what the POS grid shows
router.get('/menu', (req, res) => {
  res.json(db.prepare(`
    SELECT m.id, m.name, m.price, m.category_id, c.name AS category
    FROM menu_items m JOIN categories c ON c.id = m.category_id
    WHERE m.active = 1 ORDER BY c.sort_order, m.name
  `).all());
});

// Admin view: includes hidden items, food cost and margin (centavos)
router.get('/menu/all', (req, res) => {
  const rows = db.prepare(`
    SELECT m.id, m.name, m.price, m.active, m.category_id, c.name AS category,
      (SELECT CASE WHEN COUNT(*) = 0 THEN NULL ELSE ROUND(SUM(r.qty * i.cost_per_unit)) END
         FROM recipe_items r JOIN ingredients i ON i.id = r.ingredient_id
         WHERE r.menu_item_id = m.id) AS food_cost,
      m.raw_material_cost,
      (SELECT COUNT(*) FROM recipe_items r WHERE r.menu_item_id = m.id) AS ingredient_count
    FROM menu_items m JOIN categories c ON c.id = m.category_id
    ORDER BY c.sort_order, m.name
  `).all();
  res.json(rows.map((r) => {
    const food_cost = r.food_cost === null ? null : Math.round(r.food_cost);
    const raw_material_cost = r.raw_material_cost === null ? food_cost : r.raw_material_cost;
    return {
      ...r,
      food_cost,
      configured_raw_material_cost: r.raw_material_cost,
      raw_material_cost,
      margin: raw_material_cost === null ? null : r.price - raw_material_cost,
    };
  }));
});

router.post('/menu', (req, res) => {
  const name = str(req.body.name, 'name');
  const price = int(req.body.price, 'price (centavos)', 0);
  const category_id = int(req.body.category_id, 'category_id', 1);
  found(db.prepare('SELECT id FROM categories WHERE id = ?').get(category_id), 'Category');
  const recipe = req.body.recipe === undefined ? null : parseRecipe(req.body.recipe);
  const result = db.transaction(() => {
    const rawMaterialCost = req.body.raw_material_cost === undefined || req.body.raw_material_cost === null
      ? null : int(req.body.raw_material_cost, 'raw_material_cost (centavos)', 0);
    const r = db.prepare('INSERT INTO menu_items (category_id, name, price, raw_material_cost) VALUES (?, ?, ?, ?)')
      .run(category_id, name, price, rawMaterialCost);
    const id = Number(r.lastInsertRowid);
    if (recipe) replaceRecipe(id, recipe);
    return id;
  })();
  const id = result;
  res.status(201).json({ id, name, price, category_id, active: 1 });
});

// Edit name, price, category, or hide/show (active: true/false)
router.put('/menu/:id', (req, res) => {
  const id = idParam(req.params.id);
  const cur = found(db.prepare('SELECT * FROM menu_items WHERE id = ?').get(id), 'Menu item');
  const b = req.body;
  const name = b.name === undefined ? cur.name : str(b.name, 'name');
  const price = b.price === undefined ? cur.price : int(b.price, 'price (centavos)', 0);
  const rawMaterialCost = b.raw_material_cost === undefined ? cur.raw_material_cost
    : b.raw_material_cost === null ? null : int(b.raw_material_cost, 'raw_material_cost (centavos)', 0);
  const category_id = b.category_id === undefined ? cur.category_id : int(b.category_id, 'category_id', 1);
  const active = b.active === undefined ? cur.active : (b.active ? 1 : 0);
  found(db.prepare('SELECT id FROM categories WHERE id = ?').get(category_id), 'Category');
  const recipe = b.recipe === undefined ? null : parseRecipe(b.recipe);
  db.transaction(() => {
    db.prepare('UPDATE menu_items SET name=?, price=?, raw_material_cost=?, category_id=?, active=? WHERE id=?')
      .run(name, price, rawMaterialCost, category_id, active, id);
    if (recipe) replaceRecipe(id, recipe);
  })();
  res.json({ id, name, price, raw_material_cost: rawMaterialCost, category_id, active });
});

// Keep historical order and recipe references intact when removing a menu item.
router.delete('/menu/:id', (req, res) => {
  const id = idParam(req.params.id);
  found(db.prepare('SELECT id FROM menu_items WHERE id = ?').get(id), 'Menu item');
  db.prepare('UPDATE menu_items SET active = 0 WHERE id = ?').run(id);
  res.json({ ok: true, id, active: 0 });
});

// ---------- Recipes ----------
router.get('/menu/:id/recipe', (req, res) => {
  const id = idParam(req.params.id);
  found(db.prepare('SELECT id FROM menu_items WHERE id = ?').get(id), 'Menu item');
  res.json(db.prepare(`
    SELECT r.ingredient_id, i.name, i.unit, i.cost_per_unit, i.active, r.qty
    FROM recipe_items r JOIN ingredients i ON i.id = r.ingredient_id
    WHERE r.menu_item_id = ? ORDER BY i.name
  `).all(id));
});

// Replace the whole recipe: { "items": [ { "ingredient_id": 1, "qty": 200 } ] }
router.put('/menu/:id/recipe', (req, res) => {
  const id = idParam(req.params.id);
  found(db.prepare('SELECT id FROM menu_items WHERE id = ?').get(id), 'Menu item');
  const items = parseRecipe(req.body.items);
  db.transaction(() => replaceRecipe(id, items))();
  res.json({ ok: true, menu_item_id: id, ingredients: items.length });
});

module.exports = router;
