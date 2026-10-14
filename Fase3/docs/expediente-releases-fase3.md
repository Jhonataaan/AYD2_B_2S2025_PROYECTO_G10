# Expediente de Releases, Auditoría y Trazabilidad de Entrega — Fase 3
## Sistema de Gestión de Órdenes (SGO-Logic) — MegaStore

---

### Metadatos del Documento
* **Proyecto:** Sistema de Gestión de Órdenes Omnicanal (SGO-Logic) — Fase 3
* **Institución:** Universidad de San Carlos de Guatemala (USAC) — Facultad de Ingeniería
* **Curso:** Análisis y Diseño de Sistemas 2 (AyD2) — 2S 2026 — Grupo 10
* **Objetivo:** Registro formal de los cuatro releases de la Fase 3, verificación de accesos, gobernanza de Git y contribuciones del equipo.

---

## 1. Expediente de los Cuatro Releases de Fase 3

El ciclo de entrega de la **Fase 3** se organizó de manera incremental en cuatro releases formales, respaldadas por etiquetas anotadas de Git (`git tag`), ramas de integración y despliegues en Google Cloud Platform (GCP Staging):

![Diagrama C4 Nivel 2: Contenedores](./images_DDA/Expediente.png) 

### 1.1 Release 1 (Tag `v1` — Commit `cf55ff3`)
* **Fecha:** 12/10/2026
* **Autor del Tag:** Jhonatan Guoz (202300503)
* **Mensaje:** `Release 1 - Fase 3`
* **Alcance Técnico Entregado:**
  * Workflow de CI base con validación de linter y pruebas automatizadas.
  * Publicación de imágenes en GitHub Container Registry (GHCR).
  * Dominio y contratos compartidos de crédito propio (`libs/contracts/src/credit/`).
  * Endpoint de consulta de hechos en simulador ERP y adaptador HTTP.
  * Orquestación de la bifurcación de crédito en el checkout.
  * Configuración inicial de infraestructura en Google Cloud (red privada VPC, Cloud SQL y simuladores autenticados).

### 1.2 Release 2 (Tag `v2` — Commit `bd26841`)
* **Fecha:** 12/10/2026
* **Autor del Tag:** Jhonatan Guoz (202300503)
* **Mensaje:** `Release 2 - Fase 3`
* **Alcance Técnico Entregado:**
  * Configuración de Workload Identity Federation (WIF) para despliegue sin secretos estáticos en GCP.
  * Publicación de imágenes en Artifact Registry por `@sha256` inmutable.
  * Etapa de despliegue a staging con verificación automática de smoke y rollback.
  * Streaming reactivo de notificaciones mediante Server-Sent Events (SSE) y PostgreSQL `LISTEN/NOTIFY`.
  * Harness de carga modular k6 con perfil inicial LOAD-01.

### 1.3 Release 3 (Tag `v3` — Commit `5b4076a`)
* **Fecha:** 13/10/2026
* **Autor del Tag:** Jhonatan Guoz (202300503)
* **Mensaje:** `Release 3 - Fase 3: checkout y notificaciones`
* **Alcance Técnico Entregado:**
  * Actualización de la política crediticia a la versión v1.1 (incorporando verificación de compras pagadas en ERP).
  * Persistencia de pagos en simulador ERP.
  * Perfiles de carga k6 ejecutables LOAD-02 a LOAD-05 con verificación SQL post-carga.
  * Ensayo y documentación del plan de contingencia y rollback en staging.

### 1.4 Release 4 (Tag `v4` — Cierre Final de Fase 3)
* **Alcance Técnico Entregado:**
  * Correcciones de seguridad y amenazas de crédito (SGO3-14): H-02 (ADR-028, identificador canónico `users.id` vs `customers.id`) y H-21 (ERP considera impagas únicamente ventas vencidas).
  * Ejecución y evidencia de la suite completa de estrés, límites y recuperación (SGO3-16), demostrando 100% de consistencia de datos y recuperación en 1 segundo.
  * Consolidación final de manuales técnicos, manuales de usuario y matriz de trazabilidad (SGO3-17).

---

## 2. Verificación de Gobernanza de Git y Formato de Commits

En cumplimiento estricto con las directrices de la Fase 3, todo el equipo adoptó el formato estandarizado de commits:

$$\text{Formato Requerido:} \quad \texttt{<carnet>: <tipo>: <mensaje>}$$

### 2.1 Evidencia de Commits en el Historial Real de Git
A continuación se muestran ejemplos reales extraídos directamente del registro de Git del repositorio que evidencian el apego al estándar:

```text
202300641: docs: consolidar manuales, evidencia de pruebas y trazabilidad final de Fase 3 (SGO3-17)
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
| **Daniel Abraham Ortiz Chinchilla** | 202300641 | Product Owner / Documentación | Redacción de ADR-025, 026, 027; diseño DDA de crédito; arnés de estrés; reporte de límites y resiliencia; consolidación de manuales técnicos, usuario y matriz de trazabilidad (SGO3-8, 14, 16, 17). |
| **Jhonatan Ivan Guoz Tubac** | 202300503 | Scrum Master / Cloud | Arquitectura de despliegue en Google Cloud Platform (GCP); configuración de Workload Identity Federation (WIF); scripts de despliegue de imágenes en Artifact Registry; smoke tests de recuperación de PayKlik en staging (SGO3-18). |
| **Edison** | 202200031 | Desarrollador Backend | Implementación del dominio de política de crédito versionable [CreditPolicy]; evaluador atómico de elegibilidad y suite de pruebas unitarias UNIT-01 a UNIT-05 (SGO3-3, SGO3-12). |
| **Daniel Estuardo Salvatierra Macajola** | 202202768 | Desarrollador Fullstack | Integración de persistencia de crédito en PostgreSQL (`credit_applications`, `credit_obligations`); conexión de evaluador con fixtures de ERP y exportación de ventas hacia el worker (SGO3-3). |
| **Jaqueline Gabriela Calanche Rodriguez** | 202100204 | Desarrolladora Backend | Implementación del adaptador HTTP de historial crediticio del ERP [erp-credit-history-http.adapter.ts] fixtures en simulador ERP y pruebas E2E de historial crediticio (SGO3-2, SGO3-15). |
| **Javier Andrés Velásquez Bonilla** | 202307775 | DevOps / QA | Automatización de flujos de integración continua en GitHub Actions; publicación de imágenes en GHCR; pruebas de carga k6 (SGO3-13); resolución de H-02 (ADR-028) y H-21 (SGO3-14). |

---

## 5. Declaración de Pendientes, Límites y Trabajo Futuro

Para mantener la integridad técnica y no sobre-declarar alcances no construidos:
1. **Límites de Concurrencia Instantánea Observados:** Durante las pruebas de estrés, ráfagas superiores a 250 peticiones simultáneas en menos de 500 ms generan rechazos 5xx por saturación de sockets en Nginx local. Se documentó formalmente la recomendación de incorporar la directiva `limit_req` de Nginx para retornar HTTP 429 controlado.
2. **Evaluación Basada en Hechos Locales:** La política de crédito evalúa únicamente los hechos objetivos provistos por el ERP de MegaStore; no se implementó un buró crediticio externo bancario ni modelos de machine learning para scoring predictivo.
3. **Plazo Fijo Estricto:** La modalidad de financiamiento se limita estrictamente a 30 días calendario conforme al enunciado; no se admiten cuotas fraccionadas ni cobro de intereses moratorios automáticos.
