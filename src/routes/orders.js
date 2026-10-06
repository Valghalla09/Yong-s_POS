const router = require('express').Router();
const db = require('../db');
const { HttpError, bad, int, str, found, idParam } = require('../util');

const TYPES = ['dine_in', 'takeout', 'delivery'];
const METHODS = ['cash', 'gcash', 'card', 'other'];
const EDITABLE = ['open', 'preparing', 'served'];

const getOrder = (id) => found(db.prepare('SELECT * FROM orders WHERE id = ?').get(id), 'Order');
const getItems = (id) => db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id').all(id);
const subtotalOf = (items) => items.reduce((s, i) => s + i.unit_price * i.qty, 0);

function fullOrder(id) {
  const order = getOrder(id);
  const items = getItems(id);
  const subtotal = subtotalOf(items);
  return {
    ...order,
    items: items.map((i) => ({ ...i, line_total: i.unit_price * i.qty })),
    subtotal,
    total: order.status === 'paid' ? order.total : subtotal - order.discount,
    payments: db.prepare('SELECT * FROM payments WHERE order_id = ?').all(id),
  };
}

function assertEditable(order) {
  if (!EDITABLE.includes(order.status)) throw new HttpError(409, `Order is ${order.status} and can't be changed`);
}

// Add (or increase) items. Same dish + same note just raises the quantity.
function addItems(orderId, items) {
  if (!Array.isArray(items) || items.length === 0) throw bad('items must be a non-empty array');
  for (const it of items) {
    const menuId = int(it.menu_item_id, 'menu_item_id', 1);
    const qty = int(it.qty === undefined ? 1 : it.qty, 'qty', 1);
    const note = it.note ? String(it.note).trim() : null;
    const m = found(db.prepare('SELECT * FROM menu_items WHERE id = ? AND active = 1').get(menuId), `Menu item ${menuId}`);
    const same = db.prepare(
      'SELECT id FROM order_items WHERE order_id = ? AND menu_item_id = ? AND note IS ?'
    ).get(orderId, menuId, note);
    if (same) {
      db.prepare('UPDATE order_items SET qty = qty + ? WHERE id = ?').run(qty, same.id);
    } else {
      db.prepare(
        'INSERT INTO order_items (order_id, menu_item_id, name, unit_price, qty, note) VALUES (?,?,?,?,?,?)'
      ).run(orderId, menuId, m.name, m.price, qty, note);
    }
  }
}

// ---------- Create / list / read ----------
router.post('/orders', (req, res) => {
  const type = req.body.order_type || 'dine_in';
  if (!TYPES.includes(type)) throw bad(`order_type must be one of ${TYPES.join(', ')}`);
  const table = req.body.table_no ? String(req.body.table_no).trim() : null;
  const id = db.transaction(() => {
    const r = db.prepare('INSERT INTO orders (order_type, table_no) VALUES (?, ?)').run(type, table);
    const newId = Number(r.lastInsertRowid);
    if (req.body.items !== undefined) addItems(newId, req.body.items);
    return newId;
  })();
  res.status(201).json(fullOrder(id));
});

// ?status=open  &date=2026-10-03  (both optional)
router.get('/orders', (req, res) => {
  const where = [];
  const params = [];
  if (req.query.status) { where.push('o.status = ?'); params.push(String(req.query.status)); }
  if (req.query.date) { where.push('date(o.created_at) = ?'); params.push(String(req.query.date)); }
  const sql = `
    SELECT o.*, COALESCE((SELECT SUM(unit_price * qty) FROM order_items WHERE order_id = o.id), 0) AS subtotal
    FROM orders o ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY o.id DESC LIMIT 100`;
  res.json(db.prepare(sql).all(...params));
});

router.get('/orders/:id', (req, res) => {
  res.json(fullOrder(idParam(req.params.id)));
});

// ---------- Edit an unpaid order ----------
router.post('/orders/:id/items', (req, res) => {
  const id = idParam(req.params.id);
  db.transaction(() => {
    assertEditable(getOrder(id));
    addItems(id, Array.isArray(req.body.items) ? req.body.items : [req.body]);
  })();
  res.json(fullOrder(id));
});

// Replace all items on an unpaid order (used when the POS re-saves a held order)
router.put('/orders/:id/items', (req, res) => {
  const id = idParam(req.params.id);
  db.transaction(() => {
    assertEditable(getOrder(id));
    db.prepare('DELETE FROM order_items WHERE order_id = ?').run(id);
    addItems(id, req.body.items);
  })();
  res.json(fullOrder(id));
});

router.delete('/orders/:id/items/:itemId', (req, res) => {
  const id = idParam(req.params.id);
  const itemId = idParam(req.params.itemId);
  assertEditable(getOrder(id));
  const r = db.prepare('DELETE FROM order_items WHERE id = ? AND order_id = ?').run(itemId, id);
  if (r.changes === 0) throw new HttpError(404, 'Order item not found');
  res.json(fullOrder(id));
});

// Kitchen progress: { "status": "preparing" | "served" | "open" }
router.put('/orders/:id/status', (req, res) => {
  const id = idParam(req.params.id);
  const status = req.body.status;
  if (!EDITABLE.includes(status)) throw bad(`status must be one of ${EDITABLE.join(', ')} (use /pay or /void for the rest)`);
  assertEditable(getOrder(id));
  db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, id);
  res.json(fullOrder(id));
});

// ---------- Pay: saves payment AND deducts ingredient stock, all or nothing ----------
// { "method": "cash", "tendered": 50000, "discount": 0 }   (money in centavos)
router.post('/orders/:id/pay', (req, res) => {
  const id = idParam(req.params.id);
  const method = req.body.method;
  if (!METHODS.includes(method)) throw bad(`method must be one of ${METHODS.join(', ')}`);

  const result = db.transaction(() => {
    const order = getOrder(id);
    assertEditable(order);
    const items = getItems(id);
    if (items.length === 0) throw bad('Order has no items');

    const subtotal = subtotalOf(items);
    const discount = req.body.discount === undefined ? 0 : int(req.body.discount, 'discount (centavos)', 0);
    if (discount > subtotal) throw bad('discount is larger than the order subtotal');
    const total = subtotal - discount;

    let change = 0;
    if (method === 'cash') {
      const tendered = int(req.body.tendered, 'tendered (centavos)', 0);
      if (tendered < total) throw bad('Cash tendered is less than the total');
      change = tendered - total;
    }

    db.prepare(`UPDATE orders SET status='paid', discount=?, total=?, paid_at=datetime('now','localtime') WHERE id=?`)
      .run(discount, total, id);
    db.prepare('INSERT INTO payments (order_id, method, amount) VALUES (?,?,?)').run(id, method, total);

    // Ingredients used = recipe qty x number of servings sold
    const usage = db.prepare(`
      SELECT r.ingredient_id, SUM(r.qty * oi.qty) AS used
      FROM order_items oi JOIN recipe_items r ON r.menu_item_id = oi.menu_item_id
      WHERE oi.order_id = ? GROUP BY r.ingredient_id`).all(id);
    db.prepare(`
      UPDATE order_items
      SET ingredient_cost = (
        SELECT COALESCE(m.raw_material_cost, (
          SELECT CASE WHEN COUNT(*) = 0 THEN NULL
                      ELSE ROUND(SUM(r.qty * i.cost_per_unit)) END
          FROM recipe_items r JOIN ingredients i ON i.id = r.ingredient_id
          WHERE r.menu_item_id = m.id
        ))
        FROM menu_items m WHERE m.id = order_items.menu_item_id
      )
      WHERE order_id = ?
    `).run(id);
    const warnings = [];
    for (const u of usage) {
      db.prepare('UPDATE ingredients SET stock = stock - ? WHERE id = ?').run(u.used, u.ingredient_id);
      db.prepare(`INSERT INTO stock_movements (ingredient_id, change_qty, reason, order_id)
                  VALUES (?, ?, 'sale', ?)`).run(u.ingredient_id, -u.used, id);
      const ing = db.prepare('SELECT name, unit, stock, reorder_level FROM ingredients WHERE id = ?').get(u.ingredient_id);
      // A sale is never blocked by low stock; the cashier is warned instead.
      if (ing.stock <= ing.reorder_level) warnings.push({ ...ing, out_of_stock: ing.stock <= 0 });
    }
    return { change, warnings };
  })();

  res.json({ ...fullOrder(id), change: result.change, stock_warnings: result.warnings });
});

// ---------- Void: unpaid = just cancel; paid = cancel and put stock back ----------
// { "reason": "customer left" }
router.post('/orders/:id/void', (req, res) => {
  const id = idParam(req.params.id);
  const reason = str(req.body.reason, 'reason');
  db.transaction(() => {
    const order = getOrder(id);
    if (order.status === 'void') throw new HttpError(409, 'Order is already void');
    if (order.status === 'paid') {
      const used = db.prepare(`SELECT ingredient_id, SUM(change_qty) AS qty FROM stock_movements
                               WHERE order_id = ? AND reason = 'sale' GROUP BY ingredient_id`).all(id);
      for (const u of used) {
        db.prepare('UPDATE ingredients SET stock = stock - ? WHERE id = ?').run(u.qty, u.ingredient_id); // qty is negative
        db.prepare(`INSERT INTO stock_movements (ingredient_id, change_qty, reason, order_id, note)
                    VALUES (?, ?, 'void', ?, ?)`).run(u.ingredient_id, -u.qty, id, reason);
      }
    }
    db.prepare("UPDATE orders SET status='void', void_reason=? WHERE id=?").run(reason, id);
  })();
  res.json(fullOrder(id));
});

module.exports = router;
