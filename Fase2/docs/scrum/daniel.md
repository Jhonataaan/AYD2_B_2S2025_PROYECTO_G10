# Daniel Abraham Ortiz Chinchilla — Product Owner y desarrollo

**Responsabilidad de coordinación:** priorizar valor del producto, ordenar el backlog con los interesados y aclarar criterios de aceptación. **Área técnica:** autenticación, catálogo, carrito y atención telefónica. El trabajo buscó seguridad de acceso, consistencia omnicanal y una experiencia de compra continua.

## Bitácora de seguimiento individual

### 10–12 de septiembre — SGO2-4: identidad y permisos

Se implementó el acceso de los perfiles del sistema y la protección de las operaciones según rol. El ticket tuvo un ciclo inicial de implementación, revisión y ajuste entre el 10 y el 12 de septiembre. La identidad del usuario debía servir tanto a la experiencia web como a los perfiles de atención y administración, manteniendo sesión/autorización fuera de la lógica de cada vista.

**Resultado:** base común para que el resto de módulos pueda aplicar autorización coherente. **Siguiente foco:** validar acceso permitido y denegado por rol en cada flujo. **Riesgo atendido:** que el frontend oculte controles, pero la API permita operaciones cruzadas.

### 10–12 de septiembre — SGO2-2: catálogo de productos

Se implementó la consulta del catálogo persistente y su navegación desde el cliente. El modelo considera producto, categoría, SKU y precio como piezas relacionadas; precio requiere representación decimal exacta y las variantes deben poder identificarse sin confundir producto padre con SKU comprable.

**Resultado:** fuente de catálogo utilizable por la vista de producto y el carrito. **Siguiente foco:** enlazar SKU seleccionado con disponibilidad y carrito. **Riesgo atendido:** exponer datos no vigentes o perder exactitud monetaria al pasar el precio entre backend y UI.

### 10–12 de septiembre — SGO2-5: carrito unificado

Se trabajó el carrito persistente por cliente y las acciones para consultar, agregar, modificar, eliminar y vaciar artículos. El diseño permite que el mismo estado sea retomado desde el canal web y luego desde Call Center, conservando cantidades y referencia de precio del momento de agregar.

**Resultado:** continuidad del carrito ligada al cliente y reutilizable por los dos canales. **Siguiente foco:** entregar la sesión de carrito a checkout mediante un contrato estable. **Riesgo atendido:** carritos distintos o divergentes según el canal utilizado.

### 11–12 de septiembre — SGO2-7: atención telefónica

La vista para agentes permite encontrar un cliente y continuar su carrito sin suplantar su sesión. El trabajo separa contexto de atención —agente, cliente atendido y canal— de la identidad normal del cliente, reutilizando los mismos casos de uso del carrito.

**Resultado:** flujo asistido auditable que opera sobre el carrito común. **Siguiente foco:** comprobar cierre de contexto y límites de autorización. **Riesgo atendido:** atribuir al cliente una acción hecha por el agente o crear un segundo carrito paralelo.

### 11–24 de septiembre — SGO2-6: integración catálogo–carrito omnicanal

Se cerró el recorrido de login, catálogo, detalle y carrito, y la continuidad al entrar como agente. La validación incluyó el consumo del contrato real de disponibilidad en vez de dejar la integración solo en mocks.

**Resultado:** los componentes de identidad, catálogo y carrito se ejercitan juntos. **Siguiente foco:** conservar pruebas integrales cuando cambien contratos de inventario o checkout. **Riesgo atendido:** que cada módulo pase sus pruebas aisladas y falle al conectarse con el resto.

## Retrospectiva

Priorizar la continuidad web–Call Center permitió orientar el modelo alrededor del cliente y no de una sesión o interfaz particular. La integración mostró que el contrato entre módulos y los permisos requieren pruebas desde API y UI; validar solo pantallas no es suficiente.
