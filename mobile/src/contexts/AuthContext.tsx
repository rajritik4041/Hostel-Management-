import React, { createContext, useContext, useState, useEffect } from 'react';
import { User } from '../types';
import { authApi } from '../services/api';
import { authStorage } from '../services/authStorage';

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<{ success: boolean; message?: string }>;
  register: (data: { email: string; password: string; phone_number?: string; biometric_consent?: boolean; photos?: string[] }) => Promise<{ success: boolean; message?: string }>;
  sendOtp: (email: string, purpose?: string) => Promise<{ success: boolean; message: string; expiry_seconds?: number }>;
  verifyOtp: (email: string, otp: string) => Promise<{ success: boolean; message: string }>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    loadSavedSession();
  }, []);

  const loadSavedSession = async () => {
    try {
      const savedUser = await authStorage.getUserData();
      const token = await authStorage.getAccessToken();
      if (savedUser && token) {
        setUser(savedUser);
      }
    } catch (e) {
      console.warn('Error loading session:', e);
    } finally {
      setIsLoading(false);
    }
  };

  const login = async (email: string, password: string) => {
    try {
      const res = await authApi.post('/login', { email, password });
      const { access_token, refresh_token, user: userData } = res.data;

      await authStorage.setTokens(access_token, refresh_token);
      await authStorage.setUserData(userData);
      setUser(userData);
      return { success: true };
    } catch (error: any) {
      const serverMessage = error.response?.data?.message
        || (typeof error.response?.data?.detail === 'string' ? error.response.data.detail : '');
      const message = serverMessage
        || (error.message ? `Network/Server Error: ${error.message}` : 'Login failed. Please verify credentials.');
      return { success: false, message };
    }
  };

  const sendOtp = async (email: string, purpose = 'registration') => {
    try {
      const res = await authApi.post('/send-email-otp', { email, purpose });
      return {
        success: true,
        message: res.data.message || 'OTP sent successfully',
        expiry_seconds: res.data.expiry_seconds,
      };
    } catch (error: any) {
      const message = error.response?.data?.message || 'Failed to send verification code.';
      return { success: false, message };
    }
  };

  const verifyOtp = async (email: string, otp: string) => {
    try {
      const res = await authApi.post('/verify-email-otp', { email, otp });
      return {
        success: true,
        message: res.data.message || 'Verified successfully',
      };
    } catch (error: any) {
      const message = error.response?.data?.message || 'Invalid or expired OTP.';
      return { success: false, message };
    }
  };

  const register = async (data: { email: string; password: string; phone_number?: string; biometric_consent?: boolean; photos?: string[] }) => {
    try {
      const res = await authApi.post('/register', data);
      const { access_token, refresh_token, user: userData } = res.data;

      await authStorage.setTokens(access_token, refresh_token);
      await authStorage.setUserData(userData);
      setUser(userData);
      return { success: true };
    } catch (error: any) {
      const message = error.response?.data?.message || 'Registration failed.';
      return { success: false, message };
    }
  };

  const logout = async () => {
    try {
      const refreshToken = await authStorage.getRefreshToken();
      if (refreshToken) {
        await authApi.post('/logout', { refresh_token: refreshToken }).catch(() => {});
      }
    } finally {
      await authStorage.clear();
      setUser(null);
    }
  };

  const refreshProfile = async () => {
    try {
      const res = await authApi.get('/me');
      if (res.data?.user) {
        setUser(res.data.user);
        await authStorage.setUserData(res.data.user);
      }
    } catch (e) {
      console.warn('Error refreshing profile:', e);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: Boolean(user),
        login,
        register,
        sendOtp,
        verifyOtp,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
