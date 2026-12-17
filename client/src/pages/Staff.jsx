import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Badge, Empty, Field, Modal, PageHead, useToast } from '../components/ui.jsx';
import Icon from '../components/Icons.jsx';

export default function Staff() {
  const toast = useToast();
  const { user } = useAuth();
  const [rows, setRows] = useState(null);
  const [modal, setModal] = useState(null); // 'add' | staff member (reset PIN)

  const load = useCallback(async () => {
    try { setRows(await api.get('/users')); } catch (err) { toast.error(err.message); setRows([]); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  async function toggle(u) {
    try {
      await api.put(`/users/${u.id}`, { active: !u.active });
      toast.success(u.active ? `${u.name} can no longer sign in` : `${u.name} can sign in again`);
      load();
    } catch (err) { toast.error(err.message); }
  }

  return (
    <div className="page">
      <PageHead title="Staff" sub="Owners see everything. Cashiers can take orders and payments only.">
        <button type="button" className="btn primary" onClick={() => setModal('add')}><Icon name="plus" />Add staff</button>
      </PageHead>
      <div className="card">
        {rows === null ? <Empty title="Loading…" /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Name</th><th>Role</th><th>Status</th><th /></tr></thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={u.id} style={u.active ? undefined : { opacity: 0.6 }}>
                    <td><b>{u.name}</b>{u.id === user.id && <small> (you)</small>}</td>
                    <td style={{ textTransform: 'capitalize' }}>{u.role}</td>
                    <td><Badge tone={u.active ? 'green' : ''}>{u.active ? 'Active' : 'Inactive'}</Badge></td>
                    <td className="actions">
                      <button type="button" className="btn sm" onClick={() => setModal(u)}>Reset PIN</button>{' '}
                      {u.id !== user.id && (
                        <button type="button" className={`btn sm ${u.active ? 'danger' : ''}`} onClick={() => toggle(u)}>
                          {u.active ? 'Deactivate' : 'Activate'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {modal === 'add' && <StaffModal onClose={() => setModal(null)} onSaved={() => { setModal(null); toast.success('Staff account added'); load(); }} />}
      {modal && modal !== 'add' && (
        <StaffModal staff={modal} onClose={() => setModal(null)} onSaved={() => { setModal(null); toast.success('PIN updated'); load(); }} />
      )}
    </div>
  );
}

function StaffModal({ staff, onClose, onSaved }) {
  const [name, setName] = useState('');
  const [role, setRole] = useState('cashier');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (staff) await api.put(`/users/${staff.id}`, { pin });
      else await api.post('/users', { name: name.trim(), role, pin });
      onSaved();
    } catch (err) { setError(err.message); setBusy(false); }
  }

  return (
    <Modal title={staff ? `Reset PIN · ${staff.name}` : 'Add staff'} onClose={onClose} locked={busy}
      footer={(
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" form="staff-form" className="btn primary" disabled={busy}>{staff ? 'Save PIN' : 'Add staff'}</button>
        </>
      )}>
      <form id="staff-form" onSubmit={submit} className="form-grid">
        {!staff && (
          <>
            <Field label="Name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} required autoFocus /></Field>
            <Field label="Role">
              <select className="select" value={role} onChange={(e) => setRole(e.target.value)}>
                <option value="cashier">Cashier</option>
                <option value="owner">Owner</option>
              </select>
            </Field>
          </>
        )}
        <Field label={staff ? 'New PIN' : 'PIN'} hint="4 to 8 digits" className="wide">
          <input className="input" type="password" inputMode="numeric" pattern="[0-9]{4,8}" minLength={4} maxLength={8}
            value={pin} onChange={(e) => setPin(e.target.value)} required autoFocus={!!staff} autoComplete="new-password" />
        </Field>
        <p className="error-text wide" role="alert">{error}</p>
      </form>
    </Modal>
  );
}
