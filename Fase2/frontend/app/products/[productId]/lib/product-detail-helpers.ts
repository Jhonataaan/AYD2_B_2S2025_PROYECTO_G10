import type { SkuVariant } from '../../../features/catalog';

export function getSelectedSku(
  skus: SkuVariant[] | undefined,
  selectedIndex: number,
): SkuVariant | null {
  if (!skus || skus.length === 0) return null;
  return skus[selectedIndex] || skus[0];
}
