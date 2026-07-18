
DROP VIEW IF EXISTS public.site_settings_public;

CREATE VIEW public.site_settings_public
WITH (security_invoker = true)
AS
SELECT s.id, s.store_id, s.name, s.tagline, s.city, s.address, s.hours,
  s.whatsapp, s.whatsapp_display, s.maps_url, s.map_embed, s.delivery_fee,
  s.logo_url, s.texture_url, s.updated_at, s.instagram, s.facebook, s.tiktok,
  s.announcement_text, s.announcement_active, s.payment_methods,
  s.free_delivery_threshold, s.min_order, s.accepts_delivery, s.accepts_pickup,
  s.open_override, s.hours_json, s.news_active, s.news_title, s.news_product_ids,
  s.news_subtitle, s.news_ticker, s.global_extras, s.bg_color, s.accent_color,
  s.texture_opacity, s.texture_size, s.card_radius, s.card_border, s.card_glow,
  s.title_font, s.hero_images, s.popup_active, s.popup_title, s.popup_body,
  s.popup_image_url, s.popup_link, s.popup_cta, s.popup_image_pos_x,
  s.popup_image_pos_y, s.popup_image_scale, s.popup_frequency,
  s.urgency_active, s.urgency_text, s.urgency_ends_at, s.urgency_coupon_code,
  s.store_lat, s.store_lng, s.delivery_zone_json
FROM public.site_settings s
JOIN public.stores st ON st.id = s.store_id
WHERE st.status = 'active';

GRANT SELECT ON public.site_settings_public TO anon, authenticated;
