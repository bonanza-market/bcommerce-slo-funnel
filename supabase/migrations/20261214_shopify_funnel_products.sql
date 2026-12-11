-- Shopify operator funnel (/shopify): new one-click offers and the 3-payment setup plan.
alter table public.orders drop constraint if exists orders_product_check;
alter table public.orders add constraint orders_product_check check (product = any (array[
  'blueprint', 'bcommerce', 'setup', 'design',
  'mapping', 'teardown', 'setup_plan', 'premium_design', 'refresh'
]));
