import { isFirebaseConfigured } from './firebase.js';

export function getApiBase() {
  const envUrl = import.meta.env.VITE_API_URL;
  return (envUrl && envUrl.trim()) ? envUrl.trim().replace(/\/+$/, '') : './api';
}

export function isStaticOnlyHost() {
  if (isFirebaseConfigured()) return false;
  const envUrl = import.meta.env.VITE_API_URL;
  if (envUrl && /^https?:\/\//i.test(envUrl.trim())) return false;
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return (
    host.endsWith('.vercel.app') ||
    host.endsWith('.github.io') ||
    host.endsWith('.netlify.app') ||
    host.endsWith('.pages.dev')
  );
}

export function getBackendMode() {
  if (isFirebaseConfigured()) return 'firebase';
  if (isStaticOnlyHost()) return 'static';
  return 'php';
}

export function resolveAssetUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  if (raw.startsWith('./api/uploads/')) {
    const apiBase = getApiBase();
    if (/^https?:\/\//i.test(apiBase)) {
      return `${apiBase}/${raw.replace(/^\.\/api\//, '')}`;
    }
  }
  return raw;
}

export function normalizeProductAssets(product) {
  if (!product) return product;
  const resolved = resolveAssetUrl(product.image || product.image_url || '');
  return {
    ...product,
    image: resolved,
    image_url: resolved,
  };
}

export async function apiRequest(action, options = {}) {
  const url = `${getApiBase()}/index.php?action=${action}`;
  const isFormData = options.body instanceof FormData;
  const headers = isFormData
    ? { ...(options.headers || {}) }
    : { 'Content-Type': 'application/json', ...(options.headers || {}) };

  const response = await fetch(url, {
    credentials: 'include',
    ...options,
    headers,
  });

  const text = await response.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(
      'Backend API is not responding with JSON. Make sure Apache and MySQL are started in XAMPP.'
    );
  }

  if (!response.ok) {
    const err = new Error(data.detail || `Request failed (${response.status})`);
    err.status = response.status;
    throw err;
  }

  return data;
}

export async function uploadProductImage(file) {
  const formData = new FormData();
  formData.append('file', file);
  return apiRequest('upload', {
    method: 'POST',
    body: formData,
  });
}

export function mergeStoreSettings(baseStore, remoteSettings) {
  if (!remoteSettings) return baseStore;
  const payments = baseStore.payments.map((p) => {
    if (p.id === 'airtel' && remoteSettings.airtel_number) {
      return { ...p, number: remoteSettings.airtel_number };
    }
    if (p.id === 'tnm' && remoteSettings.tnm_number) {
      return { ...p, number: remoteSettings.tnm_number };
    }
    return p;
  });

  return {
    ...baseStore,
    name: remoteSettings.store_name || baseStore.name,
    tagline: remoteSettings.tagline || baseStore.tagline,
    location: remoteSettings.location || baseStore.location,
    currency: remoteSettings.currency || baseStore.currency,
    announcement: remoteSettings.announcement || baseStore.announcement,
    whatsappNumber: remoteSettings.whatsapp_number || baseStore.whatsappNumber,
    displayPhone: remoteSettings.display_phone || baseStore.displayPhone,
    payments,
  };
}
