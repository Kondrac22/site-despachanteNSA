-- =========================================================
-- Todos os usuários mudam status e anexam documentos
-- Rode isto no SQL Editor do Supabase ANTES de publicar o código novo.
-- =========================================================

-- Qualquer usuário (inclusive vendedor) pode mudar o status e anexar
-- documentos em qualquer serviço que ele enxerga: admin, quem criou o
-- serviço ou quem trabalha na unidade do serviço. Finalizar continua só
-- com admin (trava em finalizar-somente-admin.sql, que não muda).

-- 1) Tira os bloqueios do vendedor (perfil-vendedor.sql) para alterar
-- serviço e anexar. Editar, excluir e marcar urgência continuam
-- bloqueados no site.
drop policy if exists "service_requests_update_not_vendedor" on public.service_requests;
drop policy if exists "service_files_insert_not_vendedor" on public.service_files;
drop policy if exists "service_documents_insert_not_vendedor" on storage.objects;

-- 2) Libera a alteração de serviço para quem enxerga o serviço (soma-se
-- às regras que já existem).
drop policy if exists "service_requests_update_visible" on public.service_requests;
create policy "service_requests_update_visible" on public.service_requests
  for update
  using (
    auth.uid() is not null
    and (
      public.is_admin()
      or created_by = auth.uid()
      or public.user_has_unit(unit_id)
    )
  )
  with check (
    auth.uid() is not null
    and (
      public.is_admin()
      or created_by = auth.uid()
      or public.user_has_unit(unit_id)
    )
  );

-- 3) Libera o registro de anexos para quem enxerga o serviço. O arquivo
-- no Storage já segue essa regra (service_documents_insert, em
-- multiplas-unidades.sql).
drop policy if exists "service_files_insert_visible" on public.service_files;
create policy "service_files_insert_visible" on public.service_files
  for insert with check (
    uploaded_by = auth.uid()
    and exists (
      select 1 from public.service_requests sr
      where sr.id = service_files.service_request_id
        and (
          public.is_admin()
          or sr.created_by = auth.uid()
          or public.user_has_unit(sr.unit_id)
        )
    )
  );

-- CONFERIR: regras de alteração/anexo que ficaram.
select schemaname, tablename, policyname, permissive, cmd, qual, with_check
from pg_policies
where (tablename in ('service_requests', 'service_files') and cmd in ('UPDATE', 'INSERT'))
   or (tablename = 'objects' and cmd = 'INSERT')
order by tablename, policyname;
