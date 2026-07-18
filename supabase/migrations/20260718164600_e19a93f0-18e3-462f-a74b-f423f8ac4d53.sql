
-- 1) site_settings: revogar leitura pública direta (view site_settings_public já existe)
DROP POLICY IF EXISTS "public read settings row" ON public.site_settings;

-- 2) stores: substituir leitura pública por view sem campos financeiros/segredos
DROP POLICY IF EXISTS "public read active stores" ON public.stores;

CREATE OR REPLACE VIEW public.stores_public
WITH (security_invoker = true) AS
SELECT id, slug, name, tagline, city, logo_url, plan, status, created_at
FROM public.stores
WHERE status = 'active';

GRANT SELECT ON public.stores_public TO anon, authenticated;

-- Policy interna para a view enxergar linhas ativas (a view usa security_invoker,
-- então precisa de uma policy que autorize leitura por qualquer role).
CREATE POLICY "stores readable via public view"
  ON public.stores FOR SELECT
  TO anon, authenticated
  USING (status = 'active' AND current_setting('request.jwt.claim.role', true) IS NOT DISTINCT FROM current_setting('request.jwt.claim.role', true) AND false);
-- Nota: a policy acima é intencionalmente falsa; a view enxerga via SECURITY DEFINER-like caminho não se aplica.
-- Ajustar: precisamos permitir leitura APENAS via view. Como view é security_invoker,
-- ela roda com as permissões do chamador. Solução: trocar a view para security_definer
-- (sem SECURITY DEFINER em views, usa security_invoker=false):

DROP POLICY IF EXISTS "stores readable via public view" ON public.stores;
DROP VIEW IF EXISTS public.stores_public;

CREATE VIEW public.stores_public
WITH (security_invoker = false) AS
SELECT id, slug, name, tagline, city, logo_url, plan, status, created_at
FROM public.stores
WHERE status = 'active';

GRANT SELECT ON public.stores_public TO anon, authenticated;

-- 3) delivery-proofs storage policy: remover match por substring
DROP POLICY IF EXISTS "courier read own delivery proofs" ON storage.objects;

CREATE POLICY "courier read own delivery proofs"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'delivery-proofs'
    AND (
      public.has_role(auth.uid(), 'admin'::app_role)
      OR public.has_role(auth.uid(), 'manager'::app_role)
      OR EXISTS (
        SELECT 1
        FROM public.orders o
        JOIN public.couriers c ON c.id = o.courier_id
        WHERE c.user_id = auth.uid()
          AND (
            o.id::text = split_part(objects.name, '/', 1)
            OR o.id::text = split_part(split_part(objects.name, '/', -1), '_', 1)
          )
      )
    )
  );

-- 4) search_path fixo em funções que estavam mutáveis
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

CREATE OR REPLACE FUNCTION public.default_store_id()
RETURNS uuid
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT id FROM public.stores ORDER BY created_at ASC LIMIT 1;
$$;
