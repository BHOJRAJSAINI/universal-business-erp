-- Inventory ledger foundation. Additive only: existing business_records are preserved.
create table if not exists public.inventory_warehouses (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete restrict,
  warehouse_code text not null,
  warehouse_name text not null,
  address jsonb not null default '{}'::jsonb,
  is_default boolean not null default false,
  status text not null default 'active' check (status in ('active','inactive','archived')),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, company_id, warehouse_code)
);
create unique index if not exists inventory_one_default_warehouse_scope
  on public.inventory_warehouses (tenant_id, company_id, coalesce(branch_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where is_default;

create table if not exists public.inventory_stock_balances (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete restrict,
  warehouse_id uuid not null references public.inventory_warehouses(id) on delete restrict,
  item_record_id uuid not null references public.business_records(id) on delete restrict,
  quantity_on_hand numeric(20,6) not null default 0,
  updated_at timestamptz not null default now(),
  check (quantity_on_hand >= 0),
  unique (tenant_id, company_id, warehouse_id, item_record_id)
);

create table if not exists public.inventory_stock_movements (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete restrict,
  warehouse_id uuid not null references public.inventory_warehouses(id) on delete restrict,
  item_record_id uuid not null references public.business_records(id) on delete restrict,
  source_record_id uuid not null references public.business_records(id) on delete restrict,
  source_line_index integer not null check (source_line_index >= 0),
  movement_type text not null check (movement_type in ('receipt','issue','sales_return','purchase_return','adjustment_in','adjustment_out','transfer_in','transfer_out')),
  quantity_delta numeric(20,6) not null check (quantity_delta <> 0),
  unit_cost numeric(20,6) not null default 0 check (unit_cost >= 0),
  occurred_at timestamptz not null default now(),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (source_record_id, source_line_index, movement_type)
);
create index if not exists inventory_movements_scope_date_idx
  on public.inventory_stock_movements (tenant_id, company_id, occurred_at desc);
create index if not exists inventory_movements_item_date_idx
  on public.inventory_stock_movements (tenant_id, company_id, item_record_id, occurred_at desc);

alter table public.inventory_warehouses enable row level security;
alter table public.inventory_stock_balances enable row level security;
alter table public.inventory_stock_movements enable row level security;

drop policy if exists inventory_warehouses_member_select on public.inventory_warehouses;
create policy inventory_warehouses_member_select on public.inventory_warehouses
for select to authenticated using (exists (
  select 1 from public.tenant_memberships tm
  where tm.tenant_id = inventory_warehouses.tenant_id
    and tm.user_id = (select auth.uid()) and tm.status = 'active'
));
drop policy if exists inventory_warehouses_member_write on public.inventory_warehouses;
create policy inventory_warehouses_member_write on public.inventory_warehouses
for all to authenticated using (exists (
  select 1 from public.tenant_memberships tm
  where tm.tenant_id = inventory_warehouses.tenant_id
    and tm.user_id = (select auth.uid()) and tm.status = 'active'
)) with check (exists (
  select 1 from public.tenant_memberships tm
  where tm.tenant_id = inventory_warehouses.tenant_id
    and tm.user_id = (select auth.uid()) and tm.status = 'active'
));
drop policy if exists inventory_balances_member_select on public.inventory_stock_balances;
create policy inventory_balances_member_select on public.inventory_stock_balances
for select to authenticated using (exists (
  select 1 from public.tenant_memberships tm
  where tm.tenant_id = inventory_stock_balances.tenant_id
    and tm.user_id = (select auth.uid()) and tm.status = 'active'
));
drop policy if exists inventory_movements_member_select on public.inventory_stock_movements;
create policy inventory_movements_member_select on public.inventory_stock_movements
for select to authenticated using (exists (
  select 1 from public.tenant_memberships tm
  where tm.tenant_id = inventory_stock_movements.tenant_id
    and tm.user_id = (select auth.uid()) and tm.status = 'active'
));

-- Create a usable default warehouse for existing company/branch scopes without altering ERP records.
insert into public.inventory_warehouses
  (tenant_id, company_id, branch_id, warehouse_code, warehouse_name, is_default)
select c.tenant_id, c.id, b.id,
       case when b.id is null then 'WH-MAIN' else 'WH-' || upper(left(regexp_replace(coalesce(b.branch_code,'MAIN'), '[^A-Za-z0-9]', '', 'g'), 12)) end,
       case when b.id is null then 'Main Warehouse' else coalesce(b.branch_name, 'Main Warehouse') || ' Warehouse' end,
       true
from public.companies c
left join public.branches b on b.company_id = c.id and b.tenant_id = c.tenant_id and b.status = 'active'
where c.status = 'active'
on conflict (tenant_id, company_id, warehouse_code) do nothing;

create or replace function public.post_inventory_document(p_record_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_doc public.business_records%rowtype;
  v_kind text;
  v_movement text;
  v_warehouse_id uuid;
  v_line jsonb;
  v_idx integer := 0;
  v_item_id uuid;
  v_qty numeric(20,6);
  v_cost numeric(20,6);
  v_movement_id uuid;
  v_count integer := 0;
  v_posted_at timestamptz;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  select * into v_doc from public.business_records where id = p_record_id for update;
  if not found then raise exception 'Document not found'; end if;
  if not exists (
    select 1 from public.tenant_memberships tm
    where tm.tenant_id = v_doc.tenant_id and tm.user_id = v_user and tm.status = 'active'
  ) then raise exception 'Active tenant membership required'; end if;
  if v_doc.status <> 'active' then raise exception 'Only confirmed/active documents can post inventory'; end if;
  v_kind := coalesce(v_doc.entity_type, '');
  if v_doc.module_key = 'sales' then
    if v_kind = 'sales_invoice' then v_movement := 'issue';
    elsif v_kind = 'sales_return' then v_movement := 'sales_return';
    else raise exception 'This sales document does not post stock';
    end if;
  elsif v_doc.module_key = 'purchase' then
    if v_kind = 'goods_receipt' then v_movement := 'receipt';
    elsif v_kind = 'purchase_return' then v_movement := 'purchase_return';
    else raise exception 'This purchase document does not post stock';
    end if;
  else
    raise exception 'Unsupported inventory source document';
  end if;

  if coalesce(v_doc.payload->>'inventory_posted_at','') <> '' then
    return jsonb_build_object('posted', true, 'already_posted', true, 'movement_count', 0);
  end if;

  v_warehouse_id := nullif(v_doc.payload->>'warehouse_id','')::uuid;
  if v_warehouse_id is null and coalesce(v_doc.payload->>'warehouse','') <> '' then
    select w.id into v_warehouse_id
    from public.inventory_warehouses w
    where w.tenant_id = v_doc.tenant_id and w.company_id = v_doc.company_id
      and w.status = 'active' and lower(w.warehouse_name) = lower(v_doc.payload->>'warehouse')
    order by w.is_default desc limit 1;
  end if;
  if v_warehouse_id is null then
    select w.id into v_warehouse_id
    from public.inventory_warehouses w
    where w.tenant_id = v_doc.tenant_id and w.company_id = v_doc.company_id
      and w.status = 'active' and w.is_default
      and w.branch_id is not distinct from v_doc.branch_id
    limit 1;
  end if;
  if v_warehouse_id is null or not exists (
    select 1 from public.inventory_warehouses w
    where w.id = v_warehouse_id and w.tenant_id = v_doc.tenant_id
      and w.company_id = v_doc.company_id and w.status = 'active'
  ) then raise exception 'No active warehouse found for this company'; end if;

  if jsonb_typeof(v_doc.payload->'lines') <> 'array' then
    raise exception 'Document has no item lines';
  end if;
  for v_line in select value from jsonb_array_elements(v_doc.payload->'lines')
  loop
    begin
      v_item_id := nullif(v_line->>'item_id','')::uuid;
    exception when invalid_text_representation then
      raise exception 'Invalid inventory item reference on line %', v_idx + 1;
    end;
    if v_item_id is null then raise exception 'Select a saved inventory item on line % before posting', v_idx + 1; end if;
    if not exists (
      select 1 from public.business_records i
      where i.id = v_item_id and i.tenant_id = v_doc.tenant_id
        and i.company_id = v_doc.company_id and i.module_key = 'inventory'
        and i.entity_type = 'item' and i.status = 'active'
    ) then raise exception 'Inventory item on line % is invalid or inactive', v_idx + 1; end if;

    if v_kind = 'goods_receipt' then
      v_qty := coalesce(nullif(v_line->>'received_quantity','')::numeric, 0);
    else
      v_qty := coalesce(nullif(v_line->>'quantity','')::numeric, 0);
    end if;
    v_cost := coalesce(nullif(v_line->>'rate','')::numeric, 0);
    if v_qty < 0 or v_cost < 0 then raise exception 'Negative quantity or cost is not allowed'; end if;
    if v_qty > 0 then
      v_movement_id := null;
      insert into public.inventory_stock_movements
        (tenant_id, company_id, branch_id, warehouse_id, item_record_id, source_record_id,
         source_line_index, movement_type, quantity_delta, unit_cost, created_by)
      values
        (v_doc.tenant_id, v_doc.company_id, v_doc.branch_id, v_warehouse_id, v_item_id, v_doc.id,
         v_idx, v_movement,
         case when v_movement in ('issue','purchase_return','adjustment_out','transfer_out') then -v_qty else v_qty end,
         v_cost, v_user)
      on conflict (source_record_id, source_line_index, movement_type) do nothing
      returning id into v_movement_id;

      if v_movement_id is not null then
        if v_movement in ('issue','purchase_return','adjustment_out','transfer_out') then
          update public.inventory_stock_balances
          set quantity_on_hand = quantity_on_hand - v_qty, updated_at = now()
          where tenant_id = v_doc.tenant_id and company_id = v_doc.company_id
            and warehouse_id = v_warehouse_id and item_record_id = v_item_id
            and quantity_on_hand >= v_qty;
          if not found then raise exception 'Insufficient stock for item % (required %)', v_item_id, v_qty; end if;
        else
          insert into public.inventory_stock_balances
            (tenant_id, company_id, branch_id, warehouse_id, item_record_id, quantity_on_hand)
          values (v_doc.tenant_id, v_doc.company_id, v_doc.branch_id, v_warehouse_id, v_item_id, v_qty)
          on conflict (tenant_id, company_id, warehouse_id, item_record_id)
          do update set quantity_on_hand = public.inventory_stock_balances.quantity_on_hand + excluded.quantity_on_hand,
                        updated_at = now();
        end if;
        v_count := v_count + 1;
      end if;
    end if;
    v_idx := v_idx + 1;
  end loop;
  if v_count = 0 then raise exception 'No positive item quantities were available to post'; end if;
  update public.business_records
  set payload = jsonb_set(coalesce(payload,'{}'::jsonb), '{inventory_posted_at}', to_jsonb(now()), true),
      updated_by = v_user, updated_at = now()
  where id = v_doc.id;
  select max(created_at) into v_posted_at from public.inventory_stock_movements where source_record_id = v_doc.id;
  return jsonb_build_object('posted', true, 'already_posted', false, 'movement_count', v_count, 'posted_at', v_posted_at);
end;
$$;

revoke all on function public.post_inventory_document(uuid) from public;
grant execute on function public.post_inventory_document(uuid) to authenticated;
