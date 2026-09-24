import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import { SupportService } from './support.service.js';

describe('SupportService', () => {
  let service: SupportService;
  let mockDataSource: { query: ReturnType<typeof vi.fn> };

  const mockCustomerRow = {
    customer_id: 'cust-123',
    user_id: 'user-123',
    email: 'cliente@megastore.com',
    full_name: 'Ana Morales',
    identifier: '202010001',
    nit: '1234567-8',
    cui: '2987654320101',
    phone: '+502 5555-1234',
    address: 'Zona 10, Ciudad de Guatemala',
    created_at: new Date().toISOString(),
    active_cart_id: 'cart-123',
    active_cart_version: 3,
    active_cart_channel: 'WEB',
    active_cart_updated_at: new Date().toISOString(),
    active_items_count: '2',
    active_cart_total: '1798.00',
  };

  const mockSessionRow = {
    id: 'session-001',
    agent_id: 'agent-999',
    agent_name: 'Soporte Call Center',
    agent_email: 'atencion@megastore.com',
    customer_id: 'cust-123',
    customer_name: 'Ana Morales',
    customer_email: 'cliente@megastore.com',
    customer_nit: '1234567-8',
    customer_phone: '+502 5555-1234',
    channel: 'CALL_CENTER',
    status: 'ACTIVE',
    correlation_id: 'corr-123',
    notes: 'Consulta sobre carrito',
    started_at: new Date().toISOString(),
    ended_at: null,
  };

  beforeEach(() => {
    mockDataSource = {
      query: vi.fn().mockImplementation((sql: string, params?: any[]) => {
        if (sql.includes('SELECT COUNT(c."id") AS total')) {
          return Promise.resolve([{ total: '1' }]);
        }
        if (
          sql.includes('FROM "identity"."customers" c') &&
          sql.includes('LIMIT $')
        ) {
          return Promise.resolve([mockCustomerRow]);
        }
        if (sql.includes('WHERE c."id" = $1')) {
          if (params && params[0] === 'non-existent') {
            return Promise.resolve([]);
          }
          return Promise.resolve([mockCustomerRow]);
        }
        if (
          sql.includes('FROM "support"."support_sessions" ss') &&
          sql.includes('WHERE ss."id" = $1')
        ) {
          return Promise.resolve([mockSessionRow]);
        }
        if (
          sql.includes('FROM "support"."support_sessions" ss') &&
          sql.includes('WHERE ss."agent_id" = $1 AND ss."status" = \'ACTIVE\'')
        ) {
          return Promise.resolve([mockSessionRow]);
        }
        if (sql.includes('INSERT INTO "support"."support_sessions"')) {
          return Promise.resolve([{ id: 'session-001' }]);
        }
        if (sql.includes('UPDATE "support"."support_sessions"')) {
          return Promise.resolve([]);
        }
        if (sql.includes('INSERT INTO "support"."audit_logs"')) {
          return Promise.resolve([{ id: 'audit-001' }]);
        }
        if (sql.includes('FROM "support"."audit_logs" al')) {
          return Promise.resolve([]);
        }
        return Promise.resolve([]);
      }),
    };

    service = new SupportService(mockDataSource as unknown as DataSource);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('searchCustomers', () => {
    it('should return paginated customers list with cart information', async () => {
      const result = await service.searchCustomers({
        query: 'Ana',
        page: 1,
        limit: 10,
      });

      expect(result).toBeDefined();
      expect(result.items.length).toBe(1);
      expect(result.items[0].fullName).toBe('Ana Morales');
      expect(result.items[0].hasActiveCart).toBe(true);
      expect(result.items[0].activeCartTotal.amount).toBe(1798.0);
      expect(result.total).toBe(1);
    });
  });

  describe('getCustomerDetail', () => {
    it('should return full customer profile and cart info', async () => {
      const result = await service.getCustomerDetail('cust-123');

      expect(result).toBeDefined();
      expect(result.customer.fullName).toBe('Ana Morales');
      expect(result.customer.nit).toBe('1234567-8');
      expect(result.activeCart).toBeDefined();
      expect(result.activeCart?.totalItems).toBe(2);
    });

    it('should throw NotFoundException if customer does not exist', async () => {
      await expect(service.getCustomerDetail('non-existent')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('startSupportSession', () => {
    it('should start session, auto-close previous sessions and log audit', async () => {
      const session = await service.startSupportSession(
        'agent-999',
        'cust-123',
        'corr-123',
        'Cliente consulta productos',
      );

      expect(session).toBeDefined();
      expect(session.id).toBe('session-001');
      expect(session.agentName).toBe('Soporte Call Center');
      expect(session.channel).toBe('CALL_CENTER');
      expect(mockDataSource.query).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO "support"."support_sessions"'),
        expect.any(Array),
      );
    });
  });

  describe('getActiveSession', () => {
    it('should return active session for agent', async () => {
      const session = await service.getActiveSession('agent-999');
      expect(session).toBeDefined();
      expect(session?.id).toBe('session-001');
    });
  });

  describe('closeSupportSession', () => {
    it('should close active session and log audit', async () => {
      const session = await service.closeSupportSession(
        'agent-999',
        'session-001',
        'Atención finalizada',
      );
      expect(session).toBeDefined();
      expect(mockDataSource.query).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE "support"."support_sessions"'),
        expect.any(Array),
      );
    });
  });
});
