
-- Backfill: admins existentes viram owners da loja mãe
INSERT INTO public.store_members (store_id, user_id, role, accepted_at)
SELECT
  (SELECT id FROM public.stores ORDER BY created_at ASC LIMIT 1) AS store_id,
  ur.user_id,
  'owner'::store_role,
  now()
FROM public.user_roles ur
WHERE ur.role = 'admin'
  AND EXISTS (SELECT 1 FROM public.stores)
ON CONFLICT (store_id, user_id) DO NOTHING;

-- Fallback: se o usuário não é membro de nenhuma loja, retornar a loja mãe
CREATE OR REPLACE FUNCTION public.current_store_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT store_id FROM public.store_members
       WHERE user_id = auth.uid()
       ORDER BY created_at ASC NULLS LAST LIMIT 1),
    (SELECT id FROM public.stores ORDER BY created_at ASC LIMIT 1)
  );
$$;
