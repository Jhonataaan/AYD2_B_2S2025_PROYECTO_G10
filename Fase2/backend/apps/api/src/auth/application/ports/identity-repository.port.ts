import type { CreateClientAccountInput } from '../inputs/create-client-account.input.js';
import type { IdentityAccount } from '../../domain/identity-account.js';

export const IDENTITY_REPOSITORY = Symbol('IDENTITY_REPOSITORY');

export interface IdentityRepositoryPort {
  createClient(input: CreateClientAccountInput): Promise<IdentityAccount>;
  findAccountByIdentifier(identifier: string): Promise<IdentityAccount | null>;
  findAccountById(userId: string): Promise<IdentityAccount | null>;
}
