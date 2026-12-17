import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { ReceiptDialog } from '../components/Receipt.jsx';
import Icon from '../components/Icons.jsx';
import VoidModal from '../components/VoidModal.jsx';
import { Field, Modal, Segmented, useConfirm, useToast } from '../components/ui.jsx';
import { METHODS, ORDER_TYPES, fromCents, peso, qtyFormat, toCents } from '../format.js';

const ALL = 'All items';
const REFRESHMENTS = 'Refreshments';
const VALUE_MEALS = 'Value Meals';
const REFRESHMENT_TYPES = ['Milk Tea', 'Iced Coffee', 'Ice Blended'];
const SAUCES = ['Sweet Chili', 'Gravy', 'BBQ', 'Buffalo'];
const SIZE_RE = / Milk Tea (16oz|22oz)$/i;

function refreshmentTypeOf(name) {
  if (SIZE_RE.test(name)) return 'Milk Tea';
  if (/^Iced /i.test(name)) return 'Iced Coffee';
  if (/ Ice Blended$/i.test(name)) return 'Ice Blended';
  return null;
}

const AUTO_PRINT_KEY = 'yfh.autoPrint';
function readAutoPrint() {
  try { return localStorage.getItem(AUTO_PRINT_KEY) !== 'off'; } catch { return true; }
}

function stockTag(left) {
  if (left === null || left === undefined) return null;
  if (left <= 0) return <span className="stock-tag out">Out of stock</span>;
  if (left <= 10) return <span className="stock-tag low">{left} left</span>;
  return <span className="stock-tag">{left} in stock</span>;
}

const emptyCart = { orderId: null, items: [], type: 'dine_in', table: '' };

export default function Pos() {
  const toast = useToast();
  const confirm = useConfirm();
  const [menu, setMenu] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [held, setHeld] = useState([]);
  const [cart, setCart] = useState(emptyCart);
  const [category, setCategory] = useState(ALL);
  const [refType, setRefType] = useState('Milk Tea');
  const [teaSize, setTeaSize] = useState('16oz');
  const [sauce, setSauce] = useState('Gravy');
  const [query, setQuery] = useState('');
  const [noteIndex, setNoteIndex] = useState(null);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(null); // 'pay' | 'void'
  const [receipt, setReceipt] = useState(null); // { order, warnings, fresh }
  const [lastReceipt, setLastReceipt] = useState(null);
  const [autoPrint, setAutoPrint] = useState(readAutoPrint);

  const loadHeld = useCallback(async () => {
    try {
      setHeld(await api.get('/orders?status=open,preparing,served'));
    } catch (err) { toast.error(err.message); }
  }, [toast]);

  useEffect(() => {
    api.get('/menu').then(setMenu).catch((err) => setLoadError(err.message));
    loadHeld();
    const t = setInterval(loadHeld, 20000);
    return () => clearInterval(t);
  }, [loadHeld]);

  const categories = useMemo(() => [ALL, ...new Set(menu.map((m) => m.category))], [menu]);

  const products = useMemo(() => {
    const q = query.trim().toLowerCase();
    return menu.filter((m) => {
      if (q && !m.name.toLowerCase().includes(q)) return false;
      if (q) return true; // searching looks across every category
      if (category === ALL) return true;
      if (m.category !== category) return false;
      if (category === REFRESHMENTS) {
        const type = refreshmentTypeOf(m.name);
        if (type !== refType) return false;
        if (type === 'Milk Tea') return m.name.endsWith(` ${teaSize}`);
      }
      return true;
    });
  }, [menu, query, category, refType, teaSize]);

  const inCart = useMemo(() => {
    const map = new Map();
    for (const i of cart.items) map.set(i.menu_item_id, (map.get(i.menu_item_id) || 0) + i.qty);
    return map;
  }, [cart.items]);

  const subtotal = cart.items.reduce((s, i) => s + i.price * i.qty, 0);
  const itemCount = cart.items.reduce((s, i) => s + i.qty, 0);
  const hasOrder = cart.items.length > 0 || cart.orderId !== null;

  function addProduct(m) {
    const note = m.category === VALUE_MEALS ? `Sauce: ${sauce}` : '';
    setCart((c) => {
      const idx = c.items.findIndex((i) => i.menu_item_id === m.id && (i.note || '') === note);
      const items = [...c.items];
      if (idx >= 0) items[idx] = { ...items[idx], qty: items[idx].qty + 1 };
      else items.push({ menu_item_id: m.id, name: m.name, price: m.price, qty: 1, note });
      return { ...c, items };
    });
  }
  const changeQty = (idx, delta) => setCart((c) => {
    const items = [...c.items];
    const qty = items[idx].qty + delta;
    if (qty <= 0) items.splice(idx, 1);
    else items[idx] = { ...items[idx], qty };
    return { ...c, items };
  });
  const setNote = (idx, note) => setCart((c) => {
    const items = [...c.items];
    items[idx] = { ...items[idx], note: note.trim() };
    return { ...c, items };
  });

  // Save the cart to the server (creates the order, or replaces the items of a held one).
  async function save() {
    const items = cart.items.map((i) => ({ menu_item_id: i.menu_item_id, qty: i.qty, note: i.note || undefined }));
    if (cart.orderId) {
      await api.put(`/orders/${cart.orderId}/items`, { items });
      return cart.orderId;
    }
    const order = await api.post('/orders', { order_type: cart.type, table_no: cart.table, items });
    setCart((c) => ({ ...c, orderId: order.id }));
    return order.id;
  }

  const changeAutoPrint = (on) => {
    setAutoPrint(on);
    try { localStorage.setItem(AUTO_PRINT_KEY, on ? 'on' : 'off'); } catch { /* storage unavailable */ }
  };
  const reset = () => { setCart(emptyCart); setNoteIndex(null); };

  async function hold() {
    setBusy(true);
    try {
      const id = await save();
      toast.success(`Order #${id} held`);
      reset();
      await loadHeld();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  }

  async function openHeld(id) {
    if (cart.items.length && cart.orderId !== id) {
      const ok = await confirm({
        title: 'Switch order?',
        message: 'The order on screen has not been held. Switching will discard its unsaved changes.',
        confirmLabel: 'Switch order', danger: true,
      });
      if (!ok) return;
    }
    try {
      const o = await api.get(`/orders/${id}`);
      setCart({
        orderId: o.id, type: o.order_type, table: o.table_no || '',
        items: o.items.map((i) => ({ menu_item_id: i.menu_item_id, name: i.name, price: i.unit_price, qty: i.qty, note: i.note || '' })),
      });
      setNoteIndex(null);
    } catch (err) { toast.error(err.message); }
  }

  async function clearScreen() {
    if (cart.items.length && !cart.orderId) {
      const ok = await confirm({ title: 'Clear this order?', message: 'The items on screen have not been saved and will be removed.', confirmLabel: 'Clear order', danger: true });
      if (!ok) return;
    }
    reset();
  }

  async function pay({ method, discount, tendered }) {
    const id = await save();
    const body = { method, discount };
    if (method === 'cash') body.tendered = tendered;
    const order = await api.post(`/orders/${id}/pay`, body);
    setDialog(null);
    setReceipt({ order, warnings: order.stock_warnings || [], fresh: true });
    setLastReceipt(order);
    reset();
    loadHeld();
    api.get('/menu').then(setMenu).catch(() => {}); // refresh stock counts
  }

  async function voidOrder(reason) {
    const id = cart.items.length ? await save() : cart.orderId;
    await api.post(`/orders/${id}/void`, { reason });
    setDialog(null);
    toast.success(`Order #${id} voided`);
    reset();
    loadHeld();
  }

  return (
    <div className="pos">
      <section className="pos-catalog">
        <div className="pos-top">
          <div className="search">
            <Icon name="search" />
            <input className="input" type="search" placeholder="Search the menu…" value={query}
              onChange={(e) => setQuery(e.target.value)} aria-label="Search the menu" />
          </div>
          {lastReceipt && (
            <button type="button" className="btn" style={{ marginLeft: 'auto' }} onClick={() => setReceipt({ order: lastReceipt, warnings: [], fresh: false })}>
              <Icon name="print" />Last receipt
            </button>
          )}

        </div>

        {held.length > 0 && (
          <div className="open-orders" aria-label="Open orders">
            <b>Open orders</b>
            {held.slice().reverse().map((o) => (
              <button key={o.id} type="button" className={`held-chip ${o.id === cart.orderId ? 'on' : ''}`} onClick={() => openHeld(o.id)}>
                <b>#{o.id} · {o.table_no || ORDER_TYPES[o.order_type]}</b>
                <span>{o.item_count} item{o.item_count === 1 ? '' : 's'} · {peso(o.subtotal - o.discount)}</span>
              </button>
            ))}
          </div>
        )}

        <div className="chips" role="tablist" aria-label="Menu categories">
          {categories.map((c) => (
            <button key={c} type="button" className="chip accent" aria-pressed={category === c && !query} onClick={() => { setCategory(c); setQuery(''); }}>{c}</button>
          ))}
        </div>

        {!query && category === REFRESHMENTS && (
          <div className="sub-filters">
            <Segmented value={refType} onChange={setRefType} options={REFRESHMENT_TYPES.map((t) => [t, t])} />
            {refType === 'Milk Tea' && (
              <Segmented value={teaSize} onChange={setTeaSize} options={[['16oz', '16 oz'], ['22oz', '22 oz']]} />
            )}
          </div>
        )}
        {!query && (category === VALUE_MEALS || category === ALL) && menu.some((m) => m.category === VALUE_MEALS) && (
          <div className="sub-filters">
            <span className="label">Value meal sauce</span>
            <Segmented value={sauce} onChange={setSauce} options={SAUCES.map((s) => [s, s])} />
          </div>
        )}

        <div className="product-grid">
          {loadError && <p className="empty" style={{ gridColumn: '1 / -1' }}>Can't load the menu: {loadError}</p>}
          {!loadError && products.length === 0 && (
            <p className="empty" style={{ gridColumn: '1 / -1' }}>No menu items match. Try another search or category.</p>
          )}
          {products.map((m) => {
            const size = SIZE_RE.exec(m.name);
            const label = size ? m.name.slice(0, size.index) : m.name;
            const n = inCart.get(m.id);
            return (
              <div key={m.id} role="button" tabIndex={0} className="product" onClick={() => addProduct(m)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); addProduct(m); } }}>
                {n > 0 && <span className="qty-badge">{n}</span>}
                <span>
                  <span className="cat">{m.category}</span>
                  <span className="name" style={{ display: 'block' }}>
                    {label}{size && <span className="variant">{size[1].replace('oz', ' oz')}</span>}
                  </span>
                </span>
                <span>
                  <span className="price num">{peso(m.price)}</span>
                  {stockTag(m.servings_left)}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      <aside className="cart" aria-label="Current order">
        <div className="cart-head">
          <div className="cart-title">
            <h2>{cart.orderId ? `Order #${cart.orderId}` : 'New order'}</h2>
            {cart.items.length > 0 && <button type="button" className="btn ghost sm" onClick={clearScreen}>Clear</button>}
          </div>
          <Segmented full value={cart.type} onChange={(type) => setCart((c) => ({ ...c, type }))}
            options={Object.entries(ORDER_TYPES)} />
          <input className="input" placeholder="Table or customer name" value={cart.table} disabled={!!cart.orderId}
            title={cart.orderId ? 'Set when the order was first held' : undefined}
            onChange={(e) => setCart((c) => ({ ...c, table: e.target.value }))} aria-label="Table or customer name" />
        </div>

        <div className="cart-lines">
          {cart.items.length === 0 ? (
            <div className="cart-empty"><b>No items yet</b><span>Tap a menu item to add it to the order.</span></div>
          ) : cart.items.map((i, idx) => (
            <div className="line" key={`${i.menu_item_id}-${i.note}`}>
              <div className="line-top"><span>{i.name}</span><span className="num">{peso(i.price * i.qty)}</span></div>
              <div className="line-bottom">
                <div className="stepper">
                  <button type="button" onClick={() => changeQty(idx, -1)} aria-label={`Remove one ${i.name}`}><Icon name="minus" /></button>
                  <span className="num">{i.qty}</span>
                  <button type="button" onClick={() => changeQty(idx, 1)} aria-label={`Add one ${i.name}`}><Icon name="plus" /></button>
                </div>
                <span className="muted num">{peso(i.price)} each</span>
                {noteIndex !== idx && (
                  <button type="button" className="note-btn" onClick={() => setNoteIndex(idx)}>{i.note ? 'Edit note' : 'Add note'}</button>
                )}
              </div>
              {noteIndex === idx ? (
                <input className="input" autoFocus defaultValue={i.note} placeholder="e.g. no ice, extra sauce"
                  onBlur={(e) => { setNote(idx, e.target.value); setNoteIndex(null); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setNoteIndex(null); }} />
              ) : i.note ? <div className="note-view">{i.note}</div> : null}
            </div>
          ))}
        </div>

        <div className="cart-foot">
          <div className="totals"><span className="muted">{itemCount} item{itemCount === 1 ? '' : 's'} · Total</span><b className="num">{peso(subtotal)}</b></div>
          <div className="cart-actions">
            <button type="button" className="btn lg" onClick={hold} disabled={!cart.items.length || busy}>Hold</button>
            <button type="button" className="btn primary lg" onClick={() => setDialog('pay')} disabled={!cart.items.length || busy}>Pay {cart.items.length ? peso(subtotal) : ''}</button>
          </div>
          {hasOrder && <button type="button" className="link-danger" onClick={() => setDialog('void')}>Void this order</button>}
        </div>
      </aside>

      {dialog === 'pay' && <PayModal subtotal={subtotal} onClose={() => setDialog(null)} onPay={pay} />}
      {dialog === 'void' && <VoidModal orderId={cart.orderId} onClose={() => setDialog(null)} onVoid={voidOrder} />}
      {receipt && (
        <ReceiptDialog order={receipt.order} onClose={() => setReceipt(null)}
          autoPrint={receipt.fresh && autoPrint} onAutoPrintChange={receipt.fresh ? changeAutoPrint : undefined}
          extra={receipt.warnings.length > 0 && (
            <div className="stock-warn">
              Low stock after this sale:
              <ul>{receipt.warnings.map((w) => <li key={w.name}>{w.name}: {qtyFormat(w.stock)} {w.unit} left</li>)}</ul>
            </div>
          )} />
      )}
    </div>
  );
}

function PayModal({ subtotal, onClose, onPay }) {
  const [method, setMethod] = useState('cash');
  const [discount, setDiscount] = useState('');
  const [tendered, setTendered] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const discountCents = toCents(discount) || 0;
  const due = subtotal - discountCents;
  const tenderedCents = toCents(tendered) || 0;
  const discountBad = discountCents < 0 || discountCents > subtotal;
  const cashShort = method === 'cash' && tenderedCents < due;
  const canPay = !discountBad && !cashShort && !busy;
  const quick = [20, 50, 100, 200, 500, 1000].filter((v) => v * 100 > due).slice(0, 4);

  async function submit() {
    setBusy(true);
    setError('');
    try {
      await onPay({ method, discount: discountCents, tendered: tenderedCents });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Modal title="Take payment" onClose={onClose} locked={busy}
      footer={(
        <>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>Back</button>
          <button type="button" className="btn primary" onClick={submit} disabled={!canPay}>
            {busy ? 'Processing…' : `Confirm ${peso(due)}`}
          </button>
        </>
      )}>
      <div className="pay-total"><span className="muted">Amount due</span><b className="num">{peso(due)}</b></div>

      <Field label="Payment method">
        <Segmented full value={method} onChange={setMethod} options={Object.entries(METHODS)} />
      </Field>

      {method === 'cash' && (
        <>
          <Field label="Cash received">
            <div className="input-group"><span>₱</span>
              <input className="input num" type="number" min="0" step="0.01" value={tendered} autoFocus
                placeholder={fromCents(due)} onChange={(e) => setTendered(e.target.value)} />
            </div>
          </Field>
          <div className="quick">
            <button type="button" className="chip" onClick={() => setTendered(fromCents(due))}>Exact</button>
            {quick.map((v) => <button key={v} type="button" className="chip" onClick={() => setTendered(String(v))}>₱{v}</button>)}
          </div>
          {tendered !== '' && (
            <div className={`change-box ${cashShort ? 'short' : ''}`}>
              <span>{cashShort ? 'Still needed' : 'Change'}</span>
              <span className="num">{peso(Math.abs(tenderedCents - due))}</span>
            </div>
          )}
        </>
      )}
      <Field label="Discount (optional)" hint={discountBad ? undefined : `Subtotal ${peso(subtotal)}`}>
        <div className="input-group"><span>₱</span>
          <input className="input num" type="number" min="0" step="0.01" placeholder="0.00" value={discount}
            onChange={(e) => setDiscount(e.target.value)} />
        </div>
        {discountBad && <span className="error-text">Discount can't be more than the subtotal.</span>}
      </Field>

      <p className="error-text" role="alert">{error}</p>
    </Modal>
  );
}
