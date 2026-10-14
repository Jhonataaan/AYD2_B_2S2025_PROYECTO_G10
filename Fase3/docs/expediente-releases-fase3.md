# Expediente de Releases, Auditoría y Trazabilidad de Entrega — Fase 3
## Sistema de Gestión de Órdenes (SGO-Logic) — MegaStore

---

### Metadatos del Documento
* **Proyecto:** Sistema de Gestión de Órdenes Omnicanal (SGO-Logic) — Fase 3
* **Institución:** Universidad de San Carlos de Guatemala (USAC) — Facultad de Ingeniería
* **Curso:** Análisis y Diseño de Sistemas 2 (AyD2) — 2S 2026 — Grupo 10
* **Objetivo:** Registro formal de los cuatro releases del proyecto, verificación de accesos, gobernanza de Git y contribuciones del equipo.

---

## 1. Expediente de los Cuatro Releases del Proyecto

El desarrollo incremental del proyecto se organizó en cuatro entregas formales (**Releases**), garantizando trazabilidad desde el diseño hasta el despliegue en la nube:



### 1.1 Release 1: Arquitectura y Especificación de Dominio (Fase 1)
* **Alcance:** Definición del Documento de Definición de Arquitectura (DDA), Casos de Uso de Negocio (CUN), modelos C4, vistas arquitectónicas y prototipo de interfaz.
* **Artefactos Entregados:** `Fase1/docs/informe.md`, diagramas en PlantUML y Figma mockup.
* **Fecha de Corte:** Agosto 2026.

### 1.2 Release 2: Núcleo Operativo Omnicanal en Contenedores (Fase 2 — `Release/v1.0.0`)
* **Alcance:** Construcción completa del backend en NestJS, base de datos PostgreSQL 16 multi-esquema, frontend React Vite, y suite de simuladores (ERP, PayKlik, SAT, POS, LogiExpress) orquestados mediante Docker Compose.
* **Hito Clave:** Implementación del patrón Transactional Outbox y pruebas de carga nominal (SGO2-30).
* **Rama / Tag:** `Release/v1.0.0` / Tag `v1.0.0`.

### 1.3 Release 3: Ampliación Arquitectónica de Crédito y Notificaciones (Fase 3A)
* **Alcance:** Incorporación del crédito propio a 30 días, evaluación de elegibilidad factual con el ERP, doble ruta de checkout con aislamiento de PayKlik, y streaming de notificaciones reactivas mediante SSE y PostgreSQL `LISTEN/NOTIFY`.
* **Hito Clave:** Aprobación de ADR-025, ADR-026 y ADR-027; contratos compartidos en `libs/contracts/src/credit`.
* **Rama:** `develop` (PRs #30, #31, #32, #33, #34, #35, #36 integrados).

### 1.4 Release 4: Despliegue en la Nube, Resiliencia y Cierre (Fase 3B — Final)
* **Alcance:** Automatización de CI/CD en GitHub Actions con autenticación Workload Identity Federation (WIF) contra Google Cloud Platform (GCP Staging), suite completa de 5 escenarios de estrés extremo y recuperación post-sobrecarga, y consolidación de manuales técnicos y de usuario.
* **Hito Clave:** 100% de consistencia de datos auditada tras 4,960 peticiones de estrés y recuperación a baseline nominal en 1 segundo.
* **Artefactos Entregados:** `Fase3/docs/manual-tecnico.md`, `manual-usuario.md`, `matriz-trazabilidad-fase3.md` y suite de estrés en `Fase2/scripts/stress/`.

---

## 2. Verificación de Gobernanza de Git y Formato de Commits

En cumplimiento estricto con las directrices de la Fase 3, todo el equipo adoptó el formato estandarizado de commits:

$$\text{Formato Requerido:} \quad \texttt{<carnet>: <tipo>: <mensaje>}$$

### 2.1 Evidencia de Commits en el Historial Real de Git
A continuación se muestran ejemplos reales extraídos directamente del registro de Git del repositorio que evidencian el apego al estándar:

```text
202300641: docs: diseñar y documentar la ampliacion arquitectonica para credito propio y nuevo estilo event-driven
202300641: docs: correciones en DAA Y ADR
202300503 docs: registra smoke WIF exitoso en staging
202300503 feat: configura identidad WIF de GitHub para staging
202200031: test: trazar casos UNIT-01..05 de la politica de credito y cubrir revalidacion y vencimiento (SGO3-12)
202200031: feat: implementar elegibilidad, solicitudes idempotentes y decision atomica de credito (SGO3-3)
202202768: feat: persistir solicitudes de credito en postgres y conectar evaluador con historial erp
202202768: fix: exportar opciones outbox en worker y registrar fixture crediticio en simulador erp
202100204: feat: implementar adaptador http de historial erp y modulo en libs
202100204: feat: implementacion de end-to-end tests para integracion de ERP credit history
202307775: agrega integración e2e y publicación de imágenes en GHCR
```

---

## 3. Acceso del Auxiliar de Sección y Enlace de Entrega

Para la auditoría y evaluación del proyecto por parte del cuerpo docente:
* **Repositorio Oficial de GitHub:** `https://github.com/Jhonataaan/AYD2_B_2S2025_PROYECTO_G10`
* **Acceso de Colaborador:** El usuario de GitHub del auxiliar de cátedra de la sección cuenta con permisos de lectura y clonación sobre el repositorio privado.
* **Plataforma UEDI:** Entrega del informe y enlace del repositorio conforme al plazo y lineamientos establecidos en el enunciado de la Fase 3.

---

## 4. Registro de Participación Real del Equipo (6 Integrantes)

En apego a la norma ética del curso, se registra exclusivamente el **trabajo técnico real** desarrollado e integrado por cada uno de los seis integrantes del equipo G10:

| Integrante | Carnet | Rol Principal | Aportes Técnicos Específicos Integrados |
| :--- | :--- | :--- | :--- |
| **Daniel Abraham Ortiz Chinchilla** | 202300641 | Product Owner / Documentación | Redacción de ADR-025, 026, 027; diseño DDA de crédito; arnés de estrés [sgo3-16-stress.mjs] reporte de límites y resiliencia; consolidación de manuales técnicos, usuario y matriz de trazabilidad (SGO3-8, 14, 16, 17). |
| **Jhonatan Ivan Guoz Tubac** | 202300503 | Scrum Master / Cloud | Arquitectura de despliegue en Google Cloud Platform (GCP); configuración de Workload Identity Federation (WIF); scripts de despliegue de imágenes en Artifact Registry; smoke tests de recuperación de PayKlik en staging (SGO3-18). |
| **Edison** | 202200031 | Desarrollador Backend | Implementación del dominio de política de crédito versionable [CreditPolicy] evaluador atómico de elegibilidad y suite de pruebas unitarias UNIT-01 a UNIT-05 (SGO3-3, SGO3-12). |
| **Daniel Estuardo Salvatierra Macajola** | 202202768 | Desarrollador Fullstack | Integración de persistencia de crédito en PostgreSQL (`credit_applications`, `credit_obligations`); conexión de evaluador con fixtures de ERP y exportación de ventas hacia el worker (SGO3-3). |
| **Jaqueline Gabriela Calanche Rodriguez** | 202100204 | Desarrolladora Backend | Implementación del adaptador HTTP de historial crediticio del ERP [erp-credit-history-http.adapter.ts] , fixtures en simulador ERP y pruebas E2E de historial crediticio (SGO3-2, SGO3-15). |
| **Javier Andrés Velásquez Bonilla** | 202307775 | DevOps / QA | Automatización de flujos de integración continua en GitHub Actions; publicación de imágenes de backend y frontend en GitHub Packages (GHCR); pruebas de carga nominal SGO2-30. |

---

## 5. Declaración de Pendientes, Límites y Trabajo Futuro

Para mantener la integridad técnica y no sobre-declarar alcances no construidos:
1. **Límites de Concurrencia Instantánea Observados:** Durante las pruebas de estrés, ráfagas superiores a 250 peticiones simultáneas en menos de 500 ms generan rechazos 5xx por saturación de puertos efímeros en Nginx local. Se documentó formalmente la recomendación de incorporar la directiva `limit_req` de Nginx para retornar HTTP 429 controlado.
2. **Evaluación Basada en Hechos Locales:** La política de crédito evalúa únicamente los hechos objetivos provistos por el ERP de MegaStore; no se implementó un buró crediticio externo bancario ni modelos de machine learning para scoring predictivo.
3. **Plazo Fijo Estricto:** La modalidad de financiamiento se limita estrictamente a 30 días calendario conforme al enunciado; no se admiten cuotas fraccionadas ni cobro de intereses moratorios automáticos.
