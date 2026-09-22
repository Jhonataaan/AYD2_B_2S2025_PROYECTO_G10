import { apiClient } from '../../shared/http/api-client';

export type SatScenarioType =
    | 'CERTIFIED'
    | 'REJECTED_XML'
    | 'DELAYED_CERTIFICATION'
    | 'HTTP_500'
    | 'TIMEOUT_AFTER_RECEIVE'
    | 'FAIL_FIRST_N';

    export interface SatHealth {
    status: string;
    service: string;
    timestamp: string;
    activeScenario?: SatScenarioType;
    totalInvoices?: number;
    }

    export interface SatScenarioState {
    scenario: SatScenarioType;
    failFirstNCount?: number;
    currentFailCount?: number;
}

export interface SatInvoiceRecord {
    id: string;
    idempotencyKey?: string;
    xml: string;
    hash: string;
    status: 'CERTIFIED' | 'REJECTED' | 'PENDING';
    authorizationNumber?: string;
    series?: string;
    documentNumber?: string;
    validationError?: string;
    createdAt: string;
    updatedAt: string;
}

export const SAT_SCENARIOS: { type: SatScenarioType; label: string; description: string }[] = [
    {
        type: 'CERTIFIED',
        label: 'CERTIFIED',
        description: 'Emite autorización fiscal simulada con éxito',
    },
    {
        type: 'REJECTED_XML',
        label: 'REJECTED_XML',
        description: 'Rechaza el documento simulando error en el esquema fiscal',
    },
    {
        type: 'DELAYED_CERTIFICATION',
        label: 'DELAYED_CERTIFICATION',
        description: 'Deja el documento en PENDING para simular procesamiento demorado',
    },
    {
        type: 'HTTP_500',
        label: 'HTTP_500',
        description: 'Devuelve error interno de servidor (HTTP 500)',
    },
    {
        type: 'TIMEOUT_AFTER_RECEIVE',
        label: 'TIMEOUT_AFTER_RECEIVE',
        description: 'Recibe y almacena la factura pero no responde a tiempo',
    },
    {
        type: 'FAIL_FIRST_N',
        label: 'FAIL_FIRST_N',
        description: 'Falla las primeras N solicitudes y luego certifica',
    },
];

const BASE = '/admin/sat-simulator';

export const satSimulatorApi = {
    getHealth: async (): Promise<SatHealth> => {
        const { data } = await apiClient.get<SatHealth>(`${BASE}/health`);
        return data;
    },

    getScenario: async (): Promise<SatScenarioState> => {
        const { data } = await apiClient.get<SatScenarioState>(`${BASE}/scenario`);
        return data;
    },

    setScenario: async (
        scenario: SatScenarioType,
        failFirstNCount?: number,
    ): Promise<SatScenarioState> => {
        const { data } = await apiClient.put<SatScenarioState>(`${BASE}/scenario`, {
        scenario,
        failFirstNCount,
        });
        return data;
    },

    reset: async (): Promise<{ message: string }> => {
        const { data } = await apiClient.post<{ message: string }>(`${BASE}/reset`);
        return data;
    },

    listInvoices: async (): Promise<SatInvoiceRecord[]> => {
        const { data } = await apiClient.get<SatInvoiceRecord[]>(`${BASE}/invoices`);
        return data;
    },
};