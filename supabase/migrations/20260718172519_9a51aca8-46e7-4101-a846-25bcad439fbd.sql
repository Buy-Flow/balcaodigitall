
-- Fase 3.5 · Bloco 1: torna set_pix_key tenant-aware
CREATE OR REPLACE FUNCTION public.set_pix_key(_val text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _store_id uuid;
BEGIN
  -- Requer perfil admin (super-admin da plataforma OU owner/manager de loja).
  IF NOT (
    public.has_role(auth.uid(), 'admin')
    OR EXISTS (
      SELECT 1 FROM public.store_members
      WHERE user_id = auth.uid()
        AND role IN ('owner', 'manager')
    )
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  _store_id := public.current_store_id();
  IF _store_id IS NULL THEN
    RAISE EXCEPTION 'store_context_missing' USING ERRCODE = '42501';
  END IF;

  UPDATE public.site_settings
     SET pix_key = COALESCE(_val, '')
   WHERE store_id = _store_id;
END;
$function$;
