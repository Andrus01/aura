import type { CartLine, Product, ProductPricing } from "./types";

export type CatalogPrices = Record<string, ProductPricing>;

export function catalogPrices(products: Product[]): CatalogPrices {
  return Object.fromEntries(products.map(({ slug, priceCents, sale }) => [slug, { priceCents, sale }]));
}

export function priceCart(lines: CartLine[], prices: CatalogPrices) {
  return lines.map((line) => {
    const pricing = prices[line.slug] ?? line;
    return { ...line, priceCents: pricing.priceCents, ...priceQuantity(pricing, line.quantity) };
  });
}

const tallinnDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Tallinn" });

export function activeSale(product: ProductPricing, today = tallinnDate.format(new Date())) {
  const { sale } = product;
  if (
    !sale || sale.priceCents >= product.priceCents || sale.remaining === 0 ||
    (sale.startsOn && today < sale.startsOn) || (sale.endsOn && today > sale.endsOn)
  ) return null;
  return sale;
}

export function priceQuantity(product: ProductPricing, quantity: number) {
  const sale = activeSale(product);
  const saleQuantity = sale ? Math.min(quantity, sale.remaining ?? quantity) : 0;
  const regularQuantity = quantity - saleQuantity;
  return {
    sale,
    saleQuantity,
    regularQuantity,
    totalCents: saleQuantity * (sale?.priceCents ?? 0) + regularQuantity * product.priceCents,
  };
}
