const router = require('express').Router();
const db = require('./db');

const PERIODS = ['day', 'week', 'month', 'year'];

router.get('/reports/trend', (req, res) => {
  const period = String(req.query.period || 'week');
  if (!PERIODS.includes(period)) return res.status(400).json({ error: `period must be one of ${PERIODS.join(', ')}` });
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '')
    ? req.query.date : db.prepare("SELECT date('now','localtime') AS d").get().d;
  const range = {
    day: { start: date, end: date, format: '%H' },
    week: { start: db.prepare("SELECT date(?, '-6 days') AS d").get(date).d, end: date, format: '%Y-%m-%d' },
    month: { start: db.prepare("SELECT date(?, 'start of month') AS d").get(date).d, end: db.prepare("SELECT date(?, 'start of month', '+1 month', '-1 day') AS d").get(date).d, format: '%Y-%m-%d' },
    year: { start: `${date.slice(0, 4)}-01-01`, end: `${date.slice(0, 4)}-12-31`, format: '%Y-%m' },
  }[period];
  const keyExpression = period === 'day'
    ? "strftime('%H', paid_at)"
    : `strftime('${range.format}', paid_at)`;
  const rows = db.prepare(`
    WITH orders_in_range AS (
      SELECT id, total, ${keyExpression} AS bucket
      FROM orders WHERE status = 'paid' AND date(paid_at) BETWEEN ? AND ?
    ), order_subtotals AS (
      SELECT order_id, SUM(unit_price * qty) AS subtotal
      FROM order_items GROUP BY order_id
    ), item_costs AS (
      SELECT oi.order_id,
        SUM(COALESCE(oi.ingredient_cost * oi.qty, 0)) AS ingredient_cost,
        SUM(CASE WHEN oi.ingredient_cost IS NULL THEN oi.qty ELSE 0 END) AS uncosted_items,
        SUM(CASE WHEN oi.ingredient_cost IS NULL THEN
          MAX(0, oi.unit_price * oi.qty - CASE WHEN st.subtotal > 0
            THEN ROUND(CAST(o.discount AS REAL) * oi.unit_price * oi.qty / st.subtotal) ELSE 0 END)
          ELSE 0 END) AS uncosted_sales
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      JOIN order_subtotals st ON st.order_id = oi.order_id
      GROUP BY oi.order_id
    )
    SELECT o.bucket, SUM(o.total) AS net_sales,
      COUNT(*) AS orders,
      SUM(c.ingredient_cost) AS ingredient_cost,
      SUM(c.uncosted_sales) AS uncosted_sales,
      SUM(c.uncosted_items) AS uncosted_items
    FROM orders_in_range o JOIN item_costs c ON c.order_id = o.id
    GROUP BY o.bucket ORDER BY o.bucket
  `).all(range.start, range.end);
  const buckets = rows.map((row) => ({
    ...row,
    bucket: period === 'day' ? String(row.bucket).padStart(2, '0') : row.bucket,
    estimated_profit: row.uncosted_items ? null : row.net_sales - row.ingredient_cost,
  }));
  const uncostedItems = buckets.reduce((sum, row) => sum + row.uncosted_items, 0);
  res.json({
    period, date, start: range.start, end: range.end,
    net_sales: buckets.reduce((sum, row) => sum + row.net_sales, 0),
    orders: buckets.reduce((sum, row) => sum + row.orders, 0),
    ingredient_cost: buckets.reduce((sum, row) => sum + row.ingredient_cost, 0),
    estimated_profit: uncostedItems ? null : buckets.reduce((sum, row) => sum + row.estimated_profit, 0),
    uncosted_sales: buckets.reduce((sum, row) => sum + row.uncosted_sales, 0),
    uncosted_items: uncostedItems,
    buckets,
  });
});

// Owner dashboard numbers for one day: /api/reports/summary?date=2026-10-03 (default today)
router.get('/reports/summary', (req, res) => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '')
    ? req.query.date : db.prepare("SELECT date('now','localtime') AS d").get().d;
  const one = (sql, ...p) => db.prepare(sql).get(...p);
  const all = (sql, ...p) => db.prepare(sql).all(...p);
  const t = one(`SELECT COUNT(*) AS orders, COALESCE(SUM(total),0) AS revenue, COALESCE(SUM(discount),0) AS discounts
                 FROM orders WHERE status='paid' AND date(paid_at)=?`, date);
  res.json({
    date, orders: t.orders, revenue: t.revenue, discounts: t.discounts,
    average: t.orders ? Math.round(t.revenue / t.orders) : 0,
    open_orders: one("SELECT COUNT(*) AS n FROM orders WHERE status IN ('open','preparing','served')").n,
    voided: one("SELECT COUNT(*) AS n FROM orders WHERE status='void' AND date(created_at)=?", date).n,
    by_method: all(`SELECT p.method, COUNT(*) AS orders, SUM(p.amount) AS amount FROM payments p
                    JOIN orders o ON o.id=p.order_id WHERE o.status='paid' AND date(o.paid_at)=? GROUP BY p.method`, date),
    top_items: all(`SELECT oi.name, SUM(oi.qty) AS qty, SUM(oi.unit_price*oi.qty) AS revenue FROM order_items oi
                    JOIN orders o ON o.id=oi.order_id WHERE o.status='paid' AND date(o.paid_at)=?
                    GROUP BY oi.name ORDER BY qty DESC, revenue DESC LIMIT 8`, date),
    by_hour: all(`SELECT CAST(strftime('%H',paid_at) AS INTEGER) AS hour, COUNT(*) AS orders, SUM(total) AS revenue
                  FROM orders WHERE status='paid' AND date(paid_at)=? GROUP BY hour ORDER BY hour`, date),
    last_7_days: all(`SELECT date(paid_at) AS day, COUNT(*) AS orders, SUM(total) AS revenue FROM orders
                      WHERE status='paid' AND date(paid_at) BETWEEN date(?, '-6 days') AND ? GROUP BY day ORDER BY day`, date, date),
    low_stock: all(`SELECT name, unit, stock, reorder_level FROM ingredients
                    WHERE active=1 AND stock<=reorder_level ORDER BY stock LIMIT 10`),
  });
});

module.exports = router;
