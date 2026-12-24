-- Fim previsto do plano: nulo = sem data.
ALTER TABLE "plans" ADD COLUMN "ends_on" date;--> statement-breakpoint

-- Versão publicada: só as orientações gerais e a data de fim mudam. Refeições, dietas e meta não.
-- Arquivada: nada muda. O status continua andando só para a frente (publicado → arquivado).
CREATE OR REPLACE FUNCTION app_private.plans_guard_published() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = ''
  AS $$
BEGIN
  IF OLD.status <> 'draft' THEN
    IF NEW.goal IS DISTINCT FROM OLD.goal THEN
      RAISE EXCEPTION 'versão publicada é imutável';
    END IF;
    IF OLD.status = 'published' AND NEW.status = 'published' THEN
      IF (NEW.content - 'generalNotes') IS DISTINCT FROM (OLD.content - 'generalNotes')
         OR jsonb_typeof(NEW.content -> 'generalNotes') IS DISTINCT FROM 'string' THEN
        RAISE EXCEPTION 'versão publicada é imutável';
      END IF;
    ELSIF NEW.content IS DISTINCT FROM OLD.content OR NEW.ends_on IS DISTINCT FROM OLD.ends_on THEN
      RAISE EXCEPTION 'versão publicada é imutável';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status AND NOT (OLD.status = 'published' AND NEW.status = 'archived') THEN
      RAISE EXCEPTION 'versão publicada não volta a rascunho';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA app_private FROM public, anon, authenticated;
