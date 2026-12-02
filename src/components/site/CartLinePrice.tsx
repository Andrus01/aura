import { formatPrice } from "@/lib/format";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { priceCart } from "@/lib/pricing";

export function CartLinePrice({ line, dict }: {
  line: ReturnType<typeof priceCart>[number];
  dict: Dictionary;
}) {
  return (
    <div className="self-start whitespace-nowrap text-right text-sm text-gold">
      {formatPrice(line.totalCents)}
      {line.sale && (
        <div className="mt-1 text-xs text-cream/60">
          <p>{line.saleQuantity} × {formatPrice(line.sale.priceCents)} · {dict.shop.salePrice}</p>
          {line.regularQuantity > 0 && (
            <p>{line.regularQuantity} × {formatPrice(line.priceCents)} · {dict.shop.regularPrice}</p>
          )}
        </div>
      )}
    </div>
  );
}
