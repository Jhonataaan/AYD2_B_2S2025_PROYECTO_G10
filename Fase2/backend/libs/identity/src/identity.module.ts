import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IdentityContactReader } from './identity-contact.reader.js';
import { CustomerEntity } from './infrastructure/persistence/customer.entity.js';
import { UserEntity } from './infrastructure/persistence/user.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([UserEntity, CustomerEntity])],
  providers: [IdentityContactReader],
  // Solo exponemos el caso de consulta acotado; no publicamos repositorios de tablas privadas.
  exports: [IdentityContactReader],
})
export class IdentityModule {}
