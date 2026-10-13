/**
 * Elección determinista de la ruta de cada iteración (crédito o tradicional).
 *
 * Sin Math.random: la ruta es una función de (semilla, VU, iteración), así que
 * la misma corrida se puede reconstruir y la proporción converge a creditRatio.
 * La semilla es el run-id; con LOAD_MIX_SEED dos corridas del mismo perfil
 * siguen exactamente la misma secuencia de rutas. Módulo puro: se prueba con node:test.
 */

export const ROUTE = Object.freeze({ CREDIT: 'credit', TRADITIONAL: 'traditional' });

/** FNV-1a de 32 bits sobre el texto (sin dependencias, igual en Node y k6). */
export function fnv1a32(text) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/**
 * Finalizador de MurmurHash3 (fmix32): reparte los bits. FNV-1a solo, sobre
 * textos cortos y parecidos ("seed:1:0", "seed:1:1"...), deja sesgados los
 * bits altos y la proporción se desvía (lo detecta mix.test.mjs).
 */
export function fmix32(value) {
  let hash = value >>> 0;
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b) >>> 0;
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35) >>> 0;
  hash ^= hash >>> 16;
  return hash >>> 0;
}

/** Número en [0, 1) derivado de la semilla, el VU y la iteración. */
export function mixValue(seed, vu, iteration) {
  return fmix32(fnv1a32(`${seed}:${vu}:${iteration}`)) / 0x100000000;
}

/** Ruta de la iteración: crédito si mixValue < creditRatio (0 y 1 son exactos). */
export function chooseRoute(seed, vu, iteration, creditRatio) {
  if (creditRatio <= 0) return ROUTE.TRADITIONAL;
  if (creditRatio >= 1) return ROUTE.CREDIT;
  return mixValue(seed, vu, iteration) < creditRatio ? ROUTE.CREDIT : ROUTE.TRADITIONAL;
}
