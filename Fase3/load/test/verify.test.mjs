// Pruebas de lib/verify.mjs con una base simulada (sin PostgreSQL).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateC1, evaluateC10, evaluateC11, evaluateC12, evaluateC4b, evaluateC6, evaluateC7, RESULT, runVerify, verifyText,
} from '../lib/verify.mjs';

const exported = (traditional, credit) => ({
  metrics: {
    'purchase_steps_ok{endpoint:checkout_payklik}': { values: { count: traditional } },
    'purchase_steps_ok{endpoint:checkout_credit}': { values: { count: credit } },
  },
});

test('C1 compara órdenes por modalidad con k6 y es no verificable sin export', () => {
  assert.equal(evaluateC1({ total: 10, traditional: 8, credit: 2 }, exported(8, 2)).result, RESULT.OK);
  assert.equal(evaluateC1({ total: 10, traditional: 9, credit: 1 }, exported(8, 2)).result, RESULT.FAIL);
  assert.equal(evaluateC1({ total: 10, traditional: 8, credit: 2 }, null).result, RESULT.NOT_VERIFIABLE);
  assert.equal(evaluateC1({ total: 0, traditional: 0, credit: 0 }, exported(0, 0)).result, RESULT.NOT_EXERCISED);
});

test('C4b: unidades pedidas = despachadas + consumidas sin despacho', () => {
  const snapshot = [
    { code: 'T', location_id: 'S1', physical: 175, consumed_pending_fulfillment: 5, coherent: true, available: 170 },
    { code: 'C', location_id: 'S1', physical: 10, consumed_pending_fulfillment: 0, coherent: true, available: 10 },
  ];
  const ok = evaluateC4b(snapshot, [{ code: 'T', ordered: 70 }, { code: 'C', ordered: 0 }], { T: 240, C: 10 });
  assert.equal(ok.result, RESULT.OK, ok.detail); // 240 − 175 + 5 = 70
  assert.equal(evaluateC4b(snapshot, [{ code: 'T', ordered: 71 }], { T: 240, C: 10 }).result, RESULT.FAIL);
  assert.equal(evaluateC4b([], [], { T: 240 }).result, RESULT.NOT_EXERCISED);
});

test('C6: ACTIVE vencidas son FALLA; vigentes (créditos rechazados) no', () => {
  assert.equal(evaluateC6({ reservations: 10, active: 3, expired_active: 0 }).result, RESULT.OK);
  assert.equal(evaluateC6({ reservations: 10, active: 3, expired_active: 1 }).result, RESULT.FAIL);
  assert.equal(evaluateC6({ reservations: 0, active: 0, expired_active: 0 }).result, RESULT.NOT_EXERCISED);
});

test('C7 es no verificable si el usuario SQL no ve el estado de las sesiones', () => {
  assert.equal(evaluateC7({ sessions: 5, hidden: 5, idle: 0 }).result, RESULT.NOT_VERIFIABLE);
  assert.equal(evaluateC7({ sessions: 5, hidden: 0, idle: 0 }).result, RESULT.OK);
  assert.equal(evaluateC7({ sessions: 5, hidden: 0, idle: 1 }).result, RESULT.FAIL);
});

test('C10: órdenes sin solicitud (espera truncada) son no verificables, no OK', () => {
  assert.equal(evaluateC10({ credit: 10, exactly_one: 10, multiple: 0, without: 0 }).result, RESULT.OK);
  assert.equal(evaluateC10({ credit: 10, exactly_one: 7, multiple: 0, without: 3 }).result, RESULT.NOT_VERIFIABLE);
  assert.equal(evaluateC10({ credit: 10, exactly_one: 9, multiple: 1, without: 0 }).result, RESULT.FAIL);
  assert.equal(evaluateC10({ credit: 0, exactly_one: 0, multiple: 0, without: 0 }).result, RESULT.NOT_EXERCISED);
});

test('C11: con 0 aprobadas la obligación por aprobada es NO EJERCITADO, no OK', () => {
  const [a, b, c] = evaluateC11({
    approved: 0, approved_without_one: 0, rejected: 29, rejected_with_obligation: 0, approved_incoherent: 0, rejected_incoherent: 0,
  });
  assert.equal(a.result, RESULT.NOT_EXERCISED);
  assert.equal(b.result, RESULT.OK);
  assert.equal(c.result, RESULT.OK);
  const [, rejected, state] = evaluateC11({
    approved: 1, approved_without_one: 0, rejected: 2, rejected_with_obligation: 1, approved_incoherent: 0, rejected_incoherent: 1,
  });
  assert.equal(rejected.result, RESULT.FAIL);
  assert.equal(state.result, RESULT.FAIL);
});

test('C12: evaluar con un id distinto al de la venta al ERP es FALLA (defecto del id)', () => {
  const [policy, id, erp] = evaluateC12({ decided: 29, without_policy: 0, without_erp_job: 0, id_mismatch: 29 });
  assert.equal(policy.result, RESULT.OK);
  assert.equal(id.result, RESULT.FAIL);
  assert.match(id.detail, /identity\.users\.id/);
  assert.equal(erp.result, RESULT.NOT_VERIFIABLE);
  const [, same] = evaluateC12({ decided: 5, without_policy: 0, without_erp_job: 0, id_mismatch: 0 });
  assert.equal(same.result, RESULT.OK);
  const [none] = evaluateC12({ decided: 0, without_policy: 0, without_erp_job: 0, id_mismatch: 0 });
  assert.equal(none.result, RESULT.NOT_EXERCISED);
});

/** Base simulada: responde según la etiqueta /* verify:Cn *\/ de cada consulta. */
function fakeDb(rows) {
  const seen = [];
  return {
    seen,
    query(sql) {
      const tag = /verify:(C\w+)/.exec(sql)?.[1] ?? (sql.includes('consumed_pending_fulfillment') ? 'stock' : null);
      assert.ok(tag, `consulta sin etiqueta: ${sql.slice(0, 80)}`);
      seen.push(tag);
      return rows[tag];
    },
  };
}

const baseRows = {
  C1: [{ total: 70, traditional: 65, credit: 5 }],
  C2: [{ with_approved: 65, duplicated: 0 }],
  C3: [{ paid: 65, paid_incoherent: 0, credit: 5, credit_with_payments: 0 }],
  stock: [{ code: 'LOAD-ABC123-THROUGHPUT', location_id: 'STORE-01', physical: 175, reserved: 5, available: 170, active_reserved: 0, consumed_pending_fulfillment: 5 }],
  C4b: [{ code: 'LOAD-ABC123-THROUGHPUT', ordered: 70 }],
  C5: [{ orders: 70, duplicated_orders: 0, duplicated_payments: 0 }],
  C6: [{ reservations: 70, active: 0, expired_active: 0 }],
  C7: [{ sessions: 8, hidden: 0, idle: 0 }],
  C8: [{ orders: 70, orders_without_exactly_one: 0, dead_letter: 0 }],
  C9: [{ notifications: 65, duplicated: 0 }],
  C10: [{ credit: 5, exactly_one: 5, multiple: 0, without: 0 }],
  C11: [{ approved: 0, approved_without_one: 0, rejected: 5, rejected_with_obligation: 0, approved_incoherent: 0, rejected_incoherent: 0 }],
  C12: [{ decided: 5, without_policy: 0, without_erp_job: 0, id_mismatch: 5 }],
};
const manifest = {
  created: {
    users: [{ email: 'load-abc123-u00001@example.com' }],
    stock: [{ skuCode: 'LOAD-ABC123-THROUGHPUT', quantity: 240 }],
  },
};

test('runVerify ejecuta todos los chequeos y cuenta las FALLAS', () => {
  const db = fakeDb(baseRows);
  const report = runVerify(db, { runId: 'abc123', manifest, exported: exported(65, 5) });
  assert.deepEqual(report.checks.map((item) => item.id),
    ['C1', 'C2', 'C3', 'C4', 'C4b', 'C5', 'C6', 'C7', 'C8', 'C9', 'C10', 'C11a', 'C11b', 'C11c', 'C12a', 'C12b', 'C12c']);
  // Con el defecto del id, C12b es la única FALLA.
  assert.equal(report.failed, 1);
  assert.equal(report.ok, false);
  assert.equal(report.checks.find((item) => item.id === 'C12b').result, RESULT.FAIL);
  assert.equal(report.checks.find((item) => item.id === 'C11a').result, RESULT.NOT_EXERCISED);
  assert.match(verifyText(report), /1 chequeo\(s\) en FALLA/);
});

test('runVerify sin crédito ni FALLAS termina ok', () => {
  const rows = {
    ...baseRows,
    C1: [{ total: 65, traditional: 65, credit: 0 }],
    C3: [{ paid: 65, paid_incoherent: 0, credit: 0, credit_with_payments: 0 }],
    C4b: [{ code: 'LOAD-ABC123-THROUGHPUT', ordered: 65 }],
    stock: [{ ...baseRows.stock[0], physical: 175, reserved: 0, available: 175, consumed_pending_fulfillment: 0 }],
    C10: [{ credit: 0, exactly_one: 0, multiple: 0, without: 0 }],
    C11: [{ approved: 0, approved_without_one: 0, rejected: 0, rejected_with_obligation: 0, approved_incoherent: 0, rejected_incoherent: 0 }],
    C12: [{ decided: 0, without_policy: 0, without_erp_job: 0, id_mismatch: 0 }],
  };
  const report = runVerify(fakeDb(rows), { runId: 'abc123', manifest, exported: exported(65, 0) });
  assert.equal(report.ok, true, verifyText(report));
  assert.equal(report.checks.find((item) => item.id === 'C10').result, RESULT.NOT_EXERCISED);
});
