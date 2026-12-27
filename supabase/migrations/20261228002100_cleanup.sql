-- Gymery · 2100 · remove what nothing uses
--
-- No table, column or row is touched: only one view and one spare index go.

-- The app reads dues from invoices and v_member_status, never from this view.
drop view if exists public.v_dues;

-- trainers already has a unique index on (gym_id, id), which serves the same searches.
drop index if exists public.trainers_gym_id_idx;
