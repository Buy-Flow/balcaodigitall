-- =============================================================
-- FASE 1 — FUNDAÇÃO MULTI-TENANT (schema + RLS mínima)
-- Correção: comparar enum novo via cast text (PG não permite usar
-- novo enum value na mesma transação que o adiciona).
-- =============================================================

-- ---------- 1. Enums ----------
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'super_admin';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'platform_support';

DO $$ BEGIN
  CREATE TYPE public.store_role AS ENUM ('owner','manager','staff','cashier','waiter','delivery');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------- 2. stores ----------
CREATE TABLE IF NOT EXISTS public.stores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,49}$'),
  name text NOT NULL,
  tagline text,
  city text,
  logo_url text,
  plan text NOT NULL DEFAULT 'free' CHECK (plan IN ('free','pro','premium','founder')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','suspended','deleted')),
  owner_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  asaas_api_key text,
  platform_asaas_customer_id text,
  monthly_fee_brl numeric(10,2) NOT NULL DEFAULT 0,
  commission_pct numeric(5,2) NOT NULL DEFAULT 1.00,
  activated_at timestamptz,
  suspended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.stores TO anon;
GRANT SELECT, INSERT, UPDATE ON public.stores TO authenticated;
GRANT ALL ON public.stores TO service_role;
ALTER TABLE public.stores ENABLE ROW LEVEL SECURITY;

-- ---------- 3. store_members ----------
CREATE TABLE IF NOT EXISTS public.store_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.store_role NOT NULL,
  invited_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_store_members_user_id ON public.store_members(user_id);
CREATE INDEX IF NOT EXISTS idx_store_members_store_id ON public.store_members(store_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.store_members TO authenticated;
GRANT ALL ON public.store_members TO service_role;
ALTER TABLE public.store_members ENABLE ROW LEVEL SECURITY;

-- ---------- 4. Helpers (SECURITY DEFINER) ----------
-- Usa cast a text pra evitar 55P04 na mesma transação.
CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role::text IN ('super_admin','platform_support')
  );
$$;

CREATE OR REPLACE FUNCTION public.current_store_ids()
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT COALESCE(array_agg(store_id), ARRAY[]::uuid[])
  FROM public.store_members
  WHERE user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_store_member(_store uuid, _min_role text DEFAULT 'staff')
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.store_members
    WHERE store_id = _store
      AND user_id = auth.uid()
      AND CASE _min_role
            WHEN 'owner'   THEN role = 'owner'
            WHEN 'manager' THEN role IN ('owner','manager')
            ELSE TRUE
          END
  );
$$;

CREATE OR REPLACE FUNCTION public.default_store_id()
RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT id FROM public.stores WHERE slug = 'quero-bis' LIMIT 1
$$;

GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.current_store_ids() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_store_member(uuid, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.default_store_id() TO anon, authenticated, service_role;

-- ---------- 5. Policies em stores/store_members ----------
DROP POLICY IF EXISTS "public read active stores" ON public.stores;
DROP POLICY IF EXISTS "members read their stores" ON public.stores;
DROP POLICY IF EXISTS "authenticated creates own store" ON public.stores;
DROP POLICY IF EXISTS "owner updates store" ON public.stores;
DROP POLICY IF EXISTS "platform admin all stores" ON public.stores;

CREATE POLICY "public read active stores" ON public.stores
  FOR SELECT USING (status = 'active');
CREATE POLICY "members read their stores" ON public.stores
  FOR SELECT USING (id = ANY(public.current_store_ids()) OR public.is_platform_admin());
CREATE POLICY "authenticated creates own store" ON public.stores
  FOR INSERT TO authenticated
  WITH CHECK (owner_user_id = auth.uid() AND status = 'pending');
CREATE POLICY "owner updates store" ON public.stores
  FOR UPDATE USING (public.is_store_member(id, 'owner') OR public.is_platform_admin())
  WITH CHECK (public.is_store_member(id, 'owner') OR public.is_platform_admin());
CREATE POLICY "platform admin all stores" ON public.stores
  FOR ALL USING (public.is_platform_admin()) WITH CHECK (public.is_platform_admin());

DROP POLICY IF EXISTS "members read own membership" ON public.store_members;
DROP POLICY IF EXISTS "manager reads store memberships" ON public.store_members;
DROP POLICY IF EXISTS "owner manages members" ON public.store_members;

CREATE POLICY "members read own membership" ON public.store_members
  FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "manager reads store memberships" ON public.store_members
  FOR SELECT USING (public.is_store_member(store_id, 'manager') OR public.is_platform_admin());
CREATE POLICY "owner manages members" ON public.store_members
  FOR ALL USING (public.is_store_member(store_id, 'owner') OR public.is_platform_admin())
  WITH CHECK (public.is_store_member(store_id, 'owner') OR public.is_platform_admin());

-- ---------- 6. Loja padrão "quero-bis" ----------
INSERT INTO public.stores (slug, name, tagline, city, status, plan, monthly_fee_brl, commission_pct, activated_at)
VALUES ('quero-bis', 'Quero Bis', 'A sorveteria mais amada do bairro', NULL, 'active', 'founder', 0, 0, now())
ON CONFLICT (slug) DO NOTHING;

-- ---------- 7. Coluna store_id em toda tabela operacional ----------
DO $$
DECLARE
  t text;
  tables text[] := ARRAY[
    'products','categories','combos','product_recipes','product_badges','product_templates','media_library',
    'inventory_items','inventory_movements',
    'restaurant_tables','floor_plan_walls','waiters',
    'couriers','courier_locations','delivery_offers','route_optimizations','route_optimization_settings',
    'print_printers','print_jobs','print_settings',
    'cash_sessions','cash_close_reports','cash_close_settings','cash_movements',
    'pwa_settings','skeleton_settings','sla_settings','sound_alert_settings','sound_alerts',
    'prep_forecast_settings','proof_of_delivery_settings','vip_ranking_settings','voice_copilot_settings',
    'whatsapp_ai_settings','whatsapp_ai_logs','whatsapp_conversations','whatsapp_messages','whatsapp_ingest_logs',
    'daily_insight_settings','daily_insights','ai_insights','ai_campaigns',
    'ai_growth_chat','ai_growth_threads','ai_conversation_memory',
    'copilot_actions','copilot_messages','copilot_threads',
    'competitor_analyses','automation_runs',
    'review_settings','reviews','review_helpful_votes',
    'loyalty','loyalty_coupons','loyalty_tiers','promo_coupons','promo_coupon_redemptions',
    'birthday_gifts','birthday_settings',
    'referral_settings','referral_events','referral_codes',
    'push_subscriptions','push_campaigns','push_automations','push_deliveries',
    'winback_settings','winback_sends','site_popups',
    'site_settings',
    'orders','order_items','abandoned_carts','shared_carts','favorites'
  ];
BEGIN
  FOREACH t IN ARRAY tables LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name=t)
       AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name=t AND column_name='store_id') THEN
      EXECUTE format(
        'ALTER TABLE public.%I ADD COLUMN store_id uuid NOT NULL DEFAULT public.default_store_id() REFERENCES public.stores(id) ON DELETE CASCADE',
        t
      );
      EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I(store_id)', 'idx_'||t||'_store_id', t);
    END IF;
  END LOOP;
END $$;

-- ---------- 8. UNIQUE(store_id) em tabelas de config 1-linha-por-loja ----------
DO $$
DECLARE
  t text;
  cfg_tables text[] := ARRAY[
    'site_settings','pwa_settings','skeleton_settings','sla_settings','sound_alert_settings',
    'prep_forecast_settings','proof_of_delivery_settings','vip_ranking_settings','voice_copilot_settings',
    'whatsapp_ai_settings','daily_insight_settings','review_settings','birthday_settings',
    'referral_settings','print_settings','cash_close_settings','route_optimization_settings','winback_settings'
  ];
BEGIN
  FOREACH t IN ARRAY cfg_tables LOOP
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name=t AND column_name='store_id') THEN
      EXECUTE format('CREATE UNIQUE INDEX IF NOT EXISTS %I ON public.%I(store_id)', 'uq_'||t||'_store_id', t);
    END IF;
  END LOOP;
END $$;

-- ---------- 9. site_settings seed inicial da loja quero-bis ----------
INSERT INTO public.site_settings (id, name, tagline, updated_at)
SELECT 1, 'Quero Bis', 'A sorveteria mais amada do bairro', now()
WHERE NOT EXISTS (SELECT 1 FROM public.site_settings);

-- ---------- 10. Triggers de updated_at nas tabelas novas ----------
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

DROP TRIGGER IF EXISTS trg_stores_updated_at ON public.stores;
CREATE TRIGGER trg_stores_updated_at BEFORE UPDATE ON public.stores
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_store_members_updated_at ON public.store_members;
CREATE TRIGGER trg_store_members_updated_at BEFORE UPDATE ON public.store_members
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();