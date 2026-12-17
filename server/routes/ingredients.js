const router = require('express').Router();
const db = require('../db');
const { ah, bad, int, num, str, found, idParam } = require('../util');

const logMove = (q, ingredient_id, change_qty, reason, note, order_id = null) =>
  q('stock_movements').insert({ ingredient_id, change_qty, reason, order_id, note: note || null, created_at: db.now() });

router.get('/ingredients', ah(async (req, res) => {
  res.json(await db('ingredients').where({ active: 1 }).orderBy('name'));
}));

router.get('/ingredients/all', ah(async (req, res) => {
  res.json(await db('ingredients').orderBy([{ column: 'active', order: 'desc' }, 'name']));
}));

router.get('/low-stock', ah(async (req, res) => {
  res.json(await db('ingredients').where({ active: 1 }).whereRaw('stock <= reorder_level').orderBy('stock')
    .select('id', 'name', 'unit', 'stock', 'reorder_level'));
}));

router.post('/ingredients', ah(async (req, res) => {
  const b = req.body;
  const name = str(b.name, 'name');
  const unit = str(b.unit, 'unit (g, ml, pc...)');
  const stock = b.stock === undefined ? 0 : num(b.stock, 'stock', 0);
  const reorder = b.reorder_level === undefined ? 0 : num(b.reorder_level, 'reorder_level', 0);
  const cost = b.cost_per_unit === undefined ? 0 : int(b.cost_per_unit, 'cost_per_unit (centavos)', 0);
  const id = await db.transaction(async (trx) => {
    const [r] = await trx('ingredients').insert({ name, unit, stock, reorder_level: reorder, cost_per_unit: cost }).returning('id');
    if (stock > 0) await logMove(trx, r.id, stock, 'restock', 'Opening stock');
    return r.id;
  });
  res.status(201).json({ id, name, unit, stock, reorder_level: reorder, cost_per_unit: cost });
}));

// Edit details (not stock; use restock/adjust so every change is logged)
router.put('/ingredients/:id', ah(async (req, res) => {
  const id = idParam(req.params.id);
  const cur = found(await db('ingredients').where({ id }).first(), 'Ingredient');
  const b = req.body;
  const name = b.name === undefined ? cur.name : str(b.name, 'name');
  const unit = b.unit === undefined ? cur.unit : str(b.unit, 'unit');
  const reorder = b.reorder_level === undefined ? cur.reorder_level : num(b.reorder_level, 'reorder_level', 0);
  const cost = b.cost_per_unit === undefined ? cur.cost_per_unit : int(b.cost_per_unit, 'cost_per_unit', 0);
  const active = b.active === undefined ? cur.active : (b.active ? 1 : 0);
  await db('ingredients').where({ id }).update({ name, unit, reorder_level: reorder, cost_per_unit: cost, active });
  res.json({ id, name, unit, reorder_level: reorder, cost_per_unit: cost, active, stock: cur.stock });
}));

// Add stock: { "qty": 5000, "cost_per_unit": 19 (optional new price), "note": "..." }
router.post('/ingredients/:id/restock', ah(async (req, res) => {
  const id = idParam(req.params.id);
  found(await db('ingredients').where({ id }).first('id'), 'Ingredient');
  const qty = num(req.body.qty, 'qty', 0.000001);
  const newCost = req.body.cost_per_unit === undefined ? null : int(req.body.cost_per_unit, 'cost_per_unit', 0);
  const out = await db.transaction(async (trx) => {
    await trx('ingredients').where({ id }).update({ stock: trx.raw('stock + ?', [qty]) });
    if (newCost !== null) await trx('ingredients').where({ id }).update({ cost_per_unit: newCost });
    await logMove(trx, id, qty, 'restock', req.body.note);
    return trx('ingredients').where({ id }).first('id', 'name', 'unit', 'stock');
  });
  res.json(out);
}));

// Waste or correction: { "change": -300, "reason": "waste" | "adjustment", "note": "dropped tray" }
router.post('/ingredients/:id/adjust', ah(async (req, res) => {
  const id = idParam(req.params.id);
  found(await db('ingredients').where({ id }).first('id'), 'Ingredient');
  const reason = req.body.reason;
  if (!['waste', 'adjustment'].includes(reason)) throw bad("reason must be 'waste' or 'adjustment'");
  let change = num(req.body.change, 'change', -1e12);
  if (change === 0) throw bad('change cannot be 0');
  if (reason === 'waste') change = -Math.abs(change); // waste always reduces stock
  const out = await db.transaction(async (trx) => {
    await trx('ingredients').where({ id }).update({ stock: trx.raw('stock + ?', [change]) });
    await logMove(trx, id, change, reason, req.body.note);
    return trx('ingredients').where({ id }).first('id', 'name', 'unit', 'stock');
  });
  res.json(out);
}));

router.get('/ingredients/:id/movements', ah(async (req, res) => {
  const id = idParam(req.params.id);
  found(await db('ingredients').where({ id }).first('id'), 'Ingredient');
  res.json(await db('stock_movements').where({ ingredient_id: id }).orderBy('id', 'desc').limit(100));
}));

module.exports = router;
