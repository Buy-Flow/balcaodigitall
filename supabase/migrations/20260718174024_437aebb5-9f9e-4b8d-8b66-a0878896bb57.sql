
DROP FUNCTION IF EXISTS public.admin_list_birthday_history(integer);

ALTER TABLE public.winback_settings           DROP CONSTRAINT IF EXISTS winback_settings_id_check;
ALTER TABLE public.cash_close_settings        DROP CONSTRAINT IF EXISTS cash_close_settings_id_check;
ALTER TABLE public.daily_insight_settings     DROP CONSTRAINT IF EXISTS daily_insight_settings_id_check;
ALTER TABLE public.prep_forecast_settings     DROP CONSTRAINT IF EXISTS prep_forecast_settings_singleton;
ALTER TABLE public.print_settings             DROP CONSTRAINT IF EXISTS print_settings_singleton;
ALTER TABLE public.proof_of_delivery_settings DROP CONSTRAINT IF EXISTS proof_of_delivery_settings_id_check;
ALTER TABLE public.referral_settings          DROP CONSTRAINT IF EXISTS referral_settings_singleton;
ALTER TABLE public.route_optimization_settings DROP CONSTRAINT IF EXISTS route_opt_singleton;
ALTER TABLE public.sound_alert_settings       DROP CONSTRAINT IF EXISTS sound_alert_settings_singleton;
ALTER TABLE public.birthday_settings          DROP CONSTRAINT IF EXISTS birthday_settings_id_check;

DO $$
DECLARE t text; seq text; maxid bigint;
BEGIN
  FOR t IN SELECT unnest(ARRAY[
      'winback_settings','cash_close_settings','daily_insight_settings',
      'prep_forecast_settings','print_settings','proof_of_delivery_settings',
      'referral_settings','route_optimization_settings','sound_alert_settings',
      'birthday_settings'
  ]) LOOP
    seq := t || '_id_seq';
    EXECUTE format('CREATE SEQUENCE IF NOT EXISTS public.%I OWNED BY public.%I.id', seq, t);
    EXECUTE format('SELECT COALESCE(MAX(id),0) FROM public.%I', t) INTO maxid;
    EXECUTE format('SELECT setval(''public.%I'', GREATEST(%s,1))', seq, maxid);
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN id SET DEFAULT nextval(''public.%I'')', t, seq);
    EXECUTE format('CREATE UNIQUE INDEX IF NOT EXISTS uq_%s_store_id ON public.%I(store_id)', t, t);
  END LOOP;
END $$;

ALTER TABLE public.vip_ranking_settings DROP CONSTRAINT IF EXISTS vip_ranking_settings_singleton_key;
ALTER TABLE public.vip_ranking_settings ALTER COLUMN singleton DROP NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_vip_ranking_settings_store_id ON public.vip_ranking_settings(store_id);

CREATE OR REPLACE FUNCTION public.tg_bootstrap_store_settings_manual(_store_id uuid, _name text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  _tables text[] := ARRAY[
    'winback_settings','cash_close_settings','daily_insight_settings',
    'prep_forecast_settings','print_settings','proof_of_delivery_settings',
    'referral_settings','route_optimization_settings','sound_alert_settings',
    'birthday_settings','vip_ranking_settings'
  ];
  _t text; _seq text; _new_id bigint; _payload jsonb; _id_col_type text;
BEGIN
  FOREACH _t IN ARRAY _tables LOOP
    EXECUTE format('SELECT 1 FROM public.%I WHERE store_id=$1 LIMIT 1', _t) USING _store_id;
    IF NOT FOUND THEN
      EXECUTE format('SELECT to_jsonb(x.*) FROM public.%I x ORDER BY x.ctid ASC LIMIT 1', _t) INTO _payload;
      IF _payload IS NULL THEN
        BEGIN EXECUTE format('INSERT INTO public.%I (store_id) VALUES ($1)', _t) USING _store_id;
        EXCEPTION WHEN OTHERS THEN NULL; END;
        CONTINUE;
      END IF;
      SELECT format_type(a.atttypid,a.atttypmod) INTO _id_col_type
      FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid
      WHERE c.relname=_t AND a.attname='id';
      IF _id_col_type='uuid' THEN
        _payload := _payload || jsonb_build_object('id', gen_random_uuid(),'store_id',_store_id,'updated_at',now());
      ELSE
        _seq := _t || '_id_seq';
        EXECUTE format('SELECT nextval(''public.%I'')', _seq) INTO _new_id;
        _payload := _payload || jsonb_build_object('id',_new_id,'store_id',_store_id,'updated_at',now());
      END IF;
      _payload := _payload - 'last_run_at' - 'last_run_status' - 'last_run_error'
                          - 'last_sent_at' - 'last_execution_at' - 'created_at';
      _payload := _payload || jsonb_build_object('created_at', now());
      BEGIN
        EXECUTE format('INSERT INTO public.%I SELECT (jsonb_populate_record(NULL::public.%I,$1)).*', _t, _t) USING _payload;
      EXCEPTION WHEN OTHERS THEN NULL; END;
    END IF;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.tg_bootstrap_store_settings()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _mother_ss_id integer; _mother_sla_id integer; _payload jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.site_settings WHERE store_id = NEW.id) THEN
    SELECT id INTO _mother_ss_id FROM public.site_settings ORDER BY id ASC LIMIT 1;
    IF _mother_ss_id IS NULL THEN
      INSERT INTO public.site_settings (store_id) VALUES (NEW.id);
    ELSE
      SELECT to_jsonb(ss.*) || jsonb_build_object(
        'id', nextval('public.site_settings_id_seq'),
        'store_id', NEW.id, 'updated_at', now(),
        'name', COALESCE(NEW.name, ss.name),
        'whatsapp','','whatsapp_display','','pix_key','','address','','city','',
        'maps_url','','map_embed','','store_lat',NULL,'store_lng',NULL,
        'delivery_zone_json',NULL,'announcement_active',false,'announcement_text','',
        'popup_active',false,'news_active',false,'urgency_active',false
      ) INTO _payload FROM public.site_settings ss WHERE ss.id = _mother_ss_id;
      INSERT INTO public.site_settings SELECT (jsonb_populate_record(NULL::public.site_settings, _payload)).*;
    END IF;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.sla_settings WHERE store_id = NEW.id) THEN
    SELECT id INTO _mother_sla_id FROM public.sla_settings ORDER BY id ASC LIMIT 1;
    IF _mother_sla_id IS NULL THEN
      INSERT INTO public.sla_settings (store_id) VALUES (NEW.id);
    ELSE
      SELECT to_jsonb(s.*) || jsonb_build_object(
        'id', nextval('public.sla_settings_id_seq'),
        'store_id', NEW.id, 'updated_at', now(), 'created_at', now(),
        'singleton', NULL
      ) INTO _payload FROM public.sla_settings s WHERE s.id = _mother_sla_id;
      INSERT INTO public.sla_settings SELECT (jsonb_populate_record(NULL::public.sla_settings, _payload)).*;
    END IF;
  END IF;

  PERFORM public.tg_bootstrap_store_settings_manual(NEW.id, NEW.name);
  RETURN NEW;
END; $function$;

DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT id, name FROM public.stores WHERE status='active' LOOP
    PERFORM public.tg_bootstrap_store_settings_manual(r.id, r.name);
  END LOOP;
END $$;

-- RPC HARDENING
CREATE OR REPLACE FUNCTION public.get_sla_history(lookback_days integer DEFAULT 30)
 RETURNS TABLE(mode text, avg_minutes numeric, p50_minutes numeric, p90_minutes numeric, sample_size integer)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT o.mode,
    ROUND(AVG(EXTRACT(EPOCH FROM (COALESCE(o.dispatched_at,o.delivered_at)-o.created_at))/60)::numeric,1),
    ROUND((PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (COALESCE(o.dispatched_at,o.delivered_at)-o.created_at))/60))::numeric,1),
    ROUND((PERCENTILE_CONT(0.9) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (COALESCE(o.dispatched_at,o.delivered_at)-o.created_at))/60))::numeric,1),
    COUNT(*)::int
  FROM public.orders o
  WHERE o.created_at >= now() - (lookback_days || ' days')::interval
    AND COALESCE(o.dispatched_at,o.delivered_at) IS NOT NULL
    AND o.status IN ('entregue','saiu_para_entrega')
    AND o.store_id = public.current_store_id()
  GROUP BY o.mode;
$$;

CREATE OR REPLACE FUNCTION public.get_cash_close_aggregate(_date date, _include_pending boolean DEFAULT false, _include_canceled boolean DEFAULT false)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_orders jsonb; v_by_mode jsonb; v_by_status jsonb; v_payments jsonb;
  v_top_products jsonb; v_hourly jsonb;
  v_start timestamptz := (_date::text || ' 00:00:00')::timestamptz;
  v_end timestamptz := v_start + interval '1 day';
  v_store uuid := public.current_store_id();
BEGIN
  SELECT jsonb_build_object('count',COUNT(*),'revenue',COALESCE(SUM(total),0),'avg_ticket',COALESCE(AVG(total),0))
    INTO v_orders FROM public.orders
    WHERE created_at>=v_start AND created_at<v_end AND store_id=v_store
      AND (_include_canceled OR status NOT IN ('cancelado','cancelled'))
      AND (_include_pending OR status <> 'pendente');
  SELECT jsonb_agg(jsonb_build_object('mode',mode,'count',c,'revenue',r)) INTO v_by_mode
  FROM (SELECT mode,count(*) c,sum(total) r FROM public.orders WHERE created_at>=v_start AND created_at<v_end AND store_id=v_store GROUP BY mode) x;
  SELECT jsonb_agg(jsonb_build_object('status',status,'count',c,'revenue',r)) INTO v_by_status
  FROM (SELECT status,count(*) c,sum(total) r FROM public.orders WHERE created_at>=v_start AND created_at<v_end AND store_id=v_store GROUP BY status) x;
  SELECT jsonb_agg(jsonb_build_object('method',COALESCE(payment_method,'—'),'count',c,'revenue',r)) INTO v_payments
  FROM (SELECT payment_method,count(*) c,sum(total) r FROM public.orders WHERE created_at>=v_start AND created_at<v_end AND store_id=v_store GROUP BY payment_method) x;
  SELECT jsonb_agg(jsonb_build_object('name',name,'qty',q,'revenue',r)) INTO v_top_products
  FROM (SELECT oi.name,sum(oi.quantity) q,sum(oi.unit_price*oi.quantity) r
        FROM public.order_items oi JOIN public.orders o ON o.id=oi.order_id
        WHERE o.created_at>=v_start AND o.created_at<v_end AND o.store_id=v_store
        GROUP BY oi.name ORDER BY r DESC NULLS LAST LIMIT 10) x;
  SELECT jsonb_agg(jsonb_build_object('hour',h,'count',c,'revenue',r)) INTO v_hourly
  FROM (SELECT date_part('hour',created_at)::int h,sum(total) r,count(*) c FROM public.orders
        WHERE created_at>=v_start AND created_at<v_end AND store_id=v_store GROUP BY 1 ORDER BY 1) x;
  RETURN jsonb_build_object('orders',v_orders,'by_mode',v_by_mode,'by_status',v_by_status,
    'payments',v_payments,'top_products',v_top_products,'hourly',v_hourly);
END; $$;

CREATE OR REPLACE FUNCTION public.get_customer_ranking()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  s public.vip_ranking_settings; uid uuid := auth.uid();
  v_store uuid := public.current_store_id();
  user_ltv numeric := 0; user_orders integer := 0; user_last timestamptz;
  total_ranked integer := 0; user_rank integer := 0; percentile numeric := 100;
  current_tier jsonb; next_tier jsonb; tiers_arr jsonb;
BEGIN
  SELECT * INTO s FROM public.vip_ranking_settings WHERE store_id=v_store LIMIT 1;
  IF uid IS NULL OR s IS NULL OR s.enabled=false THEN RETURN jsonb_build_object('enabled',false); END IF;
  SELECT COALESCE(SUM(total),0)::numeric,COUNT(*)::int,MAX(created_at)
    INTO user_ltv,user_orders,user_last
  FROM public.orders WHERE user_id=uid AND store_id=v_store AND status NOT IN ('cancelado','cancelled');
  WITH agg AS (
    SELECT user_id,SUM(total)::numeric AS ltv,COUNT(*)::int AS orders_ct
    FROM public.orders
    WHERE user_id IS NOT NULL AND store_id=v_store AND status NOT IN ('cancelado','cancelled')
    GROUP BY user_id HAVING COUNT(*) >= s.min_orders_to_rank
  ), ranked AS (
    SELECT user_id, CASE s.metric
        WHEN 'orders' THEN ROW_NUMBER() OVER (ORDER BY orders_ct DESC,ltv DESC)
        WHEN 'hybrid' THEN ROW_NUMBER() OVER (ORDER BY (ltv*0.7+orders_ct*30) DESC)
        ELSE ROW_NUMBER() OVER (ORDER BY ltv DESC,orders_ct DESC) END AS rk,
      COUNT(*) OVER () AS total FROM agg
  )
  SELECT rk,total INTO user_rank,total_ranked FROM ranked WHERE user_id=uid;
  IF total_ranked>0 AND user_rank>0 THEN percentile := ROUND((user_rank::numeric/total_ranked::numeric)*100,1); END IF;
  tiers_arr := s.tiers;
  SELECT t INTO current_tier FROM jsonb_array_elements(tiers_arr) t
    WHERE user_ltv >= COALESCE((t->>'min_ltv')::numeric,0) AND user_orders >= COALESCE((t->>'min_orders')::int,0)
    ORDER BY COALESCE((t->>'min_ltv')::numeric,0) DESC LIMIT 1;
  SELECT t INTO next_tier FROM jsonb_array_elements(tiers_arr) t
    WHERE (user_ltv < COALESCE((t->>'min_ltv')::numeric,0) OR user_orders < COALESCE((t->>'min_orders')::int,0))
    ORDER BY COALESCE((t->>'min_ltv')::numeric,0) ASC LIMIT 1;
  RETURN jsonb_build_object('enabled',true,
    'settings',jsonb_build_object('show_percentile',s.show_percentile,'show_rank',s.show_rank,
      'show_leaderboard',s.show_leaderboard,'top_badge_percent',s.top_badge_percent,
      'hero_title',s.hero_title,'hero_subtitle',s.hero_subtitle),
    'user_ltv',user_ltv,'user_orders',user_orders,'user_last',user_last,
    'total_ranked',total_ranked,'rank',user_rank,'percentile',percentile,
    'is_top',(percentile>0 AND percentile<=s.top_badge_percent),
    'current_tier',current_tier,'next_tier',next_tier);
END; $$;

CREATE OR REPLACE FUNCTION public.get_vip_leaderboard(_limit integer DEFAULT 10)
 RETURNS TABLE(rank_pos integer, display_name text, ltv numeric, orders_ct integer, is_me boolean)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE s public.vip_ranking_settings; uid uuid := auth.uid();
  v_store uuid := public.current_store_id(); is_admin boolean := false;
BEGIN
  SELECT * INTO s FROM public.vip_ranking_settings WHERE store_id=v_store LIMIT 1;
  IF s IS NULL OR s.enabled=false OR s.show_leaderboard=false THEN RETURN; END IF;
  IF uid IS NOT NULL THEN is_admin := public.has_role(uid,'admin') OR public.has_role(uid,'manager'); END IF;
  RETURN QUERY
  WITH agg AS (
    SELECT o.user_id,SUM(o.total)::numeric AS ltv,COUNT(*)::int AS orders_ct
    FROM public.orders o WHERE o.user_id IS NOT NULL AND o.store_id=v_store AND o.status NOT IN ('cancelado','cancelled')
    GROUP BY o.user_id HAVING COUNT(*) >= s.min_orders_to_rank
  ), ranked AS (
    SELECT a.user_id,a.ltv,a.orders_ct,
      (CASE s.metric WHEN 'orders' THEN ROW_NUMBER() OVER (ORDER BY a.orders_ct DESC,a.ltv DESC)
        WHEN 'hybrid' THEN ROW_NUMBER() OVER (ORDER BY (a.ltv*0.7+a.orders_ct*30) DESC)
        ELSE ROW_NUMBER() OVER (ORDER BY a.ltv DESC,a.orders_ct DESC) END)::int AS rk
    FROM agg a
  )
  SELECT r.rk,
    CASE WHEN is_admin OR r.user_id=uid THEN COALESCE(p.name,'Cliente #'||r.rk::text)
         WHEN s.mask_leaderboard_names THEN
           CASE WHEN COALESCE(p.name,'')='' THEN 'Cliente #'||r.rk::text
                ELSE LEFT(p.name,1)||REPEAT('•',GREATEST(LENGTH(p.name)-2,2))||RIGHT(p.name,1) END
         ELSE COALESCE(p.name,'Cliente #'||r.rk::text) END,
    r.ltv,r.orders_ct,(r.user_id=uid)
  FROM ranked r LEFT JOIN public.profiles p ON p.id=r.user_id
  WHERE r.rk<=GREATEST(_limit,1) ORDER BY r.rk;
END; $$;

CREATE OR REPLACE FUNCTION public.get_vip_leaderboard_admin(_limit integer DEFAULT 50)
 RETURNS TABLE(rank_pos integer, user_id uuid, name text, email text, phone text, ltv numeric, orders_ct integer, last_order timestamp with time zone, tier_key text)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE s public.vip_ranking_settings; uid uuid := auth.uid(); v_store uuid := public.current_store_id();
BEGIN
  IF uid IS NULL OR NOT (public.has_role(uid,'admin') OR public.has_role(uid,'manager')) THEN
    RAISE EXCEPTION 'forbidden'; END IF;
  SELECT * INTO s FROM public.vip_ranking_settings WHERE store_id=v_store LIMIT 1;
  RETURN QUERY
  WITH agg AS (
    SELECT o.user_id,SUM(o.total)::numeric AS ltv,COUNT(*)::int AS orders_ct,MAX(o.created_at) AS last_order
    FROM public.orders o WHERE o.user_id IS NOT NULL AND o.store_id=v_store AND o.status NOT IN ('cancelado','cancelled')
    GROUP BY o.user_id HAVING COUNT(*) >= COALESCE(s.min_orders_to_rank,1)
  ), ranked AS (
    SELECT a.*, (CASE COALESCE(s.metric,'ltv')
        WHEN 'orders' THEN ROW_NUMBER() OVER (ORDER BY a.orders_ct DESC,a.ltv DESC)
        WHEN 'hybrid' THEN ROW_NUMBER() OVER (ORDER BY (a.ltv*0.7+a.orders_ct*30) DESC)
        ELSE ROW_NUMBER() OVER (ORDER BY a.ltv DESC,a.orders_ct DESC) END)::int AS rk
    FROM agg a
  )
  SELECT r.rk,r.user_id,COALESCE(p.name,'—'),p.email,p.phone,r.ltv,r.orders_ct,r.last_order,
    (SELECT t->>'key' FROM jsonb_array_elements(s.tiers) t
      WHERE r.ltv>=COALESCE((t->>'min_ltv')::numeric,0)
        AND r.orders_ct>=COALESCE((t->>'min_orders')::int,0)
      ORDER BY COALESCE((t->>'min_ltv')::numeric,0) DESC LIMIT 1)
  FROM ranked r LEFT JOIN public.profiles p ON p.id=r.user_id
  WHERE r.rk<=GREATEST(_limit,1) ORDER BY r.rk;
END; $$;

CREATE OR REPLACE FUNCTION public.get_winback_candidates(_days integer DEFAULT 30, _min_orders integer DEFAULT 1, _min_spent numeric DEFAULT 0, _require_phone boolean DEFAULT true, _cooldown_days integer DEFAULT 60, _limit integer DEFAULT 50)
 RETURNS TABLE(user_id uuid, full_name text, email text, phone text, orders_count bigint, lifetime_spent numeric, last_order_at timestamp with time zone, days_since_last_order integer, last_winback_at timestamp with time zone, avg_ticket numeric)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_store uuid := public.current_store_id();
BEGIN
  IF NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager')) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
  RETURN QUERY
  WITH stats AS (
    SELECT o.user_id,count(*)::bigint AS orders_count,sum(o.total)::numeric AS lifetime_spent,
           max(COALESCE(o.paid_at,o.created_at)) AS last_order_at,avg(o.total)::numeric AS avg_ticket
    FROM public.orders o WHERE o.user_id IS NOT NULL AND o.store_id=v_store AND o.status='pago'
    GROUP BY o.user_id
  ), last_wb AS (
    SELECT ws.user_id,max(ws.created_at) AS last_winback_at FROM public.winback_sends ws
    WHERE ws.status IN ('sent','partial') AND ws.store_id=v_store GROUP BY ws.user_id
  )
  SELECT s.user_id,COALESCE(p.full_name,''),u.email::text,p.phone,
         s.orders_count,s.lifetime_spent,s.last_order_at,
         EXTRACT(day FROM (now()-s.last_order_at))::int,lw.last_winback_at,s.avg_ticket
  FROM stats s LEFT JOIN public.profiles p ON p.id=s.user_id
  LEFT JOIN auth.users u ON u.id=s.user_id
  LEFT JOIN last_wb lw ON lw.user_id=s.user_id
  WHERE s.orders_count>=GREATEST(_min_orders,1) AND s.lifetime_spent>=COALESCE(_min_spent,0)
    AND s.last_order_at < now()-make_interval(days=>GREATEST(_days,1))
    AND (NOT _require_phone OR (p.phone IS NOT NULL AND length(btrim(p.phone))>=8))
    AND (lw.last_winback_at IS NULL OR lw.last_winback_at < now()-make_interval(days=>GREATEST(_cooldown_days,1)))
  ORDER BY s.last_order_at ASC LIMIT GREATEST(_limit,1);
END; $$;

CREATE OR REPLACE FUNCTION public.get_winback_stats()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _r jsonb; v_store uuid := public.current_store_id();
BEGIN
  IF NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager')) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
  WITH s AS (
    SELECT count(*) FILTER (WHERE status IN ('sent','partial')) AS sent_total,
      count(*) FILTER (WHERE status IN ('sent','partial') AND created_at>=now()-interval '30 days') AS sent_30d,
      count(*) FILTER (WHERE status='failed') AS failed_total,
      count(DISTINCT user_id) FILTER (WHERE status IN ('sent','partial')) AS unique_users
    FROM public.winback_sends WHERE store_id=v_store
  ), redemp AS (
    SELECT count(DISTINCT ws.user_id) AS redeemed FROM public.winback_sends ws
    JOIN public.promo_coupon_redemptions r ON r.coupon_id=ws.coupon_id AND r.user_id=ws.user_id
    WHERE ws.status IN ('sent','partial') AND ws.created_at>=now()-interval '90 days' AND ws.store_id=v_store
  )
  SELECT jsonb_build_object('sent_total',COALESCE(s.sent_total,0),'sent_30d',COALESCE(s.sent_30d,0),
    'failed_total',COALESCE(s.failed_total,0),'unique_users',COALESCE(s.unique_users,0),
    'redeemed_90d',COALESCE(r.redeemed,0)) INTO _r FROM s, redemp r;
  RETURN _r;
END; $$;

CREATE OR REPLACE FUNCTION public.admin_list_birthday_history(_limit integer DEFAULT 200)
 RETURNS TABLE(gift_id uuid, user_id uuid, full_name text, email text, year integer, coupon_code text, coupon_expires_at timestamp with time zone, used_at timestamp with time zone, push_sent_at timestamp with time zone, granted_by_email text, created_at timestamp with time zone)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
  RETURN QUERY
  SELECT g.id, g.user_id, p.full_name, u.email::text, g.year,
    g.coupon_code, c.expires_at, g.used_at, g.push_sent_at,
    ub.email::text, g.claimed_at
  FROM public.birthday_gifts g
  LEFT JOIN public.profiles p ON p.id = g.user_id
  LEFT JOIN auth.users u ON u.id = g.user_id
  LEFT JOIN auth.users ub ON ub.id = g.granted_by
  LEFT JOIN public.promo_coupons c ON c.id = g.coupon_id
  WHERE g.store_id = public.current_store_id()
  ORDER BY g.claimed_at DESC LIMIT GREATEST(_limit,1);
END; $$;

CREATE OR REPLACE FUNCTION public.get_proof_of_delivery_stats(_days integer DEFAULT 30)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_start TIMESTAMPTZ := now()-(_days || ' days')::INTERVAL;
  v_total INT; v_with_photo INT; v_with_signature INT; v_with_gps INT;
  v_skipped INT; v_avg_delay NUMERIC;
  v_store uuid := public.current_store_id();
BEGIN
  IF NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager') OR public.has_role(auth.uid(),'staff')) THEN
    RETURN jsonb_build_object('error','forbidden'); END IF;
  SELECT COUNT(*) INTO v_total FROM public.orders WHERE status='entregue' AND delivered_at>=v_start AND store_id=v_store;
  SELECT COUNT(*) INTO v_with_photo FROM public.orders WHERE status='entregue' AND delivered_at>=v_start AND delivery_photo_url IS NOT NULL AND store_id=v_store;
  SELECT COUNT(*) INTO v_with_signature FROM public.orders WHERE status='entregue' AND delivered_at>=v_start AND delivery_signature_url IS NOT NULL AND store_id=v_store;
  SELECT COUNT(*) INTO v_with_gps FROM public.orders WHERE status='entregue' AND delivered_at>=v_start AND delivery_photo_lat IS NOT NULL AND store_id=v_store;
  SELECT COUNT(*) INTO v_skipped FROM public.orders WHERE status='entregue' AND delivered_at>=v_start AND delivery_photo_url IS NULL AND delivery_proof_skipped_reason IS NOT NULL AND store_id=v_store;
  SELECT AVG(EXTRACT(EPOCH FROM (delivered_at-delivery_photo_at))) INTO v_avg_delay FROM public.orders WHERE status='entregue' AND delivered_at>=v_start AND delivery_photo_at IS NOT NULL AND store_id=v_store;
  RETURN jsonb_build_object('total',COALESCE(v_total,0),'with_photo',COALESCE(v_with_photo,0),
    'with_signature',COALESCE(v_with_signature,0),'with_gps',COALESCE(v_with_gps,0),
    'skipped',COALESCE(v_skipped,0),
    'compliance_pct',CASE WHEN v_total>0 THEN ROUND(100.0*v_with_photo/v_total,1) ELSE 0 END,
    'avg_delay_seconds',COALESCE(v_avg_delay,0));
END; $$;
