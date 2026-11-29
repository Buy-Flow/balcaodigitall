CREATE OR REPLACE FUNCTION public.guard_customer_payment_state()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_staff boolean;
BEGIN
  IF auth.role() = 'service_role' OR (auth.uid() IS NULL AND session_user IN ('postgres','supabase_admin')) THEN RETURN NEW; END IF;
  SELECT EXISTS (SELECT 1 FROM public.store_members WHERE store_id=NEW.store_id AND user_id=auth.uid() AND role IN ('owner','manager','cashier','staff','waiter')) INTO v_staff;
  IF v_staff THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status IS DISTINCT FROM 'pendente' OR NEW.paid_at IS NOT NULL OR NEW.asaas_payment_id IS NOT NULL OR NEW.asaas_status IS NOT NULL THEN
      RAISE EXCEPTION 'Pagamento deve ser confirmado pela loja ou pelo provedor' USING ERRCODE='42501';
    END IF;
    NEW.subtotal := 0; NEW.total := 0; NEW.service_fee := 0; NEW.coupon_discount := 0; NEW.coupon_code := NULL;
  ELSE
    IF (NEW.status IS DISTINCT FROM OLD.status AND NEW.status NOT IN ('pendente','cancelado'))
      OR NEW.paid_at IS DISTINCT FROM OLD.paid_at
      OR NEW.asaas_payment_id IS DISTINCT FROM OLD.asaas_payment_id
      OR NEW.asaas_status IS DISTINCT FROM OLD.asaas_status THEN
      RAISE EXCEPTION 'Pagamento deve ser confirmado pela loja ou pelo provedor' USING ERRCODE='42501';
    END IF;
  END IF;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.guard_customer_payment_state() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_customer_payment_state BEFORE INSERT OR UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.guard_customer_payment_state();

DO $migration$
DECLARE definition text;
BEGIN
  SELECT pg_get_functiondef('public.guard_order_financials()'::regprocedure) INTO definition;
  definition := replace(definition, 'IF TG_OP = ''INSERT'' THEN', 'IF TG_OP = ''UPDATE'' AND pg_trigger_depth() > 1 THEN
    NEW.subtotal := (SELECT COALESCE(SUM(unit_price * quantity), 0) FROM public.order_items WHERE order_id = NEW.id);
    NEW.total := GREATEST(0, NEW.subtotal + COALESCE(OLD.delivery_fee,0) + COALESCE(OLD.service_fee,0) - COALESCE(OLD.coupon_discount,0));
    RETURN NEW;
  END IF;
  IF TG_OP = ''INSERT'' THEN');
  EXECUTE definition;

  SELECT pg_get_functiondef('public.enforce_order_item_pricing()'::regprocedure) INTO definition;
  definition := replace(definition, 'IF NEW.product_id IS NULL THEN
    RETURN NEW;
  END IF;', 'IF NEW.product_id IS NULL THEN
    RAISE EXCEPTION ''Produto obrigatório'' USING ERRCODE=''22023'';
  END IF;');
  definition := replace(definition, 'WHERE id = NEW.product_id;', 'WHERE id = NEW.product_id AND store_id = NEW.store_id;');
  definition := replace(definition, 'IF v_base IS NULL THEN
    RETURN NEW;
  END IF;', 'IF v_base IS NULL THEN
    RAISE EXCEPTION ''Produto inválido para esta loja'' USING ERRCODE=''22023'';
  END IF;');
  EXECUTE definition;

  SELECT pg_get_functiondef('public.get_cash_close_aggregate(date,boolean,boolean)'::regprocedure) INTO definition;
  definition := replace(definition, 'BEGIN', 'BEGIN
  IF auth.role() IS DISTINCT FROM ''service_role'' AND (
    auth.uid() IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.store_members m
      WHERE m.store_id=v_store AND m.user_id=auth.uid()
      AND (m.role IN (''owner'',''manager'') OR EXISTS (
        SELECT 1 FROM public.user_roles r WHERE r.user_id=auth.uid() AND r.role::text IN (''admin'',''manager'')
      ))
    )
  ) THEN RAISE EXCEPTION ''Sem permissão para consultar vendas desta loja'' USING ERRCODE=''42501''; END IF;');
  EXECUTE definition;
END; $migration$;
REVOKE EXECUTE ON FUNCTION public.get_cash_close_aggregate(date,boolean,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_cash_close_aggregate(date,boolean,boolean) TO authenticated, service_role;