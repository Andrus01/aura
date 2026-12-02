"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { Locale } from "@/lib/i18n/dictionaries";
import type { CatalogPrices } from "@/lib/pricing";

const PricingContext = createContext<{
  prices: CatalogPrices;
  locale: Locale;
  refresh: () => Promise<void>;
}>({ prices: {}, locale: "et", refresh: async () => {} });

export function CatalogPricing({ initial, locale, children }: {
  initial: CatalogPrices;
  locale: Locale;
  children: React.ReactNode;
}) {
  const [prices, setPrices] = useState(initial);
  const pending = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    try {
      const response = await fetch("/api/catalog/prices", { signal: request.signal });
      if (!response.ok) return;
      const latest: CatalogPrices = await response.json();
      if (!request.signal.aborted) setPrices(latest);
    } catch {
      // Keep the last quote until the catalog is available again.
    }
  }, []);

  useEffect(() => {
    const refreshVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const timer = window.setInterval(refreshVisible, 30_000);
    window.addEventListener("focus", refreshVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshVisible);
      pending.current?.abort();
    };
  }, [refresh]);

  return <PricingContext.Provider value={{ prices, locale, refresh }}>{children}</PricingContext.Provider>;
}

export const useCatalogPricing = () => useContext(PricingContext);
