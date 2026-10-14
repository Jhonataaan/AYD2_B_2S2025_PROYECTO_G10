# Manual de Gestión Ágil Scrum y Retrospectiva de Sprint — Fase 3
## Sistema de Gestión de Órdenes Omnicanal (SGO-Logic) — MegaStore

---

### Metadatos del Documento
* **Proyecto:** Sistema de Gestión de Órdenes Omnicanal (SGO-Logic) — Fase 3
* **Institución:** Universidad de San Carlos de Guatemala (USAC) — Facultad de Ingeniería
* **Escuela / Curso:** Ciencias y Sistemas / Análisis y Diseño de Sistemas 2 (AyD2) — 2S 2026
* **Grupo:** 10
* **Metodología:** Marco Ágil Scrum (Iteración e Incremento Continuo)
* **Objetivo:** Registro formal de las ceremonias Scrum (Daily Stand-ups e impedimentos) y la Retrospectiva del Sprint de Fase 3 para todos los integrantes del equipo.

---

## 1. Marco Metodológico Scrum en Fase 3

Durante el desarrollo de la **Fase 3**, el equipo G10 implementó el marco de trabajo Scrum para coordinar la ampliación arquitectónica (modalidad de crédito a 30 días, notificaciones en tiempo real vía Server-Sent Events, arnés de pruebas de carga k6 y suite de estrés y resiliencia).

### 1.1 Estructura del Sprint
* **Sprint de Fase 3:** Ampliación a Crédito Propio, Notificaciones Event-Driven y Resiliencia Cloud.
* **Duración:** 2 semanas operativas (divididas en 4 releases incrementales: `v1`, `v2`, `v3` y `v4`).
* **Sprint Goal (Objetivo del Sprint):** 
  > *"Entregar una plataforma omnicanal robusta con financiamiento a crédito directo a 30 días, arquitectura reactiva desacoplada por Transactional Outbox y SSE, verificada mediante 25+ escenarios de prueba automatizados y desplegada en GCP Staging con pipeline CI/CD sin secretos estáticos."*

### 1.2 Integración y Roles del Equipo (6 Integrantes)

| Integrante | Carnet | Rol Scrum | Responsabilidad Principal |
| :--- | :--- | :--- | :--- |
| **Daniel Abraham Ortiz Chinchilla** | 202300641 | **Product Owner** | Definición de criterios de aceptación, redacción de ADRs (025, 026, 027), diseño del DDA, arnés de estrés (SGO3-16) y manuales técnicos/usuario (SGO3-17). |
| **Jhonatan Ivan Guoz Tubac** | 202300503 | **Scrum Master** | Remoción de impedimentos, facilitación de ceremonias, arquitectura cloud en GCP Staging, configuración de Workload Identity Federation (WIF) y tags de release (`v1`, `v2`, `v3`). |
| **Edison** | 202200031 | **Developer (Backend)** | Dominio de crédito versionable [CreditPolicy], cálculo atómico de elegibilidad y suite de pruebas unitarias UNIT-01 a UNIT-05 (SGO3-3, SGO3-12). |
| **Daniel Estuardo Salvatierra Macajola** | 202202768 | **Developer (Fullstack)** | Persistencia de crédito en PostgreSQL (`credit_applications`, `credit_obligations`), conexión con fixtures de ERP y exportación de ventas hacia el worker (SGO3-3). |
| **Jaqueline Gabriela Calanche Rodriguez** | 202100204 | **Developer (Backend)** | Adaptador HTTP de historial crediticio del ERP, endpoints en simulador ERP, contratos de datos y pruebas de integración E2E (SGO3-2, SGO3-15). |
| **Javier Andrés Velásquez Bonilla** | 202307775 | **DevOps / QA** | Automatización CI/CD con GitHub Actions, publicación de imágenes en GHCR, arnés de pruebas de carga k6 (SGO3-13) y mitigación de amenazas H-02 y H-21 (SGO3-14). |

---

## 2. Registro de Ceremonias Daily Scrum (Stand-up)

Las reuniones diarias se realizaron de forma síncrona/asíncrona con una duración máxima de 15 minutos, respondiendo estrictamente a las tres preguntas operativas de inspección y adaptación:
1. **¿Qué hice ayer / en el incremento previo?**
2. **¿Qué haré hoy / en el incremento actual?**
3. **¿Qué bloqueó o está bloqueando mi trabajo (Impedimentos)?**

---

### 2.1 Integrante 1: Daniel Abraham Ortiz Chinchilla (Carnet: 202300641) — Product Owner

* **Rol en el Sprint:** Product Owner & Ingeniero de Pruebas de Estrés.

```

 DAILY SCRUM — Daniel Abraham Ortiz Chinchilla                                                     

```

#### 1. ¿Qué hice?
* Redacté y formalicé los Registros de Decisiones de Arquitectura ([ADR-025](./adrs/ADR-025-modalidad-credito-doble-ruta-checkout.md), [ADR-026](./adrs/ADR-026-acceso-historial-erp-elegibilidad.md) y [ADR-027](./adrs/ADR-027-estilo-event-driven-notificaciones-outbox.md)) para guiar al equipo de desarrollo en la separación de rutas de checkout y el diseño de eventos SSE.
* Diseñé el Documento de Definición de Arquitectura ([DDA-ampliacion-credito.md](./DDA-ampliacion-credito.md)) y los diagramas C4 y UML 2.5 correspondientes.
* Desarrollé el arnés automatizado de pruebas de estrés y saturación en Node.js (`Fase2/scripts/stress/sgo3-16-stress.mjs`) y el script ejecutor de PowerShell (`run-stress.ps1`) para cubrir los escenarios STRESS-01 a STRESS-05.
* Elaboré el [reporte-estres-limites-recuperacion.md](./reporte-estres-limites-recuperacion.md) certificando 0 transacciones duplicadas y 0 obligaciones huérfanas bajo picos de 250 peticiones simultáneas.
* Consolidé el [manual-tecnico.md](./manual-tecnico.md), [manual-usuario.md](./manual-usuario.md) y la [matriz-trazabilidad-fase3.md](./matriz-trazabilidad-fase3.md) alineados a la rúbrica oficial.

#### 2. ¿Qué haré?
* Validar que los criterios de aceptación de cada ticket del Product Backlog (SGO3-1 a SGO3-18) se encuentren completamente soportados por pruebas automatizadas reproducibles.
* Resolver dudas de negocio sobre la tolerancia de montos para clientes sin historial previo (`NO_HISTORY`), estableciendo la política de inclusión financiera de hasta Q1,500.00.
* Preparar el cierre documental y verificar la concordancia de diagramas UML 2.5 en todos los informes de entrega.

#### 3. ¿Qué bloqueó mi trabajo? (Impedimentos y Resolución)
* **Bloqueo 1 (Concurrencia en Docker Nginx):** Durante las primeras pruebas de estrés con 250 hilos concurrentes, Nginx local agotaba sockets efímeros y arrojaba errores 502/504 en conexiones entrantes.
  * *Resolución:* Se identificó que no era caída del backend NestJS sino saturación del reverse proxy local. Se documentó formalmente el hallazgo recomendando la directiva `limit_req` de Nginx y se probó que el backend se recupera en 1 segundo exacto tras cesar la ráfaga.
* **Bloqueo 2 (Conflictos de Merge en Git):** Al integrar la rama `develop` con la rama de estrés, se generó un conflicto en el archivo compartido `Fase2/E2E/tests/fixtures-setup.js`.
  * *Resolución:* Se realizó una sesión de pair programming para resolver el conflicto sin borrar las semillas de datos de crédito ni las de E2E, commiteando bajo el estándar oficial de carnet.

---

### 2.2 Integrante 2: Jhonatan Ivan Guoz Tubac (Carnet: 202300503) — Scrum Master

* **Rol en el Sprint:** Scrum Master & Líder Cloud GCP.

```

 DAILY SCRUM — Jhonatan Ivan Guoz Tubac                                                            

```

#### 1. ¿Qué hice?
* Configuré la infraestructura de staging en Google Cloud Platform (GCP) en la región `us-central1` con red privada VPC (`sgo-vpc`), Cloud SQL PostgreSQL 17 y Cloud Run para frontend, APIs y simuladores.
* Implementé la autenticación segura sin llaves fijas mediante **Workload Identity Federation (WIF)** conectando GitHub Actions con la cuenta de servicio de GCP.
* Automatizado el despliegue inmutable por digest `@sha256` en Google Artifact Registry y los smoke tests de verificación en staging.
* Etiqueté y publiqué formalmente los releases incrementales `v1`, `v2` y `v3` en el repositorio.
* Facilité las ceremonias diarias, removí trabas de configuración en entornos locales Docker e impulsé el cumplimiento del formato de commits `<carnet>: <tipo>: <mensaje>`.

#### 2. ¿Qué haré?
* Asegurar que el entorno de staging de GCP se mantenga estable y monitorear el consumo de recursos de Cloud Run y Cloud SQL.
* Coordinar la integración de las correcciones de seguridad de crédito (H-02 y H-21) en la rama `develop`.
* Gestionar el empaquetado del release final `v4` con el equipo para el cierre de Fase 3.

#### 3. ¿Qué bloqueó mi trabajo? (Impedimentos y Resolución)
* **Bloqueo 1 (Políticas de Permisos IAM en GCP):** Al desplegar la primera versión en Cloud Run, las llamadas entre la API interna y los simuladores fallaban por rechazo OIDC/IAM.
  * *Resolución:* Se definieron identidades de servicio separadas y se habilitó la invocación interna controlada mediante roles mínimos privilegiados de Cloud Run Invoker.
* **Bloqueo 2 (Latencia de Cold Start en Cloud Run):** Los contenedores de los simuladores en staging experimentaban demoras de arranque en frío que impactaban los smoke tests automáticos de CI/CD.
  * *Resolución:* Se configuró una instancia mínima permanente (`min-instances: 1`) en los microservicios críticos para estabilizar los tiempos de respuesta.

---

### 2.3 Integrante 3: Edison (Carnet: 202200031) — Backend Developer

* **Rol en el Sprint:** Desarrollador del Dominio de Crédito y Pruebas Unitarias.

```

 DAILY SCRUM — Edison 
```

#### 1. ¿Qué hice?
* Diseñé e implementé la lógica pura de dominio de la política crediticia en `Fase2/backend/libs/credit/src/domain/credit-policy.ts`.
* Desarrollé el mecanismo de versionamiento de políticas (v1.0.0 a v1.1.0) para que cualquier cambio de reglas de negocio quede auditado de forma determinista.
* Construí la suite de pruebas unitarias automatizadas UNIT-01 a UNIT-05 cubriendo reglas de monto, compras previas requeridas, ratio de pagos tardíos, morosidad cero e incidencias.
* Implementé el servicio de decisión atómica [CreditEligibilityService] que rechaza preventivamente montos inválidos sin generar tráfico innecesario hacia el ERP.

#### 2. ¿Qué haré?
* Desarrollar pruebas unitarias complementarias para verificar la expiración del TTL de reservas de inventario asociadas a solicitudes de crédito pendientes.
* Ajustar las aserciones de la política para garantizar que los clientes nuevos con código `NO_HISTORY` reciban aprobación inclusiva de hasta Q1,500.00.

#### 3. ¿Qué bloqueó mi trabajo? (Impedimentos y Resolución)
* **Bloqueo 1 (Determinismo en Fechas de Evaluación):** Las pruebas unitarias de antigüedad del historial crediticio fallaban de forma intermitente dependiendo de la hora local en que se ejecutaban.
  * *Resolución:* Se refactorizó el servicio de evaluación para inyectar un reloj determinista (`CREDIT_CLOCK`) en lugar de llamar directamente a `new Date()`, garantizando repetibilidad del 100% en Vitest.
* **Bloqueo 2 (Manejo de Moneda y Decimales):** Riesgo de pérdidas por redondeo de coma flotante en montos financieros en Quetzales.
  * *Resolución:* Se adoptó la representación de dinero en centavos enteros (`amountMinor`), fijando el límite superior de crédito en 5,000,000 centavos (Q 50,000.00).

---

### 2.4 Integrante 4: Daniel Estuardo Salvatierra Macajola (Carnet: 202202768) — Fullstack Developer

* **Rol en el Sprint:** Desarrollador de Persistencia, Checkout y Outbox.

```

 DAILY SCRUM — Daniel Estuardo Salvatierra Macajola                                                

```

#### 1. ¿Qué hice?
* Diseñé y apliqué las migraciones de base de datos en PostgreSQL para las tablas `credit.credit_applications` y `credit.credit_obligations`.
* Implementé la bifurcación de checkout en la API de NestJS (`apps/api/src/checkout/application/checkout.service.ts`) para soportar tanto PayKlik como Crédito a 30 días.
* Conecté el flujo transaccional con la cola `integration.outbox_jobs` garantizando atomicidad local en una única transacción de base de datos (evitando 2PC).
* Implementé el worker en segundo plano que procesa lotes de trabajos de crédito con bloqueo pesimista `SELECT ... FOR UPDATE SKIP LOCKED`.

#### 2. ¿Qué haré?
* Conectar el frontend en Next.js con el endpoint `GET /checkouts/credit-eligibility` para renderizar el badge dinámico `✓ Elegible`.
* Implementar la pantalla de visualización de obligaciones en el panel del cliente indicando fecha exacta de vencimiento a 30 días.

#### 3. ¿Qué bloqueó mi trabajo? (Impedimentos y Resolución)
* **Bloqueo 1 (Condiciones de Carrera en Checkout Rápido):** Al hacer múltiples clics rápidos en el botón de confirmación, se intentaban crear dos obligaciones de crédito para un mismo carrito.
  * *Resolución:* Se integró la restricción única por `idempotency_key` a nivel de base de datos y un constraint único en `credit_applications.order_id`, retornando `409 Conflict` o el resultado idempotente cached.
* **Bloqueo 2 (Transacciones Colgadas por Timeouts Externos):** Si el simulador ERP tardaba en responder dentro de la transacción de base de datos, los registros quedaban bloqueados.
  * *Resolución:* Se desacopló la llamada externa del bloque transaccional: la orden se registra primero en estado `PENDING_EVALUATION` con un outbox job y el worker contacta al ERP de forma asíncrona.

---

### 2.5 Integrante 5: Jaqueline Gabriela Calanche Rodriguez (Carnet: 202100204) — Backend Developer

* **Rol en el Sprint:** Desarrolladora de Integración con ERP y Simuladores.

```

 DAILY SCRUM — Jaqueline Gabriela Calanche Rodriguez                                               

```

#### 1. ¿Qué hice?
* Implementé el adaptador HTTP de historial crediticio `ErpCreditHistoryHttpAdapter` en `libs/erp-credit-history`.
* Extendí el microservicio mock del simulador ERP (`simulators/apps/erp`) para exponer el contrato de hechos objetivos (`compras_previas`, `morosidad_activa`, `dias_mora_maximo`, `saldo_pendiente`).
* Implementé la persistencia en memoria y PostgreSQL para ventas y pagos en el simulador ERP, permitiendo verificar pagos en diferido.
* Desarrollé la suite de pruebas de integración E2E `credit-erp-eligibility.e2e-spec.ts` validando respuestas de clientes elegibles, morosos, timeout y errores 500 controlados.

#### 2. ¿Qué haré?
* Ajustar la lógica del ERP para implementar la regla de negocio acordada H-21 (contar como impagas únicamente las facturas cuya fecha supere los 30 días de crédito).
* Sembrar los fixtures de prueba deterministas (`qa-elegible`, `qa-sin-historial`, `qa-moroso`) en la base de datos de los simuladores.

#### 3. ¿Qué bloqueó mi trabajo? (Impedimentos y Resolución)
* **Bloqueo 1 (Falsos Negativos por Venta Reciente en ERP):** Al realizar una compra a crédito, el simulador ERP la registraba de inmediato como una factura sin pago, provocando que la siguiente consulta marcara al cliente como moroso inmediatamente.
  * *Resolución:* Se implementó la regla H-21: una venta sólo se considera "impaga" si ha transcurrido el plazo límite estipulado por `ERP_CREDIT_TERM_DAYS` (30 días) sin registro de pago.
* **Bloqueo 2 (Timeouts en llamadas de Red entre Contenedores):** En pruebas locales con carga, el cliente HTTP de Axios lanzaba errores no tipados ante caídas del ERP.
  * *Resolución:* Se encapsularon las peticiones con timeouts explícitos de 3,000 ms y se mapearon los fallos al estado controlado `HISTORY_UNAVAILABLE` (INDETERMINATE), impidiendo rechazos arbitrarios.

---

### 2.6 Integrante 6: Javier Andrés Velásquez Bonilla (Carnet: 202307775) — DevOps / QA

* **Rol en el Sprint:** Ingeniero de CI/CD, Pruebas de Carga y Seguridad.

```

 DAILY SCRUM — Javier Andrés Velásquez Bonilla                                                     

```

#### 1. ¿Qué hice?
* Diseñé y automaticé el workflow de CI/CD en `.github/workflows/ci.yml` ejecutando linter, typecheck, build y pruebas unitarias/e2e en cada push a `develop`.
* Configuré la publicación de imágenes de contenedores en GitHub Container Registry (GHCR) y Artifact Registry.
* Construí el arnés modular de pruebas de carga en k6 (`Fase3/load/`) con perfiles nominales y reducidos LOAD-01 a LOAD-05, integrando salvaguardas obligatorias contra entornos no autorizados.
* Audité y resolví las vulnerabilidades de seguridad de crédito H-02 (ADR-028: distinción canónica entre `users.id` y `customers.id`) y H-21 (clasificación de ventas vencidas).
* Documenté el informe consolidado de seguridad [seguridad-credito-informe.md](./seguridad-credito-informe.md) y los resultados de carga en [carga-resultados.md](./carga-resultados.md).

#### 2. ¿Qué haré?
* Monitorear los tiempos de ejecución de los jobs de GitHub Actions para reducir el tiempo de retroalimentación a menos de 5 minutos.
* Validar que el paso de verificación de reportes JSON de Vitest se ejecute correctamente en el pipeline de CI.
* Realizar las corridas de carga de verificación final de consistencia C1 a C12 antes de congelar el release final.

#### 3. ¿Qué bloqueó mi trabajo? (Impedimentos y Resolución)
* **Bloqueo 1 (Ambigüedad de Identificadores H-02):** Las pruebas de carga fallaban porque la API evaluaba el historial con el UUID de usuario (`users.id`) mientras que el simulador ERP almacenaba los clientes por su ID comercial (`customers.id`), generando rechazos por "historial inexistente".
  * *Resolución:* Se documentó e implementó el [ADR-028](./adrs/ADR-028-id-canonico-cliente-credito.md), estableciendo `users.id` como la clave canónica del dominio de crédito y realizando la traducción hacia `customers.id` en el borde del adaptador del ERP.
* **Bloqueo 2 (Falso Negativo en k6 por Agotamiento de Inventario):** Durante el perfil LOAD-03, las solicitudes de crédito fallaban no por latencia sino porque el stock de los productos de prueba se consumía antes de terminar los 15 minutos de prueba.
  * *Resolución:* Se desarrolló el script de cálculo dinámico de stock `prepare.mjs` que calcula matemáticamente la cota superior de unidades requeridas según los VUs e inyecta stock suficiente antes de iniciar la medición.

---

## 3. Sprint Retrospective (Retrospectiva de Fase 3)

Al finalizar la iteración de desarrollo, el equipo llevó a cabo la ceremonia formal de **Sprint Retrospective** para inspeccionar el proceso de trabajo, la colaboración, las herramientas y acordar compromisos de mejora accionables.



---

### 3.1 ¿Qué funcionó bien durante el Sprint? (What went well)

1. **Uso de ADRs como Contrato Técnico Previo:** Redactar y aprobar los ADR-025, 026, 027 y 028 antes de codificar evitó discusiones circulares y permitió que backend, fullstack y DevOps trabajaran en paralelo con contratos inmutables.
2. **Arquitectura Transactional Outbox:** El desacoplamiento entre la creación de órdenes de crédito y la exportación de eventos hacia el worker demostró una resiliencia sobresaliente, manteniendo cero inconsistencias de datos en pruebas de estrés.
3. **Fixtures Deterministas de QA:** La creación de usuarios con comportamientos predecibles (`qa-elegible`, `qa-sin-historial`, `qa-moroso`) simplificó enormemente las pruebas E2E en Playwright y las validaciones de interfaz de usuario.
4. **Diseño de Salvaguardas en Pruebas de Carga:** El script `run-profile.mjs` impidió ejecuciones accidentales contra entornos productivos o de staging sin confirmación explícita, calculando con exactitud el stock requerido.
5. **Autenticación sin Secretos en Cloud:** La adopción de Workload Identity Federation (WIF) eliminó por completo el riesgo de filtrar llaves de servicio de GCP en el repositorio.

---

### 3.2 ¿Qué no funcionó tan bien? (What didn't go so well)

1. **Ramas de Larga Duración y Conflictos de Merge:** Mantener ramas de características abiertas durante varios días generó colisiones complejas al hacer merge contra `develop`, especialmente en archivos de semillas (`fixtures-setup.js`) y `pnpm-lock.yaml`.
2. **Fricción Inicial entre IDs Canónicos y Comerciales (H-02):** La discrepancia conceptual entre `users.id` y `customers.id` provocó falsos rechazos en la evaluación de crédito durante los primeros días, requiriendo un refactor no planificado.
3. **Rigidez en los Scripts de Verificación de CI/CD:** El paso de verificación de pruebas e2e en GitHub Actions fallaba con un error de "archivo no encontrado" si Vitest abortaba antes de emitir el archivo `results.json`, enmascarando el error real de la prueba de integración.
4. **Dependencia de Recursos de Hardware Locales:** Levantar simultáneamente los 16 contenedores del stack completo demandó más de 10 GB de RAM, causando lentitud en algunas máquinas de desarrollo durante la ejecución de las suites de estrés.

---

### 3.3 ¿Qué aprendimos como equipo? (Key Learnings)

* **Arquitectura Orientada a Eventos Ligera:** No es necesario introducir Kafka o RabbitMQ para flujos de notificación web: la combinación de PostgreSQL `LISTEN/NOTIFY` con Server-Sent Events (SSE) resolvió la reactividad omnicanal con cero dependencias externas de infraestructura.
* **Idempotencia Real de Extremo a Extremo:** En operaciones financieras, las llaves de idempotencia (`Idempotency-Key`) no son opcionales; deben ser impuestas a nivel de base de datos con índices únicos y validadas en el payload.
* **Políticas Basadas en Hechos y no en Métricas Arbitrarias:** Consultar hechos objetivos al ERP (compras reales pagadas a tiempo) en lugar de scores abstractos garantiza decisiones justas, auditables y explicables para el usuario.
* **Calidad Impulsada por Pruebas de Estrés:** Las pruebas de estrés no solo miden velocidad; revelaron límites de sockets de Nginx y condiciones de carrera que las pruebas unitarias jamás hubieran detectado.

---

### 3.4 Acuerdos y Acciones de Mejora (Action Items)

| ID | Acción de Mejora Acordada | Responsable | Criterio de Éxito / Estado |
| :---: | :--- | :--- | :--- |
| **ACT-01** | **Adopción de Pull Requests Atómicos:** No mantener ramas abiertas por más de 48 horas. Dividir cambios en PRs de máximo 200 líneas para evitar conflictos de merge. | Todo el equipo | *Cumplido para los releases finales v3 y v4.* |
| **ACT-02** | **Aislamiento de Claves en el Borde del Sistema:** Nunca propagar identificadores de sistemas legados (como `customers.id` del ERP) al núcleo de dominio. La traducción debe ocurrir exclusivamente en los adaptadores. | Edison / Jaqueline | *Implementado bajo el estándar ADR-028.* |
| **ACT-03** | **Mejora en Manejo de Errores en CI/CD:** Asegurar que los pasos de reporte en GitHub Actions lean la salida estándar de Vitest aún si el proceso termina con código de error, facilitando el diagnóstico rápido. | Javier Velásquez | *Incorporado en el workflow de integración.* |
| **ACT-04** | **Perfiles de Carga y Estrés Ligeros para Desarrollo:** Disponer de perfiles reducidos (`reducidos/load-01..05.json`) para que cualquier integrante pueda correr la suite completa localmente en menos de 3 minutos. | Javier / Daniel Ortiz | *Entregado y documentado en Fase3/load/.* |

---

## 4. Métricas de Cierre del Sprint y Definición de Terminado (DoD)

### 4.1 Cumplimiento de la Definición de Terminado (DoD)
Para dar por concluido el incremento de la Fase 3, cada elemento del backlog cumplió con los siguientes criterios de calidad:
* [x] **Código Fuente:** Tipado en TypeScript estricto, compilado sin errores y validado con linter `oxlint`.
* [x] **Pruebas Automatizadas:** 100% de pruebas unitarias (`pnpm test`), pruebas de integración de adaptadores y pruebas de carga pasando satisfactoriamente.
* [x] **Documentación Técnica:** Registro de decisiones de arquitectura (ADRs), manual técnico, manual de usuario y matriz de trazabilidad actualizados sin referencias rotas.
* [x] **Seguridad y Auditoría:** Cero secretos en código fuente, llaves de entorno administradas por Secret Manager y resolución verificada de amenazas H-02 y H-21.
* [x] **Despliegue e Inmutabilidad:** Imágenes publicadas en Artifact Registry con digest `@sha256` y etiquetado formal de releases en Git (`v1.0.0` a `v4.0.0`).

### 4.2 Resumen de Velocidad y Entregables por Release

```
+---------------------------------------------------------------------------------------------------+
| HISTORIAL INCREMENTAL DE RELEASES — FASE 3                                                        |
+---------------------------------------------------------------------------------------------------+
|  Release v1 (Commit cf55ff3) : Contratos de crédito, adaptador ERP y pipeline base GCP.         |
|  Release v2 (Commit bd26841) : Despliegue WIF, SSE en tiempo real y perfil k6 LOAD-01.          |
|  Release v3 (Commit 5b4076a) : Política de crédito v1.1, perfiles LOAD-02 a 05 y contingencia.   |
|  Release v4 (Commit 9fe6a97) : Correcciones de seguridad H-02/H-21, suite de estrés y manuales.  |
+---------------------------------------------------------------------------------------------------+
```

---

## 5. Linear 

https://linear.app/r-ayd2/team/SGO3/all

![Diagrama C4 Nivel 2: Contenedores](./images_DDA/linear.png) 
![Diagrama C4 Nivel 2: Contenedores](./images_DDA/Linear3.png) 

![Diagrama C4 Nivel 2: Contenedores](./images_DDA/Linear2.png) 