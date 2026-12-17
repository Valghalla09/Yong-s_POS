import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { BUSINESS } from '../config.js';
import { fmtDateTime, METHODS, ORDER_TYPES, peso } from '../format.js';
import Icon from './Icons.jsx';
import { Modal } from './ui.jsx';

// 80 mm thermal receipt. Works for both the on-screen preview and the print job.
export function Receipt({ order }) {
  const payment = order.payments?.[0];
  const isCash = payment?.method === 'cash';
  const change = isCash && payment.tendered !== null ? payment.tendered - order.total : 0;
  const when = order.paid_at || order.created_at;

  return (
    <div className="receipt">
      <div className="r-head">
        <img className="r-logo" src="/logo.png" alt="" />
        <div className="r-name">{BUSINESS.name}</div>
        {BUSINESS.tagline && <div className="r-tag">{BUSINESS.tagline}</div>}
        {BUSINESS.address && <div className="r-sub">{BUSINESS.address}</div>}
        {BUSINESS.contact && <div className="r-sub">{BUSINESS.contact}</div>}
      </div>
      <hr />
      {order.status === 'void' && <div className="r-void">VOID</div>}
      <div className="r-title">SALES RECEIPT</div>
      <div className="r-row"><span>Order #</span><span>{String(order.id).padStart(5, '0')}</span></div>
      <div className="r-row"><span>Date</span><span>{fmtDateTime(when)}</span></div>
      <div className="r-row">
        <span>Type</span>
        <span>{ORDER_TYPES[order.order_type]}{order.table_no ? ` · ${order.table_no}` : ''}</span>
      </div>
      {order.cashier && <div className="r-row"><span>Cashier</span><span>{order.cashier}</span></div>}
      <hr />
      {order.items.map((it) => (
        <div className="r-item" key={it.id}>
          <div className="r-row">
            <span>{it.qty} × {it.name}</span>
            <span>{peso(it.line_total)}</span>
          </div>
          {it.qty > 1 && <div className="r-note">@ {peso(it.unit_price)}</div>}
          {it.note && <div className="r-note">{it.note}</div>}
        </div>
      ))}
      <hr />
      <div className="r-row"><span>Subtotal</span><span>{peso(order.subtotal)}</span></div>
      {order.discount > 0 && <div className="r-row"><span>Discount</span><span>-{peso(order.discount)}</span></div>}
      <div className="r-row r-total"><span>TOTAL</span><span>{peso(order.total)}</span></div>
      {payment && (
        <>
          <hr />
          <div className="r-row"><span>Paid by</span><span>{METHODS[payment.method]}</span></div>
          {isCash && payment.tendered !== null && (
            <>
              <div className="r-row"><span>Cash received</span><span>{peso(payment.tendered)}</span></div>
              <div className="r-row"><span>Change</span><span>{peso(change)}</span></div>
            </>
          )}
        </>
      )}
      <hr />
      <div className="r-center">{BUSINESS.footer}</div>
      <div className="r-center r-sub">This serves as your sales receipt.</div>
    </div>
  );
}

export function ReceiptDialog({ order, onClose, extra, autoPrint = false, onAutoPrintChange }) {
  const printRoot = document.getElementById('print-root');
  const printOnOpen = useRef(autoPrint); // toggling the checkbox later must not print

  // Print once, as soon as the receipt (and logo) are on the page.
  useEffect(() => {
    if (!printOnOpen.current) return undefined;
    let cancelled = false;
    let started = false;
    const go = () => {
      if (cancelled || started) return;
      started = true;
      requestAnimationFrame(() => setTimeout(() => { if (!cancelled) window.print(); }, 60));
    };
    const img = new Image();
    img.onload = go;
    img.onerror = go;
    img.src = '/logo.png';
    if (img.complete) go();
    return () => { cancelled = true; };
  }, []);

  return (
    <Modal title={`Receipt \u00b7 Order #${order.id}`} onClose={onClose} wide
      footer={(
        <>
          {onAutoPrintChange && (
            <label className="muted" style={{ marginRight: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="checkbox" checked={autoPrint} onChange={(e) => onAutoPrintChange(e.target.checked)} />
              Print automatically after every sale
            </label>
          )}
          <button type="button" className="btn" onClick={onClose}>Close</button>
          <button type="button" className="btn primary" onClick={() => window.print()}>
            <Icon name="print" />Print receipt
          </button>
        </>
      )}>
      {extra}
      <div className="receipt-preview"><Receipt order={order} /></div>
      {printRoot && createPortal(<Receipt order={order} />, printRoot)}
    </Modal>
  );
}
