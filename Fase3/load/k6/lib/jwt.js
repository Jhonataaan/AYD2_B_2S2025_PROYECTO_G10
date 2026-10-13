/**
 * Lectura de la vigencia de un access token (JWT) sin verificar la firma: el
 * harness solo necesita saber cuándo renovar la sesión. Módulo puro (sin APIs
 * de k6 ni de Node). Nunca registra el token.
 */

const BASE64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** Decodifica base64url a texto (los claims del JWT son ASCII/UTF-8 simples). */
export function base64UrlDecode(input) {
  const clean = String(input).replace(/=+$/, '');
  const bytes = [];
  let buffer = 0;
  let bits = 0;
  for (const char of clean) {
    const value = BASE64URL.indexOf(char === '+' ? '-' : char === '/' ? '_' : char);
    if (value < 0) throw new Error('base64url inválido');
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
    }
  }
  // UTF-8 → texto.
  let text = '';
  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i];
    if (b < 0x80) text += String.fromCharCode(b);
    else if (b < 0xe0) text += String.fromCharCode(((b & 0x1f) << 6) | (bytes[++i] & 0x3f));
    else text += String.fromCharCode(((b & 0x0f) << 12) | ((bytes[++i] & 0x3f) << 6) | (bytes[++i] & 0x3f));
  }
  return text;
}

/** Devuelve { iat, exp } (segundos) del payload del JWT. */
export function tokenTimes(token) {
  const parts = String(token ?? '').split('.');
  if (parts.length !== 3) throw new Error('El access token no tiene formato JWT.');
  const payload = JSON.parse(base64UrlDecode(parts[1]));
  if (!Number.isFinite(payload.exp)) throw new Error('El access token no trae exp.');
  return { iat: Number.isFinite(payload.iat) ? payload.iat : null, exp: payload.exp };
}

/** true si el token vence en menos de marginSeconds (o ya venció). */
export function needsRenewal(session, nowMs, marginSeconds) {
  if (!session || !Number.isFinite(session.exp)) return true;
  return nowMs / 1000 >= session.exp - marginSeconds;
}
