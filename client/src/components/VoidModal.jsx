import { useState } from 'react';
import { Field, Modal } from './ui.jsx';

export default function VoidModal({ orderId, paid = false, onClose, onVoid }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (!reason.trim()) return setError('Enter a reason to void this order.');
    setBusy(true);
    try { await onVoid(reason.trim()); } catch (err) { setError(err.message); setBusy(false); }
  }

  return (
    <Modal title="Void order" onClose={onClose} locked={busy}
      footer={(
        <>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>Keep order</button>
          <button type="submit" form="void-form" className="btn danger" disabled={busy}>Void order</button>
        </>
      )}>
      <form id="void-form" onSubmit={submit} className="form-grid">
        <p className="wide">
          {orderId ? `Order #${orderId} will be cancelled.` : 'This order will be recorded as cancelled.'}
          {paid ? ' The sale is reversed and its ingredients go back into stock.' : ''} This can't be undone.
        </p>
        <Field label="Reason" className="wide">
          <input className="input" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. customer left" autoFocus />
        </Field>
        <p className="error-text wide" role="alert">{error}</p>
      </form>
    </Modal>
  );
}
