
-- 1) Remover restrição de singleton (só existia uma linha global)
ALTER TABLE public.sla_settings DROP CONSTRAINT IF EXISTS sla_settings_singleton_key;
DROP INDEX IF EXISTS public.sla_settings_singleton_key;
ALTER TABLE public.sla_settings ALTER COLUMN singleton DROP NOT NULL;
ALTER TABLE public.sla_settings ALTER COLUMN singleton DROP DEFAULT;

-- 2) Fazer id usar sequência (identity)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_class WHERE relname = 'sla_settings_id_seq' AND relkind = 'S'
  ) THEN
    CREATE SEQUENCE public.sla_settings_id_seq OWNED BY public.sla_settings.id;
  END IF;
END$$;
SELECT setval('public.sla_settings_id_seq', GREATEST((SELECT COALESCE(MAX(id),0) FROM public.sla_settings), 1));
ALTER TABLE public.sla_settings ALTER COLUMN id SET DEFAULT nextval('public.sla_settings_id_seq');

-- 3) Estender o trigger de bootstrap para clonar sla_settings também
CREATE OR REPLACE FUNCTION public.tg_bootstrap_store_settings()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _mother_ss_id integer;
  _mother_sla_id integer;
  _payload jsonb;
BEGIN
  -- site_settings ---------------------------------------------------------
  IF NOT EXISTS (SELECT 1 FROM public.site_settings WHERE store_id = NEW.id) THEN
    SELECT id INTO _mother_ss_id FROM public.site_settings ORDER BY id ASC LIMIT 1;
    IF _mother_ss_id IS NULL THEN
      INSERT INTO public.site_settings (store_id) VALUES (NEW.id);
    ELSE
      SELECT to_jsonb(ss.*)
           || jsonb_build_object(
                'id', nextval('public.site_settings_id_seq'),
                'store_id', NEW.id,
                'updated_at', now(),
                'name', COALESCE(NEW.name, ss.name),
                'whatsapp', '',
                'whatsapp_display', '',
                'pix_key', '',
                'address', '',
                'city', '',
                'maps_url', '',
                'map_embed', '',
                'store_lat', NULL,
                'store_lng', NULL,
                'delivery_zone_json', NULL,
                'announcement_active', false,
                'announcement_text', '',
                'popup_active', false,
                'news_active', false,
                'urgency_active', false
              )
        INTO _payload
      FROM public.site_settings ss WHERE ss.id = _mother_ss_id;
      INSERT INTO public.site_settings
      SELECT (jsonb_populate_record(NULL::public.site_settings, _payload)).*;
    END IF;
  END IF;

  -- sla_settings ---------------------------------------------------------
  IF NOT EXISTS (SELECT 1 FROM public.sla_settings WHERE store_id = NEW.id) THEN
    SELECT id INTO _mother_sla_id FROM public.sla_settings ORDER BY id ASC LIMIT 1;
    IF _mother_sla_id IS NULL THEN
      INSERT INTO public.sla_settings (store_id) VALUES (NEW.id);
    ELSE
      SELECT to_jsonb(s.*)
           || jsonb_build_object(
                'id', nextval('public.sla_settings_id_seq'),
                'store_id', NEW.id,
                'updated_at', now(),
                'created_at', now(),
                'singleton', NULL
              )
        INTO _payload
      FROM public.sla_settings s WHERE s.id = _mother_sla_id;
      INSERT INTO public.sla_settings
      SELECT (jsonb_populate_record(NULL::public.sla_settings, _payload)).*;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

-- 4) Backfill: garantir linha de sla_settings para lojas ativas que não têm
INSERT INTO public.sla_settings (store_id)
SELECT s.id
  FROM public.stores s
 WHERE NOT EXISTS (SELECT 1 FROM public.sla_settings x WHERE x.store_id = s.id);
