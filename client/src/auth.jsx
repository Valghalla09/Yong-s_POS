import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, setUnauthorizedHandler } from './api.js';

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined = still checking, null = signed out

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    api.get('/me').then(setUser).catch(() => setUser(null));
  }, []);

  const logout = useCallback(async () => {
    try { await api.post('/logout'); } catch { /* session may already be gone */ }
    setUser(null);
  }, []);

  return <AuthCtx.Provider value={{ user, setUser, logout }}>{children}</AuthCtx.Provider>;
}
