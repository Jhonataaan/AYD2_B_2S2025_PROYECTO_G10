import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Repository } from 'typeorm';
import { CustomerEntity } from './infrastructure/persistence/customer.entity.js';
import { UserEntity } from './infrastructure/persistence/user.entity.js';
import { IdentityContactReader } from './identity-contact.reader.js';

describe('IdentityContactReader', () => {
  let reader: IdentityContactReader;
  let users: { findOne: ReturnType<typeof vi.fn> };
  let customers: { findOne: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    users = { findOne: vi.fn() };
    customers = { findOne: vi.fn() };
    reader = new IdentityContactReader(
      users as unknown as Repository<UserEntity>,
      customers as unknown as Repository<CustomerEntity>,
    );
  });

  it('returns only the email and optional phone for an existing user', async () => {
    users.findOne.mockResolvedValue({
      id: 'user-1',
      email: 'client@example.com',
    });
    customers.findOne.mockResolvedValue({
      userId: 'user-1',
      phone: '+50255551234',
    });

    await expect(reader.findNotificationContact('user-1')).resolves.toEqual({
      userId: 'user-1',
      email: 'client@example.com',
      phone: '+50255551234',
    });
    expect(users.findOne).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      select: { id: true, email: true },
    });
    expect(customers.findOne).toHaveBeenCalledWith({
      where: { userId: 'user-1' },
      select: { userId: true, phone: true },
    });
  });

  it('does not resolve a contact when the identity account does not exist', async () => {
    users.findOne.mockResolvedValue(null);
    customers.findOne.mockResolvedValue(null);

    await expect(reader.findNotificationContact('missing-user')).resolves.toBe(
      null,
    );
  });

  it('returns an email contact when the user has no customer phone', async () => {
    users.findOne.mockResolvedValue({
      id: 'user-1',
      email: 'client@example.com',
    });
    customers.findOne.mockResolvedValue(null);

    await expect(reader.findNotificationContact('user-1')).resolves.toEqual({
      userId: 'user-1',
      email: 'client@example.com',
      phone: null,
    });
  });
});
