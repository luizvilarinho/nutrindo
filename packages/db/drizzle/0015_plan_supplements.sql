-- Versão publicada: a suplementação muda sem nova versão, como as orientações gerais e a data de fim.
-- É texto ou não existe. Refeições, dietas e meta seguem travadas; arquivada não muda.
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
      IF (NEW.content - 'generalNotes' - 'supplements') IS DISTINCT FROM (OLD.content - 'generalNotes' - 'supplements')
         OR jsonb_typeof(NEW.content -> 'generalNotes') IS DISTINCT FROM 'string'
         OR coalesce(jsonb_typeof(NEW.content -> 'supplements'), 'string') <> 'string' THEN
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
