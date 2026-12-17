import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import Icon from './Icons.jsx';

// ---------- Modal ----------
export function Modal({ title, onClose, children, footer, wide = false, locked = false }) {
  const ref = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !locked) closeRef.current(); };
    document.addEventListener('keydown', onKey);
    const prev = document.activeElement;
    if (!ref.current?.contains(document.activeElement)) {
      ref.current?.querySelector('input:not([disabled]), select, textarea')?.focus();
    }
    return () => { document.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [locked]);
  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget && !locked) onClose(); }}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

// ---------- Small building blocks ----------
export function Field({ label, hint, children, className = '' }) {
  return (
    <div className={`field ${className}`}>
      <label>{label}</label>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}

export function Segmented({ value, options, onChange, full = false }) {
  return (
    <div className={`segmented ${full ? 'full' : ''}`} role="group">
      {options.map(([v, label]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>{label}</button>
      ))}
    </div>
  );
}

export const Badge = ({ tone = '', children }) => <span className={`badge ${tone}`}>{children}</span>;

export function Empty({ title, children }) {
  return <div className="empty"><b>{title}</b>{children}</div>;
}

export function PageHead({ title, sub, children }) {
  return (
    <div className="page-head">
      <div><h1>{title}</h1>{sub && <p className="sub">{sub}</p>}</div>
      {children && <div className="page-actions">{children}</div>}
    </div>
  );
}

export function DropMenu({ items, label = 'More actions' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  return (
    <span className="menu-wrap" ref={ref}>
      <button type="button" className="icon-btn" aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="more" />
      </button>
      {open && (
        <div className="menu-pop" role="menu">
          {items.map((it) => (
            <button key={it.label} type="button" role="menuitem" className={it.danger ? 'danger' : ''}
              onClick={() => { setOpen(false); it.onClick(); }}>{it.label}</button>
          ))}
        </div>
      )}
    </span>
  );
}

// ---------- Toasts + confirm dialog (replace alert / confirm / prompt) ----------
const ToastCtx = createContext(null);
const ConfirmCtx = createContext(null);
export const useToast = () => useContext(ToastCtx);
export const useConfirm = () => useContext(ConfirmCtx);

export function FeedbackProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [dialog, setDialog] = useState(null);

  const push = useCallback((message, kind) => {
    const id = Math.random();
    setToasts((t) => [...t, { id, message, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 5000 : 2800);
  }, []);
  const toast = useRef({}).current;
  toast.success = (m) => push(m, 'success');
  toast.error = (m) => push(m, 'error');

  const confirm = useCallback((opts) => new Promise((resolve) => setDialog({ ...opts, resolve })), []);
  const done = (answer) => { dialog.resolve(answer); setDialog(null); };

  return (
    <ToastCtx.Provider value={toast}>
      <ConfirmCtx.Provider value={confirm}>
        {children}
        <div className="toasts" role="status" aria-live="polite">
          {toasts.map((t) => <div key={t.id} className={`toast ${t.kind === 'error' ? 'error' : ''}`}>{t.message}</div>)}
        </div>
        {dialog && (
          <Modal title={dialog.title} onClose={() => done(false)}
            footer={(
              <>
                <button type="button" className="btn" onClick={() => done(false)}>{dialog.cancelLabel || 'Cancel'}</button>
                <button type="button" className={`btn ${dialog.danger ? 'danger' : 'primary'}`} onClick={() => done(true)}>
                  {dialog.confirmLabel || 'Confirm'}
                </button>
              </>
            )}>
            <p>{dialog.message}</p>
          </Modal>
        )}
      </ConfirmCtx.Provider>
    </ToastCtx.Provider>
  );
}
