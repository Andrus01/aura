"use client";

import { useCatalogPricing } from "@/components/providers/CatalogPricing";
import { formatPrice } from "@/lib/format";
import { activeSale } from "@/lib/pricing";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { Product } from "@/lib/types";

export function ProductPrice({ product, dict, className }: { product: Product; dict: Dictionary; className?: string }) {
  const { prices } = useCatalogPricing();
  const pricing = prices[product.slug] ?? product;
  const sale = activeSale(pricing);
  return (
    <span className={className}>
      {sale && <del className="mr-2 text-[0.7em] text-cream/55"><span className="sr-only">{dict.shop.regularPrice} </span>{formatPrice(pricing.priceCents)}</del>}
      {sale && <span className="sr-only">{dict.shop.salePrice} </span>}
      {formatPrice(sale?.priceCents ?? pricing.priceCents)}
    </span>
  );
}

export function SaleDetails({ product, dict, className }: { product: Product; dict: Dictionary; className?: string }) {
  const { prices, locale } = useCatalogPricing();
  const sale = activeSale(prices[product.slug] ?? product);
  if (!sale || (sale.remaining === null && !sale.endsOn && !sale.startsOn)) return null;

  const date = sale.endsOn ?? sale.startsOn;
  return (
    <span className={className}>
      {sale.remaining !== null && <span className="block">{dict.shop.saleRemaining.replace("{count}", String(sale.remaining))}</span>}
      {date && (
        <span className="block">
          {sale.endsOn ? dict.shop.saleUntil : dict.shop.saleFrom}{" "}
          <time dateTime={date}>{new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(new Date(date))}</time>
        </span>
      )}
    </span>
  );
}
