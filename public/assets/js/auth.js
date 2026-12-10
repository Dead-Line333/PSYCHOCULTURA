import { api } from './api.js';

const emptyAuth = {
  loaded: false,
  authenticated: false,
  setupRequired: false,
  setupTokenRequired: false,
  user: null,
  permissions: [],
};

let authState = { ...emptyAuth };
const listeners = new Set();

function notify() {
  for (const listener of listeners) {
    try { listener(authState); } catch (error) { console.error(error); }
  }
}

function applyPayload(payload) {
  authState = {
    loaded: true,
    authenticated: Boolean(payload?.authenticated),
    setupRequired: Boolean(payload?.setupRequired),
    setupTokenRequired: Boolean(payload?.setupTokenRequired),
    user: payload?.user || null,
    permissions: Array.isArray(payload?.permissions) ? payload.permissions : [],
  };
  notify();
  return authState;
}

export function getAuth() {
  return authState;
}

export function isAuthenticated() {
  return Boolean(authState.authenticated);
}

export function isSetupRequired() {
  return Boolean(authState.setupRequired);
}

export function isSetupTokenRequired() {
  return Boolean(authState.setupRequired && authState.setupTokenRequired);
}

export function can(permission) {
  return Boolean(authState.authenticated && authState.permissions.includes(permission));
}

export function onAuthChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function refreshAuth() {
  try {
    const payload = await api.authSession();
    return applyPayload(payload);
  } catch (error) {
    authState = { ...authState, loaded: true };
    notify();
    throw error;
  }
}

export async function setupAdminAccount(payload) {
  return applyPayload(await api.setupAdmin(payload));
}

export async function loginAdminAccount(payload) {
  return applyPayload(await api.loginAdmin(payload));
}

export async function logoutAdminAccount() {
  try {
    await api.logoutAdmin();
  } finally {
    authState = {
      loaded: true,
      authenticated: false,
      setupRequired: false,
      user: null,
      permissions: [],
    };
    notify();
  }
}

export function markAuthExpired() {
  if (!authState.authenticated) return;
  authState = { ...authState, authenticated: false, user: null, permissions: [] };
  notify();
}
