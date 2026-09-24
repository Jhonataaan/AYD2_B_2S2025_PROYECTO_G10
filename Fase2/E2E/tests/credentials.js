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
};
