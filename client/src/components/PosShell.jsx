import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { BUSINESS } from '../config.js';
import ChangePinModal from './ChangePinModal.jsx';
import Icon from './Icons.jsx';

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(t);
  }, []);
  return now;
}

// Point of Sale module: a focused, full-screen workspace for the counter.
export default function PosShell() {
  const { user, logout } = useAuth();
  const [pinOpen, setPinOpen] = useState(false);
  const now = useClock();

  return (
    <div className="pos-shell">
      <header className="topbar">
        <div className="brand compact">
          <img src="/logo.png" alt="" />
          <div><strong>{BUSINESS.name}</strong><small>Point of Sale</small></div>
        </div>
        <nav className="topnav" aria-label="Point of sale">
          <NavLink to="/pos" end><Icon name="pos" /><span>Sell</span></NavLink>
          <NavLink to="/pos/orders"><Icon name="orders" /><span>Orders</span></NavLink>
        </nav>
        <div className="topbar-right">
          <span className="clock muted num">
            {now.toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' })} · {now.toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' })}
          </span>
          {user.role === 'owner' && (
            <Link to="/admin" className="btn sm" title="Open the Back Office"><Icon name="chart" /><span className="btn-text">Back Office</span></Link>
          )}
          <div className="me">
            <div className="avatar">{user.name.slice(0, 1).toUpperCase()}</div>
            <div><b>{user.name}</b><small style={{ textTransform: 'capitalize' }}>{user.role}</small></div>
          </div>
          <button type="button" className="icon-btn" onClick={() => setPinOpen(true)} title="Change PIN" aria-label="Change PIN"><Icon name="key" /></button>
          <button type="button" className="icon-btn" onClick={logout} title="Sign out" aria-label="Sign out"><Icon name="logout" /></button>
        </div>
      </header>
      <main className="pos-main"><Outlet /></main>
      {pinOpen && <ChangePinModal onClose={() => setPinOpen(false)} />}
    </div>
  );
}
