
-- ============================================================
-- Fase 3 - Parte 1: Trigger de site_settings + eradicação de default_store_id()
-- ============================================================

-- 1) Permitir múltiplas linhas em site_settings (uma por loja)
ALTER TABLE public.site_settings DROP CONSTRAINT IF EXISTS site_settings_single_row;

CREATE SEQUENCE IF NOT EXISTS public.site_settings_id_seq OWNED BY public.site_settings.id;
SELECT setval('public.site_settings_id_seq', GREATEST((SELECT COALESCE(MAX(id), 1) FROM public.site_settings), 1));
ALTER TABLE public.site_settings ALTER COLUMN id SET DEFAULT nextval('public.site_settings_id_seq');

-- Ajustar policy pública: em vez de restringir a id=1, permitir leitura de qualquer loja
-- (o storefront por loja é resolvido no roteamento — Fase 3 Parte 2)
DROP POLICY IF EXISTS "public read settings row" ON public.site_settings;
CREATE POLICY "public read store settings" ON public.site_settings
  FOR SELECT TO anon, authenticated USING (true);

-- 2) Função current_store_id(): store do usuário logado via store_members
CREATE OR REPLACE FUNCTION public.current_store_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT store_id FROM public.store_members
  WHERE user_id = auth.uid()
  ORDER BY created_at ASC NULLS LAST
  LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION public.current_store_id() TO authenticated, anon, service_role;

-- 3) Substituir default_store_id() por current_store_id() em todas as tabelas
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT table_schema, table_name, column_name
    FROM information_schema.columns
    WHERE table_schema='public'
      AND column_default LIKE '%default_store_id%'
  LOOP
    EXECUTE format(
      'ALTER TABLE %I.%I ALTER COLUMN %I SET DEFAULT public.current_store_id()',
      r.table_schema, r.table_name, r.column_name
    );
  END LOOP;
END $$;

-- 4) Dropar a função antiga (agora sem dependentes)
DROP FUNCTION IF EXISTS public.default_store_id();

-- 5) Trigger AFTER INSERT ON stores: clona site_settings da loja mãe (id=1) para o novo store_id
CREATE OR REPLACE FUNCTION public.tg_bootstrap_store_settings()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _mother_id integer;
  _payload jsonb;
BEGIN
  -- Se já existir configuração para esta loja, não faz nada (idempotência)
  IF EXISTS (SELECT 1 FROM public.site_settings WHERE store_id = NEW.id) THEN
    RETURN NEW;
  END IF;

  -- Loja mãe = primeira linha existente (Balcão Digital). Se não houver, cria com defaults puros.
  SELECT id INTO _mother_id FROM public.site_settings ORDER BY id ASC LIMIT 1;

  IF _mother_id IS NULL THEN
    INSERT INTO public.site_settings (store_id) VALUES (NEW.id);
    RETURN NEW;
  END IF;

  -- Copiar todos os campos da loja mãe, sobrescrevendo id e store_id
  SELECT to_jsonb(ss.*)
       || jsonb_build_object(
            'id', nextval('public.site_settings_id_seq'),
            'store_id', NEW.id,
            'updated_at', now(),
            -- limpar campos que não devem ser copiados literalmente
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
  FROM public.site_settings ss WHERE ss.id = _mother_id;

  INSERT INTO public.site_settings
  SELECT (jsonb_populate_record(NULL::public.site_settings, _payload)).*;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_bootstrap_store_settings ON public.stores;
CREATE TRIGGER trg_bootstrap_store_settings
AFTER INSERT ON public.stores
FOR EACH ROW EXECUTE FUNCTION public.tg_bootstrap_store_settings();

-- 6) Backfill: criar settings para stores existentes que ainda não têm
INSERT INTO public.site_settings (store_id)
SELECT s.id FROM public.stores s
LEFT JOIN public.site_settings ss ON ss.store_id = s.id
WHERE ss.id IS NULL;
