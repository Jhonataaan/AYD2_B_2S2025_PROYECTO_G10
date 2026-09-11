import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ChannelName, RoleName } from '@sgo/contracts';
import { PasswordHasher } from '@sgo/security';
import { DataSource } from 'typeorm';

interface SeedAccount {
  email: string;
  identifier: string;
  fullName: string;
  channel: ChannelName;
  role: RoleName;
  customer?: {
    nit: string;
    cui: string;
    phone: string;
    address: string;
  };
}

const ACCOUNTS: SeedAccount[] = [
  {
    email: 'cliente@megastore.com',
    identifier: '202010001',
    fullName: 'Cliente de demostración',
    channel: 'WEB',
    role: 'CLIENT',
    customer: {
      nit: '1234567-8',
      cui: '2987654320101',
      phone: '+502 5555-1234',
      address: 'Ciudad de Guatemala',
    },
  },
  {
    email: 'atencion@megastore.com',
    identifier: '202010002',
    fullName: 'Agente de atención telefónica',
    channel: 'CALL_CENTER',
    role: 'CALL_CENTER',
  },
  {
    email: 'inventario@megastore.com',
    identifier: '202010003',
    fullName: 'Operador de inventario',
    channel: 'INTERNAL',
    role: 'INVENTORY',
  },
  {
    email: 'logistica@megastore.com',
    identifier: '202010004',
    fullName: 'Operador logístico',
    channel: 'INTERNAL',
    role: 'LOGISTICS',
  },
  {
    email: 'finanzas@megastore.com',
    identifier: '202010005',
    fullName: 'Auditor financiero',
    channel: 'INTERNAL',
    role: 'FINANCE',
  },
  {
    email: 'admin@megastore.com',
    identifier: '202010006',
    fullName: 'Administrador técnico',
    channel: 'INTERNAL',
    role: 'ADMIN',
  },
];

@Injectable()
export class IdentitySeedService {
  private readonly logger = new Logger(IdentitySeedService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly passwordHasher: PasswordHasher,
    private readonly configService: ConfigService,
  ) {}

  async run(): Promise<void> {
    const password =
      this.configService.getOrThrow<string>('AUTH_SEED_PASSWORD');
    if (password.length < 6 || password.length > 128) {
      throw new Error(
        'AUTH_SEED_PASSWORD must contain between 6 and 128 characters.',
      );
    }

    for (const account of ACCOUNTS) {
      await this.ensureAccount(account, password);
    }
  }

  private async ensureAccount(
    account: SeedAccount,
    password: string,
  ): Promise<void> {
    const existing = await this.dataSource.query(
      `SELECT "id" FROM "identity"."users" WHERE "email" = $1 LIMIT 1;`,
      [account.email],
    );

    if (existing.length > 0) {
      const passwordHash = await this.passwordHasher.hash(password);
      await this.dataSource.query(
        `UPDATE "identity"."users"
         SET "password_hash" = $1, "updated_at" = NOW()
         WHERE "id" = $2;`,
        [passwordHash, existing[0].id],
      );
      await this.ensureRoleAndCustomer(existing[0].id as string, account);
      this.logger.log(
        `Verified seed account: ${account.email} (${account.role})`,
      );
      return;
    }

    const passwordHash = await this.passwordHasher.hash(password);
    await this.dataSource.transaction(async (manager) => {
      const result = await manager.query(
        `INSERT INTO "identity"."users"
          ("email", "identifier", "password_hash", "full_name", "channel")
         VALUES ($1, $2, $3, $4, $5)
         RETURNING "id";`,
        [
          account.email,
          account.identifier,
          passwordHash,
          account.fullName,
          account.channel,
        ],
      );
      const userId = result[0].id as string;

      await manager.query(
        `INSERT INTO "identity"."user_roles" ("user_id", "role_id")
         VALUES ($1, $2);`,
        [userId, account.role],
      );

      if (account.customer) {
        await manager.query(
          `INSERT INTO "identity"."customers"
            ("user_id", "nit", "cui", "phone", "address")
           VALUES ($1, $2, $3, $4, $5);`,
          [
            userId,
            account.customer.nit,
            account.customer.cui,
            account.customer.phone,
            account.customer.address,
          ],
        );
      }
    });

    this.logger.log(`Created seed account: ${account.email} (${account.role})`);
  }

  private async ensureRoleAndCustomer(
    userId: string,
    account: SeedAccount,
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await manager.query(
        `INSERT INTO "identity"."user_roles" ("user_id", "role_id")
         VALUES ($1, $2)
         ON CONFLICT ("user_id", "role_id") DO NOTHING;`,
        [userId, account.role],
      );

      if (account.customer) {
        await manager.query(
          `INSERT INTO "identity"."customers"
            ("user_id", "nit", "cui", "phone", "address")
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT ("user_id") DO NOTHING;`,
          [
            userId,
            account.customer.nit,
            account.customer.cui,
            account.customer.phone,
            account.customer.address,
          ],
        );
      }
    });
  }
}
