import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ErpExportFormatter } from './erp-export-formatter.js';
import { ErpExportStore } from './erp-export.store.js';
import type { UnexportedSale } from './erp-export.types.js';
import { DataSource } from 'typeorm';

describe('ErpExportFormatter — Formateo Determinista y SHA-256', () => {
  const sampleSales: UnexportedSale[] = [
    {
      orderId: 'c1234567-0000-0000-0000-000000000001',
      orderNumber: 'ORD-20260922-4016',
      confirmedAt: new Date('2026-09-22T22:35:47.230Z'),
      totalAmount: '899.00',
      currency: 'GTQ',
      items: [
        {
          sku: 'NV-PRO-4821-BLK',
          productName: 'Monitor profesional',
          quantity: 1,
          unitPrice: '899.00',
          subtotal: '899.00',
        },
      ],
    },
  ];

  it('debe generar CSV determinista con cabecera y columnas requeridas', () => {
    const { content, checksum, totalAmount } = ErpExportFormatter.formatCsv(sampleSales);

    expect(content).toContain('order_number,confirmed_at,sku,quantity,unit_price,total_amount,currency');
    expect(content).toContain('ORD-20260922-4016');
    expect(content).toContain('NV-PRO-4821-BLK');
    expect(content).toContain('899.00');
    expect(content).toContain('GTQ');
    expect(totalAmount).toBe('899.00');
    expect(checksum).toHaveLength(64);
  });

  it('debe generar el mismo checksum de forma determinista ante idéntico contenido', () => {
    const run1 = ErpExportFormatter.formatCsv(sampleSales);
    const run2 = ErpExportFormatter.formatCsv(sampleSales);

    expect(run1.checksum).toBe(run2.checksum);
    expect(run1.content).toBe(run2.content);
  });

  it('debe acumular montos con precisión exacta sin errores de flotante', () => {
    const multiItemSales: UnexportedSale[] = [
      {
        orderId: 'c1234567-0000-0000-0000-000000000002',
        orderNumber: 'ORD-20260922-4017',
        confirmedAt: new Date('2026-09-22T23:00:00.000Z'),
        totalAmount: '0.50',
        currency: 'GTQ',
        items: [
          {
            sku: 'ITEM-1',
            productName: 'Producto uno',
            quantity: 1,
            unitPrice: '0.10',
            subtotal: '0.10',
          },
          {
            sku: 'ITEM-2',
            productName: 'Producto dos',
            quantity: 2,
            unitPrice: '0.20',
            subtotal: '0.40',
          },
        ],
      },
    ];

    const { totalAmount } = ErpExportFormatter.formatCsv(multiItemSales);
    expect(totalAmount).toBe('0.50');
  });
});



describe('ErpExportStore — Métodos de Consulta y Persistencia', () => {
  let store: ErpExportStore;
  let mockDataSource: any;

  beforeEach(() => {
    mockDataSource = {
      query: vi.fn(),
      transaction: vi.fn(),
    };
    store = new ErpExportStore(mockDataSource as unknown as DataSource);
  });

  it('findUnexportedSales retorna lista vacía si no hay órdenes pendientes', async () => {
    mockDataSource.query.mockResolvedValueOnce([]);

    const result = await store.findUnexportedSales();
    expect(result).toEqual([]);
    expect(mockDataSource.query).toHaveBeenCalledTimes(1);
  });
});
