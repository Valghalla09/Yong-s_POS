import { useEffect, useMemo, useState } from 'react';

const SIZES = [10, 25, 50, 100];

// Client-side paging. `resetKey` sends the user back to page 1 when filters change.
export function usePaged(items, resetKey = '', initialSize = 10) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialSize);
  const total = items.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => { setPage(1); }, [resetKey, pageSize]);
  const current = Math.min(page, pages); // data can shrink (archive, void) while on the last page

  const pageItems = useMemo(
    () => items.slice((current - 1) * pageSize, current * pageSize),
    [items, current, pageSize],
  );
  return { page: current, setPage, pageSize, setPageSize, pageItems, total, pages };
}

function pageList(page, pages) {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const set = new Set([1, pages, page, page - 1, page + 1]);
  if (page <= 3) [2, 3, 4].forEach((n) => set.add(n));
  if (page >= pages - 2) [pages - 1, pages - 2, pages - 3].forEach((n) => set.add(n));
  const sorted = [...set].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const out = [];
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1] > 1) out.push('…' + n);
    out.push(n);
  });
  return out;
}

export default function Pagination({ paged, label = 'items' }) {
  const { page, setPage, pageSize, setPageSize, total, pages } = paged;
  if (total === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const showNav = pages > 1;

  return (
    <nav className="pager" aria-label="Pagination">
      <span className="muted">Showing <b>{from}–{to}</b> of <b>{total}</b> {label}</span>
      <div className="pager-controls">
        <label className="muted pager-size">
          Rows
          <select className="select" value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))}>
            {SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        {showNav && (
          <div className="pager-pages">
            <button type="button" className="btn sm" disabled={page === 1} onClick={() => setPage(page - 1)}>Prev</button>
            {pageList(page, pages).map((n) => (typeof n === 'string'
              ? <span key={n} className="pager-gap">…</span>
              : (
                <button key={n} type="button" className={`btn sm pager-num ${n === page ? 'on' : ''}`}
                  aria-current={n === page ? 'page' : undefined} onClick={() => setPage(n)}>{n}</button>
              )))}
            <button type="button" className="btn sm" disabled={page === pages} onClick={() => setPage(page + 1)}>Next</button>
          </div>
        )}
      </div>
    </nav>
  );
}
