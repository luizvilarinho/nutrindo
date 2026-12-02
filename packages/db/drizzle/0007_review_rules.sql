-- Ajustes do code review: busca de alimentos com índice, versão publicada sem volta e grants da Data API.

-- Busca de alimentos (RF-06): o índice trigram cobre a mesma expressão que a busca filtra (nome e
-- nome amigável juntos). Os dois índices anteriores, um por coluna, nunca eram usados.
DROP INDEX IF EXISTS public.foods_name_trgm_idx;--> statement-breakpoint
DROP INDEX IF EXISTS public.foods_friendly_name_trgm_idx;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS foods_search_trgm_idx ON public.foods
  USING gin (app_private.f_unaccent(lower(name || ' ' || coalesce(friendly_name, ''))) extensions.gin_trgm_ops);--> statement-breakpoint

-- Versão publicada (ou arquivada): conteúdo e meta não mudam, e o status só anda para a frente
-- (publicado → arquivado). Antes, um UPDATE podia voltar o status para rascunho e liberar o conteúdo.
CREATE OR REPLACE FUNCTION app_private.plans_guard_published() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = ''
  AS $$
BEGIN
  IF OLD.status <> 'draft' THEN
    IF NEW.content IS DISTINCT FROM OLD.content OR NEW.goal IS DISTINCT FROM OLD.goal THEN
      RAISE EXCEPTION 'versão publicada é imutável';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status AND NOT (OLD.status = 'published' AND NEW.status = 'archived') THEN
      RAISE EXCEPTION 'versão publicada não volta a rascunho';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA app_private FROM public, anon, authenticated;--> statement-breakpoint

-- O app não usa a Data API (conecta direto no banco). Os papéis da chave pública perdem os grants
-- padrão do Supabase nas tabelas de public, também nas criadas depois. O RLS sem policy continua.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;--> statement-breakpoint
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated;
