const router = require('express').Router();
const db = require('./db');
const { ah, bad, validDate, addDays } = require('./util');

const PERIODS = ['day', 'week', 'month', 'year'];

function rangeFor(period, date) {
  switch (period) {
    case 'day': return { start: date, end: date };
    case 'week': return { start: addDays(date, -6), end: date };
    case 'month': {
      const start = `${date.slice(0, 7)}-01`;
      const next = new Date(`${start}T00:00:00Z`);
      next.setUTCMonth(next.getUTCMonth() + 1);
      return { start, end: addDays(next.toISOString().slice(0, 10), -1) };
    }
    default: return { start: `${date.slice(0, 4)}-01-01`, end: `${date.slice(0, 4)}-12-31` };
  }
}
const bucketOf = (period, paidAt) => (period === 'day' ? paidAt.slice(11, 13) : period === 'year' ? paidAt.slice(0, 7) : paidAt.slice(0, 10));
const queryDate = (v) => (validDate(v) ? v : db.today());

router.get('/reports/trend', ah(async (req, res) => {
  const period = String(req.query.period || 'week');
  if (!PERIODS.includes(period)) throw bad(`period must be one of ${PERIODS.join(', ')}`);
  const date = queryDate(req.query.date);
  const range = rangeFor(period, date);
  const inRange = (q, col) => q.whereRaw(`substr(${col}, 1, 10) BETWEEN ? AND ?`, [range.start, range.end]);

  const orders = await inRange(db('orders').where({ status: 'paid' }), 'paid_at').select('id', 'total', 'discount', 'paid_at');
  const items = orders.length
    ? await inRange(db('order_items as oi').join('orders as o', 'o.id', 'oi.order_id').where('o.status', 'paid'), 'o.paid_at')
      .select('oi.order_id', 'oi.name', 'oi.unit_price', 'oi.qty', 'oi.ingredient_cost')
    : [];
  const methods = await inRange(db('payments as p').join('orders as o', 'o.id', 'p.order_id').where('o.status', 'paid'), 'o.paid_at')
    .select('p.order_id', 'p.method', 'p.amount');

  const subtotals = new Map();
  for (const it of items) subtotals.set(it.order_id, (subtotals.get(it.order_id) || 0) + it.unit_price * it.qty);

  const buckets = new Map();
  const bucketFor = (paidAt) => {
    const key = bucketOf(period, paidAt);
    if (!buckets.has(key)) buckets.set(key, { bucket: key, net_sales: 0, orders: 0, ingredient_cost: 0, uncosted_sales: 0, uncosted_items: 0 });
    return buckets.get(key);
  };
  const orderById = new Map(orders.map((o) => [o.id, o]));
  for (const o of orders) {
    const b = bucketFor(o.paid_at);
    b.net_sales += o.total;
    b.orders += 1;
  }
  const top = new Map();
  for (const it of items) {
    const o = orderById.get(it.order_id);
    const b = bucketFor(o.paid_at);
    const line = it.unit_price * it.qty;
    if (it.ingredient_cost === null) {
      const share = subtotals.get(it.order_id) > 0 ? Math.round((o.discount * line) / subtotals.get(it.order_id)) : 0;
      b.uncosted_items += it.qty;
      b.uncosted_sales += Math.max(0, line - share);
    } else {
      b.ingredient_cost += it.ingredient_cost * it.qty;
    }
    const t = top.get(it.name) || { name: it.name, qty: 0, revenue: 0 };
    t.qty += it.qty;
    t.revenue += line;
    top.set(it.name, t);
  }

  const rows = [...buckets.values()].sort((a, b) => a.bucket.localeCompare(b.bucket))
    .map((b) => ({ ...b, estimated_profit: b.uncosted_items ? null : b.net_sales - b.ingredient_cost }));
  const sum = (key) => rows.reduce((s, r) => s + r[key], 0);
  const uncosted = sum('uncosted_items');

  const byMethod = new Map();
  for (const m of methods) {
    const e = byMethod.get(m.method) || { method: m.method, transactions: 0, amount: 0 };
    e.transactions += 1;
    e.amount += m.amount;
    byMethod.set(m.method, e);
  }

  res.json({
    period, date, start: range.start, end: range.end,
    net_sales: sum('net_sales'),
    orders: sum('orders'),
    ingredient_cost: sum('ingredient_cost'),
    estimated_profit: uncosted ? null : sum('net_sales') - sum('ingredient_cost'),
    uncosted_sales: sum('uncosted_sales'),
    uncosted_items: uncosted,
    buckets: rows,
    top_items: [...top.values()].sort((a, b) => b.qty - a.qty || b.revenue - a.revenue).slice(0, 10),
    payment_methods: [...byMethod.values()].sort((a, b) => b.amount - a.amount),
  });
}));

// Owner dashboard numbers for one day: /api/reports/summary?date=2026-10-03 (default today)
router.get('/reports/summary', ah(async (req, res) => {
  const date = queryDate(req.query.date);
  const t = await db('orders').where({ status: 'paid' }).whereRaw('substr(paid_at, 1, 10) = ?', [date])
    .count({ orders: '*' }).sum({ revenue: 'total', discounts: 'discount' }).first();
  const revenue = Number(t.revenue || 0);
  const orders = Number(t.orders || 0);
  const open = await db('orders').whereIn('status', ['open', 'preparing', 'served']).count({ n: '*' }).first();
  const voided = await db('orders').where({ status: 'void' }).whereRaw('substr(voided_at, 1, 10) = ?', [date]).count({ n: '*' }).first();
  const last7 = await db('orders').where({ status: 'paid' })
    .whereRaw('substr(paid_at, 1, 10) BETWEEN ? AND ?', [addDays(date, -6), date])
    .select(db.raw('substr(paid_at, 1, 10) AS day')).count({ orders: '*' }).sum({ revenue: 'total' })
    .groupByRaw('substr(paid_at, 1, 10)').orderBy('day');
  const low = await db('ingredients').where({ active: 1 }).whereRaw('stock <= reorder_level').orderBy('stock').limit(10)
    .select('name', 'unit', 'stock', 'reorder_level');
  res.json({
    date, orders, revenue, discounts: Number(t.discounts || 0),
    average: orders ? Math.round(revenue / orders) : 0,
    open_orders: Number(open.n),
    voided: Number(voided.n),
    last_7_days: last7.map((r) => ({ day: r.day, orders: Number(r.orders), revenue: Number(r.revenue) })),
    low_stock: low,
  });
}));

module.exports = router;
