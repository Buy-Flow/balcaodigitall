import { describe, expect, it } from "vitest";
import { calculateCheckoutAmount } from "../checkout-amount";
import { isAuthorizedCronRequest } from "../cron-auth";
import { productChargePrice, type ChargeProduct } from "../product-charge-price";

const product: ChargeProduct = { base_price: 12, category: "acai", sizes: [{ id: "large", label: "Grande", priceDelta: 5 }], extras: [{ id: "nut", label: "Nutella", price: 4 }], is_custom: false, option_groups: [], is_upsell: false, upsell_price: null };

describe("authoritative product prices", () => {
  it("uses catalog size and extra prices even when submitted prices are zero", () => {
    expect(productChargePrice(product, { size: "Grande", extras: [{ label: "Nutella x2", price: 0 }] }, [], [])).toBe(23);
  });
  it("rejects unknown sizes and extra selections", () => {
    expect(() => productChargePrice(product, { size: "fake", extras: [] }, [], [])).toThrow();
    expect(() => productChargePrice(product, { size: "Grande", extras: [{ label: "fake" }] }, [], [])).toThrow();
  });
  it("derives custom group prices from catalog rules", () => {
    expect(productChargePrice({ ...product, is_custom: true, option_groups: [{ name: "Copo", type: "single", required: true, options: [{ label: "Grande", price: 15 }] }, { name: "Frutas", type: "multi", freeCount: 1, pricePerExtra: 4, options: [{ label: "Banana" }, { label: "Morango" }] }] }, { size: "Grande", extras: [{ label: "Frutas: Banana x2", price: 0 }, { label: "Frutas: Morango", price: 0 }] }, [], [])).toBe(21);
  });
});

describe("checkout amounts", () => {
  it("derives price from validated items rather than submitted totals", () => {
    expect(calculateCheckoutAmount([{ product_id: "p", quantity: 2, unit_price: 12.5 }], 5, 0, 0)).toEqual({ subtotal: 25, total: 30 });
  });
  it("rejects orders without product-backed items", () => {
    expect(() => calculateCheckoutAmount([{ product_id: null, quantity: 1, unit_price: 5 }], 0, 0, 0)).toThrow();
    expect(() => calculateCheckoutAmount([], 5, 0, 0)).toThrow();
  });
  it("caps verified discounts and enforces the existing five-real minimum", () => {
    expect(() => calculateCheckoutAmount([{ product_id: "p", quantity: 1, unit_price: 10 }], 0, 0, 20)).toThrow();
    expect(calculateCheckoutAmount([{ product_id: "p", quantity: 1, unit_price: 10 }], 0, 0, 5).total).toBe(5);
  });
});

describe("win-back authorization", () => {
  it("rejects public keys, missing secrets and incorrect secrets", () => {
    expect(isAuthorizedCronRequest(new Headers({ apikey: "public-key" }), "private-secret")).toBe(false);
    expect(isAuthorizedCronRequest(new Headers({ "x-cron-secret": "wrong" }), "private-secret")).toBe(false);
    expect(isAuthorizedCronRequest(new Headers(), undefined)).toBe(false);
  });
  it("permits only the configured private scheduling secret", () => {
    expect(isAuthorizedCronRequest(new Headers({ "x-cron-secret": "private-secret" }), "private-secret")).toBe(true);
    expect(isAuthorizedCronRequest(new Headers({ "x-cron-key": "private-secret" }), "private-secret")).toBe(true);
  });
});