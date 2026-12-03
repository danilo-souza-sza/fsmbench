-- Revenue per local business day (offset from dbt_project.yml vars)
select date(ts_utc, '{{ var("business_tz_offset") }}') as order_day,
       sum(amount_cents) as revenue_cents,
       count(*) as orders
from {{ ref('stg_orders') }}
group by 1
