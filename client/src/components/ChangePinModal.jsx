import { useState } from 'react';
import { api } from '../api.js';
import { Field, Modal, useToast } from './ui.jsx';

export default function ChangePinModal({ onClose }) {
  const toast = useToast();
  const [oldPin, setOldPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.post('/me/pin', { old_pin: oldPin, new_pin: newPin });
      toast.success('PIN changed');
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Modal title="Change PIN" onClose={onClose}
      footer={(
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" form="pin-form" className="btn primary" disabled={busy}>Save PIN</button>
        </>
      )}>
      <form id="pin-form" onSubmit={submit} className="form-grid">
        <Field label="Current PIN" className="wide">
          <input className="input" type="password" inputMode="numeric" autoComplete="current-password"
            value={oldPin} onChange={(e) => setOldPin(e.target.value)} required />
        </Field>
        <Field label="New PIN" hint="4 to 8 digits" className="wide">
          <input className="input" type="password" inputMode="numeric" pattern="[0-9]{4,8}" autoComplete="new-password"
            value={newPin} onChange={(e) => setNewPin(e.target.value)} required />
        </Field>
        <p className="error-text wide" role="alert">{error}</p>
      </form>
    </Modal>
  );
}
