
-- Fase 3 - Parte 2A: Blindagem RLS multi-tenant via policies RESTRICTIVE
DO $$
DECLARE
  r RECORD;
  policy_name text := 'tenant_isolation_by_store';
BEGIN
  FOR r IN
    SELECT c.table_name
    FROM information_schema.columns c
    JOIN pg_class pc ON pc.relname = c.table_name
    JOIN pg_namespace pn ON pn.oid = pc.relnamespace AND pn.nspname = c.table_schema
    WHERE c.table_schema = 'public'
      AND c.column_name = 'store_id'
      AND c.table_name NOT IN ('stores', 'store_members')
      AND pc.relrowsecurity = true
  LOOP
    -- Drop existing policy if present (idempotência)
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', policy_name, r.table_name);
    -- Create RESTRICTIVE policy: só authenticated é restringido; anon segue com policies permissivas
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR ALL TO authenticated '
      || 'USING (store_id = public.current_store_id() OR public.is_platform_admin()) '
      || 'WITH CHECK (store_id = public.current_store_id() OR public.is_platform_admin())',
      policy_name, r.table_name
    );
  END LOOP;
END $$;
