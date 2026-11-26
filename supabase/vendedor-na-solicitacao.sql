-- =========================================================
-- Vendedor na solicitação (ex: ATPV)
-- Rode isto no SQL Editor do Supabase ANTES de publicar o código novo.
-- =========================================================

-- 1) Tipos de serviço que pedem o vendedor no formulário. Pode ligar ou
-- desligar depois em Configurações → Tipos de Serviço.
alter table public.service_types
  add column if not exists asks_seller boolean not null default false;

-- Já liga para os tipos com "ATPV" no nome.
update public.service_types
set asks_seller = true
where name ilike '%atpv%';

-- 2) Vendedor escolhido na solicitação. Ele recebe uma cópia do e-mail
-- de conclusão. Se o usuário for excluído, o serviço continua (fica sem
-- vendedor).
alter table public.service_requests
  add column if not exists seller_id uuid
    references public.profiles(id) on delete set null;

create index if not exists service_requests_seller_id_idx
  on public.service_requests (seller_id);
