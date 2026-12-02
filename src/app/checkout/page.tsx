import type { Metadata } from "next";
import CheckoutClient from "./CheckoutClient";
import { getProducts } from "@/lib/products";
import { catalogPrices } from "@/lib/pricing";
import { CatalogPricing } from "@/components/providers/CatalogPricing";
import { getI18n } from "@/lib/i18n/server";

export const metadata: Metadata = {
  title: "Vormista tellimus",
  description: "Morning Spirit — checkout.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function CheckoutPage() {
  const [{ locale, dict }, products] = await Promise.all([getI18n(), getProducts()]);

  return (
    <CatalogPricing initial={catalogPrices(products)} locale={locale}>
      <CheckoutClient dict={dict} locale={locale} />
    </CatalogPricing>
  );
}
