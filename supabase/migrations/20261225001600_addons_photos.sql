-- Gymery · 1600 · plan add-ons (CLAUDE.md §7.2.15) and progress photos (§10 measurements)
--
-- An add-on (locker, steam, protein shake ...) is a name and a price. Selling one adds
-- a 'product' invoice to the member, so dues, partial payments, receipts and Insights
-- work exactly as they do for a membership fee.

-- ================================================================ add-ons

create table public.addons (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  price bigint not null check (price >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index on public.addons (gym_id);

create trigger set_updated_at before update on public.addons
  for each row execute function public.set_updated_at();

alter table public.addons enable row level security;
create policy gym_select on public.addons for select to authenticated
  using ((select public.can_read_gym(gym_id)));
create policy gym_insert on public.addons for insert to authenticated
  with check ((select public.can_write_gym(gym_id)));
create policy gym_update on public.addons for update to authenticated
  using ((select public.can_write_gym(gym_id)))
  with check ((select public.can_write_gym(gym_id)));
create policy gym_delete on public.addons for delete to authenticated
  using ((select public.can_write_gym(gym_id)));

revoke all on public.addons from public, anon, authenticated;
grant select, insert, update, delete on public.addons to authenticated;
grant all on public.addons to service_role;

-- Sell an add-on: one 'product' invoice due today. p_id is client-made and becomes
-- the invoice id, so a retry after a lost connection never charges twice.
create or replace function public.rpc_sell_addon(
  p_id uuid,
  p_member_id uuid,
  p_addon_id uuid,
  p_price bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gym uuid := public.require_writable_gym();
  v_addon public.addons;
  v_invoice public.invoices;
  v_price bigint;
begin
  if p_id is null then
    raise exception 'sale_id_required' using errcode = '22023';
  end if;
  select i.* into v_invoice from public.invoices i where i.id = p_id;
  if found then
    if v_invoice.gym_id <> v_gym or v_invoice.member_id <> p_member_id
       or v_invoice.type <> 'product' then
      raise exception 'sale_id_conflict' using errcode = '42501';
    end if;
    return jsonb_build_object('invoice_id', v_invoice.id, 'replayed', true);
  end if;

  select a.* into v_addon from public.addons a
   where a.id = p_addon_id and a.gym_id = v_gym and a.active;
  if not found then
    raise exception 'addon_not_found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.members m where m.id = p_member_id and m.gym_id = v_gym) then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;

  v_price := coalesce(p_price, v_addon.price);
  if v_price <= 0 then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;

  insert into public.invoices (id, gym_id, member_id, type, description, amount_due, due_date, balance)
  values (p_id, v_gym, p_member_id, 'product', v_addon.name, v_price,
          public.today_pk((select g.timezone from public.gyms g where g.id = v_gym)), v_price);

  return jsonb_build_object('invoice_id', p_id, 'replayed', false);
end
$$;

-- Undo an add-on sold by mistake. Only while no payment was ever recorded on it:
-- payments are history and are voided, never deleted (§8).
create or replace function public.rpc_cancel_addon(p_invoice_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gym uuid := public.require_writable_gym();
begin
  perform 1 from public.invoices i
    where i.id = p_invoice_id and i.gym_id = v_gym and i.type = 'product'
    for update;
  if not found then
    raise exception 'charge_not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.payments p where p.invoice_id = p_invoice_id) then
    raise exception 'charge_has_payments' using errcode = '22023';
  end if;
  delete from public.invoices i where i.id = p_invoice_id;
end
$$;

revoke execute on function
  public.rpc_sell_addon(uuid, uuid, uuid, bigint),
  public.rpc_cancel_addon(uuid)
from public, anon, authenticated;
grant execute on function
  public.rpc_sell_addon(uuid, uuid, uuid, bigint),
  public.rpc_cancel_addon(uuid)
to authenticated, service_role;

-- ================================================================ progress photos

-- Files live in the private member-photos bucket at <gym_id>/progress/<measurement_id>.webp
-- (the 0500 policies already keep every gym inside its own folder). The row may only
-- point into its own gym's folder. Never part of the public member card.
alter table public.measurements add constraint measurements_photo_own_gym
  check (photo_url is null or photo_url like gym_id::text || '/progress/%');

-- ================================================================ founder's gym export

-- Same as 0800, with the new table added.
create or replace function public.admin_export_gym(p_gym_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_out jsonb;
  v_rows jsonb;
  v_table text;
begin
  perform public.require_super_admin();

  select jsonb_build_object('exported_at', now(), 'gym', to_jsonb(g))
    into v_out
    from public.gyms g where g.id = p_gym_id;
  if v_out is null then
    raise exception 'gym_not_found' using errcode = 'P0002';
  end if;

  foreach v_table in array array[
    'trainers', 'plans', 'members', 'memberships', 'freezes', 'invoices', 'payments',
    'receipt_counters', 'checkins', 'leads', 'message_templates', 'message_queue',
    'addons', 'pt_packages', 'pt_sales', 'pt_sessions', 'workout_plans', 'diet_plans',
    'measurements', 'expenses', 'platform_payments'
  ] loop
    execute format(
      'select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from public.%I t where t.gym_id = $1',
      v_table
    ) into v_rows using p_gym_id;
    v_out := v_out || jsonb_build_object(v_table, v_rows);
  end loop;

  perform public.admin_log_action(p_gym_id, 'export_gym', '{}'::jsonb);
  return v_out;
end
$$;
