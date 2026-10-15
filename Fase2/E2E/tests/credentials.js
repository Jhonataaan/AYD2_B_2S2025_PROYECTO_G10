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
  // Cliente elegible para Crédito Propio (4 compras pagadas en ERP)
  CUSTOMER_ELIGIBLE: {
    email: 'qa-elegible@megastore.com',
    password: '123456',
    name: 'Cliente QA Elegible',
    id: '11111111-1111-4111-8111-111111111111',
  },
  // Cliente no elegible por historial insuficiente (0 compras previas en ERP)
  CUSTOMER_NO_HISTORY: {
    email: 'qa-sin-historial@megastore.com',
    password: '123456',
    name: 'Cliente QA Sin Historial',
    id: '22222222-2222-4222-8222-222222222222',
  },
  // Cliente rechazado por mora/deuda activa (POLICY_CRITERIA_NOT_MET)
  CUSTOMER_RISKY: {
    email: 'qa-moroso@megastore.com',
    password: '123456',
    name: 'Cliente QA Moroso',
    id: '33333333-3333-4333-8333-333333333333',
  },
  // Administrador dedicado para pruebas E2E
  ADMIN: {
    email: 'qa-admin@megastore.com',
    password: '123456',
    name: 'Administrador QA',
    role: 'ADMIN',
    id: '00000000-0000-4000-8000-000000000001',
  },
};

