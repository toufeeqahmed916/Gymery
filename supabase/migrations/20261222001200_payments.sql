-- Gymery · 1200 · fees & payments (Phase 5)
-- payment_result also returns what the payment was for: the invoice (type, description)
-- and, for membership fees, that membership's plan and dates. A renewal paid before the
-- current plan ends must print the NEW "valid till" on the receipt, not today's plan.
-- Same signature as 0400; create or replace keeps its grants.

create or replace function public.payment_result(p_payment_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'payment', to_jsonb(p),
    'member', jsonb_build_object('id', m.id, 'full_name', m.full_name, 'phone', m.phone,
                                 'card_token', m.card_token, 'member_code', m.member_code),
    'invoice_balance', i.balance,
    'invoice_status', i.status,
    'invoice', case when i.id is null then null else
                 jsonb_build_object('id', i.id, 'type', i.type, 'description', i.description,
                                    'amount_due', i.amount_due) end,
    'paid_membership', (
      select jsonb_build_object('membership_id', ms.id, 'plan_name', pl.name,
                                'start_date', ms.start_date, 'end_date', ms.end_date)
        from public.memberships ms
        join public.plans pl on pl.id = ms.plan_id
       where ms.id = i.membership_id
    ),
    'member_balance', (select coalesce(sum(x.balance), 0) from public.invoices x where x.member_id = m.id),
    'membership', (select to_jsonb(cm) from public.current_membership(m.id) cm)
  )
  from public.payments p
  join public.members m on m.id = p.member_id
  left join public.invoices i on i.id = p.invoice_id
  where p.id = p_payment_id
$$;
