-- Busca de alimentos sem acento e por semelhança (RF-06).
CREATE INDEX IF NOT EXISTS foods_name_trgm_idx ON public.foods
  USING gin (app_private.f_unaccent(lower(name)) extensions.gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS foods_friendly_name_trgm_idx ON public.foods
  USING gin (app_private.f_unaccent(lower(coalesce(friendly_name, ''))) extensions.gin_trgm_ops);--> statement-breakpoint
-- Alimentos próprios ativos de cada nutricionista.
CREATE INDEX IF NOT EXISTS foods_owner_idx ON public.foods (owner_id) WHERE deleted_at IS NULL;--> statement-breakpoint
-- Versão publicada (ou arquivada) é imutável no banco, não só na API.
-- Sem trigger de delete: a cascata (seed e exclusão de conta) precisa apagar.
CREATE OR REPLACE FUNCTION app_private.plans_guard_published() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = ''
  AS $$
BEGIN
  IF OLD.status <> 'draft'
     AND (NEW.content IS DISTINCT FROM OLD.content OR NEW.goal IS DISTINCT FROM OLD.goal) THEN
    RAISE EXCEPTION 'versão publicada é imutável';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
DROP TRIGGER IF EXISTS plans_guard_published ON public.plans;--> statement-breakpoint
CREATE TRIGGER plans_guard_published
  BEFORE UPDATE ON public.plans
  FOR EACH ROW EXECUTE FUNCTION app_private.plans_guard_published();--> statement-breakpoint
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA app_private FROM public, anon, authenticated;
