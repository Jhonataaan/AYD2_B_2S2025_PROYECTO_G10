const { randomUUID } = require('node:crypto');

const api = process.env.API_URL;
const simulator = process.env.SIMULATOR_URL;
const skuCode = process.env.SKU_CODE;
const metadata =
  'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity';

async function request(url, options = {}) {
  const response = await fetch(url, options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(`${url}: HTTP ${response.status} ${JSON.stringify(body).slice(0, 300)}`);
  }
  return body;
}

async function run() {
  if (!api || !simulator || !skuCode) throw new Error('Falta configurar la prueba.');
  const identity = await fetch(
    `${metadata}?audience=${encodeURIComponent(simulator)}`,
    { headers: { 'Metadata-Flavor': 'Google' } },
  );
  if (!identity.ok) throw new Error(`OIDC: HTTP ${identity.status}`);
  const simulatorHeaders = {
    'Content-Type': 'application/json',
    'X-Serverless-Authorization': `Bearer ${await identity.text()}`,
  };

  /* No alterar un escenario configurado por otra persona. */
  const initialScenario = await request(`${simulator}/__admin/scenario`, {
    headers: simulatorHeaders,
  });
  if (initialScenario.scenario !== 'SUCCESS') {
    throw new Error(`Escenario ajeno activo: ${initialScenario.scenario}`);
  }

  const suffix = randomUUID().slice(0, 8);
  const account = await request(`${api}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Prueba falla Cloud',
      email: `qa-failure-${suffix}@example.test`,
      password: `Qa-${randomUUID()}`,
      nit: 'CF',
    }),
  });
  if (!account.accessToken) throw new Error('Registro sin token.');
  const auth = { Authorization: `Bearer ${account.accessToken}` };
  await request(`${api}/carts/current/items`, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ skuCode, quantity: 1 }),
  });
  const checkout = await request(`${api}/checkouts`, {
    method: 'POST',
    headers: {
      ...auth,
      'Content-Type': 'application/json',
      'Idempotency-Key': `qa-failure-checkout-${suffix}`,
    },
    body: JSON.stringify({
      delivery: {
        method: 'HOME_DELIVERY',
        recipientName: 'Prueba falla Cloud',
        phone: '+502 5555-9999',
        addressLine: 'Zona 1',
        city: 'Guatemala',
        department: 'Guatemala',
      },
      channel: 'WEB',
      paymentMode: 'PAYKLIK',
    }),
  });
  const orderId = checkout.order?.id;
  if (!orderId) throw new Error('Checkout sin orden.');
  console.log(`Orden de falla: ${orderId}`);

  let scenarioChanged = false;
  try {
    await request(`${simulator}/__admin/scenario`, {
      method: 'PUT',
      headers: simulatorHeaders,
      body: JSON.stringify({ scenario: 'FAIL_FIRST_N', failFirstN: 1 }),
    });
    scenarioChanged = true;
    const payment = await request(`${api}/orders/${orderId}/payments`, {
      method: 'POST',
      headers: {
        ...auth,
        'Content-Type': 'application/json',
        'Idempotency-Key': `qa-failure-payment-${suffix}`,
      },
      body: JSON.stringify({ method: 'CARD', paymentToken: 'tok_qa_failure_visa' }),
    });
    console.log(`Pago inicial: ${payment.status}`);
  } finally {
    if (scenarioChanged) {
      await request(`${simulator}/__admin/scenario`, {
        method: 'PUT',
        headers: simulatorHeaders,
        body: JSON.stringify({ scenario: 'SUCCESS' }),
      });
    }
  }

  let latest;
  for (let attempt = 0; attempt < 24; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 15_000));
    const payments = await request(`${api}/orders/${orderId}/payments`, {
      headers: auth,
    });
    latest = payments[0];
    if (latest?.status === 'APPROVED') break;
  }
  const order = await request(`${api}/orders/${orderId}`, { headers: auth });
  const notifications = await request(
    `${api}/account/notifications?page=1&limit=20`,
    { headers: auth },
  );
  console.log(
    `Pago final: ${latest?.status}; orden: ${order.status}; notificaciones: ${notifications.total}`,
  );
  const paidOrLater = new Set([
    'PAID',
    'PENDING_FISCAL',
    'CONFIRMED',
    'PREPARING',
    'IN_TRANSIT',
    'DELIVERED',
  ]);
  if (latest?.status !== 'APPROVED' || !paidOrLater.has(order.status)) {
    throw new Error('No hubo recuperación automática.');
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
