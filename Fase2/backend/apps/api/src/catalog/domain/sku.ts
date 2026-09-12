export interface Sku {
  id: string;
  productId: string;
  code: string;
  name?: string | null;
  attributes: Record<string, any>;
  imageUrl?: string | null;
  active: boolean;
  priceAmountMinor: number;
  priceCurrency: string;
  createdAt: Date;
  updatedAt: Date;
}
