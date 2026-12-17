import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth.jsx';
import { FeedbackProvider } from './components/ui.jsx';
import AdminLayout from './components/AdminLayout.jsx';
import PosShell from './components/PosShell.jsx';
import Login from './pages/Login.jsx';
import Pos from './pages/Pos.jsx';
import Orders from './pages/Orders.jsx';
import Dashboard from './pages/Dashboard.jsx';
import MenuPage from './pages/Menu.jsx';
import Inventory from './pages/Inventory.jsx';
import Staff from './pages/Staff.jsx';

function OwnerOnly({ children }) {
  const { user } = useAuth();
  return user.role === 'owner' ? children : <Navigate to="/pos" replace />;
}

// Old (pre-module) addresses keep working.
const LEGACY = { '/dashboard': 'reports', '/menu': 'menu', '/inventory': 'inventory', '/staff': 'staff' };

function Routed() {
  const { user } = useAuth();
  if (user === undefined) return null;
  if (user === null) return <Login />;
  const home = user.role === 'owner' ? '/admin/reports' : '/pos';
  return (
    <Routes>
      {/* Module 1: Point of Sale (cashiers and owners) */}
      <Route element={<PosShell />}>
        <Route path="/pos" element={<Pos />} />
        <Route path="/pos/orders" element={<Orders />} />
      </Route>

      {/* Module 2: Back Office (owners only) */}
      <Route path="/admin" element={<OwnerOnly><AdminLayout /></OwnerOnly>}>
        <Route index element={<Navigate to="reports" replace />} />
        <Route path="reports" element={<Dashboard />} />
        <Route path="orders" element={<Orders />} />
        <Route path="menu" element={<MenuPage />} />
        <Route path="inventory" element={<Inventory />} />
        <Route path="staff" element={<Staff />} />
      </Route>

      {Object.entries(LEGACY).map(([from, to]) => (
        <Route key={from} path={from} element={<Navigate to={`/admin/${to}`} replace />} />
      ))}
      <Route path="/orders" element={<Navigate to={user.role === 'owner' ? '/admin/orders' : '/pos/orders'} replace />} />
      <Route path="*" element={<Navigate to={home} replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <FeedbackProvider>
      <AuthProvider>
        <Routed />
      </AuthProvider>
    </FeedbackProvider>
  );
}
