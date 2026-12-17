import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { Badge, Empty, Field, Modal, PageHead, useConfirm, useToast } from '../components/ui.jsx';
import Icon from '../components/Icons.jsx';
import Pagination, { usePaged } from '../components/Pagination.jsx';
import { fromCents, peso, toCents } from '../format.js';

export default function MenuPage() {
  const toast = useToast();
  const [products, setProducts] = useState(null);
  const [categories, setCategories] = useState([]);
  const [ingredients, setIngredients] = useState([]);
  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState(null); // product | 'new'
  const [addingCategory, setAddingCategory] = useState(false);

  const load = useCallback(async () => {
    try {
      const [p, c, i] = await Promise.all([api.get('/menu/all'), api.get('/categories'), api.get('/ingredients/all')]);
      setProducts(p); setCategories(c); setIngredients(i);
    } catch (err) { toast.error(err.message); setProducts([]); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (products || []).filter((p) =>
      (showArchived || p.active)
      && (!categoryId || p.category_id === Number(categoryId))
      && (!q || `${p.name} ${p.category}`.toLowerCase().includes(q)));
  }, [products, query, categoryId, showArchived]);

  const paged = usePaged(rows, `${query}|${categoryId}|${showArchived}`);

  return (
    <div className="page">
      <PageHead title="Menu" sub="Products, prices, recipes and profit per serving.">
        <button type="button" className="btn" onClick={() => setAddingCategory(true)}>Add category</button>
        <button type="button" className="btn primary" onClick={() => setEditing('new')}><Icon name="plus" />Add product</button>
      </PageHead>

      <div className="card">
        <div className="toolbar">
          <div className="search">
            <Icon name="search" />
            <input className="input" type="search" placeholder="Search products…" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <select className="select" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label="Filter by category">
            <option value="">All categories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <label className="muted" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show archived
          </label>
        </div>

        {products === null ? <Empty title="Loading…" /> : rows.length === 0 ? (
          <Empty title="No products found">Try a different search or add a new product.</Empty>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Product</th><th>Category</th><th className="r">In stock</th><th className="r">Price</th><th className="r">Cost / serving</th><th className="r">Profit</th><th /></tr>
              </thead>
              <tbody>
                {paged.pageItems.map((p) => (
                  <tr key={p.id} style={p.active ? undefined : { opacity: 0.55 }}>
                    <td><b>{p.name}</b> {!p.active && <Badge>Archived</Badge>}</td>
                    <td>{p.category}</td>
                    <td className="r num">
                      {p.servings_left === null ? <span className="muted">No recipe</span>
                        : <Badge tone={p.servings_left <= 0 ? 'red' : p.servings_left <= 10 ? 'amber' : 'green'}>
                          {p.servings_left <= 0 ? 'Out' : `${p.servings_left} servings`}
                        </Badge>}
                    </td>
                    <td className="r num">{peso(p.price)}</td>
                    <td className="r num">{p.raw_material_cost === null ? <Badge tone="amber">Cost needed</Badge> : peso(p.raw_material_cost)}</td>
                    <td className={`r num ${p.margin !== null && p.margin < 0 ? 'bad' : ''}`}>{p.margin === null ? '—' : peso(p.margin)}</td>
                    <td className="actions"><button type="button" className="btn sm" onClick={() => setEditing(p)}>Edit</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination paged={paged} label="products" />
      </div>

      {editing && (
        <ProductModal product={editing === 'new' ? null : editing} categories={categories} ingredients={ingredients}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />
      )}
      {addingCategory && <CategoryModal onClose={() => setAddingCategory(false)} onSaved={() => { setAddingCategory(false); load(); }} />}
    </div>
  );
}

function CategoryModal({ onClose, onSaved }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault();
    try {
      await api.post('/categories', { name: name.trim() });
      toast.success('Category added');
      onSaved();
    } catch (err) { setError(err.message); }
  }
  return (
    <Modal title="Add category" onClose={onClose}
      footer={(
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" form="cat-form" className="btn primary">Add category</button>
        </>
      )}>
      <form id="cat-form" onSubmit={submit}>
        <Field label="Category name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} required autoFocus /></Field>
        <p className="error-text" role="alert">{error}</p>
      </form>
    </Modal>
  );
}

function ProductModal({ product, categories, ingredients, onClose, onSaved }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [name, setName] = useState(product?.name || '');
  const [price, setPrice] = useState(product ? fromCents(product.price) : '');
  const [categoryId, setCategoryId] = useState(String(product?.category_id || categories[0]?.id || ''));
  const [manualCost, setManualCost] = useState(product?.configured_raw_material_cost != null ? fromCents(product.configured_raw_material_cost) : '');
  const [recipe, setRecipe] = useState([]); // [{ ingredient_id, qty }]
  const [pick, setPick] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!product) return;
    api.get(`/menu/${product.id}/recipe`)
      .then((r) => setRecipe(r.map((i) => ({ ingredient_id: i.ingredient_id, qty: i.qty }))))
      .catch((err) => setError(err.message));
  }, [product]);

  const active = ingredients.filter((i) => i.active);
  const byId = new Map(ingredients.map((i) => [i.id, i]));
  const recipeCost = Math.round(recipe.reduce((s, r) => s + r.qty * (byId.get(r.ingredient_id)?.cost_per_unit || 0), 0));
  const hasManual = manualCost.trim() !== '';
  const cost = hasManual ? toCents(manualCost) : recipe.length ? recipeCost : null;
  const priceCents = toCents(price);

  const available = active.filter((i) => !recipe.some((r) => r.ingredient_id === i.id));
  function addIngredient() {
    const id = Number(pick || available[0]?.id);
    if (!id) return;
    setRecipe([...recipe, { ingredient_id: id, qty: 1 }]);
    setPick('');
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (priceCents === null || priceCents < 0) return setError('Enter a valid selling price.');
    if (hasManual && (toCents(manualCost) === null || toCents(manualCost) < 0)) return setError('Cost must be zero or more.');
    const body = {
      name: name.trim(), price: priceCents, category_id: Number(categoryId),
      raw_material_cost: hasManual ? toCents(manualCost) : null,
      recipe: recipe.filter((r) => r.qty > 0),
    };
    setBusy(true);
    try {
      if (product) await api.put(`/menu/${product.id}`, body); else await api.post('/menu', body);
      toast.success(product ? 'Product updated' : 'Product added');
      onSaved();
    } catch (err) { setError(err.message); setBusy(false); }
  }

  async function toggleArchive() {
    if (product.active) {
      const ok = await confirm({
        title: `Archive "${product.name}"?`,
        message: 'It will no longer appear in the POS. Past orders are kept.',
        confirmLabel: 'Archive', danger: true,
      });
      if (!ok) return;
    }
    try {
      if (product.active) await api.del(`/menu/${product.id}`); else await api.put(`/menu/${product.id}`, { active: true });
      toast.success(product.active ? 'Product archived' : 'Product restored');
      onSaved();
    } catch (err) { setError(err.message); }
  }

  return (
    <Modal title={product ? 'Edit product' : 'Add product'} onClose={onClose} wide locked={busy}
      footer={(
        <>
          {product && (
            <button type="button" className={`btn ${product.active ? 'danger' : ''}`} style={{ marginRight: 'auto' }} onClick={toggleArchive}>
              {product.active ? 'Archive' : 'Restore'}
            </button>
          )}
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" form="product-form" className="btn primary" disabled={busy}>{product ? 'Save changes' : 'Add product'}</button>
        </>
      )}>
      <form id="product-form" onSubmit={submit} className="form-grid">
        <Field label="Product name" className="wide"><input className="input" value={name} onChange={(e) => setName(e.target.value)} required autoFocus /></Field>
        <Field label="Category">
          <select className="select" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} required>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Selling price">
          <div className="input-group"><span>₱</span>
            <input className="input num" type="number" min="0" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} required />
          </div>
        </Field>
        <Field label="Cost per serving override" hint="Leave blank to use the recipe cost." className="wide">
          <div className="input-group"><span>₱</span>
            <input className="input num" type="number" min="0" step="0.01" value={manualCost}
              placeholder={recipe.length ? fromCents(recipeCost) : 'Not set'} onChange={(e) => setManualCost(e.target.value)} />
          </div>
        </Field>

        <div className="wide">
          <div className="label" style={{ marginBottom: 8 }}>Recipe · raw materials per serving</div>
          {recipe.length > 0 && (
            <div className="card" style={{ boxShadow: 'none', marginBottom: 10 }}>
              <table>
                <tbody>
                  {recipe.map((r, idx) => {
                    const ing = byId.get(r.ingredient_id);
                    return (
                      <tr key={r.ingredient_id}>
                        <td>{ing?.name}{ing && !ing.active ? ' (inactive)' : ''}</td>
                        <td style={{ width: 130 }}>
                          <input className="input num" type="number" min="0.000001" step="any" value={r.qty} aria-label={`${ing?.name} quantity`}
                            onChange={(e) => setRecipe(recipe.map((x, i) => (i === idx ? { ...x, qty: Number(e.target.value) } : x)))} />
                        </td>
                        <td className="muted">{ing?.unit}</td>
                        <td className="r num">{peso(Math.round(r.qty * (ing?.cost_per_unit || 0)))}</td>
                        <td className="actions">
                          <button type="button" className="icon-btn" aria-label="Remove ingredient" onClick={() => setRecipe(recipe.filter((_, i) => i !== idx))}><Icon name="x" /></button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {active.length === 0 ? (
            <p className="hint">Add ingredients in Inventory first to build recipes.</p>
          ) : available.length > 0 && (
            <div style={{ display: 'flex', gap: 10 }}>
              <select className="select" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Ingredient to add">
                <option value="">Choose an ingredient…</option>
                {available.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
              </select>
              <button type="button" className="btn" onClick={addIngredient} disabled={!pick}>Add</button>
            </div>
          )}
        </div>

        <div className="wide change-box" style={{ background: '#faf6ef', color: 'var(--ink)' }}>
          <span>Cost {cost === null ? 'not set' : peso(cost)}</span>
          <span className={`num ${cost !== null && priceCents !== null && priceCents - cost < 0 ? 'bad' : ''}`}>
            {cost !== null && priceCents !== null ? `Profit ${peso(priceCents - cost)} / serving` : 'Profit —'}
          </span>
        </div>
        <p className="error-text wide" role="alert">{error}</p>
      </form>
    </Modal>
  );
}
