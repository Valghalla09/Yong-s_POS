import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { ReceiptDialog } from '../components/Receipt.jsx';
import VoidModal from '../components/VoidModal.jsx';
import Pagination, { usePaged } from '../components/Pagination.jsx';
import { Badge, Empty, PageHead, Segmented, useToast } from '../components/ui.jsx';
import { METHODS, ORDER_TYPES, STATUS_LABEL, fmtTime, localToday, peso } from '../format.js';

const TONE = { open: 'yellow', preparing: 'amber', served: 'yellow', paid: 'green', void: 'red' };
const FILTERS = [['', 'All'], ['open,preparing,served', 'Open'], ['paid', 'Paid'], ['void', 'Void']];

export default function Orders() {
  const toast = useToast();
  const [date, setDate] = useState(localToday());
  const [status, setStatus] = useState('');
  const [rows, setRows] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const [voiding, setVoiding] = useState(null);

  const load = useCallback(async () => {
    try {
      const q = new URLSearchParams({ date });
      if (status) q.set('status', status);
      q.set('limit', '500');
      setRows(await api.get(`/orders?${q}`));
    } catch (err) { toast.error(err.message); setRows([]); }
  }, [date, status, toast]);

  useEffect(() => { load(); }, [load]);

  async function view(id) {
    try { setReceipt(await api.get(`/orders/${id}`)); } catch (err) { toast.error(err.message); }
  }

  async function voidOrder(reason) {
    await api.post(`/orders/${voiding.id}/void`, { reason });
    toast.success(`Order #${voiding.id} voided`);
    setVoiding(null);
    load();
  }

  const paged = usePaged(rows || [], `${date}|${status}`);
  const paidTotal = (rows || []).filter((o) => o.status === 'paid').reduce((s, o) => s + o.total, 0);

  return (
    <div className="page">
      <PageHead title="Orders" sub="Review today's orders, reprint receipts, or void a sale.">
        <input className="input" type="date" value={date} max={localToday()} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Order date" style={{ width: 'auto' }} />
        <Segmented value={status} onChange={setStatus} options={FILTERS} />
      </PageHead>

      <div className="card">
        {rows === null ? <Empty title="Loading…" /> : rows.length === 0 ? (
          <Empty title="No orders found">Orders created on this date will appear here.</Empty>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Order</th><th>Time</th><th>Type</th><th className="r">Items</th><th>Payment</th><th className="r">Total</th><th>Status</th><th /></tr>
              </thead>
              <tbody>
                {paged.pageItems.map((o) => (
                  <tr key={o.id}>
                    <td><b>#{o.id}</b></td>
                    <td>{fmtTime(o.created_at)}</td>
                    <td>{ORDER_TYPES[o.order_type]}{o.table_no ? ` · ${o.table_no}` : ''}</td>
                    <td className="r num">{o.item_count}</td>
                    <td>{o.method ? METHODS[o.method] : <span className="muted">—</span>}</td>
                    <td className="r num">{peso(o.status === 'paid' ? o.total : o.subtotal - o.discount)}</td>
                    <td>
                      <Badge tone={TONE[o.status]}>{STATUS_LABEL[o.status]}</Badge>
                      {o.void_reason && <small style={{ display: 'block' }}>{o.void_reason}</small>}
                    </td>
                    <td className="actions">
                      <button type="button" className="btn sm" onClick={() => view(o.id)}>
                        {o.status === 'paid' ? 'Receipt' : 'View'}
                      </button>{' '}
                      {o.status !== 'void' && (
                        <button type="button" className="btn sm danger" onClick={() => setVoiding(o)}>Void</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {rows && rows.length > 0 && (
          <>
            <p className="note" style={{ padding: '14px 20px', borderTop: '1px solid var(--line)' }}>
              Paid total for these orders: <b>{peso(paidTotal)}</b>
            </p>
            <Pagination paged={paged} label="orders" />
          </>
        )}
      </div>

      {receipt && <ReceiptDialog order={receipt} onClose={() => setReceipt(null)} />}
      {voiding && <VoidModal orderId={voiding.id} paid={voiding.status === 'paid'} onClose={() => setVoiding(null)} onVoid={voidOrder} />}
    </div>
  );
}
