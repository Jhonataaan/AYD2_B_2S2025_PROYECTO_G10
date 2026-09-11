import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCatalogTables1789002800000 implements MigrationInterface {
  name = 'CreateCatalogTables1789002800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Categories Table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "catalog"."categories" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "name" VARCHAR(100) NOT NULL,
        "slug" VARCHAR(100) NOT NULL UNIQUE,
        "description" TEXT,
        "icon" VARCHAR(50),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    // 2. Products Table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "catalog"."products" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "category_id" UUID NOT NULL REFERENCES "catalog"."categories"("id") ON DELETE RESTRICT,
        "name" VARCHAR(255) NOT NULL,
        "slug" VARCHAR(255) NOT NULL UNIQUE,
        "description" TEXT NOT NULL,
        "brand" VARCHAR(100),
        "image_url" TEXT,
        "active" BOOLEAN NOT NULL DEFAULT true,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    // 3. SKUs Table (Stock Keeping Units / Variants)
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "catalog"."skus" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "product_id" UUID NOT NULL REFERENCES "catalog"."products"("id") ON DELETE CASCADE,
        "code" VARCHAR(100) NOT NULL UNIQUE,
        "name" VARCHAR(255),
        "attributes" JSONB NOT NULL DEFAULT '{}'::jsonb,
        "image_url" TEXT,
        "active" BOOLEAN NOT NULL DEFAULT true,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    // 4. Product Prices Table (Exact NUMERIC(12, 2) - never float)
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "catalog"."product_prices" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "sku_id" UUID NOT NULL REFERENCES "catalog"."skus"("id") ON DELETE CASCADE,
        "amount" NUMERIC(12, 2) NOT NULL,
        "currency" VARCHAR(3) NOT NULL DEFAULT 'GTQ',
        "is_current" BOOLEAN NOT NULL DEFAULT true,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    // 5. Indexes for fast search and filtering
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_products_category" ON "catalog"."products"("category_id");
      CREATE INDEX IF NOT EXISTS "idx_products_active" ON "catalog"."products"("active");
      CREATE INDEX IF NOT EXISTS "idx_skus_product" ON "catalog"."skus"("product_id");
      CREATE INDEX IF NOT EXISTS "idx_skus_code" ON "catalog"."skus"("code");
      CREATE INDEX IF NOT EXISTS "idx_product_prices_sku_current" ON "catalog"."product_prices"("sku_id", "is_current");
    `);

    // 6. Seeds for Categories, Products, SKUs and Prices (Valid hex UUIDs)
    // Insert Categories
    await queryRunner.query(`
      INSERT INTO "catalog"."categories" ("id", "name", "slug", "description", "icon") VALUES
      ('ca000000-0000-0000-0000-000000000001', 'Tecnología', 'tecnologia', 'Laptops, computadoras, smartwatches y accesorios digitales', 'laptop'),
      ('ca000000-0000-0000-0000-000000000002', 'Audio', 'audio', 'Audífonos inalámbricos, bocinas bluetooth y sonido profesional', 'headphones'),
      ('ca000000-0000-0000-0000-000000000003', 'Hogar', 'hogar', 'Dispositivos inteligentes y confort para el hogar', 'home'),
      ('ca000000-0000-0000-0000-000000000004', 'Electrodomésticos', 'electrodomesticos', 'Aparatos de cocina y limpieza de alto rendimiento', 'blender'),
      ('ca000000-0000-0000-0000-000000000005', 'Accesorios', 'accesorios', 'Hubs, mochilas, cables y complementos premium', 'briefcase')
      ON CONFLICT ("slug") DO NOTHING;
    `);

    // Insert Products (12 realistic products matching mockups)
    await queryRunner.query(`
      INSERT INTO "catalog"."products" ("id", "category_id", "name", "slug", "description", "brand", "image_url", "active") VALUES
      -- 1. Audífonos Nova Pro (Audio)
      ('b0000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-000000000002', 'Audífonos Nova Pro', 'audifonos-nova-pro', 'Audio envolvente de alta fidelidad, cancelación activa de ruido híbrida y hasta 32 horas de batería. Incluye estuche de carga rápida USB-C.', 'NOVA', 'headphones', true),
      
      -- 2. Teclado Orbit TKL (Tecnología)
      ('b0000000-0000-0000-0000-000000000002', 'ca000000-0000-0000-0000-000000000001', 'Teclado Orbit TKL', 'teclado-orbit-tkl', 'Teclado mecánico compacto sin teclado numérico (Tenkeyless), switches intercambiables en caliente e iluminación RGB personalizable por tecla.', 'ORBIT', 'keyboard', true),
      
      -- 3. Smartwatch Pulse S4 (Tecnología)
      ('b0000000-0000-0000-0000-000000000003', 'ca000000-0000-0000-0000-000000000001', 'Smartwatch Pulse S4', 'smartwatch-pulse-s4', 'Reloj inteligente con pantalla AMOLED de 1.43 pulgadas, sensor de ritmo cardíaco 24/7, GPS integrado y resistencia al agua 5 ATM.', 'PULSE', 'watch', true),
      
      -- 4. Bocina Wave Mini (Audio)
      ('b0000000-0000-0000-0000-000000000004', 'ca000000-0000-0000-0000-000000000002', 'Bocina Wave Mini', 'bocina-wave-mini', 'Bocina bluetooth portátil resistente al agua IP67 con sonido 360 grados, bajos profundos y 14 horas continuas de reproducción.', 'WAVE', 'speaker', true),
      
      -- 5. Laptop Titan Pro 16 (Tecnología)
      ('b0000000-0000-0000-0000-000000000005', 'ca000000-0000-0000-0000-000000000001', 'Laptop Titan Pro 16', 'laptop-titan-pro-16', 'Potente estación de trabajo portátil con pantalla Liquid Retina 16 pulgadas, procesador de 12 núcleos y gráficos dedicados para creadores y desarrolladores.', 'TITAN', 'laptop', true),
      
      -- 6. Monitor UltraView 27" 4K (Tecnología)
      ('b0000000-0000-0000-0000-000000000006', 'ca000000-0000-0000-0000-000000000001', 'Monitor UltraView 27" 4K', 'monitor-ultraview-27-4k', 'Monitor profesional IPS UHD 4K (3840x2160), 99% sRGB, conectividad USB-C con entrega de energía de 65W y soporte ergonómico.', 'ULTRAVIEW', 'monitor', true),
      
      -- 7. Cafetera Espresso Barista (Electrodomésticos)
      ('b0000000-0000-0000-0000-000000000007', 'ca000000-0000-0000-0000-000000000004', 'Cafetera Espresso Barista', 'cafetera-espresso-barista', 'Máquina de espresso italiana con bomba de presión de 15 bares, vaporizador de leche manual y molino cónico de café integrado.', 'BARISTA', 'coffee', true),
      
      -- 8. Aspiradora Robot CleanBot X (Hogar)
      ('b0000000-0000-0000-0000-000000000008', 'ca000000-0000-0000-0000-000000000003', 'Aspiradora Robot CleanBot X', 'aspiradora-robot-cleanbot-x', 'Robot aspirador y trapeador inteligente con navegación láser LiDAR, mapeo multinivel y potencia de succión de 4000 Pa.', 'CLEANBOT', 'home', true),
      
      -- 9. Lámpara Inteligente Halo RGB (Hogar)
      ('b0000000-0000-0000-0000-000000000009', 'ca000000-0000-0000-0000-000000000003', 'Lámpara Inteligente Halo RGB', 'lampara-inteligente-halo-rgb', 'Lámpara de noche táctil con 16 millones de colores, sincronización de música y control mediante asistentes de voz inteligentes.', 'HALO', 'lamp', true),
      
      -- 10. Mochila Ejecutiva Shield (Accesorios)
      ('b0000000-0000-0000-0000-000000000010', 'ca000000-0000-0000-0000-000000000005', 'Mochila Ejecutiva Shield', 'mochila-ejecutiva-shield', 'Mochila antirrobo con compartimento acolchado para laptop de 16 pulgadas, material repelente al agua y puerto de carga exterior.', 'SHIELD', 'briefcase', true),
      
      -- 11. Hub USB-C 8 en 1 Pro (Accesorios)
      ('b0000000-0000-0000-0000-000000000011', 'ca000000-0000-0000-0000-000000000005', 'Hub USB-C 8 en 1 Pro', 'hub-usbc-8-en-1-pro', 'Adaptador multipuerto de aluminio con HDMI 4K@60Hz, Ethernet Gigabit, 3x USB 3.0, lector SD/TF y puerto Power Delivery 100W.', 'PROCONNECT', 'cpu', true),
      
      -- 12. Freidora de Aire Digital 5.5L (Electrodomésticos)
      ('b0000000-0000-0000-0000-000000000012', 'ca000000-0000-0000-0000-000000000004', 'Freidora de Aire Digital 5.5L', 'freidora-de-aire-digital-55l', 'Freidora sin aceite con pantalla táctil LED, 8 programas preestablecidos, cesta antiadherente apta para lavavajillas y tecnología de circulación 360.', 'AIRCOOK', 'cooker', true)
      ON CONFLICT ("slug") DO NOTHING;
    `);

    // Insert SKUs (Variants)
    await queryRunner.query(`
      INSERT INTO "catalog"."skus" ("id", "product_id", "code", "name", "attributes", "active") VALUES
      -- Audífonos Nova Pro
      ('da000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'NV-PRO-4821-BLK', 'Audífonos Nova Pro - Negro Espacial', '{"color": "Negro", "hex": "#1E293B"}', true),
      ('da000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001', 'NV-PRO-4821-BLU', 'Audífonos Nova Pro - Azul Océano', '{"color": "Azul", "hex": "#2563EB"}', true),
      ('da000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000001', 'NV-PRO-4821-WHT', 'Audífonos Nova Pro - Blanco Perla', '{"color": "Blanco", "hex": "#F8FAFC"}', true),

      -- Teclado Orbit TKL
      ('da000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000002', 'ORB-TKL-RED', 'Teclado Orbit TKL - Switches Red (Lineales)', '{"switches": "Red Lineal", "layout": "Español"}', true),
      ('da000000-0000-0000-0000-000000000005', 'b0000000-0000-0000-0000-000000000002', 'ORB-TKL-BLU', 'Teclado Orbit TKL - Switches Blue (Clicky)', '{"switches": "Blue Clicky", "layout": "Español"}', true),

      -- Smartwatch Pulse S4
      ('da000000-0000-0000-0000-000000000006', 'b0000000-0000-0000-0000-000000000003', 'PLS-S4-GRN', 'Smartwatch Pulse S4 - Verde Menta', '{"color": "Verde Menta", "size": "44mm", "hex": "#86EFAC"}', true),
      ('da000000-0000-0000-0000-000000000007', 'b0000000-0000-0000-0000-000000000003', 'PLS-S4-BLK', 'Smartwatch Pulse S4 - Negro Obsidiana', '{"color": "Negro Obsidiana", "size": "44mm", "hex": "#0F172A"}', true),
      ('da000000-0000-0000-0000-000000000008', 'b0000000-0000-0000-0000-000000000003', 'PLS-S4-SLV', 'Smartwatch Pulse S4 - Plata Titanio', '{"color": "Plata Titanio", "size": "44mm", "hex": "#E2E8F0"}', true),

      -- Bocina Wave Mini
      ('da000000-0000-0000-0000-000000000009', 'b0000000-0000-0000-0000-000000000004', 'WAV-MINI-GRY', 'Bocina Wave Mini - Gris Carbón', '{"color": "Gris Carbón", "hex": "#475569"}', true),
      ('da000000-0000-0000-0000-000000000010', 'b0000000-0000-0000-0000-000000000004', 'WAV-MINI-BLU', 'Bocina Wave Mini - Azul Marino', '{"color": "Azul Marino", "hex": "#1E3A8A"}', true),

      -- Laptop Titan Pro 16
      ('da000000-0000-0000-0000-000000000011', 'b0000000-0000-0000-0000-000000000005', 'TTN-16-16-512', 'Laptop Titan Pro 16 - 16GB RAM / 512GB SSD', '{"ram": "16GB", "storage": "512GB SSD", "color": "Gris Espacial"}', true),
      ('da000000-0000-0000-0000-000000000012', 'b0000000-0000-0000-0000-000000000005', 'TTN-16-32-1TB', 'Laptop Titan Pro 16 - 32GB RAM / 1TB SSD', '{"ram": "32GB", "storage": "1TB SSD", "color": "Gris Espacial"}', true),

      -- Monitor UltraView 27" 4K
      ('da000000-0000-0000-0000-000000000013', 'b0000000-0000-0000-0000-000000000006', 'UV-27-4K-BLK', 'Monitor UltraView 27" 4K - Negro', '{"screen": "27 pulgadas 4K", "color": "Negro Mate"}', true),

      -- Cafetera Espresso Barista
      ('da000000-0000-0000-0000-000000000014', 'b0000000-0000-0000-0000-000000000007', 'BAR-ESP-SS', 'Cafetera Espresso Barista - Acero Inoxidable', '{"finish": "Acero Inoxidable"}', true),
      ('da000000-0000-0000-0000-000000000015', 'b0000000-0000-0000-0000-000000000007', 'BAR-ESP-BLK', 'Cafetera Espresso Barista - Negro Mate', '{"finish": "Negro Mate"}', true),

      -- Aspiradora Robot CleanBot X
      ('da000000-0000-0000-0000-000000000016', 'b0000000-0000-0000-0000-000000000008', 'CB-X-WHT', 'Aspiradora Robot CleanBot X - Blanco Perla', '{"color": "Blanco Perla"}', true),
      ('da000000-0000-0000-0000-000000000017', 'b0000000-0000-0000-0000-000000000008', 'CB-X-BLK', 'Aspiradora Robot CleanBot X - Negro Grafito', '{"color": "Negro Grafito"}', true),

      -- Lámpara Halo RGB
      ('da000000-0000-0000-0000-000000000018', 'b0000000-0000-0000-0000-000000000009', 'HALO-RGB-WHT', 'Lámpara Inteligente Halo RGB - Blanco', '{"color": "Blanco"}', true),

      -- Mochila Shield
      ('da000000-0000-0000-0000-000000000019', 'b0000000-0000-0000-0000-000000000010', 'SHD-BP-GRY', 'Mochila Ejecutiva Shield - Gris Espacial', '{"color": "Gris Espacial"}', true),
      ('da000000-0000-0000-0000-000000000020', 'b0000000-0000-0000-0000-000000000010', 'SHD-BP-BLK', 'Mochila Ejecutiva Shield - Negro Carbón', '{"color": "Negro Carbón"}', true),

      -- Hub USB-C Pro
      ('da000000-0000-0000-0000-000000000021', 'b0000000-0000-0000-0000-000000000011', 'HUB-8IN1-SLV', 'Hub USB-C 8 en 1 Pro - Gris Titanio', '{"color": "Gris Titanio"}', true),

      -- Freidora de Aire 5.5L
      ('da000000-0000-0000-0000-000000000022', 'b0000000-0000-0000-0000-000000000012', 'AIR-55L-BLK', 'Freidora de Aire Digital 5.5L - Negro Piano', '{"color": "Negro Piano", "capacity": "5.5L"}', true)
      ON CONFLICT ("code") DO NOTHING;
    `);

    // Insert Product Prices (Exact NUMERIC(12, 2) in Quetzales GTQ)
    await queryRunner.query(`
      INSERT INTO "catalog"."product_prices" ("id", "sku_id", "amount", "currency", "is_current") VALUES
      -- Audífonos Nova Pro: Q 899.00
      ('ea000000-0000-0000-0000-000000000001', 'da000000-0000-0000-0000-000000000001', 899.00, 'GTQ', true),
      ('ea000000-0000-0000-0000-000000000002', 'da000000-0000-0000-0000-000000000002', 899.00, 'GTQ', true),
      ('ea000000-0000-0000-0000-000000000003', 'da000000-0000-0000-0000-000000000003', 899.00, 'GTQ', true),

      -- Teclado Orbit TKL: Q 649.00
      ('ea000000-0000-0000-0000-000000000004', 'da000000-0000-0000-0000-000000000004', 649.00, 'GTQ', true),
      ('ea000000-0000-0000-0000-000000000005', 'da000000-0000-0000-0000-000000000005', 649.00, 'GTQ', true),

      -- Smartwatch Pulse S4: Q 1,199.00
      ('ea000000-0000-0000-0000-000000000006', 'da000000-0000-0000-0000-000000000006', 1199.00, 'GTQ', true),
      ('ea000000-0000-0000-0000-000000000007', 'da000000-0000-0000-0000-000000000007', 1199.00, 'GTQ', true),
      ('ea000000-0000-0000-0000-000000000008', 'da000000-0000-0000-0000-000000000008', 1199.00, 'GTQ', true),

      -- Bocina Wave Mini: Q 429.00
      ('ea000000-0000-0000-0000-000000000009', 'da000000-0000-0000-0000-000000000009', 429.00, 'GTQ', true),
      ('ea000000-0000-0000-0000-000000000010', 'da000000-0000-0000-0000-000000000010', 429.00, 'GTQ', true),

      -- Laptop Titan Pro 16: Q 12,499.00 / Q 14,999.00
      ('ea000000-0000-0000-0000-000000000011', 'da000000-0000-0000-0000-000000000011', 12499.00, 'GTQ', true),
      ('ea000000-0000-0000-0000-000000000012', 'da000000-0000-0000-0000-000000000012', 14999.00, 'GTQ', true),

      -- Monitor UltraView 27" 4K: Q 2,899.00
      ('ea000000-0000-0000-0000-000000000013', 'da000000-0000-0000-0000-000000000013', 2899.00, 'GTQ', true),

      -- Cafetera Espresso Barista: Q 1,499.00
      ('ea000000-0000-0000-0000-000000000014', 'da000000-0000-0000-0000-000000000014', 1499.00, 'GTQ', true),
      ('ea000000-0000-0000-0000-000000000015', 'da000000-0000-0000-0000-000000000015', 1499.00, 'GTQ', true),

      -- Aspiradora Robot CleanBot X: Q 2,199.00
      ('ea000000-0000-0000-0000-000000000016', 'da000000-0000-0000-0000-000000000016', 2199.00, 'GTQ', true),
      ('ea000000-0000-0000-0000-000000000017', 'da000000-0000-0000-0000-000000000017', 2199.00, 'GTQ', true),

      -- Lámpara Halo RGB: Q 349.00
      ('ea000000-0000-0000-0000-000000000018', 'da000000-0000-0000-0000-000000000018', 349.00, 'GTQ', true),

      -- Mochila Shield: Q 499.00
      ('ea000000-0000-0000-0000-000000000019', 'da000000-0000-0000-0000-000000000019', 499.00, 'GTQ', true),
      ('ea000000-0000-0000-0000-000000000020', 'da000000-0000-0000-0000-000000000020', 499.00, 'GTQ', true),

      -- Hub USB-C Pro: Q 299.00
      ('ea000000-0000-0000-0000-000000000021', 'da000000-0000-0000-0000-000000000021', 299.00, 'GTQ', true),

      -- Freidora de Aire 5.5L: Q 849.00
      ('ea000000-0000-0000-0000-000000000022', 'da000000-0000-0000-0000-000000000022', 849.00, 'GTQ', true)
      ON CONFLICT DO NOTHING;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "catalog"."product_prices" CASCADE;`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "catalog"."skus" CASCADE;`);
    await queryRunner.query(
      `DROP TABLE IF EXISTS "catalog"."products" CASCADE;`,
    );
    await queryRunner.query(
      `DROP TABLE IF EXISTS "catalog"."categories" CASCADE;`,
    );
  }
}
