-- Landing table: one row per delivery (the source may deliver the same order twice)
create table raw_orders (order_id text, ts_utc text, amount_cents integer);
