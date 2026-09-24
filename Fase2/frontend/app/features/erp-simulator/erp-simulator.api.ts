import { apiClient } from '../../shared/http/api-client';

export type ErpScenarioType =
  | 'ACCEPTED'
  | 'REJECTED_FORMAT'
  | 'HTTP_500'
  | 'TIMEOUT_AFTER_IMPORT'
  | 'FAIL_FIRST_N';

export interface ErpHealth {
  status: string;
  service: string;
  system?: string;
  timestamp: string;
  activeScenario?: ErpScenarioType;
  totalImports?: number;
}

export interface ErpScenarioState {
  scenario: ErpScenarioType;
  failFirstNCount?: number;
  currentFailCount?: number;
}

export interface ErpImportRecord {
  importId: string;
  idempotencyKey?: string;
  format: 'CSV' | 'XML';
  checksum: string;
  rawContent: string;
  lineCount: number;
  totalCalculated: number;
  declaredTotal?: number;
  status: 'RECEIVED' | 'REJECTED';
  discrepancies: string[];
  createdAt: string;
  updatedAt: string;
}

export const ERP_SCENARIOS: { type: ErpScenarioType; label: string; description: string }[] = [
  {
    type: 'ACCEPTED',
    label: 'ACCEPTED',
    description: 'Acepta la importación, valida estructura y recalcula totales con éxito',
  },
  {
    type: 'REJECTED_FORMAT',
    label: 'REJECTED_FORMAT',
    description: 'Rechaza la importación simulando error de estructura CSV/XML o validación fiscal',
  },
  {
    type: 'HTTP_500',
    label: 'HTTP_500',
    description: 'Devuelve error interno de servidor simulando fallo de lote en AS/400',
  },
  {
    type: 'TIMEOUT_AFTER_IMPORT',
    label: 'TIMEOUT_AFTER_IMPORT',
    description: 'Almacena la importación en ERP pero retarda la respuesta más allá del timeout',
  },
  {
    type: 'FAIL_FIRST_N',
    label: 'FAIL_FIRST_N',
    description: 'Falla las primeras N solicitudes y luego acepta la importación',
  },
];

const BASE = '/admin/erp-simulator';

export const erpSimulatorApi = {
  getHealth: async (): Promise<ErpHealth> => {
    const { data } = await apiClient.get<ErpHealth>(`${BASE}/health`);
    return data;
  },

  getScenario: async (): Promise<ErpScenarioState> => {
    const { data } = await apiClient.get<ErpScenarioState>(`${BASE}/scenario`);
    return data;
  },

  setScenario: async (
    scenario: ErpScenarioType,
    failFirstNCount?: number,
  ): Promise<ErpScenarioState> => {
    const { data } = await apiClient.put<ErpScenarioState>(`${BASE}/scenario`, {
      scenario,
      failFirstNCount,
    });
    return data;
  },

  reset: async (): Promise<{ message: string }> => {
    const { data } = await apiClient.post<{ message: string }>(`${BASE}/reset`);
    return data;
  },

  listImports: async (): Promise<ErpImportRecord[]> => {
    const { data } = await apiClient.get<ErpImportRecord[]>(`${BASE}/imports`);
    return data;
  },

  getImport: async (id: string): Promise<ErpImportRecord> => {
    const { data } = await apiClient.get<ErpImportRecord>(`${BASE}/imports/${encodeURIComponent(id)}`);
    return data;
  },

  getRawFileUrl: (id: string): string => {
    return `/api${BASE}/imports/${encodeURIComponent(id)}/raw`;
  },
};
