import { Column, Entity, PrimaryColumn } from 'typeorm';
import type { RoleName } from '@sgo/contracts';

@Entity({ schema: 'identity', name: 'user_roles' })
export class UserRoleEntity {
  @PrimaryColumn({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @PrimaryColumn({ name: 'role_id', type: 'varchar', length: 50 })
  roleId!: RoleName;

  @Column({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
