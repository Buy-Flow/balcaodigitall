
-- Corrige a view stores_public: usar security_invoker=true (evita ERROR do linter)
DROP VIEW IF EXISTS public.stores_public;
CREATE VIEW public.stores_public
WITH (security_invoker = true) AS
SELECT id, slug, name, tagline, city, logo_url, plan, status, created_at
FROM public.stores
WHERE status = 'active';
GRANT SELECT ON public.stores_public TO anon, authenticated;

-- Restaura leitura pública controlada em nível de coluna em site_settings.
CREATE POLICY "public read settings row"
  ON public.site_settings FOR SELECT
  TO anon, authenticated
  USING (id = 1);

-- Revoga SELECT amplo e concede apenas colunas seguras a anon/authenticated.
REVOKE SELECT ON public.site_settings FROM anon, authenticated;
GRANT SELECT (
  id, name, tagline, city, address, hours, whatsapp, whatsapp_display,
  maps_url, map_embed, delivery_fee, logo_url, texture_url, updated_at,
  instagram, facebook, tiktok, announcement_text, announcement_active,
  payment_methods, free_delivery_threshold, min_order, accepts_delivery,
  accepts_pickup, open_override, hours_json, news_active, news_title,
  news_product_ids, news_subtitle, news_ticker, global_extras, bg_color,
  accent_color, texture_opacity, texture_size, card_radius, card_border,
  card_glow, title_font, hero_images, popup_active, popup_title, popup_body,
  popup_image_url, popup_link, popup_cta, popup_image_pos_x, popup_image_pos_y,
  popup_image_scale, popup_frequency, urgency_active, urgency_text,
  urgency_ends_at, urgency_coupon_code, store_lat, store_lng,
  delivery_zone_json, store_id
) ON public.site_settings TO anon, authenticated;
-- admins continuam com acesso total via role authenticated + policy "admins manage settings",
-- mas as colunas financeiras ainda precisam estar acessíveis para authenticated admins.
-- Solução: conceder as colunas sensíveis apenas para authenticated (a policy admin já filtra).
GRANT SELECT (
  pix_key, pricing_card_fee_pct, pricing_tax_pct, pricing_platform_fee_pct,
  pricing_fixed_cost_monthly, pricing_expected_sales_monthly
), UPDATE, INSERT, DELETE
ON public.site_settings TO authenticated;
GRANT ALL ON public.site_settings TO service_role;

-- Restaura leitura pública controlada em nível de coluna em stores.
CREATE POLICY "public read active stores"
  ON public.stores FOR SELECT
  TO anon, authenticated
  USING (status = 'active');

REVOKE SELECT ON public.stores FROM anon, authenticated;
GRANT SELECT (id, slug, name, tagline, city, logo_url, plan, status, created_at)
  ON public.stores TO anon, authenticated;
-- Membros/admins autenticados precisam ler todas as colunas via outras policies:
GRANT SELECT (
  asaas_api_key, platform_asaas_customer_id, monthly_fee_brl, commission_pct,
  owner_user_id, activated_at, suspended_at, updated_at
), INSERT, UPDATE, DELETE
ON public.stores TO authenticated;
GRANT ALL ON public.stores TO service_role;
