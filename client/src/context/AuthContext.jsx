import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, setStoredToken } from '../lib/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshMe = useCallback(async () => {
    try {
      const { data } = await api.get('/auth/me');
      setUser(data.user);
      return data.user;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const login = async ({ email, password, role }) => {
    const { data } = await api.post('/auth/login', { email, password, role });
    if (data.token) {
      setStoredToken(data.token);
    }
    return data;
  };

  const commitAuthenticatedUser = (authenticatedUser) => {
    setUser(authenticatedUser);
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      setStoredToken(null);
      setUser(null);
    }
  };

  const updateProfile = async (payload) => {
    const { data } = await api.patch('/auth/profile', payload);
    setUser(data.user);
    return data.user;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        commitAuthenticatedUser,
        logout,
        refreshMe,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
