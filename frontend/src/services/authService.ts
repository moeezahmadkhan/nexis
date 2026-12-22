// src/services/authService.ts
import { api, STORAGE } from './api';
import type { User, SignupOnboardingDto } from '../types/user';

export interface LoginResponse {
  token?: string;
  user?: Partial<User> & { id: string };
}



export const authService = {
  // email/password login
  async login(email: string, password: string) {
    const res = await api<LoginResponse>('/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    return { token: res.token, user: res.user };
  },

  // email/password signup
  async signup(payload: {
    first_name: string;  // camelCase
    last_name: string;
    email: string;
    password: string;
  }) {
    const res = await api<LoginResponse>('/auth/signup', {
      method: 'POST',
      body: payload,
    });
    return { token: res.token, user: res.user };
  },

  async googleLogin(arg: { credential?: string; code?: string }) {
    const res = await api<LoginResponse>('/auth/google', {
      method: 'POST',
      body: arg,
    });
    return { token: res.token, user: res.user };
  },

  // Full, authoritative current user (requires Bearer token)
  async me(): Promise<User> {
    return api<User>('/user/me'); // <- lives under UserController
  },

  // token-override version
  meWithToken(token: string) {
    return api('/user/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
  },

  async updateUser(id: string, patch: Partial<User> | FormData) {
    const isForm = typeof FormData !== 'undefined' && patch instanceof FormData;

    return api<User>(`/user/${id}`, {
      method: 'PATCH',
      body: isForm ? patch : patch, // your api() should JSON-stringify objects but pass FormData through
      // IMPORTANT: do NOT set Content-Type for FormData (browser will add boundary)
      headers: isForm ? {} : undefined,
    });
  },

  async getUserById(id: string): Promise<User> {
    // your controller base path is "user", not "users"
    return api<User>(`/user/${id}`);
  },

  async saveOnboarding(patch: SignupOnboardingDto) {
    return api<User>('/user/me/onboarding', {
      method: 'PATCH',
      body: patch,
    });
  },
  async forgotPassword(email: string) {
    return api<{ message: string }>('/auth/forgot-password', {
      method: 'POST',
      body: { email },
    });
  },
  async resetPassword(token: string, password: string) {
    return api<{ message: string }>('/auth/reset-password', {
      method: 'POST',
      body: { token, newPassword: password },
    });
  },
  async changePassword(oldPassword: string, newPassword: string) {
    return api<{ message: string }>('/auth/change-password', {
      method: 'POST',
      body: { oldPassword, newPassword },
    });
  }
};
