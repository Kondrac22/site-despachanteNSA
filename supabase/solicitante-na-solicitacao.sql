-- =========================================================
-- Solicitante escolhido pelo admin na solicitação
-- Rode isto no SQL Editor do Supabase ANTES de publicar o código novo.
-- =========================================================

-- Quem pediu o serviço de fato (quando o admin abre a ordem em nome de
-- outra pessoa). O e-mail de conclusão vai para ele. Vazio = vale quem
-- criou o serviço (created_by), como antes.
alter table public.service_requests
  add column if not exists requester_id uuid
    references public.profiles(id) on delete set null;

create index if not exists service_requests_requester_id_idx
  on public.service_requests (requester_id);
