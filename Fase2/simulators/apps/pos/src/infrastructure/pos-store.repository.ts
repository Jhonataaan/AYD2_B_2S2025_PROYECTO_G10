import { Injectable } from "@nestjs/common";
import type { PosEventRecord } from "../domain/pos-event.js";
import {
  defaultScenario,
  type PosScenarioState,
} from "../domain/pos-scenario.js";

/**
 * Persistencia propia del simulador, en memoria del proceso.
 * No comparte el PostgreSQL de SGO-Logic: este contenedor representa un
 * actor externo (las 32 tiendas), no un módulo del dominio de la API.
 */
@Injectable()
export class PosStoreRepository {
  private readonly scenarios = new Map<string, PosScenarioState>();
  private readonly events = new Map<string, PosEventRecord[]>();

  getScenario(storeId: string): PosScenarioState {
    return this.scenarios.get(storeId) ?? defaultScenario(storeId);
  }

  setScenario(state: PosScenarioState): void {
    this.scenarios.set(state.storeId, state);
  }

  findEvent(storeId: string, eventId: string): PosEventRecord | undefined {
    return this.events
      .get(storeId)
      ?.find((event) => event.eventId === eventId);
  }

  saveEvent(record: PosEventRecord): void {
    const storeEvents = this.events.get(record.storeId) ?? [];
    storeEvents.push(record);
    this.events.set(record.storeId, storeEvents);
  }

  listEvents(
    storeId: string,
    page: number,
    limit: number,
  ): { data: PosEventRecord[]; total: number } {
    const storeEvents = [...(this.events.get(storeId) ?? [])].sort((a, b) =>
      b.receivedAt.localeCompare(a.receivedAt),
    );
    const start = (page - 1) * limit;
    return {
      data: storeEvents.slice(start, start + limit),
      total: storeEvents.length,
    };
  }

  resetStore(storeId: string): void {
    this.scenarios.delete(storeId);
    this.events.delete(storeId);
  }

  resetAll(): void {
    this.scenarios.clear();
    this.events.clear();
  }
}
