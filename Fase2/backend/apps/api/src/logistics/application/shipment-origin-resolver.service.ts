import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';

export interface OriginResolutionItem {
  skuId: string;
  quantity: number;
}

export interface OriginResolutionInput {
  method: 'DELIVERY' | 'PICKUP';
  items: OriginResolutionItem[];
  department?: string;
  city?: string;
  address?: string;
  targetStoreId?: string;
}

export interface OriginResolutionResult {
  originLocationId: string;
  originLocationName: string;
  audit: {
    method: 'DELIVERY' | 'PICKUP';
    decisionReason: string;
    evaluatedCandidates: Array<{
      locationId: string;
      locationType: string;
      locationName: string;
      canFulfillAll: boolean;
      score: number;
    }>;
    splitShipmentPolicy: string;
  };
}

// Mapa de cercanía de departamentos a Centros de Distribución principales
const DC1_DEPARTMENTS = new Set([
  'GUATEMALA',
  'SACATEPEQUEZ',
  'CHIMALTENANGO',
  'ESCUINTLA',
  'EL PROGRESO',
  'SANTA ROSA',
  'JALAPA',
  'JUTIAPA',
  'ZACAPA',
  'CHIQUIMULA',
  'IZABAL',
  'PETEN',
  'BAJA VERAPAZ',
  'ALTA VERAPAZ',
]);

@Injectable()
export class ShipmentOriginResolverService {
  private readonly logger = new Logger(ShipmentOriginResolverService.name);

  constructor(private readonly dataSource: DataSource) {}

  async resolveOrigin(
    input: OriginResolutionInput,
  ): Promise<OriginResolutionResult> {
    const { method, items, targetStoreId, department } = input;

    // 1. Caso de Recogida en Tienda (PICKUP)
    if (method === 'PICKUP') {
      const storeId = (targetStoreId || 'STORE-01').trim();
      const locations = await this.dataSource.query(
        `SELECT "id", "name", "type" FROM "inventory"."locations" WHERE "id" = $1 AND "active" = true LIMIT 1`,
        [storeId],
      );

      const store = locations[0];
      if (!store) {
        throw new NotFoundException(
          `La tienda de recogida especificada (${storeId}) no existe o no está activa.`,
        );
      }

      return {
        originLocationId: store.id,
        originLocationName: store.name,
        audit: {
          method: 'PICKUP',
          decisionReason: `Asignación directa por método de recogida en tienda física seleccionada por el cliente (${store.name}).`,
          evaluatedCandidates: [
            {
              locationId: store.id,
              locationType: store.type,
              locationName: store.name,
              canFulfillAll: true,
              score: 1000,
            },
          ],
          splitShipmentPolicy: 'No aplica (recogida en tienda única).',
        },
      };
    }

    // 2. Caso Entrega a Domicilio (DELIVERY)
    // Obtener todas las ubicaciones activas (DCs y Tiendas)
    const activeLocations: Array<{ id: string; name: string; type: string }> =
      await this.dataSource.query(
        `SELECT "id", "name", "type" FROM "inventory"."locations" WHERE "active" = true ORDER BY "type" ASC, "id" ASC`,
      );

    if (!activeLocations || activeLocations.length === 0) {
      throw new NotFoundException('No hay ubicaciones de inventario activas en el sistema.');
    }

    // Consultar existencias físicas disponibles en cada ubicación para los SKUs solicitados
    const skuIds = items.map((it) => it.skuId);
    const balanceRows: Array<{
      sku_id: string;
      location_id: string;
      physical: number;
      reserved: number;
    }> = await this.dataSource.query(
      `SELECT "sku_id", "location_id", "physical", "reserved"
         FROM "inventory"."inventory_balances"
        WHERE "sku_id" = ANY($1)`,
      [skuIds],
    );

    // Mapear existencias por ubicación
    const locBalancesMap = new Map<string, Map<string, number>>();
    for (const b of balanceRows) {
      if (!locBalancesMap.has(b.location_id)) {
        locBalancesMap.set(b.location_id, new Map());
      }
      const available = Math.max(0, Number(b.physical) - Number(b.reserved));
      locBalancesMap.get(b.location_id)!.set(b.sku_id, available);
    }

    const normDept = (department || 'GUATEMALA').toUpperCase().trim();
    const prefersDc1 = DC1_DEPARTMENTS.has(normDept);

    const evaluatedCandidates = activeLocations.map((loc) => {
      let canFulfillAll = true;
      let fulfillableItemsCount = 0;
      const skuMap = locBalancesMap.get(loc.id) || new Map<string, number>();

      for (const item of items) {
        const available = skuMap.get(item.skuId) ?? 0;
        if (available >= item.quantity) {
          fulfillableItemsCount++;
        } else {
          canFulfillAll = false;
        }
      }

      // Regla determinista de puntuación:
      // - Si puede satisfacer todo: +500 puntos
      // - Tipo de ubicación: DC (+200 pts) sobre STORE (+0 pts) para no desabastecer piso de venta
      // - Cercanía simulada: Si departamento coincide con zona de influencia del DC (+50 pts)
      // - Cantidad de items cubiertos: +10 pts por item
      let score = fulfillableItemsCount * 10;
      if (canFulfillAll) score += 500;
      if (loc.type === 'DC') score += 200;

      if (loc.id === 'DC-01' && prefersDc1) {
        score += 50;
      } else if (loc.id === 'DC-02' && !prefersDc1) {
        score += 50;
      }

      return {
        locationId: loc.id,
        locationType: loc.type,
        locationName: loc.name,
        canFulfillAll,
        score,
      };
    });

    // Ordenar descendente por puntuación
    evaluatedCandidates.sort((a, b) => b.score - a.score);

    const best = evaluatedCandidates[0];
    const fallback = activeLocations.find((l) => l.type === 'DC') || activeLocations[0];
    const chosen = best || {
      locationId: fallback.id,
      locationType: fallback.type,
      locationName: fallback.name,
      canFulfillAll: false,
      score: 0,
    };

    const splitDecision = chosen.canFulfillAll
      ? 'Fulfillment consolidado: La ubicación seleccionada cubre el 100% de los artículos de la orden, evitando envíos divididos.'
      : 'Decisión de envío dividido: Ninguna ubicación individual cuenta con el 100% del stock. Se prioriza el despacho principal desde la ubicación de mayor cobertura para minimizar bultos.';

    return {
      originLocationId: chosen.locationId,
      originLocationName: chosen.locationName,
      audit: {
        method: 'DELIVERY',
        decisionReason: `Asignación determinista: ${chosen.locationName} (${chosen.locationType}) con puntuación ${chosen.score}. Prioriza Centros de Distribución y cercanía a ${normDept}.`,
        evaluatedCandidates,
        splitShipmentPolicy: splitDecision,
      },
    };
  }
}
