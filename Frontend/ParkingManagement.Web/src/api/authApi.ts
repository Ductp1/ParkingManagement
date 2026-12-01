import { apiClient } from './client';
import type { AuthUser, UserRole } from '@/types/auth';

interface Tokens { accessToken: string; refreshToken: string }
export interface RegisterRequest {
  fullName: string;
  contact: string;
  password: string;
  role: 'Driver' | 'LotOwner';
  businessName?: string;
}
export async function registerAccount(request: RegisterRequest) {
  await apiClient.post('/api/v1/auth/register', request);
}
export async function verifyRegistration(contact: string, code: string) {
  await apiClient.post('/api/v1/auth/otp/verify', { contact, code });
}
export async function resendRegistrationOtp(contact: string) {
  await apiClient.post('/api/v1/auth/otp/resend', { contact, purpose: 'Register' });
}
interface UserDto {
  status?: string;
  kycStatus?: string;
  id: number;
  fullName: string;
  email?: string;
  phoneNumber?: string;
  roles: string[];
  avatarUrl?: string | null;
  ownerProfile?: { id: number; businessName?: string } | null;
}

function save(tokens: Tokens) {
  sessionStorage.setItem('parkmaster_token', tokens.accessToken);
  sessionStorage.setItem('parkmaster_refresh', tokens.refreshToken);
}
export function clearSession() {
  sessionStorage.removeItem('parkmaster_token');
  sessionStorage.removeItem('parkmaster_refresh');
}
export async function currentUser(): Promise<AuthUser> {
  const { data } = await apiClient.get<UserDto>('/api/v1/users/me');
  const roles = data.roles.map(r => r === 'LotOwner' ? 'Owner' : r)
    .filter((r): r is UserRole => ['Driver', 'Owner', 'Staff', 'Admin'].includes(r));
  if (!roles.length) throw new Error('Tài khoản chưa có vai trò được hỗ trợ.');
  return {
    id: data.id,
    fullName: data.fullName,
    email: data.email,
    phone: data.phoneNumber,
    roles,
    role: roles[0],
    avatarUrl: data.avatarUrl,
    status: data.status,
    kycStatus: data.kycStatus,
    // Tenant của chủ bãi = OwnerProfile.Id (khác User.Id) – Owner portal phải dùng giá trị này cho mọi API theo bãi.
    ownerProfileId: data.ownerProfile?.id ?? undefined,
  };
}
export async function forgotPassword(contact: string) {
  await apiClient.post('/api/v1/auth/password/forgot', { contact });
}
export async function resetPassword(contact: string, code: string, newPassword: string) {
  await apiClient.post('/api/v1/auth/password/reset', { contact, code, newPassword });
}
export async function updateProfile(fullName: string) {
  await apiClient.put('/api/v1/users/me', { fullName });
}
export async function uploadAvatar(file: File) {
  const form = new FormData();
  form.append('file', file);
  const { data } = await apiClient.post<{ avatarUrl: string }>('/api/v1/users/me/avatar', form,
    { headers: { 'Content-Type': undefined } });
  return data.avatarUrl;
}
export async function deleteAvatar() {
  await apiClient.delete('/api/v1/users/me/avatar');
}
export function avatarSource(url?: string | null) {
  if (!url) return undefined;
  // Same API URL must work through Vite's proxy and when Gateway is on a separate origin.
  return url.startsWith('/api/') ? `${(apiClient.defaults.baseURL || '').replace(/\/$/, '')}${url}` : url;
}
export async function login(emailOrPhone: string, password: string, captchaToken: string) {
  const { data } = await apiClient.post<Tokens>('/api/v1/auth/login', { emailOrPhone, password, captchaToken });
  save(data);
  try { return await currentUser(); }
  catch (error) {
    try { await apiClient.post('/api/v1/auth/logout', { refreshToken: data.refreshToken }); }
    catch { /* Preserve the original login/profile error. */ }
    clearSession();
    throw error;
  }
}
let restoring: Promise<AuthUser> | undefined;
export function restoreSession() {
  if (!restoring) restoring = restoreSessionCore().finally(() => { restoring = undefined; });
  return restoring;
}
async function restoreSessionCore() {
  try { return await currentUser(); }
  catch (error) {
    if (!(error instanceof Error && 'status' in error && error.status === 401)) throw error;
    const refreshToken = sessionStorage.getItem('parkmaster_refresh');
    if (!refreshToken) throw error;
    const { data } = await apiClient.post<Tokens>('/api/v1/auth/refresh', { refreshToken });
    save(data);
    return currentUser();
  }
}
export async function logoutSession() {
  const refreshToken = sessionStorage.getItem('parkmaster_refresh');
  if (refreshToken) await apiClient.post('/api/v1/auth/logout', { refreshToken });
  clearSession();
}
