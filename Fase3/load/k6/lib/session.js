/**
 * Sesiones de los VU.
 *
 * - setup() inicia sesión con todos los clientes, fuera de la medición (el login
 *   paga argon2id). El access token de cada uno llega al VU en los datos de setup.
 * - Las cookies de refresh de setup() no pasan a los VU. Si un token está por
 *   vencer (o la API responde 401), el VU vuelve a iniciar sesión: esa llamada
 *   lleva flow=session y no cuenta en las métricas de compra.
 * - La contraseña llega solo por __ENV.LOAD_CLIENT_PASSWORD y nunca se registra.
 */
import { Counter } from 'k6/metrics';
import { request } from './http.js';
import { needsRenewal, tokenTimes } from './jwt.js';

// Margen antes del vencimiento del access token (JWT_ACCESS_TTL_SECONDS = 900 por defecto).
export const RENEW_MARGIN_SECONDS = Number(__ENV.LOAD_TOKEN_RENEW_MARGIN_S || 120);
const renewals = new Counter('session_renewals');

/** Inicia sesión; devuelve { email, token, exp, iat, obtainedAt } o null si falla. */
export function login(email, password) {
  const res = request({
    method: 'POST',
    path: '/auth/login',
    step: 'session_login',
    flow: 'session',
    body: { identifier: email, password },
  });
  if (res.status !== 200 || !res.body?.accessToken) return null;
  const { exp, iat } = tokenTimes(res.body.accessToken);
  return { email, token: res.body.accessToken, exp, iat, obtainedAt: Date.now() };
}

/**
 * Devuelve una sesión vigente para el VU: renueva con re-login si el token
 * vence en menos de RENEW_MARGIN_SECONDS o si se marcó como inválida.
 */
export function ensureSession(session, password) {
  if (session && !session.invalid && !needsRenewal(session, Date.now(), RENEW_MARGIN_SECONDS)) return session;
  const fresh = login(session.email, password);
  if (fresh) renewals.add(1);
  return fresh ?? { ...session, invalid: true };
}
