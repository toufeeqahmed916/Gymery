-- Gymery · local development seed (runs on `supabase db reset` with the local Docker stack only).
-- Hosted projects use `npm run demo:setup` instead (see docs/SUPABASE.md).
--
-- Creates a local demo owner login and the demo gym with sample data.
-- Local-only test login: demo@gymery.local / demo-local-only

do $$
declare
  v_user uuid := '00000000-0000-4000-8000-00000000d3e0';
  v_gym uuid;
begin
  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values (
    v_user, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'demo@gymery.local', extensions.crypt('demo-local-only', extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', '{"full_name":"Demo Owner"}', now(), now(),
    '', '', '', ''
  ) on conflict (id) do nothing;

  insert into public.gyms (owner_id, name, slug, city, receipt_prefix, subscription_end, is_demo, plan_tier, weekly_off)
  values (v_user, 'Gymery Demo Fitness', 'demo', 'Lahore', 'GDF', current_date + 3650, true, 'pro', '{0}')
  on conflict (slug) do update set is_demo = true
  returning id into v_gym;

  perform public.seed_demo_data(v_gym);
end
$$;
