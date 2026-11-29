REVOKE EXECUTE ON FUNCTION public.tg_bootstrap_store_settings_manual(uuid, text) FROM PUBLIC, anon, authenticated;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT tablename, policyname FROM pg_policies
    WHERE schemaname='public' AND cmd='SELECT' AND qual='true'
      AND tablename IN ('sla_settings','birthday_settings','loyalty_tiers','product_badges','pwa_settings','proof_of_delivery_settings','referral_settings','review_settings','route_optimization_settings','skeleton_settings','vip_ranking_settings','floor_plan_walls','site_settings')
  LOOP
    EXECUTE format('ALTER POLICY %I ON public.%I USING (store_id IS NOT NULL)', r.policyname, r.tablename);
  END LOOP;
END $$;

DROP POLICY IF EXISTS "public read product-images" ON storage.objects;