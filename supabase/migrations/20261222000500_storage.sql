-- Gymery · 0500 · storage buckets + policies (CLAUDE.md §4 storage limits, §10)
-- Paths are always "<gym_id>/<file>". Owners only touch their own gym folder.
-- Images are compressed client-side before upload; limits here are the hard cap.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('logos', 'logos', true, 204800, array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']),
  ('member-photos', 'member-photos', false, 153600, array['image/jpeg', 'image/webp', 'image/png']),
  ('payment-proofs', 'payment-proofs', false, 307200, array['image/jpeg', 'image/webp', 'image/png']),
  ('expense-receipts', 'expense-receipts', false, 307200, array['image/jpeg', 'image/webp', 'image/png'])
on conflict (id) do nothing;

-- Read: own gym folder in any Gymery bucket (logos are also public by URL)
create policy gymery_read_own on storage.objects for select to authenticated
  using (
    bucket_id in ('logos', 'member-photos', 'payment-proofs', 'expense-receipts')
    and (
      (storage.foldername(name))[1] = (select public.my_gym_id())::text
      or (select public.is_super_admin())
    )
  );

-- Write: own gym folder, gym must be writable
create policy gymery_insert_own on storage.objects for insert to authenticated
  with check (
    bucket_id in ('logos', 'member-photos', 'payment-proofs', 'expense-receipts')
    and (storage.foldername(name))[1] = (select public.my_gym_id())::text
    and (select public.gym_can_write(public.my_gym_id()))
  );

create policy gymery_update_own on storage.objects for update to authenticated
  using (
    bucket_id in ('logos', 'member-photos', 'payment-proofs', 'expense-receipts')
    and (storage.foldername(name))[1] = (select public.my_gym_id())::text
    and (select public.gym_can_write(public.my_gym_id()))
  );

-- Payment proofs are evidence: never deleted by the client
create policy gymery_delete_own on storage.objects for delete to authenticated
  using (
    bucket_id in ('logos', 'member-photos', 'expense-receipts')
    and (storage.foldername(name))[1] = (select public.my_gym_id())::text
    and (select public.gym_can_write(public.my_gym_id()))
  );
