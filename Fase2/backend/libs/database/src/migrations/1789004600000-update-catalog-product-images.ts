import type { MigrationInterface, QueryRunner } from 'typeorm';

export class UpdateCatalogProductImages1789004600000 implements MigrationInterface {
  name = 'UpdateCatalogProductImages1789004600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Actualizar las URLs de imágenes reales para todos los productos del catálogo
    await queryRunner.query(`
      UPDATE "catalog"."products" SET "image_url" = CASE "slug"
        WHEN 'audifonos-nova-pro' THEN 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=600&auto=format&fit=crop&q=80'
        WHEN 'teclado-orbit-tkl' THEN 'https://images.unsplash.com/photo-1587829741301-dc798b83add3?w=600&auto=format&fit=crop&q=80'
        WHEN 'smartwatch-pulse-s4' THEN 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=600&auto=format&fit=crop&q=80'
        WHEN 'bocina-wave-mini' THEN 'https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?w=600&auto=format&fit=crop&q=80'
        WHEN 'laptop-titan-pro-16' THEN 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=600&auto=format&fit=crop&q=80'
        WHEN 'monitor-ultraview-27-4k' THEN 'https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?w=600&auto=format&fit=crop&q=80'
        WHEN 'cafetera-espresso-barista' THEN 'https://images.unsplash.com/photo-1570968915860-54d5c301fa9f?w=600&auto=format&fit=crop&q=80'
        WHEN 'aspiradora-robot-cleanbot-x' THEN 'https://images.unsplash.com/photo-1558317374-067fb5f30001?w=600&auto=format&fit=crop&q=80'
        WHEN 'lampara-inteligente-halo-rgb' THEN 'https://images.unsplash.com/photo-1507473885765-e6ed057f782c?w=600&auto=format&fit=crop&q=80'
        WHEN 'mochila-ejecutiva-shield' THEN 'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=600&auto=format&fit=crop&q=80'
        WHEN 'hub-usbc-8-en-1-pro' THEN 'https://images.unsplash.com/photo-1616440347437-b1c73416efc2?w=600&auto=format&fit=crop&q=80'
        WHEN 'freidora-de-aire-digital-55l' THEN 'https://images.unsplash.com/photo-1585515320310-259814833e62?w=600&auto=format&fit=crop&q=80'
        ELSE "image_url"
      END;
    `);

    // Actualizar imágenes específicas por cada SKU (Variante)
    await queryRunner.query(`
      UPDATE "catalog"."skus" SET "image_url" = CASE "code"
        WHEN 'NV-PRO-4821-BLK' THEN 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=600&auto=format&fit=crop&q=80'
        WHEN 'NV-PRO-4821-BLU' THEN 'https://images.unsplash.com/photo-1546435770-a3e426bf472b?w=600&auto=format&fit=crop&q=80'
        WHEN 'NV-PRO-4821-WHT' THEN 'https://images.unsplash.com/photo-1583394838336-acd977736f90?w=600&auto=format&fit=crop&q=80'

        WHEN 'ORB-TKL-RED' THEN 'https://images.unsplash.com/photo-1587829741301-dc798b83add3?w=600&auto=format&fit=crop&q=80'
        WHEN 'ORB-TKL-BLU' THEN 'https://images.unsplash.com/photo-1618384887929-16ec33fab9ef?w=600&auto=format&fit=crop&q=80'

        WHEN 'PLS-S4-GRN' THEN 'https://images.unsplash.com/photo-1508685096489-7aacd43bd3b1?w=600&auto=format&fit=crop&q=80'
        WHEN 'PLS-S4-BLK' THEN 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=600&auto=format&fit=crop&q=80'
        WHEN 'PLS-S4-SLV' THEN 'https://images.unsplash.com/photo-1546868871-7041f2a55e12?w=600&auto=format&fit=crop&q=80'

        WHEN 'WAV-MINI-GRY' THEN 'https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?w=600&auto=format&fit=crop&q=80'
        WHEN 'WAV-MINI-BLU' THEN 'https://images.unsplash.com/photo-1545454675-3531b543be5d?w=600&auto=format&fit=crop&q=80'

        WHEN 'TTN-16-16-512' THEN 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=600&auto=format&fit=crop&q=80'
        WHEN 'TTN-16-32-1TB' THEN 'https://images.unsplash.com/photo-1611186871348-b1ce696e52c9?w=600&auto=format&fit=crop&q=80'

        WHEN 'SHD-BP-GRY' THEN 'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=600&auto=format&fit=crop&q=80'
        WHEN 'SHD-BP-BLK' THEN 'https://images.unsplash.com/photo-1622560480605-d83c853bc5c3?w=600&auto=format&fit=crop&q=80'

        WHEN 'BAR-ESP-SS' THEN 'https://images.unsplash.com/photo-1570968915860-54d5c301fa9f?w=600&auto=format&fit=crop&q=80'
        WHEN 'BAR-ESP-BLK' THEN 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=600&auto=format&fit=crop&q=80'

        WHEN 'CB-X-WHT' THEN 'https://images.unsplash.com/photo-1558317374-067fb5f30001?w=600&auto=format&fit=crop&q=80'
        WHEN 'CB-X-BLK' THEN 'https://images.unsplash.com/photo-1589823485547-0e6988892797?w=600&auto=format&fit=crop&q=80'

        ELSE "image_url"
      END;

      UPDATE "catalog"."skus" SET "image_url" = p."image_url"
      FROM "catalog"."products" p
      WHERE "catalog"."skus"."product_id" = p."id"
        AND "catalog"."skus"."image_url" IS NULL
        AND p."image_url" IS NOT NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Revertir a los identificadores cortos si es necesario
  }
}
