const router = require('express').Router();
const db = require('../db');
const { ah, bad, int, num, str, found, idParam } = require('../util');

async function parseRecipe(items) {
  if (!Array.isArray(items)) throw bad('recipe must be an array');
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const ingredient_id = int(item.ingredient_id, 'ingredient_id', 1);
    const qty = num(item.qty, 'qty', 0.000001);
    if (seen.has(ingredient_id)) throw bad('Duplicate ingredient in recipe');
    seen.add(ingredient_id);
    found(await db('ingredients').where({ id: ingredient_id }).first('id'), `Ingredient ${ingredient_id}`);
    out.push({ ingredient_id, qty });
  }
  return out;
}

async function replaceRecipe(trx, menuItemId, items) {
  await trx('recipe_items').where({ menu_item_id: menuItemId }).del();
  if (items.length) await trx('recipe_items').insert(items.map((i) => ({ menu_item_id: menuItemId, ...i })));
}

// How many servings can still be made from current stock (null = no recipe, stock not tracked).
async function servingsLeft() {
  const rows = await db('recipe_items as r').join('ingredients as i', 'i.id', 'r.ingredient_id')
    .select('r.menu_item_id', 'r.qty', 'i.stock');
  const out = new Map();
  for (const r of rows) {
    const n = Math.max(0, Math.floor(Math.round((r.stock / r.qty) * 1e6) / 1e6));
    out.set(r.menu_item_id, out.has(r.menu_item_id) ? Math.min(out.get(r.menu_item_id), n) : n);
  }
  return out;
}

const optionalCost = (v) => (v === undefined || v === null ? null : int(v, 'raw_material_cost (centavos)', 0));

// ---------- Categories ----------
router.get('/categories', ah(async (req, res) => {
  res.json(await db('categories').orderBy(['sort_order', 'name']));
}));

router.post('/categories', ah(async (req, res) => {
  const name = str(req.body.name, 'name');
  let sort = req.body.sort_order;
  if (sort === undefined) sort = ((await db('categories').max('sort_order as m').first()).m || 0) + 1;
  else sort = int(sort, 'sort_order', 0);
  const [r] = await db('categories').insert({ name, sort_order: sort }).returning('id');
  res.status(201).json({ id: r.id, name, sort_order: sort });
}));

// ---------- Menu items ----------
// Active items only: what the POS grid shows
router.get('/menu', ah(async (req, res) => {
  const rows = await db('menu_items as m').join('categories as c', 'c.id', 'm.category_id')
    .where('m.active', 1).orderBy(['c.sort_order', 'm.name'])
    .select('m.id', 'm.name', 'm.price', 'm.category_id', 'c.name as category');
  const left = await servingsLeft();
  res.json(rows.map((r) => ({ ...r, servings_left: left.has(r.id) ? left.get(r.id) : null })));
}));

// Admin view: includes hidden items, food cost and margin (centavos)
router.get('/menu/all', ah(async (req, res) => {
  const rows = await db('menu_items as m').join('categories as c', 'c.id', 'm.category_id')
    .orderBy(['c.sort_order', 'm.name'])
    .select('m.id', 'm.name', 'm.price', 'm.active', 'm.category_id', 'm.raw_material_cost', 'c.name as category');
  const recipe = await db('recipe_items as r').join('ingredients as i', 'i.id', 'r.ingredient_id')
    .select('r.menu_item_id', 'r.qty', 'i.cost_per_unit');
  const cost = new Map();
  const count = new Map();
  for (const r of recipe) {
    cost.set(r.menu_item_id, (cost.get(r.menu_item_id) || 0) + r.qty * r.cost_per_unit);
    count.set(r.menu_item_id, (count.get(r.menu_item_id) || 0) + 1);
  }
  const left = await servingsLeft();
  res.json(rows.map((r) => {
    const food_cost = cost.has(r.id) ? Math.round(cost.get(r.id)) : null;
    const raw_material_cost = r.raw_material_cost === null ? food_cost : r.raw_material_cost;
    return {
      ...r,
      food_cost,
      configured_raw_material_cost: r.raw_material_cost,
      raw_material_cost,
      ingredient_count: count.get(r.id) || 0,
      servings_left: left.has(r.id) ? left.get(r.id) : null,
      margin: raw_material_cost === null ? null : r.price - raw_material_cost,
    };
  }));
}));

router.post('/menu', ah(async (req, res) => {
  const name = str(req.body.name, 'name');
  const price = int(req.body.price, 'price (centavos)', 0);
  const category_id = int(req.body.category_id, 'category_id', 1);
  found(await db('categories').where({ id: category_id }).first('id'), 'Category');
  const recipe = req.body.recipe === undefined ? null : await parseRecipe(req.body.recipe);
  const rawMaterialCost = optionalCost(req.body.raw_material_cost);
  const id = await db.transaction(async (trx) => {
    const [r] = await trx('menu_items').insert({ category_id, name, price, raw_material_cost: rawMaterialCost }).returning('id');
    if (recipe) await replaceRecipe(trx, r.id, recipe);
    return r.id;
  });
  res.status(201).json({ id, name, price, category_id, active: 1 });
}));

// Edit name, price, category, or hide/show (active: true/false)
router.put('/menu/:id', ah(async (req, res) => {
  const id = idParam(req.params.id);
  const cur = found(await db('menu_items').where({ id }).first(), 'Menu item');
  const b = req.body;
  const name = b.name === undefined ? cur.name : str(b.name, 'name');
  const price = b.price === undefined ? cur.price : int(b.price, 'price (centavos)', 0);
  const rawMaterialCost = b.raw_material_cost === undefined ? cur.raw_material_cost : optionalCost(b.raw_material_cost);
  const category_id = b.category_id === undefined ? cur.category_id : int(b.category_id, 'category_id', 1);
  const active = b.active === undefined ? cur.active : (b.active ? 1 : 0);
  found(await db('categories').where({ id: category_id }).first('id'), 'Category');
  const recipe = b.recipe === undefined ? null : await parseRecipe(b.recipe);
  await db.transaction(async (trx) => {
    await trx('menu_items').where({ id }).update({ name, price, raw_material_cost: rawMaterialCost, category_id, active });
    if (recipe) await replaceRecipe(trx, id, recipe);
  });
  res.json({ id, name, price, raw_material_cost: rawMaterialCost, category_id, active });
}));

// Keep historical order and recipe references intact when removing a menu item.
router.delete('/menu/:id', ah(async (req, res) => {
  const id = idParam(req.params.id);
  found(await db('menu_items').where({ id }).first('id'), 'Menu item');
  await db('menu_items').where({ id }).update({ active: 0 });
  res.json({ ok: true, id, active: 0 });
}));

// ---------- Recipes ----------
router.get('/menu/:id/recipe', ah(async (req, res) => {
  const id = idParam(req.params.id);
  found(await db('menu_items').where({ id }).first('id'), 'Menu item');
  res.json(await db('recipe_items as r').join('ingredients as i', 'i.id', 'r.ingredient_id')
    .where('r.menu_item_id', id).orderBy('i.name')
    .select('r.ingredient_id', 'i.name', 'i.unit', 'i.cost_per_unit', 'i.active', 'r.qty'));
}));

// Replace the whole recipe: { "items": [ { "ingredient_id": 1, "qty": 200 } ] }
router.put('/menu/:id/recipe', ah(async (req, res) => {
  const id = idParam(req.params.id);
  found(await db('menu_items').where({ id }).first('id'), 'Menu item');
  const items = await parseRecipe(req.body.items);
  await db.transaction((trx) => replaceRecipe(trx, id, items));
  res.json({ ok: true, menu_item_id: id, ingredients: items.length });
}));

module.exports = router;
