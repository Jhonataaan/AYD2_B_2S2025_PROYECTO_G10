export interface IncidentItem {
  id: string;
  incidentId: string;
  orderItemId: string;
  skuId: string;
  skuCode: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  createdAt: Date;
}
