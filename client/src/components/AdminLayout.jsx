import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { BUSINESS } from '../config.js';
import ChangePinModal from './ChangePinModal.jsx';
import Icon from './Icons.jsx';

const NAV = [
  { to: '/admin/reports', label: 'Reports', icon: 'chart' },
  { to: '/admin/orders', label: 'Orders', icon: 'orders' },
  { to: '/admin/menu', label: 'Menu', icon: 'menu' },
  { to: '/admin/inventory', label: 'Inventory', icon: 'box' },
  { to: '/admin/staff', label: 'Staff', icon: 'users' },
];

// Back Office module: everything except taking orders at the counter.
export default function AdminLayout() {
  const { user, logout } = useAuth();
  const [pinOpen, setPinOpen] = useState(false);

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <img src="/logo.png" alt="" />
          <div><strong>{BUSINESS.name}</strong><small>Back Office</small></div>
        </div>
        <Link to="/pos" className="btn primary block module-switch" title="Open the Point of Sale">
          <Icon name="pos" /><span>Open POS</span>
        </Link>
        <nav className="nav" aria-label="Back office">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} title={n.label}>
              <Icon name={n.icon} /><span>{n.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="me">
            <div className="avatar">{user.name.slice(0, 1).toUpperCase()}</div>
            <div><b>{user.name}</b><small style={{ textTransform: 'capitalize' }}>{user.role}</small></div>
          </div>
          <button type="button" className="btn ghost sm" onClick={() => setPinOpen(true)} title="Change PIN">
            <Icon name="key" /><span className="btn-text">Change PIN</span>
          </button>
          <button type="button" className="btn ghost sm" onClick={logout} title="Sign out">
            <Icon name="logout" /><span className="btn-text">Sign out</span>
          </button>
        </div>
      </aside>
      <main className="main"><Outlet /></main>
      {pinOpen && <ChangePinModal onClose={() => setPinOpen(false)} />}
    </div>
  );
}
