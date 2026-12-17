const router = require('express').Router();
const db = require('../db');
const { ah, HttpError, bad, int, str, found, idParam, validDate } = require('../util');

const TYPES = ['dine_in', 'takeout', 'delivery'];
const METHODS = ['cash', 'gcash', 'card', 'other'];
const EDITABLE = ['open', 'preparing', 'served'];
const STATUSES = [...EDITABLE, 'paid', 'void'];

// `q` is either the shared knex instance or an open transaction.
const getOrder = async (q, id) => found(await q('orders').where({ id }).first(), 'Order');
const subtotalOf = (items) => items.reduce((s, i) => s + i.unit_price * i.qty, 0);

async function fullOrder(q, id) {
  const order = await getOrder(q, id);
  const items = await q('order_items').where({ order_id: id }).orderBy('id');
  const subtotal = subtotalOf(items);
  const cashier = order.paid_by ? await q('users').where({ id: order.paid_by }).first('name') : null;
  return {
    ...order,
    cashier: cashier ? cashier.name : null,
    items: items.map((i) => ({ ...i, line_total: i.unit_price * i.qty })),
    subtotal,
    total: order.status === 'paid' ? order.total : subtotal - order.discount,
    payments: await q('payments').where({ order_id: id }).orderBy('id'),
  };
}

function assertEditable(order) {
  if (!EDITABLE.includes(order.status)) throw new HttpError(409, `Order is ${order.status} and can't be changed`);
}

// Add (or increase) items. Same dish + same note just raises the quantity.
async function addItems(trx, orderId, items) {
  if (!Array.isArray(items) || items.length === 0) throw bad('items must be a non-empty array');
  for (const it of items) {
    const menuId = int(it.menu_item_id, 'menu_item_id', 1);
    const qty = int(it.qty === undefined ? 1 : it.qty, 'qty', 1);
    const note = it.note ? String(it.note).trim() || null : null;
    const m = found(await trx('menu_items').where({ id: menuId, active: 1 }).first(), `Menu item ${menuId}`);
    const same = await trx('order_items').where({ order_id: orderId, menu_item_id: menuId })
      .modify((qb) => (note === null ? qb.whereNull('note') : qb.where('note', note))).first('id');
    if (same) await trx('order_items').where({ id: same.id }).increment('qty', qty);
    else await trx('order_items').insert({ order_id: orderId, menu_item_id: menuId, name: m.name, unit_price: m.price, qty, note });
  }
}

// ---------- Create / list / read ----------
router.post('/orders', ah(async (req, res) => {
  const type = req.body.order_type || 'dine_in';
  if (!TYPES.includes(type)) throw bad(`order_type must be one of ${TYPES.join(', ')}`);
  const table = req.body.table_no ? String(req.body.table_no).trim() || null : null;
  const id = await db.transaction(async (trx) => {
    const [row] = await trx('orders').insert({ order_type: type, table_no: table, created_at: db.now() }).returning('id');
    if (req.body.items !== undefined) await addItems(trx, row.id, req.body.items);
    return row.id;
  });
  res.status(201).json(await fullOrder(db, id));
}));

// ?status=open,preparing  &date=2026-10-03  &limit=200   (all optional)
router.get('/orders', ah(async (req, res) => {
  const statuses = String(req.query.status || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (statuses.some((s) => !STATUSES.includes(s))) throw bad(`status must be one of ${STATUSES.join(', ')}`);
  const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 200));
  const q = db('orders as o').select('o.*')
    .select(db.raw('COALESCE((SELECT SUM(unit_price * qty) FROM order_items WHERE order_id = o.id), 0) AS subtotal'))
    .select(db.raw('COALESCE((SELECT SUM(qty) FROM order_items WHERE order_id = o.id), 0) AS item_count'))
    .select(db.raw('(SELECT method FROM payments WHERE order_id = o.id ORDER BY id LIMIT 1) AS method'))
    .orderBy('o.id', 'desc').limit(limit);
  if (statuses.length) q.whereIn('o.status', statuses);
  if (validDate(req.query.date)) q.whereRaw('substr(o.created_at, 1, 10) = ?', [req.query.date]);
  res.json(await q);
}));

router.get('/orders/:id', ah(async (req, res) => {
  res.json(await fullOrder(db, idParam(req.params.id)));
}));

// ---------- Edit an unpaid order ----------
router.post('/orders/:id/items', ah(async (req, res) => {
  const id = idParam(req.params.id);
  await db.transaction(async (trx) => {
    assertEditable(await getOrder(trx, id));
    await addItems(trx, id, Array.isArray(req.body.items) ? req.body.items : [req.body]);
  });
  res.json(await fullOrder(db, id));
}));

// Replace all items on an unpaid order (used when the POS re-saves a held order)
router.put('/orders/:id/items', ah(async (req, res) => {
  const id = idParam(req.params.id);
  await db.transaction(async (trx) => {
    assertEditable(await getOrder(trx, id));
    await trx('order_items').where({ order_id: id }).del();
    await addItems(trx, id, req.body.items);
  });
  res.json(await fullOrder(db, id));
}));

router.delete('/orders/:id/items/:itemId', ah(async (req, res) => {
  const id = idParam(req.params.id);
  const itemId = idParam(req.params.itemId);
  assertEditable(await getOrder(db, id));
  const n = await db('order_items').where({ id: itemId, order_id: id }).del();
  if (n === 0) throw new HttpError(404, 'Order item not found');
  res.json(await fullOrder(db, id));
}));

// Kitchen progress: { "status": "preparing" | "served" | "open" }
router.put('/orders/:id/status', ah(async (req, res) => {
  const id = idParam(req.params.id);
  const status = req.body.status;
  if (!EDITABLE.includes(status)) throw bad(`status must be one of ${EDITABLE.join(', ')} (use /pay or /void for the rest)`);
  assertEditable(await getOrder(db, id));
  await db('orders').where({ id }).update({ status });
  res.json(await fullOrder(db, id));
}));

// Cost of one serving: the manual raw_material_cost if set, else the recipe cost, else NULL.
async function servingCosts(trx, menuIds) {
  const menu = await trx('menu_items').whereIn('id', menuIds).select('id', 'raw_material_cost');
  const recipe = await trx('recipe_items as r').join('ingredients as i', 'i.id', 'r.ingredient_id')
    .whereIn('r.menu_item_id', menuIds).select('r.menu_item_id', 'r.qty', 'i.cost_per_unit');
  const recipeCost = new Map();
  for (const r of recipe) recipeCost.set(r.menu_item_id, (recipeCost.get(r.menu_item_id) || 0) + r.qty * r.cost_per_unit);
  return new Map(menu.map((m) => [m.id, m.raw_material_cost !== null
    ? m.raw_material_cost
    : recipeCost.has(m.id) ? Math.round(recipeCost.get(m.id)) : null]));
}

// ---------- Pay: saves payment AND deducts ingredient stock, all or nothing ----------
// { "method": "cash", "tendered": 50000, "discount": 0 }   (money in centavos)
router.post('/orders/:id/pay', ah(async (req, res) => {
  const id = idParam(req.params.id);
  const method = req.body.method;
  if (!METHODS.includes(method)) throw bad(`method must be one of ${METHODS.join(', ')}`);

  const result = await db.transaction(async (trx) => {
    const order = await getOrder(trx, id);
    assertEditable(order);
    const items = await trx('order_items').where({ order_id: id });
    if (items.length === 0) throw bad('Order has no items');

    const subtotal = subtotalOf(items);
    const discount = req.body.discount === undefined ? 0 : int(req.body.discount, 'discount (centavos)', 0);
    if (discount > subtotal) throw bad('discount is larger than the order subtotal');
    const total = subtotal - discount;

    let tendered = null;
    let change = 0;
    if (method === 'cash') {
      tendered = int(req.body.tendered, 'tendered (centavos)', 0);
      if (tendered < total) throw bad('Cash tendered is less than the total');
      change = tendered - total;
    }

    const paidAt = db.now();
    // Guard against two terminals paying the same order at once.
    const claimed = await trx('orders').where({ id }).whereIn('status', EDITABLE)
      .update({ status: 'paid', discount, total, paid_at: paidAt, paid_by: req.user.id });
    if (claimed !== 1) throw new HttpError(409, 'Order was already paid or voided');
    await trx('payments').insert({ order_id: id, method, amount: total, tendered, paid_at: paidAt });

    // Snapshot the cost of each dish so later price changes don't rewrite history.
    const costs = await servingCosts(trx, [...new Set(items.map((i) => i.menu_item_id))]);
    for (const it of items) {
      await trx('order_items').where({ id: it.id }).update({ ingredient_cost: costs.get(it.menu_item_id) ?? null });
    }

    // Ingredients used = recipe qty x number of servings sold
    const usage = await trx('order_items as oi').join('recipe_items as r', 'r.menu_item_id', 'oi.menu_item_id')
      .where('oi.order_id', id).groupBy('r.ingredient_id')
      .select('r.ingredient_id').select(trx.raw('SUM(r.qty * oi.qty) AS used'));
    const warnings = [];
    for (const u of usage) {
      await trx('ingredients').where({ id: u.ingredient_id }).update({ stock: trx.raw('stock - ?', [u.used]) });
      await trx('stock_movements').insert({
        ingredient_id: u.ingredient_id, change_qty: -u.used, reason: 'sale', order_id: id, created_at: paidAt,
      });
      const ing = await trx('ingredients').where({ id: u.ingredient_id }).first('name', 'unit', 'stock', 'reorder_level');
      // A sale is never blocked by low stock; the cashier is warned instead.
      if (ing.stock <= ing.reorder_level) warnings.push({ ...ing, out_of_stock: ing.stock <= 0 });
    }
    return { change, warnings };
  });

  res.json({ ...(await fullOrder(db, id)), change: result.change, stock_warnings: result.warnings });
}));

// ---------- Void: unpaid = just cancel; paid = cancel and put stock back ----------
// { "reason": "customer left" }
router.post('/orders/:id/void', ah(async (req, res) => {
  const id = idParam(req.params.id);
  const reason = str(req.body.reason, 'reason');
  await db.transaction(async (trx) => {
    const order = await getOrder(trx, id);
    if (order.status === 'void') throw new HttpError(409, 'Order is already void');
    const at = db.now();
    if (order.status === 'paid') {
      const used = await trx('stock_movements').where({ order_id: id, reason: 'sale' }).groupBy('ingredient_id')
        .select('ingredient_id').select(trx.raw('SUM(change_qty) AS qty'));
      for (const u of used) {
        await trx('ingredients').where({ id: u.ingredient_id }).update({ stock: trx.raw('stock - ?', [u.qty]) }); // qty is negative
        await trx('stock_movements').insert({
          ingredient_id: u.ingredient_id, change_qty: -u.qty, reason: 'void', order_id: id, note: reason, created_at: at,
        });
      }
    }
    await trx('orders').where({ id }).update({ status: 'void', void_reason: reason, voided_at: at });
  });
  res.json(await fullOrder(db, id));
}));

module.exports = router;
