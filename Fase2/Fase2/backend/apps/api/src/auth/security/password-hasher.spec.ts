import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from './password-hasher.js';

describe('PasswordHasher', () => {
  it('should hash and verify a valid password correctly', () => {
    const password = 'MegaStore2026!';
    const hash = hashPassword(password);

    expect(hash).toContain(':');
    expect(verifyPassword(password, hash)).toBe(true);
    expect(verifyPassword('WrongPassword', hash)).toBe(false);
  });

  it('should generate different salts for the same password', () => {
    const password = 'MegaStore2026!';
    const hash1 = hashPassword(password);
    const hash2 = hashPassword(password);

    expect(hash1).not.toEqual(hash2);
    expect(verifyPassword(password, hash1)).toBe(true);
    expect(verifyPassword(password, hash2)).toBe(true);
  });

  it('should return false for malformed hashes', () => {
    expect(verifyPassword('test', 'invalid-hash')).toBe(false);
    expect(verifyPassword('test', '')).toBe(false);
  });
});
