const router = require('express').Router();
const db = require('../db');
const { bad, int, num, str, found, idParam } = require('../util');

const logMove = (ingredient_id, change_qty, reason, note, order_id = null) =>
  db.prepare(`INSERT INTO stock_movements (ingredient_id, change_qty, reason, order_id, note)
              VALUES (?,?,?,?,?)`).run(ingredient_id, change_qty, reason, order_id, note || null);

router.get('/ingredients', (req, res) => {
  res.json(db.prepare('SELECT * FROM ingredients WHERE active = 1 ORDER BY name').all());
});

router.get('/ingredients/all', (req, res) => {
  res.json(db.prepare('SELECT * FROM ingredients ORDER BY active DESC, name').all());
});

router.get('/low-stock', (req, res) => {
  res.json(db.prepare(
    `SELECT id, name, unit, stock, reorder_level FROM ingredients
     WHERE active = 1 AND stock <= reorder_level ORDER BY stock`
  ).all());
});

router.post('/ingredients', (req, res) => {
  const b = req.body;
  const name = str(b.name, 'name');
  const unit = str(b.unit, 'unit (g, ml, pc...)');
  const stock = b.stock === undefined ? 0 : num(b.stock, 'stock', 0);
  const reorder = b.reorder_level === undefined ? 0 : num(b.reorder_level, 'reorder_level', 0);
  const cost = b.cost_per_unit === undefined ? 0 : int(b.cost_per_unit, 'cost_per_unit (centavos)', 0);
  const id = db.transaction(() => {
    const r = db.prepare(
      'INSERT INTO ingredients (name, unit, stock, reorder_level, cost_per_unit) VALUES (?,?,?,?,?)'
    ).run(name, unit, stock, reorder, cost);
    const newId = Number(r.lastInsertRowid);
    if (stock > 0) logMove(newId, stock, 'restock', 'Opening stock');
    return newId;
  })();
  res.status(201).json({ id, name, unit, stock, reorder_level: reorder, cost_per_unit: cost });
});

// Edit details (not stock; use restock/adjust so every change is logged)
router.put('/ingredients/:id', (req, res) => {
  const id = idParam(req.params.id);
  const cur = found(db.prepare('SELECT * FROM ingredients WHERE id = ?').get(id), 'Ingredient');
  const b = req.body;
  const name = b.name === undefined ? cur.name : str(b.name, 'name');
  const unit = b.unit === undefined ? cur.unit : str(b.unit, 'unit');
  const reorder = b.reorder_level === undefined ? cur.reorder_level : num(b.reorder_level, 'reorder_level', 0);
  const cost = b.cost_per_unit === undefined ? cur.cost_per_unit : int(b.cost_per_unit, 'cost_per_unit', 0);
  const active = b.active === undefined ? cur.active : (b.active ? 1 : 0);
  db.prepare('UPDATE ingredients SET name=?, unit=?, reorder_level=?, cost_per_unit=?, active=? WHERE id=?')
    .run(name, unit, reorder, cost, active, id);
  res.json({ id, name, unit, reorder_level: reorder, cost_per_unit: cost, active, stock: cur.stock });
});

// Add stock: { "qty": 5000, "cost_per_unit": 19 (optional new price), "note": "..." }
router.post('/ingredients/:id/restock', (req, res) => {
  const id = idParam(req.params.id);
  found(db.prepare('SELECT id FROM ingredients WHERE id = ?').get(id), 'Ingredient');
  const qty = num(req.body.qty, 'qty', 0.000001);
  const newCost = req.body.cost_per_unit === undefined ? null : int(req.body.cost_per_unit, 'cost_per_unit', 0);
  const out = db.transaction(() => {
    db.prepare('UPDATE ingredients SET stock = stock + ? WHERE id = ?').run(qty, id);
    if (newCost !== null) db.prepare('UPDATE ingredients SET cost_per_unit = ? WHERE id = ?').run(newCost, id);
    logMove(id, qty, 'restock', req.body.note);
    return db.prepare('SELECT id, name, unit, stock FROM ingredients WHERE id = ?').get(id);
  })();
  res.json(out);
});

// Waste or correction: { "change": -300, "reason": "waste" | "adjustment", "note": "dropped tray" }
router.post('/ingredients/:id/adjust', (req, res) => {
  const id = idParam(req.params.id);
  found(db.prepare('SELECT id FROM ingredients WHERE id = ?').get(id), 'Ingredient');
  const reason = req.body.reason;
  if (!['waste', 'adjustment'].includes(reason)) throw bad("reason must be 'waste' or 'adjustment'");
  let change = num(req.body.change, 'change', -1e12);
  if (change === 0) throw bad('change cannot be 0');
  if (reason === 'waste') change = -Math.abs(change); // waste always reduces stock
  const out = db.transaction(() => {
    db.prepare('UPDATE ingredients SET stock = stock + ? WHERE id = ?').run(change, id);
    logMove(id, change, reason, req.body.note);
    return db.prepare('SELECT id, name, unit, stock FROM ingredients WHERE id = ?').get(id);
  })();
  res.json(out);
});

router.get('/ingredients/:id/movements', (req, res) => {
  const id = idParam(req.params.id);
  found(db.prepare('SELECT id FROM ingredients WHERE id = ?').get(id), 'Ingredient');
  res.json(db.prepare(
    'SELECT * FROM stock_movements WHERE ingredient_id = ? ORDER BY id DESC LIMIT 100'
  ).all(id));
});

module.exports = router;
