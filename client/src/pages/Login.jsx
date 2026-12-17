import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { BUSINESS } from '../config.js';
import { Field } from '../components/ui.jsx';

export default function Login() {
  const { setUser } = useAuth();
  const [mode, setMode] = useState('loading'); // loading | setup | login
  const [staff, setStaff] = useState([]);
  const [selected, setSelected] = useState(null);
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const { needs_setup } = await api.get('/setup/status');
        if (needs_setup) return setMode('setup');
        const users = await api.get('/login/users');
        setStaff(users);
        setSelected(users.length === 1 ? users[0].id : null);
        setMode('login');
      } catch (err) {
        setError(err.message);
        setMode('login');
      }
    })();
  }, []);

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (mode === 'setup' && pin !== confirm) return setError('The PINs do not match');
    if (mode === 'login' && !selected) return setError('Choose your name first');
    setBusy(true);
    try {
      const me = mode === 'setup'
        ? await api.post('/setup', { name, pin })
        : await api.post('/login', { user_id: selected, pin });
      setUser(me);
    } catch (err) {
      setError(err.message);
      setPin('');
      setBusy(false);
    }
  }

  return (
    <div className="auth">
      <div className="card auth-card">
        <div className="auth-brand">
          <img src="/logo.png" alt={BUSINESS.name} />
          <p>{mode === 'setup' ? 'Create the owner account to get started.' : BUSINESS.tagline}</p>
        </div>

        {mode === 'loading' && <p className="muted" style={{ textAlign: 'center' }}>Loading…</p>}

        {mode !== 'loading' && (
          <form onSubmit={submit}>
            {mode === 'setup' ? (
              <Field label="Owner name">
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} required autoFocus autoComplete="name" />
              </Field>
            ) : (
              <Field label="Who's signing in?">
                <div className="staff-pick">
                  {staff.map((u) => (
                    <button key={u.id} type="button" aria-pressed={selected === u.id} onClick={() => setSelected(u.id)}>
                      <span className="avatar">{u.name.slice(0, 1).toUpperCase()}</span>
                      {u.name}
                      <small>{u.role}</small>
                    </button>
                  ))}
                </div>
              </Field>
            )}

            <Field label={mode === 'setup' ? 'Choose a PIN' : 'PIN'} hint={mode === 'setup' ? '4 to 8 digits' : undefined}>
              <input className="input pin-dots" type="password" inputMode="numeric" pattern="[0-9]{4,8}" minLength={4} maxLength={8}
                value={pin} onChange={(e) => setPin(e.target.value)} required autoComplete={mode === 'setup' ? 'new-password' : 'current-password'} />
            </Field>

            {mode === 'setup' && (
              <Field label="Confirm PIN">
                <input className="input pin-dots" type="password" inputMode="numeric" pattern="[0-9]{4,8}" minLength={4} maxLength={8}
                  value={confirm} onChange={(e) => setConfirm(e.target.value)} required autoComplete="new-password" />
              </Field>
            )}

            <p className="error-text" role="alert">{error}</p>
            <button type="submit" className="btn primary lg block" disabled={busy}>
              {mode === 'setup' ? 'Create owner account' : 'Sign in'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
