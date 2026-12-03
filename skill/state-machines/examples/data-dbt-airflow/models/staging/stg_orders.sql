-- One row per order: the source may deliver the same order twice
select order_id, min(ts_utc) as ts_utc, min(amount_cents) as amount_cents
from {{ source('shop', 'raw_orders') }}
group by order_id
