import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { Badge, DropMenu, Empty, Field, Modal, PageHead, useToast } from '../components/ui.jsx';
import Icon from '../components/Icons.jsx';
import Pagination, { usePaged } from '../components/Pagination.jsx';
import { fmtDateTime, fromCents, peso, qtyFormat, toCents } from '../format.js';

const REASONS = { sale: 'Sale', restock: 'Restock', adjustment: 'Adjustment', waste: 'Waste', void: 'Voided sale' };

function levelOf(i) {
  if (i.stock <= 0) return { tone: 'red', label: 'Out', cls: 'out' };
  if (i.stock <= i.reorder_level) return { tone: 'amber', label: 'Low', cls: 'low' };
  return { tone: 'green', label: 'OK', cls: '' };
}

export default function Inventory() {
  const toast = useToast();
  const [rows, setRows] = useState(null);
  const [query, setQuery] = useState('');
  const [modal, setModal] = useState(null); // { type, ingredient }

  const load = useCallback(async () => {
    try { setRows(await api.get('/ingredients/all')); } catch (err) { toast.error(err.message); setRows([]); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (rows || []).filter((i) => i.active && (!q || i.name.toLowerCase().includes(q)));
  }, [rows, query]);
  const paged = usePaged(shown, query);
  const lowCount = (rows || []).filter((i) => i.active && i.stock <= i.reorder_level).length;
  const close = () => setModal(null);
  const saved = (msg) => { close(); toast.success(msg); load(); };

  return (
    <div className="page">
      <PageHead title="Inventory" sub="Raw materials on hand. Stock goes down automatically when a recipe item is sold.">
        <button type="button" className="btn primary" onClick={() => setModal({ type: 'edit', ingredient: null })}><Icon name="plus" />Add ingredient</button>
      </PageHead>

      {lowCount > 0 && <div className="stock-warn" style={{ marginBottom: 20 }}>{lowCount} ingredient{lowCount === 1 ? ' is' : 's are'} at or below the reorder level.</div>}

      <div className="card">
        <div className="toolbar">
          <div className="search"><Icon name="search" />
            <input className="input" type="search" placeholder="Search ingredients…" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
        </div>
        {rows === null ? <Empty title="Loading…" /> : shown.length === 0 ? (
          <Empty title="No ingredients yet">Add the raw materials you buy, then attach them to product recipes in Menu.</Empty>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Ingredient</th><th>Status</th><th className="r">On hand</th><th className="r">Reorder at</th><th className="r">Cost / unit</th><th /></tr></thead>
              <tbody>
                {paged.pageItems.map((i) => {
                  const lv = levelOf(i);
                  return (
                    <tr key={i.id}>
                      <td><b>{i.name}</b></td>
                      <td><Badge tone={lv.tone}>{lv.label}</Badge></td>
                      <td className="r num">{qtyFormat(i.stock)} {i.unit}</td>
                      <td className="r num">{qtyFormat(i.reorder_level)} {i.unit}</td>
                      <td className="r num">{peso(i.cost_per_unit)}</td>
                      <td className="actions">
                        <button type="button" className="btn sm" onClick={() => setModal({ type: 'restock', ingredient: i })}>Restock</button>
                        <DropMenu items={[
                          { label: 'Adjust / record waste', onClick: () => setModal({ type: 'adjust', ingredient: i }) },
                          { label: 'Stock history', onClick: () => setModal({ type: 'history', ingredient: i }) },
                          { label: 'Edit details', onClick: () => setModal({ type: 'edit', ingredient: i }) },
                        ]} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination paged={paged} label="ingredients" />
      </div>

      {modal?.type === 'restock' && <RestockModal ingredient={modal.ingredient} onClose={close} onSaved={() => saved('Stock added')} />}
      {modal?.type === 'adjust' && <AdjustModal ingredient={modal.ingredient} onClose={close} onSaved={() => saved('Stock adjusted')} />}
      {modal?.type === 'history' && <HistoryModal ingredient={modal.ingredient} onClose={close} />}
      {modal?.type === 'edit' && (
        <IngredientModal ingredient={modal.ingredient} onClose={close}
          onSaved={() => saved(modal.ingredient ? 'Ingredient updated' : 'Ingredient added')} />
      )}
    </div>
  );
}

function useSubmit(action, onSaved) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try { await action(); onSaved(); } catch (err) { setError(err.message); setBusy(false); }
  };
  return { error, busy, submit };
}

function FormModal({ title, formId, busy, error, onClose, submitLabel, children }) {
  return (
    <Modal title={title} onClose={onClose} locked={busy}
      footer={(
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" form={formId} className="btn primary" disabled={busy}>{submitLabel}</button>
        </>
      )}>
      <form id={formId} onSubmit={children.submit} className="form-grid">
        {children.fields}
        <p className="error-text wide" role="alert">{error}</p>
      </form>
    </Modal>
  );
}

function RestockModal({ ingredient, onClose, onSaved }) {
  const [qty, setQty] = useState('');
  const [cost, setCost] = useState('');
  const [note, setNote] = useState('');
  const { error, busy, submit } = useSubmit(async () => {
    const amount = Number(qty);
    if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter a quantity greater than zero.');
    const body = { qty: amount, note };
    if (cost.trim() !== '') body.cost_per_unit = toCents(cost);
    await api.post(`/ingredients/${ingredient.id}/restock`, body);
  }, onSaved);
  return (
    <FormModal title={`Restock · ${ingredient.name}`} formId="restock-form" busy={busy} error={error} onClose={onClose} submitLabel="Add stock">
      {{
        submit,
        fields: (
          <>
            <Field label={`Quantity received (${ingredient.unit})`} hint={`On hand now: ${qtyFormat(ingredient.stock)} ${ingredient.unit}`} className="wide">
              <input className="input num" type="number" min="0" step="any" value={qty} onChange={(e) => setQty(e.target.value)} required autoFocus />
            </Field>
            <Field label="New cost per unit (optional)" hint={`Currently ${peso(ingredient.cost_per_unit)} per ${ingredient.unit}`} className="wide">
              <div className="input-group"><span>₱</span>
                <input className="input num" type="number" min="0" step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} />
              </div>
            </Field>
            <Field label="Note (optional)" className="wide"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. supplier delivery" /></Field>
          </>
        ),
      }}
    </FormModal>
  );
}

function AdjustModal({ ingredient, onClose, onSaved }) {
  const [kind, setKind] = useState('waste');
  const [qty, setQty] = useState('');
  const [note, setNote] = useState('');
  const { error, busy, submit } = useSubmit(async () => {
    const amount = Number(qty);
    if (!Number.isFinite(amount) || amount === 0) throw new Error('Enter a quantity other than zero.');
    await api.post(`/ingredients/${ingredient.id}/adjust`, { change: amount, reason: kind, note });
  }, onSaved);
  return (
    <FormModal title={`Adjust · ${ingredient.name}`} formId="adjust-form" busy={busy} error={error} onClose={onClose} submitLabel="Save adjustment">
      {{
        submit,
        fields: (
          <>
            <Field label="Type" className="wide">
              <select className="select" value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="waste">Waste / spoilage (reduces stock)</option>
                <option value="adjustment">Count correction (+ or −)</option>
              </select>
            </Field>
            <Field label={`Quantity (${ingredient.unit})`} hint={kind === 'waste' ? 'Always subtracted from stock.' : 'Use a negative number to reduce stock.'} className="wide">
              <input className="input num" type="number" step="any" value={qty} onChange={(e) => setQty(e.target.value)} required autoFocus />
            </Field>
            <Field label="Reason / note" className="wide"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. dropped tray" /></Field>
          </>
        ),
      }}
    </FormModal>
  );
}

function IngredientModal({ ingredient, onClose, onSaved }) {
  const [name, setName] = useState(ingredient?.name || '');
  const [unit, setUnit] = useState(ingredient?.unit || '');
  const [stock, setStock] = useState('0');
  const [reorder, setReorder] = useState(String(ingredient?.reorder_level ?? 0));
  const [cost, setCost] = useState(ingredient ? fromCents(ingredient.cost_per_unit) : '0.00');
  const { error, busy, submit } = useSubmit(async () => {
    const body = { name: name.trim(), unit: unit.trim(), reorder_level: Number(reorder), cost_per_unit: toCents(cost) ?? 0 };
    if (ingredient) await api.put(`/ingredients/${ingredient.id}`, body);
    else await api.post('/ingredients', { ...body, stock: Number(stock) });
  }, onSaved);
  return (
    <FormModal title={ingredient ? 'Edit ingredient' : 'Add ingredient'} formId="ing-form" busy={busy} error={error} onClose={onClose}
      submitLabel={ingredient ? 'Save changes' : 'Add ingredient'}>
      {{
        submit,
        fields: (
          <>
            <Field label="Name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} required autoFocus /></Field>
            <Field label="Unit" hint="g, ml, pc…"><input className="input" value={unit} onChange={(e) => setUnit(e.target.value)} required /></Field>
            {!ingredient && (
              <Field label="Opening stock"><input className="input num" type="number" min="0" step="any" value={stock} onChange={(e) => setStock(e.target.value)} required /></Field>
            )}
            <Field label="Reorder level"><input className="input num" type="number" min="0" step="any" value={reorder} onChange={(e) => setReorder(e.target.value)} required /></Field>
            <Field label="Cost per unit">
              <div className="input-group"><span>₱</span>
                <input className="input num" type="number" min="0" step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} required />
              </div>
            </Field>
          </>
        ),
      }}
    </FormModal>
  );
}

function HistoryModal({ ingredient, onClose }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.get(`/ingredients/${ingredient.id}/movements`).then(setRows).catch((e) => { setError(e.message); setRows([]); });
  }, [ingredient.id]);
  return (
    <Modal title={`Stock history · ${ingredient.name}`} onClose={onClose} wide
      footer={<button type="button" className="btn" onClick={onClose}>Close</button>}>
      {error && <p className="error-text">{error}</p>}
      {rows === null ? <Empty title="Loading…" /> : rows.length === 0 ? <Empty title="No movements yet" /> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>When</th><th>Reason</th><th className="r">Change</th><th>Note</th></tr></thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id}>
                  <td>{fmtDateTime(m.created_at)}</td>
                  <td>{REASONS[m.reason]}{m.order_id ? ` · #${m.order_id}` : ''}</td>
                  <td className={`r num ${m.change_qty < 0 ? 'bad' : 'good'}`}>{m.change_qty > 0 ? '+' : ''}{qtyFormat(m.change_qty)} {ingredient.unit}</td>
                  <td>{m.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}
