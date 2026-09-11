import { Column, Entity, PrimaryColumn } from 'typeorm';
import type { RoleName } from '@sgo/contracts';

@Entity({ schema: 'identity', name: 'roles' })
export class RoleEntity {
  @PrimaryColumn({ type: 'varchar', length: 50 })
  id!: RoleName;

  @Column({ type: 'varchar', length: 100 })
  name!: string;

  @Column({ type: 'text' })
  description!: string;
}
