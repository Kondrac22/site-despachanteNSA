-- =========================================================
-- Valor fixo por unidade
-- Rode no SQL Editor do Supabase ANTES de publicar o código novo.
-- Se a unidade tiver "fixed_price", esse é o valor cobrado; senão vale o
-- preço do tipo de serviço (service_types.price), como antes.
-- =========================================================

alter table public.units
  add column if not exists fixed_price numeric(10, 2)
  check (fixed_price is null or fixed_price >= 0);

-- O valor continua sendo gravado pelo banco no momento da finalização
-- (fica fixo depois disso). Só mudou a origem do valor.
create or replace function public.set_service_request_charged_amount()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'FINALIZADO'
     and (tg_op = 'INSERT' or old.status is distinct from 'FINALIZADO') then
    select coalesce(
      (select fixed_price from public.units where id = new.unit_id),
      (select price from public.service_types where id = new.service_type_id)
    ) into new.charged_amount;
  elsif tg_op = 'UPDATE' then
    new.charged_amount := old.charged_amount;
  else
    new.charged_amount := null;
  end if;
  return new;
end;
$$;

-- São Bernardo do Campo e Limeira = R$ 140,00
update public.units
set fixed_price = 140.00
where name ilike '%bernardo%' or name ilike '%limeira%';

-- Confere
select name, code, fixed_price from public.units order by name;
