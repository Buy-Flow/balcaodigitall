import { z } from "zod";
import { getDefaultExtras } from "./default-product-extras";

const extraSchema = z.object({ id: z.string(), label: z.string(), price: z.number().nonnegative() });
const sizeSchema = z.object({ id: z.string(), label: z.string(), priceDelta: z.number() });
const groupSchema = z.object({ name: z.string(), type: z.enum(["single", "multi"]), required: z.boolean().optional(), freeCount: z.number().optional(), pricePerExtra: z.number().optional(), options: z.array(z.object({ label: z.string(), price: z.number().nonnegative().optional() })) });
export type ChargeProduct = { base_price: number; category: string; sizes: unknown; extras: unknown; is_custom: boolean | null; option_groups: unknown; is_upsell: boolean | null; upsell_price: number | null };

/** Submitted extra prices and unit prices are deliberately never read. */
export function productChargePrice(product: ChargeProduct, item: { size: string | null; extras: unknown }, globalExtras: unknown, categoryExtras: unknown) {
  const submitted = z.array(z.object({ label: z.string() })).parse(item.extras ?? []);
  const selections = submitted.map(({ label }) => {
    const match = label.match(/^(.*) x(\d+)$/);
    const quantity = match ? Number(match[2]) : 1;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) throw new Error("Adicional inválido");
    return { label: match?.[1] ?? label, quantity };
  });
  if (new Set(selections.map((s) => s.label)).size !== selections.length) throw new Error("Adicional duplicado");
  const groups = groupSchema.array().parse(product.option_groups ?? []);
  let value = 0;
  if (product.is_custom && groups.length) {
    const used = new Set<string>();
    for (const group of groups) {
      if (group.type === "single") {
        const option = group.options.find((o) => o.label === item.size);
        if (!option && group.required) throw new Error("Escolha obrigatória ausente");
        value += option?.price ?? 0;
      } else {
        const picked = selections.filter((s) => s.label.startsWith(`${group.name}: `));
        if (!picked.length && group.required) throw new Error("Escolha obrigatória ausente");
        picked.forEach((selection, index) => {
          const option = group.options.find((o) => `${group.name}: ${o.label}` === selection.label);
          if (!option) throw new Error("Opção inválida");
          used.add(selection.label);
          const base = (option.price ?? 0) > 0 ? Number(option.price) : Number(group.pricePerExtra ?? 0);
          const first = (option.price ?? 0) > 0 ? Number(option.price) : index >= (group.freeCount ?? 0) ? Number(group.pricePerExtra ?? 0) : 0;
          value += first + base * 0.5 * (selection.quantity - 1);
        });
      }
    }
    if (used.size !== selections.length) throw new Error("Opção inválida");
  } else {
    value = product.is_upsell && product.upsell_price != null ? Math.min(product.base_price, product.upsell_price) : product.base_price;
    const sizes = sizeSchema.array().parse(product.sizes ?? []);
    const size = sizes.find((s) => s.label === item.size || s.id === item.size);
    if (sizes.length && !size) throw new Error("Tamanho inválido");
    value += size?.priceDelta ?? 0;
    const ownExtras = extraSchema.array().parse(product.extras ?? []);
    const pools = [...extraSchema.array().parse(globalExtras ?? []), ...extraSchema.array().parse(categoryExtras ?? []), ...(ownExtras.length ? ownExtras : getDefaultExtras(product.category))];
    const seen = new Set<string>();
    const extras = pools.filter((e) => { if (seen.has(e.id)) return false; seen.add(e.id); return true; });
    for (const selection of selections) {
      const extra = extras.find((e) => e.label === selection.label);
      if (!extra) throw new Error("Adicional inválido");
      value += extra.price * (1 + 0.5 * (selection.quantity - 1));
    }
  }
  if (!Number.isFinite(value) || value < 0) throw new Error("Preço inválido");
  return Math.round(value * 100) / 100;
}