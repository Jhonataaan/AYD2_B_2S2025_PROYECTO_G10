import { PasswordHasher } from './password-hasher.js';

describe('PasswordHasher', () => {
  const hasher = new PasswordHasher();

  it('hashes with Argon2id using a unique salt', async () => {
    const first = await hasher.hash('correct horse battery staple');
    const second = await hasher.hash('correct horse battery staple');

    expect(first).toMatch(/^\$argon2id\$/);
    expect(second).toMatch(/^\$argon2id\$/);
    expect(first).not.toBe(second);
  });

  it('accepts the correct password and rejects a different one', async () => {
    const passwordHash = await hasher.hash('correct horse battery staple');

    await expect(
      hasher.verify(passwordHash, 'correct horse battery staple'),
    ).resolves.toBe(true);
    await expect(
      hasher.verify(passwordHash, 'incorrect password'),
    ).resolves.toBe(false);
  });
});
