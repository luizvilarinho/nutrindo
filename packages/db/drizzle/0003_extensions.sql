-- Busca sem acento e por semelhança (RF-06). Extensões no schema "extensions" (padrão do Supabase).
CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA extensions;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;--> statement-breakpoint
-- Funções próprias num schema privado: a Data API não as expõe como RPC.
CREATE SCHEMA IF NOT EXISTS app_private;--> statement-breakpoint
-- unaccent com dicionário explícito é imutável e pode ser usada em índice.
CREATE OR REPLACE FUNCTION app_private.f_unaccent(text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  AS $$ SELECT extensions.unaccent('extensions.unaccent'::regdictionary, $1) $$;--> statement-breakpoint
REVOKE ALL ON SCHEMA app_private FROM public, anon, authenticated;--> statement-breakpoint
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA app_private FROM public, anon, authenticated;
