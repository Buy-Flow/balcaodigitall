import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { calculateCheckoutAmount } from "./checkout-amount";
import { productChargePrice } from "./product-charge-price";
import { calcDeliveryFee, geocodeAddress, haversineKm, isWithinRadius, parseDeliveryZone } from "./delivery-zone";

export async function deriveCheckoutAmount(client: SupabaseClient<Database>, orderId: string) {
  const { data: order, error } = await client.from("orders")
    .select("store_id,status,mode,address,service_fee,coupon_discount").eq("id", orderId).single();
  if (error || !order || order.status !== "pendente") throw new Error("Pedido indisponível para pagamento");
  const { data: items, error: itemError } = await client.from("order_items")
    .select("quantity,unit_price,product_id,size,extras").eq("order_id", orderId).eq("store_id", order.store_id);
  const { data: settings, error: settingsError } = await client.from("site_settings")
    .select("delivery_fee,free_delivery_threshold,delivery_zone_json,store_lat,store_lng,city,global_extras")
    .eq("store_id", order.store_id).single();
  if (itemError || settingsError || !items || !settings) throw new Error("Não foi possível calcular o pedido");
  const { data: products, error: productError } = await client.from("products")
    .select("id,base_price,category,sizes,extras,is_custom,option_groups,is_upsell,upsell_price")
    .eq("store_id", order.store_id).in("id", items.flatMap((i) => i.product_id ? [i.product_id] : []));
  const { data: categories, error: categoryError } = await client.from("categories").select("id,extras").eq("store_id", order.store_id);
  if (productError || categoryError || !products || !categories) throw new Error("Não foi possível validar os produtos");
  const pricedItems = items.map((item) => {
    const product = products.find((p) => p.id === item.product_id);
    if (!product) throw new Error("Produto inválido para esta loja");
    const category = categories.find((c) => c.id === product.category);
    return { ...item, unit_price: productChargePrice(product, item, settings.global_extras, category?.extras ?? []) };
  });
  let fee = 0;
  if (order.mode === "entrega") {
    fee = Number(settings.delivery_fee ?? 0);
    const zone = parseDeliveryZone(settings.delivery_zone_json);
    if (zone.enabled && settings.store_lat != null && settings.store_lng != null) {
      const address = order.address ? await geocodeAddress(order.address, { city: settings.city ?? "" }) : null;
      if (!address) throw new Error("Não foi possível validar o endereço de entrega");
      const km = haversineKm({ lat: Number(settings.store_lat), lng: Number(settings.store_lng) }, address);
      if (!isWithinRadius(km, zone)) throw new Error("Endereço fora do raio de entrega");
      fee = calcDeliveryFee(km, zone, fee);
    }
    const subtotal = pricedItems.reduce((sum, item) => sum + Number(item.unit_price) * item.quantity, 0);
    if (Number(settings.free_delivery_threshold) > 0 && subtotal >= Number(settings.free_delivery_threshold)) fee = 0;
  }
  const amount = calculateCheckoutAmount(pricedItems, fee, Number(order.service_fee ?? 0), Number(order.coupon_discount ?? 0));
  const { error: saveError } = await client.from("orders").update({ ...amount, delivery_fee: fee })
    .eq("id", orderId).eq("store_id", order.store_id).eq("status", "pendente");
  if (saveError) throw new Error("Não foi possível consolidar o pedido");
  return amount.total;
}