-- Row Level Security tests. Run after auth_stub.sql, schema.sql, seed.sql on plain Postgres:
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/rls_test.sql
-- Any failed check raises an exception and stops the run.
grant usage on schema public to authenticated;

insert into auth.users values
  ('00000000-0000-0000-0000-00000000000a', 'admin@demo.test', now()),
  ('00000000-0000-0000-0000-00000000000d', 'disp@demo.test', now()),
  ('00000000-0000-0000-0000-00000000000c', 'lina@demo.test', now()),
  ('00000000-0000-0000-0000-0000000000b1', 'owner@rival.test', now()),
  ('00000000-0000-0000-0000-0000000000e1', 'invited@demo.test', now()),
  ('00000000-0000-0000-0000-0000000000e2', 'unconfirmed@demo.test', null);
insert into profiles (id, org_id, email, full_name, role, customer_id) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-4000-8000-000000000001', 'admin@demo.test', 'Admin', 'admin', null),
  ('00000000-0000-0000-0000-00000000000d', '00000000-0000-4000-8000-000000000001', 'disp@demo.test', 'Disp', 'dispatcher', null),
  ('00000000-0000-0000-0000-00000000000c', '00000000-0000-4000-8000-000000000001', 'lina@demo.test', 'Lina', 'customer', 'CUS-003');

set role authenticated;

create function pg_temp.as_user(uid text) returns void language sql as $$ select set_config('request.jwt.claim.sub', uid, false) $$;
create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if not ok then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create function pg_temp.blocked(stmt text) returns boolean language plpgsql as $$
declare n int;
begin execute stmt; get diagnostics n = row_count; return n = 0;
exception when insufficient_privilege or check_violation or others then return true; end $$;
create function pg_temp.raises(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return true; end $$;

-- ── customer
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect((select count(*) from shipments where customer_id <> 'CUS-003') = 0, 'customer sees only own shipments');
select pg_temp.expect((select count(*) from shipments) > 0, 'customer sees some shipments');
select pg_temp.expect((select count(*) from vehicles) = 0, 'customer cannot see vehicles');
select pg_temp.expect((select count(*) from invoices where customer_id <> 'CUS-003') = 0, 'customer sees only own invoices');
select pg_temp.expect((select count(*) from deliveries) > 0 and (select count(*) from deliveries where customer_id <> 'CUS-003') = 0, 'customer sees only own deliveries');
select pg_temp.expect(pg_temp.blocked($$update deliveries set status = 'Delivered'$$), 'customer cannot change deliveries');
select pg_temp.expect((select count(*) from districts) > 0 and pg_temp.blocked($$update districts set access = 'easy'$$), 'customer can read districts but not change them');
select pg_temp.expect((select count(*) from customers) = 1, 'customer sees only own customer record');
select pg_temp.expect((select count(*) from audit_log) = 0, 'customer cannot read activity log');
select pg_temp.expect((select count(*) from products) > 0 and (select count(*) from products where customer_id <> 'CUS-003') = 0, 'customer sees only own products');
select pg_temp.expect((select count(*) from stock s where not exists (select 1 from products p where p.id = s.product_id and p.customer_id = 'CUS-003')) = 0, 'customer sees only own stock');
select pg_temp.expect((select count(*) from locations) = 0, 'customer cannot see storage locations');
select pg_temp.expect(pg_temp.blocked($$update stock set quantity = 1$$), 'customer cannot change stock');
select pg_temp.expect(pg_temp.blocked($$insert into products (id, customer_id, sku, name) values ('PRD-C1', 'CUS-003', 'X', 'X')$$), 'customer cannot add products');
select pg_temp.expect((select count(*) from receipts where customer_id <> 'CUS-003') = 0, 'customer sees only own receipts');
select pg_temp.expect(pg_temp.raises($$select complete_receipt('RCV-002')$$), 'customer cannot complete receipts');
select pg_temp.expect((select count(*) from orders where customer_id <> 'CUS-003') = 0 and (select count(*) from picks) = 0, 'customer sees only own orders, no pick lists');
select pg_temp.expect(pg_temp.raises($$select ship_order('ORD-001', 'SHP-C9', '[]', null)$$), 'customer cannot ship orders');
-- customer portal: dispatch requests
insert into orders (id, customer_id, warehouse_id, status, destination) values ('ORD-C1', 'CUS-003', 'WH-RUH', 'Open', 'Jeddah'), ('ORD-C2', 'CUS-003', 'WH-RUH', 'Open', 'Dammam');
insert into order_lines (id, order_id, product_id, quantity) values ('ORD-C1/1', 'ORD-C1', 'PRD-004', 120), ('ORD-C2/1', 'ORD-C2', 'PRD-005', 50);
select pg_temp.expect((select count(*) from orders where id like 'ORD-C%') = 2 and (select count(*) from order_lines where order_id like 'ORD-C%') = 2, 'customer can request a dispatch of own goods');
select pg_temp.expect(pg_temp.blocked($$insert into order_lines (id, order_id, product_id, quantity) values ('ORD-C1/2', 'ORD-C1', 'PRD-001', 5)$$), 'customer cannot order another customer''s product');
select pg_temp.expect(pg_temp.blocked($$insert into orders (id, customer_id, warehouse_id, status, destination) values ('ORD-C3', 'CUS-001', 'WH-RUH', 'Open', 'Jeddah')$$), 'customer cannot order for another customer');
select pg_temp.expect(pg_temp.blocked($$insert into orders (id, customer_id, warehouse_id, status, destination) values ('ORD-C4', 'CUS-003', 'WH-RUH', 'Picking', 'Jeddah')$$), 'customer cannot create an order already picking');
select pg_temp.expect(not pg_temp.blocked($$update order_lines set quantity = 100 where id = 'ORD-C1/1'$$), 'customer can change an open request');
select pg_temp.expect(pg_temp.blocked($$update orders set status = 'Shipped' where id = 'ORD-C1'$$), 'customer cannot mark an order shipped');
select pg_temp.expect(not pg_temp.blocked($$update orders set status = 'Cancelled' where id = 'ORD-C1'$$), 'customer can cancel an open request');
select pg_temp.expect(pg_temp.blocked($$update orders set destination = 'Riyadh' where id = 'ORD-C1'$$), 'cancelled request is closed to the customer');
select pg_temp.expect((select count(*) from warehouses) > 0 and (select count(*) from warehouses) = (select count(distinct w) from my_warehouses() w), 'customer sees only warehouses holding their goods or orders');
-- customer portal: storage and rates
select pg_temp.expect((select count(*) from service_rates) = 0, 'customer cannot see service rates');
select pg_temp.expect((select count(*) from storage_days) > 0 and (select count(*) from storage_days where customer_id <> 'CUS-003') = 0, 'customer sees only own storage days');
select pg_temp.expect(pg_temp.blocked($$insert into storage_days (id, day, customer_id, pallets) values ('x', current_date, 'CUS-003', 1)$$), 'customer cannot write storage days');
select pg_temp.expect(pg_temp.raises($$select record_storage_day()$$), 'customer cannot record storage');
select pg_temp.expect(pg_temp.raises($$select record_storage_all()$$), 'users cannot record storage for every company');
select pg_temp.expect(pg_temp.raises($$select record_storage('00000000-0000-4000-8000-000000000001', current_date)$$), 'users cannot call the internal storage function');
-- operations
select pg_temp.expect((select count(*) from movements m where not exists (select 1 from products p where p.id = m.product_id and p.customer_id = 'CUS-003')) = 0, 'customer sees only movements of own goods');
select pg_temp.expect((select count(*) from counts) = 0 and pg_temp.raises($$select complete_count('CNT-001')$$), 'customer cannot see or complete counts');
select pg_temp.expect(pg_temp.blocked($$insert into movements (product_id, location_id, delta, reason) values ('PRD-004', 'WH-RUH/A-04', 5, 'adjust')$$), 'customer cannot write movements');
insert into shipments (id, customer_id, customer, origin, destination, mode, weight_kg) values ('SHP-T1', 'CUS-003', 'Gulf Pharma', 'Riyadh', 'Jeddah', 'Road', 10);
select pg_temp.expect((select org_id from shipments where id = 'SHP-T1') = '00000000-0000-4000-8000-000000000001', 'booking gets org_id from default');
select pg_temp.expect(pg_temp.blocked($$insert into shipments (id, customer_id, customer, origin, destination, status, mode, weight_kg) values ('SHP-T2','CUS-003','x','Riyadh','Jeddah','Delivered','Road',1)$$), 'customer cannot insert non-pending');
select pg_temp.expect(pg_temp.blocked($$insert into shipments (id, customer_id, customer, origin, destination, mode, weight_kg) values ('SHP-T3','CUS-001','x','Riyadh','Jeddah','Road',1)$$), 'customer cannot book for another customer');
select pg_temp.expect(pg_temp.blocked($$update shipments set status = 'Delivered' where id = 'SHP-T1'$$), 'customer cannot change status');
select pg_temp.expect(pg_temp.blocked($$update invoices set status = 'Paid'$$), 'customer cannot pay invoices');
select pg_temp.expect(pg_temp.blocked($$update profiles set role = 'admin'$$), 'customer cannot promote self');

-- ── dispatcher
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
select pg_temp.expect((select count(*) from vehicles) = 14, 'dispatcher sees fleet');
select pg_temp.expect((select count(*) from invoices) = 0, 'dispatcher cannot see invoices');
select pg_temp.expect((select count(*) from deliveries where customer_id <> 'CUS-003') > 0, 'dispatcher sees all deliveries');
select pg_temp.expect(not pg_temp.blocked($$update districts set access = 'hard' where id = 'RUH-OLAYA'$$), 'dispatcher can set district access');
insert into deliveries (id, customer_id, city, district_id, reference) values ('DLV-T1', 'CUS-003', 'Riyadh', 'RUH-OLAYA', 'PCL-T1');
select pg_temp.expect(pg_temp.raises($$update deliveries set status = 'Assigned' where id = 'DLV-T1'$$), 'a stop on a route needs a driver and a day');
select pg_temp.expect(not pg_temp.blocked($$update deliveries set status = 'NoAnswer', driver_id = 'DRV-001', day = current_date, next_attempt_at = now() + interval '2 hours',
  attempts = '[{"at": "2026-12-15T09:00:00Z", "result": "no_answer", "driverId": "DRV-001"}]' where id = 'DLV-T1'$$), 'dispatcher records a visit with no answer');
select pg_temp.expect((select jsonb_array_length(attempts) from deliveries where id = 'DLV-T1') = 1, 'visits are kept on the stop');
select pg_temp.expect(pg_temp.raises($$select credit_invoice('INV-2026101', 'CN-D1', gen_random_uuid(), 99, now(), 'x')$$), 'dispatcher cannot issue credit notes');
select pg_temp.expect(not pg_temp.blocked($$update vehicles set status = 'Available' where id = 'TRK-113'$$), 'dispatcher can update vehicles');
select pg_temp.expect(pg_temp.blocked($$update customers set city = 'X'$$), 'dispatcher cannot edit customers');
select pg_temp.expect(pg_temp.blocked($$update rate_cards set per_kg = 9$$), 'dispatcher cannot edit rates');
select pg_temp.expect(pg_temp.blocked($$insert into vehicles (id, plate, type, capacity_kg) values ('TRK-D1', 'X 1', 'Van', 1000)$$), 'dispatcher cannot add vehicles');
select pg_temp.expect(pg_temp.blocked($$delete from vehicles where id = 'TRK-114'$$), 'dispatcher cannot delete vehicles');
select pg_temp.expect(pg_temp.blocked($$update drivers set phone = '0'$$), 'dispatcher cannot edit drivers');
select pg_temp.expect(pg_temp.blocked($$insert into warehouses (id, name, city, capacity_pallets) values ('WH-D1', 'X', 'Riyadh', 10)$$), 'dispatcher cannot add warehouses');
select pg_temp.expect((select count(*) from stock) = 56, 'dispatcher sees all stock');
insert into products (id, customer_id, sku, name, units_per_pallet) values ('PRD-D1', 'CUS-001', 'DSP-1', 'Dispatcher item', 10);
insert into stock (id, product_id, location_id, quantity) values ('PRD-D1@WH-RUH/D-10', 'PRD-D1', 'WH-RUH/D-10', 25);
select pg_temp.expect(not pg_temp.blocked($$update stock set quantity = 30 where id = 'PRD-D1@WH-RUH/D-10'$$), 'dispatcher can adjust stock');
select pg_temp.expect(pg_temp.blocked($$insert into locations (id, warehouse_id, code) values ('WH-RUH/Z-01', 'WH-RUH', 'Z-01')$$), 'dispatcher cannot add locations');
select pg_temp.expect(pg_temp.blocked($$delete from products where id = 'PRD-D1'$$), 'product with stock cannot be deleted');
select pg_temp.expect(pg_temp.blocked($$insert into stock (id, product_id, location_id, quantity) values ('x', 'PRD-D1', 'WH-RUH/D-09', -1)$$), 'negative stock is rejected');
select pg_temp.expect((select count(*) from audit_log where entity = 'stock' and entity_id = 'PRD-D1@WH-RUH/D-10') = 0, 'only admins read the log (dispatcher sees none)');
-- receiving
select pg_temp.expect((select count(*) from receipts) = 4, 'dispatcher sees receipts');
select complete_receipt('RCV-002');
select pg_temp.expect((select status from receipts where id = 'RCV-002') = 'Completed', 'completing closes the receipt');
select pg_temp.expect((select quantity from stock where id = 'PRD-008@WH-DOH/B-09') = 450, 'completing puts good stock away');
select pg_temp.expect(pg_temp.raises($$select complete_receipt('RCV-002')$$), 'a receipt cannot be completed twice');
insert into receipts (id, customer_id, warehouse_id) values ('RCV-T1', 'CUS-007', 'WH-RUH');
insert into receipt_lines (id, receipt_id, product_id, expected_qty, received_qty, damaged_qty) values ('RCV-T1/1', 'RCV-T1', 'PRD-011', 48, 50, 2);
select pg_temp.expect(pg_temp.raises($$select complete_receipt('RCV-T1')$$), 'received lines need a location');
update receipt_lines set location_id = 'WH-DOH/B-10' where id = 'RCV-T1/1';
select pg_temp.expect(pg_temp.raises($$select complete_receipt('RCV-T1')$$), 'location must be in the receipt warehouse');
select pg_temp.expect((select status from receipts where id = 'RCV-T1') = 'Expected', 'a failed completion changes nothing');
update receipt_lines set location_id = 'WH-RUH/D-09' where id = 'RCV-T1/1';
select pg_temp.expect(pg_temp.blocked($$update receipt_lines set damaged_qty = 60 where id = 'RCV-T1/1'$$), 'damaged cannot exceed received');
select complete_receipt('RCV-T1');
select pg_temp.expect((select quantity from stock where id = 'PRD-011@WH-RUH/D-09') = 48, 'damaged units stay out of stock');

-- dispatch
select pg_temp.expect((select count(*) from orders) = 5 and (select count(*) from picks) > 0, 'dispatcher sees orders (with customer requests) and pick lists');
select pg_temp.expect(pg_temp.raises($$select ship_order('ORD-001', 'SHP-D9', '[]', null)$$), 'nothing picked: cannot ship');
select pg_temp.expect(pg_temp.raises($$select ship_order('ORD-002', 'SHP-D9', '[]', null)$$), 'open order (no pick list) cannot ship');
create temp table before_ship as select s.id, s.quantity from stock s;
update picks set picked_qty = quantity where line_id like 'ORD-001/%';
update picks set picked_qty = quantity - 5 where id = (select min(id) from picks where line_id like 'ORD-001/%');
select pg_temp.expect(ship_order('ORD-001', 'SHP-D1', '[{"label":"Order created"}]', '2026-12-20') = 'SHP-D1', 'ship_order returns the shipment id');
select pg_temp.expect((select status from orders where id = 'ORD-001') = 'Shipped' and (select shipment_id from orders where id = 'ORD-001') = 'SHP-D1', 'shipping closes the order');
select pg_temp.expect((select count(*) from picks p join order_lines l on l.id = p.line_id
  where l.order_id = 'ORD-001' and coalesce((select quantity from stock s where s.product_id = l.product_id and s.location_id = p.location_id), 0)
    <> (select b.quantity from before_ship b where b.id = l.product_id || '@' || p.location_id) - p.picked_qty) = 0, 'shipping takes exactly the picked units out of stock');
select pg_temp.expect((select origin from shipments where id = 'SHP-D1') = 'Riyadh' and (select status from shipments where id = 'SHP-D1') = 'Pending'
  and (select pieces from shipments where id = 'SHP-D1') = (select sum(picked_qty) from picks where line_id like 'ORD-001/%')
  and (select customer_id from shipments where id = 'SHP-D1') = (select customer_id from orders where id = 'ORD-001'), 'shipping creates the outbound shipment');
select pg_temp.expect(pg_temp.raises($$select ship_order('ORD-001', 'SHP-D2', '[]', null)$$), 'cannot ship an order twice');
insert into orders (id, customer_id, warehouse_id, status, destination) values ('ORD-T1', 'CUS-001', 'WH-RUH', 'Picking', 'Jeddah');
insert into order_lines (id, order_id, product_id, quantity) values ('ORD-T1/1', 'ORD-T1', 'PRD-D1', 50);
insert into picks (id, line_id, location_id, quantity, picked_qty) values ('ORD-T1/1@WH-RUH/D-10', 'ORD-T1/1', 'WH-RUH/D-10', 50, 50);
select pg_temp.expect(pg_temp.raises($$select ship_order('ORD-T1', 'SHP-D3', '[]', null)$$), 'not enough stock: cannot ship');
select pg_temp.expect((select quantity from stock where id = 'PRD-D1@WH-RUH/D-10') = 30 and (select status from orders where id = 'ORD-T1') = 'Picking'
  and not exists (select 1 from shipments where id = 'SHP-D3'), 'failed shipping changes nothing');
select pg_temp.expect(pg_temp.blocked($$update picks set picked_qty = 51 where id = 'ORD-T1/1@WH-RUH/D-10'$$), 'cannot pick more than listed');
select pg_temp.expect(pg_temp.blocked($$delete from products where id = 'PRD-D1'$$), 'product on an order cannot be deleted');
-- customer requests reach the warehouse; once picking starts the customer can no longer change them
select pg_temp.expect((select count(*) from orders where id = 'ORD-C2' and status = 'Open') = 1, 'staff see customer requests');
update orders set status = 'Picking' where id = 'ORD-C2';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect(pg_temp.blocked($$update orders set destination = 'Riyadh' where id = 'ORD-C2'$$) and pg_temp.blocked($$update order_lines set quantity = 1 where id = 'ORD-C2/1'$$), 'customer cannot change an order being picked');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
-- storage snapshot
select pg_temp.expect(record_storage_day() > 0, 'staff record today''s storage');
select pg_temp.expect((select pallets from storage_days where customer_id = 'CUS-003' and day = (now() at time zone 'Asia/Riyadh')::date)
  = (select sum(ceil(s.quantity::numeric / p.units_per_pallet)) from stock s join products p on p.id = s.product_id where p.customer_id = 'CUS-003'), 'storage counts pallets per stock row');
create temp table peak as select customer_id, pallets from storage_days where day = (now() at time zone 'Asia/Riyadh')::date;
update stock set quantity = 1 where product_id = 'PRD-004';
select record_storage_day();
select pg_temp.expect((select count(*) from storage_days d join peak p using (customer_id) where d.day = (now() at time zone 'Asia/Riyadh')::date and d.pallets <> p.pallets) = 0
  and (select count(*) from storage_days where day = (now() at time zone 'Asia/Riyadh')::date) = (select count(*) from peak), 'recording again keeps the day''s peak, no duplicates');
select pg_temp.expect((select count(*) from service_rates) = 3, 'staff see service rates');
select pg_temp.expect(pg_temp.blocked($$update service_rates set rate = 9$$), 'dispatcher cannot change service rates');
-- operations: lots and expiry
select pg_temp.expect((select count(*) from movements where reason = 'receipt' and ref = 'RCV-002' and delta > 0) >= 1, 'completing a receipt records receipt movements');
select pg_temp.expect((select coalesce(sum(delta), 0) from movements where reason = 'shipment' and ref = 'ORD-001') = -(select sum(picked_qty) from picks where line_id like 'ORD-001/%'), 'shipping records the picked units as movements');
insert into products (id, customer_id, sku, name, units_per_pallet, track_lots, barcode) values ('PRD-L1', 'CUS-001', 'LOT-1', 'Lot item', 10, true, '6290000000017');
select pg_temp.expect(pg_temp.blocked($$insert into products (id, customer_id, sku, name, barcode) values ('PRD-L2', 'CUS-001', 'LOT-2', 'Dup barcode', '6290000000017')$$), 'barcodes are unique');
insert into receipts (id, customer_id, warehouse_id, status, expected_at) values ('RCV-L1', 'CUS-001', 'WH-RUH', 'Receiving', current_date);
insert into receipt_lines (id, receipt_id, product_id, expected_qty, received_qty, location_id) values ('RCV-L1/1', 'RCV-L1', 'PRD-L1', 40, 40, 'WH-RUH/D-09');
select pg_temp.expect(pg_temp.raises($$select complete_receipt('RCV-L1')$$), 'lot-tracked goods need a lot number');
update receipt_lines set lot = 'L1', expires_on = '2027-01-31' where id = 'RCV-L1/1';
insert into receipt_lines (id, receipt_id, product_id, expected_qty, received_qty, location_id, lot, expires_on) values ('RCV-L1/2', 'RCV-L1', 'PRD-L1', 20, 20, 'WH-RUH/D-09', 'L2', '2027-03-31');
select complete_receipt('RCV-L1');
select pg_temp.expect((select quantity from stock where id = 'PRD-L1@WH-RUH/D-09#L1') = 40 and (select expires_on from stock where id = 'PRD-L1@WH-RUH/D-09#L1') = '2027-01-31'
  and (select quantity from stock where id = 'PRD-L1@WH-RUH/D-09#L2') = 20, 'each lot is its own stock row, with its expiry');
select pg_temp.expect(stock_key('P', 'WH/A-01', null) = 'P@WH/A-01' and stock_key('P', 'WH/A-01', 'X') = 'P@WH/A-01#X', 'stock keys');
-- operations: cycle count
insert into counts (id, warehouse_id, zone) values ('CNT-T1', 'WH-RUH', 'D-1');
insert into count_lines (id, count_id, location_id, product_id, expected_qty) values ('CNT-T1/1', 'CNT-T1', 'WH-RUH/D-10', 'PRD-D1', 30);
select pg_temp.expect(pg_temp.raises($$select complete_count('CNT-T1')$$), 'every line must be counted');
update count_lines set counted_qty = 27 where id = 'CNT-T1/1';
insert into count_lines (id, count_id, location_id, product_id, lot, expected_qty, counted_qty) values ('CNT-T1/2', 'CNT-T1', 'WH-RUH/D-10', 'PRD-L1', 'L1', 0, 4);
select pg_temp.expect(pg_temp.blocked($$insert into count_lines (id, count_id, location_id, product_id, lot, counted_qty) values ('CNT-T1/3', 'CNT-T1', 'WH-RUH/D-10', 'PRD-L1', 'L1', 1)$$), 'one line per item in a count');
select pg_temp.expect(complete_count('CNT-T1') = 2, 'completing a count applies the differences');
select pg_temp.expect((select quantity from stock where id = 'PRD-D1@WH-RUH/D-10') = 27 and (select quantity from stock where id = 'PRD-L1@WH-RUH/D-10#L1') = 4, 'stock is set to the counted quantities');
select pg_temp.expect((select string_agg(delta::text, ',' order by delta) from movements where reason = 'count' and ref = 'CNT-T1') = '-3,4', 'count differences are recorded as movements');
select pg_temp.expect((select status from counts where id = 'CNT-T1') = 'Completed' and pg_temp.raises($$select complete_count('CNT-T1')$$), 'a count completes once');
select pg_temp.expect(pg_temp.blocked($$update movements set delta = 1$$) and pg_temp.blocked($$delete from movements$$), 'movements cannot be changed or deleted');

-- ── admin
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect(not pg_temp.blocked($$update service_rates set rate = 1.1 where code = 'storage'$$), 'admin can change service rates');
select pg_temp.expect((select count(*) from audit_log where entity = 'rate' and entity_id = 'storage') = 1, 'service rate change is logged');
insert into invoices (id, customer_id, shipment_ids, due_at, subtotal, vat, total, period_from, period_to, service_lines)
  values ('INV-S1', 'CUS-003', '{}', now() + interval '30 days', 10, 1.5, 11.5, '2026-12-01', '2026-12-10', '[{"code": "storage", "quantity": 10, "rate": 1, "amount": 10}]');
select pg_temp.expect((select service_lines -> 0 ->> 'code' from invoices where id = 'INV-S1') = 'storage', 'invoices hold warehouse service lines');
select pg_temp.expect((select count(*) from invoices where id <> 'INV-S1') = 7, 'admin sees invoices');
-- e-invoicing (ZATCA)
select pg_temp.expect((select icv from invoices where id = 'INV-S1') = 8 and (select uuid from invoices where id = 'INV-S1') is not null, 'new invoice gets the next counter and a UUID');
select pg_temp.expect((select count(*) from invoices where seller ->> 'vatNumber' = '310123456700003') = 7, 'seed invoices carry the seller details');
select pg_temp.expect(pg_temp.raises($$insert into invoices (id, customer_id, shipment_ids, due_at, subtotal, vat, total, icv) values ('INV-S2', 'CUS-003', '{}', now(), 1, 0.15, 1.15, 1)$$), 'invoice counter is unique');
select pg_temp.expect(pg_temp.raises($$update invoices set total = 1 where id = 'INV-S1'$$), 'issued invoice amounts cannot change');
select pg_temp.expect(pg_temp.raises($$update invoices set buyer = '{}' where id = 'INV-S1'$$), 'issued invoice buyer cannot change');
select pg_temp.expect(pg_temp.raises($$delete from invoices where id = 'INV-S1'$$), 'issued invoices cannot be deleted');
select pg_temp.expect(not pg_temp.blocked($$update invoices set status = 'Paid', paid_at = now() where id = 'INV-S1'$$)
  and not pg_temp.blocked($$update invoices set status = 'Unpaid', paid_at = null where id = 'INV-S1'$$), 'payment status can still change');
select pg_temp.expect(pg_temp.raises($$update invoices set status = 'Credited' where id = 'INV-S1'$$), 'an invoice is cancelled only with a credit note');
select pg_temp.expect(pg_temp.raises($$insert into invoices (id, customer_id, shipment_ids, due_at, subtotal, vat, total, kind, original_id, reason, status) values ('CN-X', 'CUS-003', '{}', now(), 1, 0.15, 1.15, 'credit', 'INV-S1', 'x', 'Issued')$$), 'credit notes cannot be inserted directly');
select pg_temp.expect(pg_temp.raises($$select credit_invoice('INV-S1', 'CN-T1', gen_random_uuid(), 9, now(), ' ')$$), 'a credit note needs a reason');
select pg_temp.expect(pg_temp.raises($$select credit_invoice('INV-S1', 'CN-T1', gen_random_uuid(), 9, now() - interval '1 day', 'Wrong rate')$$), 'a credit note is dated now');
select credit_invoice('INV-S1', 'CN-T1', gen_random_uuid(), 9, now(), 'Wrong rate');
select pg_temp.expect((select status from invoices where id = 'INV-S1') = 'Credited'
  and (select kind || status || original_id || total from invoices where id = 'CN-T1') = 'creditIssuedINV-S111.5', 'credit note cancels the invoice in full');
select pg_temp.expect(pg_temp.raises($$select credit_invoice('INV-S1', 'CN-T2', gen_random_uuid(), 10, now(), 'Again')$$), 'an invoice is credited once');
select pg_temp.expect(pg_temp.raises($$update invoices set status = 'Paid' where id = 'INV-S1'$$) and pg_temp.raises($$update invoices set status = 'Paid' where id = 'CN-T1'$$), 'credited invoices and credit notes are closed');
select pg_temp.expect((select count(*) from audit_log where entity = 'invoice' and entity_id = 'CN-T1') = 1, 'credit note is logged');
select pg_temp.expect((select count(*) from profiles) = 3, 'admin sees team');
select pg_temp.expect(pg_temp.blocked($$update profiles set role = 'dispatcher' where id = auth.uid()$$), 'admin cannot change own role');
select pg_temp.expect(not pg_temp.blocked($$update profiles set role = 'admin' where email = 'disp@demo.test'$$), 'admin can change others role');
update profiles set role = 'dispatcher' where email = 'disp@demo.test';
update rate_cards set per_kg = 0.4 where mode = 'Road';
select pg_temp.expect((select count(*) from audit_log where entity = 'rate' and changes ? 'per_kg') = 1, 'trigger logged rate change with diff');
select pg_temp.expect((select actor_name from audit_log where entity = 'rate' limit 1) = 'Admin', 'trigger recorded actor');
select pg_temp.expect((select count(*) from audit_log where entity = 'vehicle' and entity_id = 'TRK-113') = 1, 'dispatcher vehicle change was logged');
insert into drivers (id, name, phone, license) values ('DRV-T1', 'Test Driver', '+966', 'Heavy');
insert into vehicles (id, plate, type, capacity_kg, base, driver_id) values ('TRK-T1', 'T 1', 'Van', 1200, 'Riyadh', 'DRV-T1');
insert into warehouses (id, name, city, capacity_pallets) values ('WH-T1', 'Test DC', 'Riyadh', 100);
update warehouses set used_pallets = 40 where id = 'WH-T1';
select pg_temp.expect((select count(*) from audit_log where entity = 'driver' and entity_id = 'DRV-T1') = 1, 'driver changes are logged');
select pg_temp.expect((select count(*) from audit_log where entity = 'warehouse' and entity_id = 'WH-T1') = 2, 'warehouse changes are logged');
delete from drivers where id = 'DRV-T1';
select pg_temp.expect((select driver_id from vehicles where id = 'TRK-T1') is null, 'deleting a driver unassigns their vehicle');
select pg_temp.expect(not pg_temp.blocked($$delete from vehicles where id = 'TRK-T1'$$), 'admin can delete vehicles');
select pg_temp.expect(not pg_temp.blocked($$delete from warehouses where id = 'WH-T1'$$), 'admin can delete warehouses');
select pg_temp.expect((select count(*) from audit_log where entity = 'stock' and entity_id = 'PRD-D1@WH-RUH/D-10' and action = 'UPDATE' and changes ? 'quantity' and not changes ? 'updated_at') = 2, 'stock change logged without updated_at noise');
select pg_temp.expect((select count(*) from audit_log where entity = 'receipt' and entity_id = 'RCV-002' and changes ? 'status') = 1, 'receipt completion is logged');
select pg_temp.expect(pg_temp.raises($$delete from warehouses where id = 'WH-DOH'$$) or (select count(*) from warehouses where id = 'WH-DOH') = 1, 'warehouse with receipts is kept');
insert into locations (id, warehouse_id, code) values ('WH-JED/A-01', 'WH-JED', 'A-01');
select pg_temp.expect(pg_temp.blocked($$delete from locations where id = 'WH-RUH/D-10'$$), 'location with stock cannot be deleted');
select pg_temp.expect(pg_temp.blocked($$delete from warehouses where id = 'WH-RUH'$$), 'warehouse with stock cannot be deleted');
delete from warehouses where id = 'WH-JED';
select pg_temp.expect((select count(*) from locations where warehouse_id = 'WH-JED') = 0, 'deleting a warehouse removes its empty locations');
insert into invitations (email, role) values ('invited@demo.test', 'dispatcher'), ('unconfirmed@demo.test', 'admin');

-- ── invitations
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e2');
select pg_temp.expect(accept_invitation() is null, 'unconfirmed email cannot accept an invitation');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select pg_temp.expect((accept_invitation()).role = 'dispatcher', 'invited user joins with invited role');
select pg_temp.expect((select count(*) from vehicles) = 14, 'invited dispatcher sees fleet');

-- ── another company
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.expect(accept_invitation() is null, 'no invitation for rival');
select create_organization('Rival Freight', 'Rival Owner');
select pg_temp.expect((select count(*) from shipments) = 0, 'new org sees no other org shipments');
select pg_temp.expect((select count(*) from customers) = 0, 'new org sees no other org customers');
select pg_temp.expect((select count(*) from stock) = 0 and (select count(*) from products) = 0 and (select count(*) from locations) = 0, 'new org sees no other org inventory');
select pg_temp.expect((select count(*) from receipts) = 0 and (select count(*) from receipt_lines) = 0, 'new org sees no other org receipts');
select pg_temp.expect(pg_temp.raises($$select complete_receipt('RCV-003')$$), 'cannot complete another org receipt');
select pg_temp.expect((select count(*) from orders) = 0 and (select count(*) from picks) = 0, 'new org sees no other org orders');
select pg_temp.expect(pg_temp.raises($$select ship_order('ORD-T1', 'SHP-R1', '[]', null)$$), 'cannot ship another org order');
select pg_temp.expect((select count(*) from organizations) = 1 and (select name from organizations) = 'Rival Freight', 'new org sees only itself');
select pg_temp.expect((select count(*) from rate_cards) = 3, 'new org gets default rates');
select pg_temp.expect((select count(*) from service_rates) = 3, 'new org gets default service rates');
select pg_temp.expect((select count(*) from movements) = 0 and (select count(*) from counts) = 0, 'new org sees no other org movements or counts');
select pg_temp.expect((select count(*) from deliveries) = 0 and (select count(*) from districts) = 0, 'new org sees no other org deliveries or districts');
select pg_temp.expect(pg_temp.raises($$select complete_count('CNT-T1')$$), 'cannot complete another org count');
select pg_temp.expect((select count(*) from storage_days) = 0 and record_storage_day() = 0, 'new org sees and records no other org storage');
insert into customers (id, name) values ('CUS-001', 'Rival Customer');
select pg_temp.expect((select count(*) from customers) = 1, 'same id CUS-001 allowed in another org');
select pg_temp.expect(pg_temp.blocked($$update shipments set status = 'Delivered' where id = 'SHP-10240'$$), 'cannot touch other org shipments');
select pg_temp.expect(pg_temp.blocked($$insert into shipments (org_id, id, customer_id, customer, origin, destination, mode, weight_kg) values ('00000000-0000-4000-8000-000000000001','SHP-X','CUS-001','x','a','b','Road',1)$$), 'cannot insert into other org');
select pg_temp.expect((select count(*) from audit_log) >= 1 and (select count(*) from audit_log where org_id <> my_org()) = 0, 'activity log is per org');
do $$ begin perform create_organization('Second', 'Again'); raise exception 'FAILED: second org allowed'; exception when raise_exception then if sqlerrm like 'FAILED%' then raise; end if; raise notice 'ok: cannot create a second workspace'; end $$;

-- ── anonymous
select pg_temp.as_user('');
select pg_temp.expect((select count(*) from shipments) = 0 and (select count(*) from organizations) = 0, 'anonymous sees nothing');
-- ── delivery confirmation link (no sign-in)
reset role;
grant usage on schema public to anon;
select set_config('t.tok', (select confirm_token from deliveries where confirm_status = 'sent' order by id limit 1), false);
select set_config('t.done', 'tok-delivered-0000000000000', false);
update deliveries set confirm_token = current_setting('t.done') where id = (select id from deliveries where status = 'Delivered' order by id limit 1);
set role anon;
select pg_temp.expect(pg_temp.raises($$select count(*) from deliveries$$), 'anonymous cannot read deliveries');
select pg_temp.expect((delivery_by_token(current_setting('t.tok')) ->> 'confirmStatus') = 'sent', 'the link shows its own stop');
select pg_temp.expect(delivery_by_token('wrong-token-wrong-token-1') is null and delivery_by_token('short') is null, 'a wrong link shows nothing');
select pg_temp.expect(not (delivery_by_token(current_setting('t.tok')) ? 'phone'), 'the link does not expose the phone number');
select pg_temp.expect(pg_temp.raises($$select confirm_delivery(current_setting('t.tok'), 'x', null, null, 'night', null)$$), 'only known time windows');
select confirm_delivery(current_setting('t.tok'), '12 Olaya St, gate 3', 24.7, 46.68, 'afternoon', 'Call on arrival');
select pg_temp.expect((delivery_by_token(current_setting('t.tok')) ->> 'confirmStatus') = 'confirmed'
  and (delivery_by_token(current_setting('t.tok')) ->> 'timeWindow') = 'afternoon'
  and (delivery_by_token(current_setting('t.tok')) ->> 'address') = '12 Olaya St, gate 3', 'the customer confirms address and time');
select pg_temp.expect(pg_temp.raises($$select postpone_delivery(current_setting('t.tok'), (now() at time zone 'Asia/Riyadh')::date)$$)
  and pg_temp.raises($$select postpone_delivery(current_setting('t.tok'), (now() at time zone 'Asia/Riyadh')::date + 30)$$), 'another day must be within two weeks');
select postpone_delivery(current_setting('t.tok'), (now() at time zone 'Asia/Riyadh')::date + 2);
select pg_temp.expect((delivery_by_token(current_setting('t.tok')) ->> 'confirmStatus') = 'postponed'
  and (delivery_by_token(current_setting('t.tok')) ->> 'day')::date = (now() at time zone 'Asia/Riyadh')::date + 2, 'the customer moves the delivery to another day');
select pg_temp.expect(pg_temp.raises($$select confirm_delivery(current_setting('t.done'), null, null, null, 'any', null)$$), 'a delivered stop cannot be changed from the link');
reset role;

-- ── WhatsApp message log (written by the Edge Functions as the service role)
insert into whatsapp_messages (org_id, delivery_id, kind, to_phone, wa_id, status) values
  ('00000000-0000-4000-8000-000000000001', 'DLV-00001', 'confirm', '966551234567', 'wamid.TEST1', 'sent');
set role anon;
select pg_temp.expect(pg_temp.raises($$select count(*) from whatsapp_messages$$), 'anonymous cannot read WhatsApp messages');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect((select count(*) from whatsapp_messages) = 0, 'customer cannot read WhatsApp messages');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
select pg_temp.expect((select count(*) from whatsapp_messages) = 1, 'dispatcher reads WhatsApp messages');
select pg_temp.expect(pg_temp.blocked($$insert into whatsapp_messages (org_id, delivery_id, kind, status) values ('00000000-0000-4000-8000-000000000001', 'DLV-00001', 'confirm', 'sent')$$)
  and pg_temp.blocked($$update whatsapp_messages set status = 'read'$$), 'staff cannot write WhatsApp messages');
select pg_temp.expect(pg_temp.raises($$update organizations set whatsapp_send_time = '25:99'$$) or pg_temp.blocked($$update organizations set whatsapp_send_time = '25:99'$$), 'send time must be a time');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.expect((select count(*) from whatsapp_messages) = 0, 'another company sees no WhatsApp messages');
reset role;

\echo ALL RLS TESTS PASSED
