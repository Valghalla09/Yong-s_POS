import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { Empty, PageHead, Segmented, useToast } from '../components/ui.jsx';
import { METHODS, fmtDay, localToday, peso, qtyFormat } from '../format.js';

const PERIODS = [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year']];
const METHOD_COLORS = ['#c8102e', '#f5b301', '#2b2623', '#8d8279'];

// All the buckets a period should show, so quiet days still appear as empty bars.
function bucketKeys(t) {
  if (t.period === 'day') return Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0'));
  if (t.period === 'year') return Array.from({ length: 12 }, (_, m) => `${t.date.slice(0, 4)}-${String(m + 1).padStart(2, '0')}`);
  const keys = [];
  for (let d = new Date(`${t.start}T12:00:00Z`); d <= new Date(`${t.end}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
    keys.push(d.toISOString().slice(0, 10));
  }
  return keys;
}
function bucketLabel(key, period, i, n) {
  if (period === 'day') return i % 3 === 0 ? `${Number(key)}:00` : '';
  if (period === 'year') return new Date(`${key}-01T12:00:00`).toLocaleDateString('en-PH', { month: 'short' });
  if (period === 'month' && i % 5 !== 0 && i !== n - 1) return '';
  return fmtDay(key);
}
const niceMax = (v) => {
  if (v <= 0) return 100000;
  const step = 10 ** Math.floor(Math.log10(v));
  return Math.ceil(v / step) * step;
};

function BarChart({ trend, metric }) {
  const keys = bucketKeys(trend);
  const byKey = new Map(trend.buckets.map((b) => [b.bucket, b]));
  const values = keys.map((k) => {
    const b = byKey.get(k);
    return b ? b[metric] : 0;
  });
  const known = values.filter((v) => v !== null);
  const max = niceMax(Math.max(0, ...known));
  const W = 760, H = 280, L = 72, R = 12, T = 12, B = 34;
  const pw = W - L - R, ph = H - T - B;
  const slot = pw / keys.length;
  const y = (v) => T + ph - (Math.max(0, v) / max) * ph;
  if (metric === 'estimated_profit' && !known.length) {
    return <Empty title="Profit isn't available yet">Add recipes or raw material costs to your products so profit can be calculated.</Empty>;
  }
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${metric === 'net_sales' ? 'Net sales' : 'Net profit'} by ${trend.period}`}>
      {[0, 1, 2, 3, 4].map((i) => {
        const v = (max / 4) * i;
        return (
          <g key={i}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--line)" />
            <text x={L - 8} y={y(v) + 4} textAnchor="end">{peso(v).replace('.00', '')}</text>
          </g>
        );
      })}
      {values.map((v, i) => {
        if (v === null || v <= 0) return null;
        const bw = Math.max(3, slot * 0.62);
        return (
          <rect key={keys[i]} className={`bar ${metric === 'estimated_profit' ? 'profit' : ''}`} rx="3"
            x={L + slot * i + (slot - bw) / 2} y={y(v)} width={bw} height={Math.max(2, T + ph - y(v))}>
            <title>{`${keys[i]}: ${peso(v)}`}</title>
          </rect>
        );
      })}
      {keys.map((k, i) => (
        <text key={k} x={L + slot * (i + 0.5)} y={H - 10} textAnchor="middle">{bucketLabel(k, trend.period, i, keys.length)}</text>
      ))}
    </svg>
  );
}

export default function Dashboard() {
  const toast = useToast();
  const [period, setPeriod] = useState('week');
  const [metric, setMetric] = useState('net_sales');
  const [date, setDate] = useState(localToday());
  const [trend, setTrend] = useState(null);
  const [summary, setSummary] = useState(null);

  useEffect(() => {
    let live = true;
    const load = async () => {
      try {
        const [t, s] = await Promise.all([
          api.get(`/reports/trend?period=${period}&date=${date}`),
          api.get(`/reports/summary?date=${date}`),
        ]);
        if (live) { setTrend(t); setSummary(s); }
      } catch (err) { if (live) toast.error(err.message); }
    };
    load();
    const timer = setInterval(load, 30000);
    return () => { live = false; clearInterval(timer); };
  }, [period, date, toast]);

  const methodTotal = useMemo(() => (trend ? trend.payment_methods.reduce((s, m) => s + m.amount, 0) : 0), [trend]);
  const topMax = trend?.top_items[0]?.qty || 1;

  let donut = '';
  if (trend && methodTotal > 0) {
    let at = 0;
    donut = trend.payment_methods.map((m, i) => {
      const from = at;
      at += (m.amount / methodTotal) * 100;
      return `${METHOD_COLORS[i % METHOD_COLORS.length]} ${from}% ${at}%`;
    }).join(', ');
  }

  return (
    <div className="page">
      <PageHead title="Reports" sub="Sales, profit and what's selling.">
        <input className="input" type="date" value={date} max={localToday()} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Report date" style={{ width: 'auto' }} />
        <Segmented value={period} onChange={setPeriod} options={PERIODS} />
      </PageHead>

      {!trend ? <div className="card"><Empty title="Loading…" /></div> : (
        <>
          <div className="kpis">
            <div className="card kpi accent"><span>Net sales</span><b className="num">{peso(trend.net_sales)}</b><small>after discounts</small></div>
            <div className="card kpi gold">
              <span>Net profit</span>
              <b className="num">{trend.estimated_profit === null ? '—' : peso(trend.estimated_profit)}</b>
              <small>{trend.estimated_profit === null ? 'some items have no cost' : 'before labor & overhead'}</small>
            </div>
            <div className="card kpi"><span>Raw material cost</span><b className="num">{peso(trend.ingredient_cost)}</b></div>
            <div className="card kpi"><span>Orders paid</span><b className="num">{trend.orders}</b>
              <small>{trend.orders ? `avg ${peso(Math.round(trend.net_sales / trend.orders))}` : 'no sales yet'}</small></div>
          </div>

          {trend.uncosted_items > 0 && (
            <div className="stock-warn" style={{ marginBottom: 20 }}>
              Profit is incomplete: {trend.uncosted_items} sold item(s) worth {peso(trend.uncosted_sales)} have no raw material cost.
              Set costs or recipes in <Link to="/admin/menu">Menu</Link>.
            </div>
          )}

          <div className="grid-2">
            <section className="card">
              <div className="card-head">
                <h2>{metric === 'net_sales' ? 'Net sales' : 'Net profit'}</h2>
                <Segmented value={metric} onChange={setMetric} options={[['net_sales', 'Sales'], ['estimated_profit', 'Profit']]} />
              </div>
              <div className="card-pad"><BarChart trend={trend} metric={metric} /></div>
            </section>

            <section className="card">
              <div className="card-head"><h2>Needs attention</h2></div>
              <div className="card-pad">
                <div className="list-row"><span>Open orders</span><b className="num">{summary.open_orders}</b></div>
                <div className="list-row"><span>Voided on {fmtDay(date)}</span><b className="num">{summary.voided}</b></div>
                <div className="list-row"><span>Low-stock ingredients</span><b className={`num ${summary.low_stock.length ? 'bad' : ''}`}>{summary.low_stock.length}</b></div>
                {summary.low_stock.slice(0, 5).map((i) => (
                  <div className="list-row" key={i.name}>
                    <small>{i.name}</small>
                    <small className="bad num">{qtyFormat(i.stock)} {i.unit} left</small>
                  </div>
                ))}
                {summary.low_stock.length > 0 && <p style={{ marginTop: 12 }}><Link to="/admin/inventory">Go to inventory →</Link></p>}
              </div>
            </section>
          </div>

          <div className="grid-eq">
            <section className="card">
              <div className="card-head"><h2>Top sellers</h2><small>by quantity sold</small></div>
              <div className="card-pad">
                {trend.top_items.length === 0 ? <Empty title="No sales in this period" /> : trend.top_items.slice(0, 8).map((it) => (
                  <div className="hbar" key={it.name}>
                    <span title={it.name}>{it.name}</span>
                    <div className="track"><div className="fill" style={{ width: `${(it.qty / topMax) * 100}%` }} /></div>
                    <b className="num">{it.qty}</b>
                  </div>
                ))}
              </div>
            </section>

            <section className="card">
              <div className="card-head"><h2>Payment methods</h2></div>
              <div className="card-pad">
                {methodTotal === 0 ? <Empty title="No payments in this period" /> : (
                  <div className="donut-wrap">
                    <div className="donut" role="img" aria-label="Payment methods by amount" style={{ background: `conic-gradient(${donut})` }} />
                    <div className="legend">
                      {trend.payment_methods.map((m, i) => (
                        <div key={m.method}>
                          <i style={{ background: METHOD_COLORS[i % METHOD_COLORS.length] }} />
                          <span><b>{METHODS[m.method]}</b><small className="num">{peso(m.amount)} · {m.transactions} order{m.transactions === 1 ? '' : 's'}</small></span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
