// Pruebas de lib/jwt.js: lectura de exp/iat y decisión de renovación.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { base64UrlDecode, needsRenewal, tokenTimes } from '../lib/jwt.js';

const b64url = (text) => Buffer.from(text, 'utf8').toString('base64url');
const fakeJwt = (payload) => `${b64url('{"alg":"HS256","typ":"JWT"}')}.${b64url(JSON.stringify(payload))}.firma`;

test('base64UrlDecode coincide con Buffer para ASCII y UTF-8', () => {
  for (const text of ['{"exp":1700000900}', 'crédito ñandú', 'a', 'ab', 'abc']) {
    assert.equal(base64UrlDecode(b64url(text)), text);
  }
  assert.throws(() => base64UrlDecode('*no*'), /base64url/);
});

test('tokenTimes lee iat y exp sin verificar la firma', () => {
  assert.deepEqual(tokenTimes(fakeJwt({ sub: 'u', iat: 1700000000, exp: 1700000900 })), { iat: 1700000000, exp: 1700000900 });
  assert.throws(() => tokenTimes('no.es'), /formato JWT/);
  assert.throws(() => tokenTimes(fakeJwt({ sub: 'u' })), /exp/);
});

test('needsRenewal respeta el margen antes del vencimiento', () => {
  const session = { exp: 1000 };
  assert.equal(needsRenewal(session, 879_000, 120), false); // 121 s antes
  assert.equal(needsRenewal(session, 880_000, 120), true); // justo en el margen
  assert.equal(needsRenewal(session, 1_001_000, 120), true); // vencido
  assert.equal(needsRenewal(null, 0, 120), true);
});
