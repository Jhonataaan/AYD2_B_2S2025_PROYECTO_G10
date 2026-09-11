import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ROLES } from '@sgo/contracts';
import { DataSource, QueryFailedError, Repository } from 'typeorm';
import type { CreateClientAccountInput } from '../../application/inputs/create-client-account.input.js';
import type { IdentityRepositoryPort } from '../../application/ports/identity-repository.port.js';
import type { IdentityAccount } from '../../domain/identity-account.js';
import { IdentityAlreadyExistsError } from '../../domain/identity.errors.js';
import { CustomerEntity } from './customer.entity.js';
import { UserEntity } from './user.entity.js';
import { UserRoleEntity } from './user-role.entity.js';

@Injectable()
export class IdentityRepository implements IdentityRepositoryPort {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(UserEntity)
    private readonly users: Repository<UserEntity>,
    @InjectRepository(UserRoleEntity)
    private readonly userRoles: Repository<UserRoleEntity>,
    @InjectRepository(CustomerEntity)
    private readonly customers: Repository<CustomerEntity>,
  ) {}

  async createClient(input: CreateClientAccountInput): Promise<IdentityAccount> {
    try {
      const userId = await this.dataSource.transaction(async (manager) => {
        const userRepository = manager.getRepository(UserEntity);
        const user = await userRepository.save(
          userRepository.create({
            email: input.email.trim().toLowerCase(),
            identifier: null,
            passwordHash: input.passwordHash,
            fullName: input.fullName.trim(),
            channel: 'WEB',
            isActive: true,
          }),
        );

        await manager.getRepository(UserRoleEntity).save({
          userId: user.id,
          roleId: ROLES.CLIENT,
        });

        await manager.getRepository(CustomerEntity).save({
          userId: user.id,
          nit: input.nit?.trim() || 'CF',
          cui: input.cui?.trim() || null,
          phone: input.phone?.trim() || null,
          address: input.address?.trim() || null,
        });

        return user.id;
      });

      const account = await this.findAccountById(userId);
      if (!account) {
        throw new Error('The registered account could not be loaded.');
      }
      return account;
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === '23505'
      ) {
        throw new IdentityAlreadyExistsError();
      }
      throw error;
    }
  }

  async findAccountByIdentifier(
    identifier: string,
  ): Promise<IdentityAccount | null> {
    const value = identifier.trim();
    const user = await this.users.findOne({
      where: [{ email: value.toLowerCase() }, { identifier: value }],
    });

    return user ? this.hydrateAccount(user) : null;
  }

  async findAccountById(userId: string): Promise<IdentityAccount | null> {
    const user = await this.users.findOne({ where: { id: userId } });
    return user ? this.hydrateAccount(user) : null;
  }

  private async hydrateAccount(user: UserEntity): Promise<IdentityAccount> {
    const [roleRows, customer] = await Promise.all([
      this.userRoles.find({
        where: { userId: user.id },
        order: { roleId: 'ASC' },
      }),
      this.customers.findOne({ where: { userId: user.id } }),
    ]);

    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      roles: roleRows.map((row) => row.roleId as IdentityAccount['roles'][number]),
      channel: user.channel as IdentityAccount['channel'],
      customerId: customer?.id,
      passwordHash: user.passwordHash,
      isActive: user.isActive,
    };
  }
}
