# ADR-026: Estrategia de Acceso al Historial del ERP para Elegibilidad Crediticia



## 1. Contexto y Problema

Para determinar si un cliente es elegible para el crédito a 30 días, el sistema debe consultar su historial comercial real (compras acumuladas, puntualidad de pagos previa, devoluciones registradas e incidencias). Esta información reside en el **ERP heredado** (`Fase2/simulators/apps/erp`).

### Retos del ERP Heredado:
1. **Rendimiento impredecible**: El ERP no fue diseñado originalmente para lecturas masivas síncronas en tiempo real durante eventos de alto tráfico en el checkout.
2. **Frescura vs. Latencia**: Se requiere consultar datos recientes sin penalizar el tiempo de respuesta del checkout (SLA de consulta < 300ms).
3. **Manejo de ausencias de datos**: Un cliente nuevo sin compras registradas no debe ser clasificado arbitrariamente como moroso ni como excelente pagador; se requiere una representación formal de `NO_HISTORY`.
4. **Resiliencia ante caídas**: Si el simulador ERP no responde o expira su tiempo límite, la evaluación crediticia debe fallar de forma segura (`UNAVAILABLE`) sin colapsar el sistema.

---

## 2. Comparación de Alternativas de Lectura

| Criterio | Opción 1: Consulta Acotada On-Demand Directa | Opción 2: Sincronización Batch Periodic / CDC Streaming | Opción 3 (Elegida): Consulta Acotada On-Demand + Caching Resiliente (TTL Corto) + Circuit Breaker |
| --- | --- | --- | --- |
| **Latencia promedio** | Alta (500ms - 3000ms según carga del ERP) | Ultra baja (< 10ms en base local) | Baja (< 20ms hit en caché / < 350ms miss) |
| **Frescura de datos** | 100% en tiempo real | Baja / Diferida (depende de la frecuencia del batch) | Muy Alta (TTL acotado a 5 minutos) |
| **Consistencia** | Fuerte | Eventual / Con retraso | Eventual acotada (máx 5 min de desfasaje) |
| **Aislamiento de fallas del ERP** | Nulo (Si ERP cae, la consulta falla síncronamente) | Alto (Usa réplica local) | Alto (Circuit Breaker con fallback instantáneo `UNAVAILABLE`) |
| **Impacto / Complejidad** | Bajo impacto inicial, riesgo operacional alto | Extremadamente alta complejidad (requiere CDC/pipeline de streaming sobre ERP) | Moderada complejidad, máximo retorno de estabilidad |

---

## 3. Decisión Aceptada

Se aprueba la **Opción 3: Consulta Acotada On-Demand con Caching Resiliente (TTL Corto) + Circuit Breaker con Fallback `UNAVAILABLE`**.

### Reglas Técnicas de Implementación:

1. **Consulta Acotada con Windowing**:
   - La consulta de historial crediticio al ERP no descarga todo el catálogo histórico; solicita únicamente las métricas factuales agregadas de los últimos 12 meses para el `customerId` especificado.

2. **Capa de Caché de Elegibilidad (TTL Corto)**:
   - Las respuestas del historial crediticio y resumen de elegibilidad se almacenan en caché (en memoria o Redis) con un **TTL de 300 segundos (5 minutos)** por cliente.
   - Toda solicitud de crédito dentro de esa ventana reutiliza la métrica factual, reduciendo en un 85% el volumen de peticiones directas al ERP.

3. **Control de Tiempos Límite (Timeout Stricto)**:
   - Se establece un **Timeout máximo de 1.500 ms** para cualquier petición HTTP saliente hacia la API del ERP.
   - Si el ERP no responde en 1.5s, se aborta la llamada y se activa el Circuit Breaker.

4. **Tratamiento Formal de Ausencia de Datos (`NO_HISTORY`)**:
   - Si el ERP responde que el cliente no posee registros previos (`purchasesCount = 0`), el contrato devuelve explícitamente `creditHistoryStatus: "NO_HISTORY"`.
   - La política de crédito evalúa `NO_HISTORY` según las reglas de negocio del PO (otorgando un límite inicial de riesgo controlado o marcando no elegible temporal, pero **jamás** registrándolo como mal pagador ni lanzando un error 500).

5. **Aislamiento y Fallback Seguro (`UNAVAILABLE`)**:
   - Ante timeout, HTTP 5xx o desconexión del ERP, el cliente adaptador retorna `creditHistoryStatus: "UNAVAILABLE"`.
   - La API de checkout interpreta `UNAVAILABLE` como no elegible temporal por causas técnicas, deshabilitando el botón de Crédito a 30 días en el Frontend y mostrando la leyenda *"Crédito no disponible temporalmente"*, manteniendo la ruta **PayKlik** 100% funcional.

---

## 4. Estructura Factual del Contrato de Historial (v0/v1)

```typescript
export interface CreditHistorySignalV1 {
  customerId: string;
  observedAt: string; // ISO 8601 UTC timestamp de frescura
  status: 'AVAILABLE' | 'NO_HISTORY' | 'UNAVAILABLE';
  metrics?: {
    totalPurchasesAmount: number;
    completedOrdersCount: number;
    onTimePaymentRatio: number; // 0.00 a 1.00
    activeIncidentsCount: number;
    returnsCount: number;
  };
  technicalReason?: string; // Solo presente si status === 'UNAVAILABLE'
}
```

---

## 5. Consecuencias

* **Seguridad operacional**: Se protege el ERP contra denegación de servicio o saturación por picos de consultas en checkout.
* **Trazabilidad temporal**: Todo registro incluye `observedAt` para auditar la frescura del dato usado durante la toma de decisión financiera.
* **Escalabilidad**: Soporta carga masiva en el checkout mediante el caché de elegibilidad sin comprometer la consistencia.
