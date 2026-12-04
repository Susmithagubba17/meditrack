import React, { createContext, useState, useContext, useEffect } from 'react';
import axios from 'axios';
import api from '../api/axios';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [token, setToken] = useState(() => {
    const savedToken = localStorage.getItem('token');
    if (savedToken) {
      axios.defaults.headers.common['Authorization'] = `Bearer ${savedToken}`;
    }
    return savedToken;
  });

  useEffect(() => {
    if (token) {
      axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
    } else {
      delete axios.defaults.headers.common['Authorization'];
    }
  }, [token]);

  useEffect(() => {
    const loadUser = async () => {
      if (!token) {
        setLoading(false);
        return;
      }

      try {
        const res = await api.get('/auth/me');
        setUser(res.data.data);
      } catch (error) {
        console.error('Error loading user:', error);
        if (error.response?.status === 401) {
          localStorage.removeItem('token');
          setToken(null);
          setUser(null);
          delete axios.defaults.headers.common['Authorization'];
        }
      }
      setLoading(false);
    };

    loadUser();
  }, [token]);

  const register = async (userData) => {
    try {
      const payload = {
        ...userData,
        role: 'patient',
        email: typeof userData.email === 'string' ? userData.email.trim().toLowerCase() : userData.email
      };
      const res = await api.post('/auth/register', payload);
      const { token: newToken, ...userDataWithoutToken } = res.data.data;

      localStorage.setItem('token', newToken);
      setToken(newToken);
      axios.defaults.headers.common['Authorization'] = `Bearer ${newToken}`;
      setUser(userDataWithoutToken);

      return { success: true };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || 'Registration failed'
      };
    }
  };

  const login = async (email, password) => {
    try {
      const res = await api.post('/auth/login', {
        email: typeof email === 'string' ? email.trim().toLowerCase() : email,
        password
      });
      const { token: newToken, ...userDataWithoutToken } = res.data.data;

      localStorage.setItem('token', newToken);
      setToken(newToken);
      axios.defaults.headers.common['Authorization'] = `Bearer ${newToken}`;
      setUser(userDataWithoutToken);

      return { success: true };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || 'Login failed'
      };
    }
  };

  const forgotPassword = async (email) => {
    try {
      const res = await api.post('/auth/forgot-password', {
        email: typeof email === 'string' ? email.trim().toLowerCase() : email
      });
      return {
        success: true,
        message: res.data.message,
        emailSent: res.data.emailSent,
        resetToken: res.data.resetToken
      };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || 'Failed to process forgot password request'
      };
    }
  };

  const resetPassword = async (resetToken, password) => {
    try {
      const res = await api.post(`/auth/reset-password/${resetToken}`, { password });
      return {
        success: true,
        message: res.data.message || 'Password reset successful'
      };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || 'Failed to reset password'
      };
    }
  };

  const logout = () => {
    localStorage.removeItem('token');
    setToken(null);
    setUser(null);
    delete axios.defaults.headers.common['Authorization'];
  };

  const value = {
    user,
    token,
    setUser,
    loading,
    register,
    login,
    forgotPassword,
    resetPassword,
    logout,
    isAuthenticated: !!user
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
