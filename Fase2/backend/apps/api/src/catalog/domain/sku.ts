export interface Sku {
  id: string;
  productId: string;
  code: string;
  name?: string | null;
  attributes: Record<string, any>;
  imageUrl?: string | null;
  active: boolean;
  priceAmount: number;
  priceCurrency: string;
  createdAt: Date;
  updatedAt: Date;
}
