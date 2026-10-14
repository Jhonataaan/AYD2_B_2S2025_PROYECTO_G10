/**
  Credenciales de prueba sembradas en la base de datos PostgreSQL.
 */
module.exports = {
  // Cliente principal de prueba en canal Web
  CUSTOMER_1: {
    email: 'cliente@megastore.com',
    password: '123456',
    name: 'Cliente Semilla',
    id: 'usr-customer-001',
  },
  // Cliente secundario para validar aislamiento entre carritos
  CUSTOMER_2: {
    email: 'cliente2@megastore.com',
    password: '123456',
    name: 'Cliente Secundario',
    id: 'usr-customer-002',
  },
  // Agente de Call Center con permisos de atención al cliente
  CALL_CENTER_AGENT: {
    email: 'atencion@megastore.com',
    password: '123456',
    name: 'Agente Atención',
    role: 'CALL_CENTER',
  },
  // Cliente elegible para Crédito Propio (4 compras pagadas)
  CUSTOMER_ELIGIBLE: {
    email: 'cliente@megastore.com',
    password: '123456',
    name: 'Cliente Semilla',
    id: '5d125bae-612f-443e-9f05-0552823f5904',
  },
  // Cliente no elegible por historial insuficiente (0 compras previas)
  CUSTOMER_NO_HISTORY: {
    email: 'j@prueba.com',
    password: '123456',
    name: 'Juan Sin Historial',
    id: '5ddade16-0905-4124-951b-9b1baf69053c',
  },
  // Cliente rechazado por mora/deuda activa (POLICY_CRITERIA_NOT_MET)
  CUSTOMER_RISKY: {
    email: 'moroso@megastore.com',
    password: '123456',
    name: 'Cliente Moroso',
    id: '25d08bcb-f133-47b4-a110-140bcf808426',
  },
  // Administrador para manipulación de escenarios en simuladores
  ADMIN: {
    email: 'admin@megastore.com',
    password: '123456',
    name: 'Administrador Técnico',
    role: 'ADMIN',
  },
};

