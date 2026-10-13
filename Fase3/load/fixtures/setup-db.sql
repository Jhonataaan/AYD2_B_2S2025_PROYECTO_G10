-- Usuario dedicado a los fixtures de staging. Ejecutar con sgo_migrate.
SELECT format('CREATE ROLE sgo_load_fixture LOGIN PASSWORD %L', :'role_password')
 WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sgo_load_fixture') \gexec
ALTER ROLE sgo_load_fixture PASSWORD :'role_password';
GRANT CONNECT ON DATABASE sgo TO sgo_load_fixture;
GRANT USAGE ON SCHEMA identity, catalog, inventory TO sgo_load_fixture;

GRANT SELECT ON identity.users, identity.user_roles, identity.customers,
  identity.sessions, catalog.categories, catalog.products, catalog.skus,
  catalog.product_prices, inventory.locations, inventory.inventory_balances,
  inventory.inventory_movements, inventory.reservations,
  inventory.reservation_items TO sgo_load_fixture;

GRANT INSERT ON identity.users, identity.user_roles, identity.customers,
  catalog.products, catalog.skus, catalog.product_prices TO sgo_load_fixture;

GRANT UPDATE ON identity.users, identity.sessions, catalog.products,
  catalog.skus, inventory.inventory_balances,
  inventory.reservations TO sgo_load_fixture;
