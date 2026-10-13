import { CreateModuleSchemas1789002602325 } from './1789002602325-create-module-schemas.js';
import { CreateIdentityTables1789002700000 } from './1789002700000-create-identity-tables.js';
import { CreateCatalogTables1789002800000 } from './1789002800000-create-catalog-tables.js';
import { CreateCartTables1789002900000 } from './1789002900000-create-cart-tables.js';
import { CreateSupportTables1789003000000 } from './1789003000000-create-support-tables.js';
import { AddSessionTokenFamily1789003100000 } from './1789003100000-add-session-token-family.js';
import { CompleteSessionRotationColumns1789003200000 } from './1789003200000-complete-session-rotation-columns.js';
import { CreateInventoryTables1789003300000 } from './1789003300000-create-inventory-tables.js';
import { CreateOrderTables1789003400000 } from './1789003400000-create-order-tables.js';
import { CreateOutboxEvents1789003400000 } from './1789003400000-create-outbox-events.js';
import { UpgradeOutboxEventsToJobs1789003500000 } from './1789003500000-upgrade-outbox-events-to-jobs.js';
import { AddOutboxReprocessSupport1789003600000 } from './1789003600000-add-outbox-reprocess-support.js';
import { CreateNotificationTables1789003700000 } from './1789003700000-create-notification-tables.js';
import { CreateCheckoutAndOutboxTables1789003500000 } from './1789003500000-create-checkout-and-outbox-tables.js';
import { CreatePaymentTables1789003800000 } from './1789003800000-create-payment-tables.js';
import { CreatePaymentReconciliationTables1789003900000 } from './1789003900000-create-payment-reconciliation-tables.js';
import { AddPaymentAuditIndexes1789004000000 } from './1789004000000-add-payment-audit-indexes.js';

import { CreateBillingInvoiceTables1789004000000 } from './1789004000000-create-billing-invoice-tables.js';
import { CreateReservationTables1789004100000 } from './1789004100000-create-reservation-tables.js';
import { CreatePosDeliveryTables1789004200000 } from './1789004200000-create-pos-delivery-tables.js';
import { CreateErpExportTables1789004300000 } from './1789004300000-create-erp-export-tables.js';
import { CreateIncidentTables1789004400000 } from './1789004400000-create-incident-tables.js';
import { CreateShipmentTables1789004400000 } from './1789004400000-create-shipment-tables.js';
import { AllowSystemInventoryMovements1789004500000 } from './1789004500000-allow-system-inventory-movements.js';
import { UpdateCatalogProductImages1789004600000 } from './1789004600000-update-catalog-product-images.js';
import { AddIncidentItemInventoryMovement1789004700000 } from './1789004700000-add-incident-item-inventory-movement.js';
import { AddCreditPendingOrderStatus1789004800000 } from './1789004800000-add-credit-pending-order-status.js';
import { CreateCreditTables1789005000000 } from './1789005000000-create-credit-tables.js';
import { NotifyNotificationHistoryChanges1789005100000 } from './1789005100000-notify-notification-history-changes.js';
import { CreateErpSimulatorHistory1789005200000 } from './1789005200000-create-erp-simulator-history.js';

export const MODULE_MIGRATIONS = [
  CreateModuleSchemas1789002602325,
  CreateIdentityTables1789002700000,
  CreateCatalogTables1789002800000,
  CreateCartTables1789002900000,
  CreateSupportTables1789003000000,
  AddSessionTokenFamily1789003100000,
  CompleteSessionRotationColumns1789003200000,
  CreateInventoryTables1789003300000,
  CreateOrderTables1789003400000,
  CreateOutboxEvents1789003400000,
  UpgradeOutboxEventsToJobs1789003500000,
  CreateCheckoutAndOutboxTables1789003500000,
  AddOutboxReprocessSupport1789003600000,
  CreateNotificationTables1789003700000,
  CreatePaymentTables1789003800000,
  CreatePaymentReconciliationTables1789003900000,
  CreateBillingInvoiceTables1789004000000,
  AddPaymentAuditIndexes1789004000000,
  CreateReservationTables1789004100000,
  CreatePosDeliveryTables1789004200000,
  CreateErpExportTables1789004300000,
  CreateIncidentTables1789004400000,
  CreateShipmentTables1789004400000,
  AllowSystemInventoryMovements1789004500000,
  UpdateCatalogProductImages1789004600000,
  AddIncidentItemInventoryMovement1789004700000,
  AddCreditPendingOrderStatus1789004800000,
  CreateCreditTables1789005000000,
  NotifyNotificationHistoryChanges1789005100000,
  CreateErpSimulatorHistory1789005200000,
];

export {
  CreateErpSimulatorHistory1789005200000,
  NotifyNotificationHistoryChanges1789005100000,
  CreateModuleSchemas1789002602325,
  CreateIdentityTables1789002700000,
  CreateCatalogTables1789002800000,
  CreateCartTables1789002900000,
  CreateSupportTables1789003000000,
  AddSessionTokenFamily1789003100000,
  CompleteSessionRotationColumns1789003200000,
  CreateInventoryTables1789003300000,
  CreateOrderTables1789003400000,
  CreateOutboxEvents1789003400000,
  UpgradeOutboxEventsToJobs1789003500000,
  AddOutboxReprocessSupport1789003600000,
  CreateNotificationTables1789003700000,
  CreateCheckoutAndOutboxTables1789003500000,
  CreatePaymentTables1789003800000,
  CreatePaymentReconciliationTables1789003900000,
  CreateBillingInvoiceTables1789004000000,
  AddPaymentAuditIndexes1789004000000,
  CreateReservationTables1789004100000,
  CreatePosDeliveryTables1789004200000,
  CreateErpExportTables1789004300000,
  CreateIncidentTables1789004400000,
  CreateShipmentTables1789004400000,
  AllowSystemInventoryMovements1789004500000,
  UpdateCatalogProductImages1789004600000,
  AddIncidentItemInventoryMovement1789004700000,
  AddCreditPendingOrderStatus1789004800000,
  CreateCreditTables1789005000000,
};
