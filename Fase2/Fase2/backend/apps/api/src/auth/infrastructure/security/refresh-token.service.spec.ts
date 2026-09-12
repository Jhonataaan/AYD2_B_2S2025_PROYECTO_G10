import { RefreshTokenService } from './refresh-token.service.js';

describe('RefreshTokenService', () => {
  const service = new RefreshTokenService();

  it('generates independent tokens with at least 256 bits of entropy', () => {
    const first = service.generate();
    const second = service.generate();

    expect(first).not.toBe(second);
    expect(Buffer.from(first, 'base64url')).toHaveLength(32);
  });

  it('stores only a deterministic SHA-256 digest', () => {
    const token = service.generate();
    const digest = service.hash(token);

    expect(digest).toMatch(/^[a-f0-9]{64}$/);
    expect(digest).not.toContain(token);
    expect(service.hash(token)).toBe(digest);
  });
});
