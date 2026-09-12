import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import type {
  CustomerDetailDto,
  CustomerSearchQueryDto,
  PaginatedCustomersResultDto,
  SupportAuditLogDto,
  SupportSessionDto,
} from '@sgo/contracts';
import type { SupportUseCases } from './application/ports/support-use-cases.port.js';

interface CustomerRow {
  customer_id: string;
  user_id: string;
  email: string;
  full_name: string;
  identifier: string | null;
  nit: string | null;
  cui: string | null;
  phone: string | null;
  address: string | null;
  created_at: string;
  active_cart_id: string | null;
  active_cart_version: number | null;
  active_cart_channel: string | null;
  active_cart_updated_at: string | null;
  active_items_count: string | null;
  active_cart_total: string | null;
}

interface SessionRow {
  id: string;
  agent_id: string;
  agent_name: string;
  agent_email: string;
  customer_id: string;
  customer_name: string;
  customer_email: string;
  customer_nit: string | null;
  customer_phone: string | null;
  channel: 'CALL_CENTER';
  status: 'ACTIVE' | 'CLOSED';
  correlation_id: string;
  notes: string | null;
  started_at: string;
  ended_at: string | null;
}

interface AuditRow {
  id: string;
  session_id: string | null;
  actor_user_id: string;
  actor_name: string;
  actor_role: string;
  subject_customer_id: string;
  subject_customer_name: string;
  channel: string;
  action: string;
  correlation_id: string | null;
  metadata: Record<string, any>;
  created_at: string;
}

@Injectable()
export class SupportService implements SupportUseCases {
  constructor(private readonly dataSource: DataSource) {}

  async searchCustomers(
    dto: CustomerSearchQueryDto,
  ): Promise<PaginatedCustomersResultDto> {
    const page = Math.max(1, dto.page || 1);
    const limit = Math.min(50, Math.max(1, dto.limit || 10));
    const offset = (page - 1) * limit;

    const searchTerm = dto.query ? `%${dto.query.trim().toLowerCase()}%` : null;

    let whereClause = '';
    const params: any[] = [];

    if (searchTerm) {
      params.push(searchTerm);
      whereClause = `
        WHERE (
          LOWER(u."full_name") LIKE $1 OR
          LOWER(u."email") LIKE $1 OR
          LOWER(COALESCE(u."identifier", '')) LIKE $1 OR
          LOWER(COALESCE(c."nit", '')) LIKE $1 OR
          LOWER(COALESCE(c."cui", '')) LIKE $1 OR
          LOWER(COALESCE(c."phone", '')) LIKE $1
        )
      `;
    }

    // Count Total
    const countQuery = `
      SELECT COUNT(c."id") AS total
      FROM "identity"."customers" c
      INNER JOIN "identity"."users" u ON u."id" = c."user_id"
      ${whereClause};
    `;
    const countRes = await this.dataSource.query(countQuery, params);
    const total = parseInt(countRes[0]?.total || '0', 10);

    // Fetch Page with Active Cart Summary
    const dataParams = [...params, limit, offset];
    const limitIndex = params.length + 1;
    const offsetIndex = params.length + 2;

    const searchQuery = `
      SELECT 
        c."id" AS customer_id,
        c."user_id",
        u."email",
        u."full_name",
        u."identifier",
        c."nit",
        c."cui",
        c."phone",
        c."address",
        c."created_at",
        crt."id" AS active_cart_id,
        crt."version" AS active_cart_version,
        crt."last_channel" AS active_cart_channel,
        crt."updated_at" AS active_cart_updated_at,
        COALESCE(cart_stats.total_quantity, 0) AS active_items_count,
        COALESCE(cart_stats.total_amount, 0) AS active_cart_total
      FROM "identity"."customers" c
      INNER JOIN "identity"."users" u ON u."id" = c."user_id"
      LEFT JOIN "cart"."carts" crt ON crt."customer_id" = c."id" AND crt."status" = 'ACTIVE'
      LEFT JOIN LATERAL (
        SELECT 
          SUM(ci."quantity") AS total_quantity,
          SUM(ci."quantity" * COALESCE(pp."amount", ci."unit_price_reference")) AS total_amount
        FROM "cart"."cart_items" ci
        LEFT JOIN "catalog"."skus" s ON s."id" = ci."sku_id"
        LEFT JOIN "catalog"."product_prices" pp ON pp."sku_id" = s."id" AND pp."is_current" = true
        WHERE ci."cart_id" = crt."id"
      ) cart_stats ON true
      ${whereClause}
      ORDER BY u."full_name" ASC
      LIMIT $${limitIndex} OFFSET $${offsetIndex};
    `;

    const rows: CustomerRow[] = await this.dataSource.query(
      searchQuery,
      dataParams,
    );

    const items = rows.map((r) => {
      const amount = parseFloat(r.active_cart_total || '0');
      const itemsCount = parseInt(r.active_items_count || '0', 10);

      return {
        id: r.customer_id,
        userId: r.user_id,
        email: r.email,
        fullName: r.full_name,
        identifier: r.identifier ?? undefined,
        nit: r.nit ?? undefined,
        cui: r.cui ?? undefined,
        phone: r.phone ?? undefined,
        address: r.address ?? undefined,
        createdAt: r.created_at,
        hasActiveCart: !!r.active_cart_id && itemsCount > 0,
        activeCartItemsCount: itemsCount,
        activeCartTotal: {
          amount,
          currency: 'GTQ',
          formatted: this.formatCurrency(amount),
        },
      };
    });

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  async getCustomerDetail(customerId: string): Promise<CustomerDetailDto> {
    const query = `
      SELECT 
        c."id" AS customer_id,
        c."user_id",
        u."email",
        u."full_name",
        u."identifier",
        c."nit",
        c."cui",
        c."phone",
        c."address",
        c."created_at",
        crt."id" AS active_cart_id,
        crt."version" AS active_cart_version,
        crt."last_channel" AS active_cart_channel,
        crt."updated_at" AS active_cart_updated_at,
        COALESCE(cart_stats.total_quantity, 0) AS active_items_count,
        COALESCE(cart_stats.total_amount, 0) AS active_cart_total
      FROM "identity"."customers" c
      INNER JOIN "identity"."users" u ON u."id" = c."user_id"
      LEFT JOIN "cart"."carts" crt ON crt."customer_id" = c."id" AND crt."status" = 'ACTIVE'
      LEFT JOIN LATERAL (
        SELECT 
          SUM(ci."quantity") AS total_quantity,
          SUM(ci."quantity" * COALESCE(pp."amount", ci."unit_price_reference")) AS total_amount
        FROM "cart"."cart_items" ci
        LEFT JOIN "catalog"."skus" s ON s."id" = ci."sku_id"
        LEFT JOIN "catalog"."product_prices" pp ON pp."sku_id" = s."id" AND pp."is_current" = true
        WHERE ci."cart_id" = crt."id"
      ) cart_stats ON true
      WHERE c."id" = $1
      LIMIT 1;
    `;

    const rows: CustomerRow[] = await this.dataSource.query(query, [
      customerId,
    ]);
    if (!rows || rows.length === 0) {
      throw new NotFoundException('Cliente no encontrado.');
    }

    const r = rows[0];
    const totalAmount = parseFloat(r.active_cart_total || '0');
    const totalItems = parseInt(r.active_items_count || '0', 10);

    // Recent Sessions
    const sessionsQuery = `
      SELECT 
        ss."id",
        ss."agent_id",
        au."full_name" AS agent_name,
        au."email" AS agent_email,
        ss."customer_id",
        cu."full_name" AS customer_name,
        cu."email" AS customer_email,
        c."nit" AS customer_nit,
        c."phone" AS customer_phone,
        ss."channel",
        ss."status",
        ss."correlation_id",
        ss."notes",
        ss."started_at",
        ss."ended_at"
      FROM "support"."support_sessions" ss
      INNER JOIN "identity"."users" au ON au."id" = ss."agent_id"
      INNER JOIN "identity"."customers" c ON c."id" = ss."customer_id"
      INNER JOIN "identity"."users" cu ON cu."id" = c."user_id"
      WHERE ss."customer_id" = $1
      ORDER BY ss."started_at" DESC
      LIMIT 5;
    `;
    const sessionRows: SessionRow[] = await this.dataSource.query(
      sessionsQuery,
      [customerId],
    );

    // Recent Audit Logs
    const auditQuery = `
      SELECT 
        al."id",
        al."session_id",
        al."actor_user_id",
        au."full_name" AS actor_name,
        COALESCE(ur."role_id", 'CALL_CENTER') AS actor_role,
        al."subject_customer_id",
        cu."full_name" AS subject_customer_name,
        al."channel",
        al."action",
        al."correlation_id",
        al."metadata",
        al."created_at"
      FROM "support"."audit_logs" al
      INNER JOIN "identity"."users" au ON au."id" = al."actor_user_id"
      LEFT JOIN "identity"."user_roles" ur ON ur."user_id" = au."id"
      INNER JOIN "identity"."customers" c ON c."id" = al."subject_customer_id"
      INNER JOIN "identity"."users" cu ON cu."id" = c."user_id"
      WHERE al."subject_customer_id" = $1
      ORDER BY al."created_at" DESC
      LIMIT 10;
    `;
    const auditRows: AuditRow[] = await this.dataSource.query(auditQuery, [
      customerId,
    ]);

    return {
      customer: {
        id: r.customer_id,
        userId: r.user_id,
        email: r.email,
        fullName: r.full_name,
        identifier: r.identifier ?? undefined,
        nit: r.nit ?? undefined,
        cui: r.cui ?? undefined,
        phone: r.phone ?? undefined,
        address: r.address ?? undefined,
        createdAt: r.created_at,
      },
      activeCart: r.active_cart_id
        ? {
            id: r.active_cart_id,
            version: r.active_cart_version || 1,
            totalItems,
            totalAmount,
            formattedTotal: this.formatCurrency(totalAmount),
            lastChannel: r.active_cart_channel || 'WEB',
            updatedAt: r.active_cart_updated_at || new Date().toISOString(),
          }
        : undefined,
      recentSessions: sessionRows.map((s) => this.mapSessionDto(s)),
      recentAuditLogs: auditRows.map((a) => this.mapAuditDto(a)),
    };
  }

  async startSupportSession(
    agentUserId: string,
    customerId: string,
    correlationId: string,
    notes?: string,
  ): Promise<SupportSessionDto> {
    // Verify customer exists
    const customerCheck = await this.dataSource.query(
      `SELECT c."id", u."full_name" FROM "identity"."customers" c
       INNER JOIN "identity"."users" u ON u."id" = c."user_id"
       WHERE c."id" = $1 LIMIT 1;`,
      [customerId],
    );
    if (!customerCheck || customerCheck.length === 0) {
      throw new NotFoundException('Cliente no encontrado.');
    }

    // Auto-close any previous active session for this agent
    await this.dataSource.query(
      `UPDATE "support"."support_sessions" 
       SET "status" = 'CLOSED', "ended_at" = NOW(), "updated_at" = NOW()
       WHERE "agent_id" = $1 AND "status" = 'ACTIVE';`,
      [agentUserId],
    );

    // Insert new session
    const insertRes = await this.dataSource.query(
      `INSERT INTO "support"."support_sessions" 
        ("agent_id", "customer_id", "channel", "status", "correlation_id", "notes", "started_at")
       VALUES ($1, $2, 'CALL_CENTER', 'ACTIVE', $3, $4, NOW())
       RETURNING "id";`,
      [agentUserId, customerId, correlationId, notes || null],
    );

    const sessionId = insertRes[0].id;

    // Log Audit
    await this.logAudit({
      sessionId,
      actorUserId: agentUserId,
      subjectCustomerId: customerId,
      channel: 'CALL_CENTER',
      action: 'START_SUPPORT_SESSION',
      correlationId,
      metadata: { notes: notes || 'Inicio de atención telefónica' },
    });

    return this.getSessionById(sessionId);
  }

  async getActiveSession(
    agentUserId: string,
  ): Promise<SupportSessionDto | null> {
    const query = `
      SELECT 
        ss."id",
        ss."agent_id",
        au."full_name" AS agent_name,
        au."email" AS agent_email,
        ss."customer_id",
        cu."full_name" AS customer_name,
        cu."email" AS customer_email,
        c."nit" AS customer_nit,
        c."phone" AS customer_phone,
        ss."channel",
        ss."status",
        ss."correlation_id",
        ss."notes",
        ss."started_at",
        ss."ended_at"
      FROM "support"."support_sessions" ss
      INNER JOIN "identity"."users" au ON au."id" = ss."agent_id"
      INNER JOIN "identity"."customers" c ON c."id" = ss."customer_id"
      INNER JOIN "identity"."users" cu ON cu."id" = c."user_id"
      WHERE ss."agent_id" = $1 AND ss."status" = 'ACTIVE'
      ORDER BY ss."started_at" DESC
      LIMIT 1;
    `;

    const rows: SessionRow[] = await this.dataSource.query(query, [
      agentUserId,
    ]);
    return rows && rows.length > 0 ? this.mapSessionDto(rows[0]) : null;
  }

  async requireActiveSession(agentUserId: string): Promise<SupportSessionDto> {
    const session = await this.getActiveSession(agentUserId);
    if (!session) {
      throw new ConflictException(
        'No existe una atención activa para este agente.',
      );
    }
    return session;
  }

  async auditCartAction(
    session: SupportSessionDto,
    agentUserId: string,
    action: string,
    metadata: Record<string, unknown>,
  ): Promise<void> {
    await this.logAudit({
      sessionId: session.id,
      actorUserId: agentUserId,
      subjectCustomerId: session.customerId,
      channel: 'CALL_CENTER',
      action,
      correlationId: session.correlationId,
      metadata,
    });
  }

  async closeSupportSession(
    agentUserId: string,
    sessionId: string,
    notes?: string,
  ): Promise<SupportSessionDto> {
    const session = await this.getSessionById(sessionId);
    if (session.agentId !== agentUserId) {
      // Check if user is admin, otherwise restrict
      const userRole = await this.dataSource.query(
        `SELECT "role_id" FROM "identity"."user_roles" WHERE "user_id" = $1 AND "role_id" = 'ADMIN' LIMIT 1;`,
        [agentUserId],
      );
      if (!userRole || userRole.length === 0) {
        throw new BadRequestException(
          'No tienes permiso para cerrar una sesión de otro agente.',
        );
      }
    }

    await this.dataSource.query(
      `UPDATE "support"."support_sessions" 
       SET "status" = 'CLOSED', 
           "ended_at" = NOW(), 
           "notes" = COALESCE($1, "notes"),
           "updated_at" = NOW()
       WHERE "id" = $2;`,
      [notes || null, sessionId],
    );

    // Log Audit
    await this.logAudit({
      sessionId,
      actorUserId: agentUserId,
      subjectCustomerId: session.customerId,
      channel: 'CALL_CENTER',
      action: 'CLOSE_SUPPORT_SESSION',
      correlationId: session.correlationId,
      metadata: { closingNotes: notes || 'Atención finalizada con éxito' },
    });

    return this.getSessionById(sessionId);
  }

  async getCustomerAuditLogs(
    customerId: string,
  ): Promise<SupportAuditLogDto[]> {
    const query = `
      SELECT 
        al."id",
        al."session_id",
        al."actor_user_id",
        au."full_name" AS actor_name,
        COALESCE(ur."role_id", 'CALL_CENTER') AS actor_role,
        al."subject_customer_id",
        cu."full_name" AS subject_customer_name,
        al."channel",
        al."action",
        al."correlation_id",
        al."metadata",
        al."created_at"
      FROM "support"."audit_logs" al
      INNER JOIN "identity"."users" au ON au."id" = al."actor_user_id"
      LEFT JOIN "identity"."user_roles" ur ON ur."user_id" = au."id"
      INNER JOIN "identity"."customers" c ON c."id" = al."subject_customer_id"
      INNER JOIN "identity"."users" cu ON cu."id" = c."user_id"
      WHERE al."subject_customer_id" = $1
      ORDER BY al."created_at" DESC
      LIMIT 50;
    `;

    const rows: AuditRow[] = await this.dataSource.query(query, [customerId]);
    return rows.map((r) => this.mapAuditDto(r));
  }

  async logAudit(params: {
    sessionId?: string;
    actorUserId: string;
    subjectCustomerId: string;
    channel: string;
    action: string;
    correlationId?: string;
    metadata?: Record<string, any>;
  }): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO "support"."audit_logs" 
        ("session_id", "actor_user_id", "subject_customer_id", "channel", "action", "correlation_id", "metadata")
       VALUES ($1, $2, $3, $4, $5, $6, $7);`,
      [
        params.sessionId || null,
        params.actorUserId,
        params.subjectCustomerId,
        params.channel || 'CALL_CENTER',
        params.action,
        params.correlationId || null,
        JSON.stringify(params.metadata || {}),
      ],
    );
  }

  private async getSessionById(sessionId: string): Promise<SupportSessionDto> {
    const query = `
      SELECT 
        ss."id",
        ss."agent_id",
        au."full_name" AS agent_name,
        au."email" AS agent_email,
        ss."customer_id",
        cu."full_name" AS customer_name,
        cu."email" AS customer_email,
        c."nit" AS customer_nit,
        c."phone" AS customer_phone,
        ss."channel",
        ss."status",
        ss."correlation_id",
        ss."notes",
        ss."started_at",
        ss."ended_at"
      FROM "support"."support_sessions" ss
      INNER JOIN "identity"."users" au ON au."id" = ss."agent_id"
      INNER JOIN "identity"."customers" c ON c."id" = ss."customer_id"
      INNER JOIN "identity"."users" cu ON cu."id" = c."user_id"
      WHERE ss."id" = $1
      LIMIT 1;
    `;

    const rows: SessionRow[] = await this.dataSource.query(query, [sessionId]);
    if (!rows || rows.length === 0) {
      throw new NotFoundException('Sesión de atención no encontrada.');
    }
    return this.mapSessionDto(rows[0]);
  }

  private mapSessionDto(s: SessionRow): SupportSessionDto {
    return {
      id: s.id,
      agentId: s.agent_id,
      agentName: s.agent_name,
      agentEmail: s.agent_email,
      customerId: s.customer_id,
      customerName: s.customer_name,
      customerEmail: s.customer_email,
      customerNit: s.customer_nit ?? undefined,
      customerPhone: s.customer_phone ?? undefined,
      channel: s.channel,
      status: s.status,
      correlationId: s.correlation_id,
      notes: s.notes ?? undefined,
      startedAt: s.started_at,
      endedAt: s.ended_at ?? undefined,
    };
  }

  private mapAuditDto(a: AuditRow): SupportAuditLogDto {
    return {
      id: a.id,
      sessionId: a.session_id ?? undefined,
      actorUserId: a.actor_user_id,
      actorName: a.actor_name,
      actorRole: a.actor_role,
      subjectCustomerId: a.subject_customer_id,
      subjectCustomerName: a.subject_customer_name,
      channel: a.channel,
      action: a.action,
      correlationId: a.correlation_id ?? undefined,
      metadata: a.metadata || {},
      createdAt: a.created_at,
    };
  }

  private formatCurrency(amount: number): string {
    return `Q ${amount.toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
}
