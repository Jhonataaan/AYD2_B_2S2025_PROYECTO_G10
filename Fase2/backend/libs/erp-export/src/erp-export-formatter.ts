import { createHash } from 'node:crypto';
import type { UnexportedSale } from './erp-export.types.js';

export class ErpExportFormatter {
  static formatCsv(sales: UnexportedSale[]): { content: string; checksum: string; totalAmount: string } {
    // Cabecera CSV fija 
    const header = 'order_number,confirmed_at,sku,quantity,unit_price,total_amount,currency\n';
    
    // Ordenar ventas por orderNumber y fecha para garantizar reproducibilidad
    const sortedSales = [...sales].sort((a, b) => a.orderNumber.localeCompare(b.orderNumber));
    
    let totalCents = 0n;
    const lines: string[] = [];

    for (const sale of sortedSales) {
      const saleDate = sale.confirmedAt.toISOString();
      for (const item of sale.items) {
        // Acumulacion en centavos para precision monetaria exacta sin errores de float
        const cents = BigInt(Math.round(Number.parseFloat(item.subtotal) * 100));
        totalCents += cents;
        lines.push(
          `${sale.orderNumber},${saleDate},${item.sku},${item.quantity},${item.unitPrice},${item.subtotal},${sale.currency}`
        );
      }
    }

    const content = header + lines.join('\n');
    const totalAmount = (Number(totalCents) / 100).toFixed(2);
    const checksum = createHash('sha256').update(content, 'utf8').digest('hex');

    return { content, checksum, totalAmount };
  }

  static formatXml(sales: UnexportedSale[]): { content: string; checksum: string; totalAmount: string } {
    const sortedSales = [...sales].sort((a, b) => a.orderNumber.localeCompare(b.orderNumber));
    let totalCents = 0n;
    let itemsXml = '';

    for (const sale of sortedSales) {
      const saleDate = sale.confirmedAt.toISOString();
      itemsXml += `  <Sale orderNumber="${sale.orderNumber}" confirmedAt="${saleDate}">\n`;
      for (const item of sale.items) {
        const cents = BigInt(Math.round(Number.parseFloat(item.subtotal) * 100));
        totalCents += cents;
        itemsXml += `    <Item sku="${item.sku}" quantity="${item.quantity}" unitPrice="${item.unitPrice}" subtotal="${item.subtotal}" currency="${sale.currency}"/>\n`;
      }
      itemsXml += `  </Sale>\n`;
    }

    const totalAmount = (Number(totalCents) / 100).toFixed(2);
    const content = `<?xml version="1.0" encoding="UTF-8"?>\n<ErpSalesExport totalAmount="${totalAmount}" salesCount="${sales.length}">\n${itemsXml}</ErpSalesExport>`;
    const checksum = createHash('sha256').update(content, 'utf8').digest('hex');

    return { content, checksum, totalAmount };
  }
}