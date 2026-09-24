import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { CustomerEntity } from './infrastructure/persistence/customer.entity.js';
import { UserEntity } from './infrastructure/persistence/user.entity.js';

export interface IdentityNotificationContact {
  userId: string;
  email: string;
  phone: string | null;
}

@Injectable()
export class IdentityContactReader {
  constructor(
    @InjectRepository(UserEntity)
    private readonly users: Repository<UserEntity>,
    @InjectRepository(CustomerEntity)
    private readonly customers: Repository<CustomerEntity>,
  ) {}

  async findNotificationContact(
    userId: string,
  ): Promise<IdentityNotificationContact | null> {
    const [user, customer] = await Promise.all([
      this.users.findOne({
        where: { id: userId },
        select: { id: true, email: true },
      }),
      this.customers.findOne({
        where: { userId },
        select: { userId: true, phone: true },
      }),
    ]);

    if (!user) return null;

    return {
      userId: user.id,
      email: user.email,
      phone: customer?.phone ?? null,
    };
  }
}
