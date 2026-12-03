-- Revenue of one business day (America/Sao_Paulo, UTC-03:00), each order counted once
with dedup as (
  select order_id, min(ts_utc) as ts_utc, min(amount_cents) as amount_cents
  from raw_orders
  group by order_id
)
select coalesce(sum(amount_cents), 0) as revenue_cents
from dedup
where date(ts_utc, '-3 hours') = :day
