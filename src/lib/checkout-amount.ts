type PricedItem = { quantity: number; unit_price: number; product_id: string | null };

/** Item prices have already passed the database's product-price triggers. */
export function calculateCheckoutAmount(
  items: PricedItem[],
  deliveryFee: number,
  serviceFee: number,
  verifiedDiscount: number,
) {
  if (!items.length || items.some((item) => !item.product_id || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 50 || !Number.isFinite(item.unit_price) || item.unit_price < 0)) {
    throw new Error("Itens do pedido inválidos");
  }
  const subtotalCents = items.reduce((sum, item) => sum + Math.round(item.unit_price * 100) * item.quantity, 0);
  if ([deliveryFee, serviceFee, verifiedDiscount].some((v) => !Number.isFinite(v) || v < 0)) throw new Error("Valores do pedido inválidos");
  const totalCents = subtotalCents + Math.round(deliveryFee * 100) + Math.round(serviceFee * 100) - Math.min(subtotalCents, Math.round(verifiedDiscount * 100));
  if (!Number.isSafeInteger(totalCents) || totalCents < 500) throw new Error("Pedido mínimo online de R$ 5,00");
  return { subtotal: subtotalCents / 100, total: totalCents / 100 };
}