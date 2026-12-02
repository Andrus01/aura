import { NextResponse } from "next/server";
import { sendAdminNewOrderEmail } from "@/lib/email";
import { InvoiceWriteUncertainError, saveInvoiceOrder } from "@/lib/orders";
import { priceQuantity } from "@/lib/pricing";
import { getProducts, ProductPricesChangedError, reserveSaleUnits, settleSaleReservation } from "@/lib/products";
import { isNetlifyRuntime } from "@/lib/runtime";
import { shippingCentsFor } from "@/lib/shipping";
import type { Product } from "@/lib/types";

interface IncomingItem {
  slug: string;
  quantity: number;
  totalCents?: number;
}

interface OrderPayload {
  name: string;
  email: string;
  phone: string;
  deliveryMethod?: string;
  comments?: string;
  items: IncomingItem[];
  pickupPointName?: string;
}

const pricesChanged = () => NextResponse.json({ code: "PRICES_CHANGED" }, { status: 409 });

function invalid(error: string) {
  return NextResponse.json({ error }, { status: 422 });
}

export async function POST(req: Request) {
  let payload: OrderPayload | null;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "Vigane päring." }, { status: 400 });
  }

  const { name, email, phone, deliveryMethod, comments, items, pickupPointName } = payload ?? {};
  if (
    typeof name !== "string" || !name.trim() ||
    typeof email !== "string" || !email.trim() ||
    typeof phone !== "string" || !phone.trim()
  ) {
    return invalid("Palun täida nimi, e-post ja telefon.");
  }
  if (deliveryMethod !== "pickup" && deliveryMethod !== "store") {
    return invalid("Vigane tarneviis.");
  }
  if (deliveryMethod === "pickup" && (typeof pickupPointName !== "string" || !pickupPointName.trim())) {
    return invalid("Palun sisesta soovitud pakiautomaat.");
  }
  if (!Array.isArray(items) || items.length === 0) return invalid("Ostukorv on tühi.");

  const requested = new Map<string, IncomingItem>();
  for (const line of items) {
    if (!line || typeof line.slug !== "string" || !Number.isSafeInteger(line.quantity) || line.quantity < 1 || requested.has(line.slug)) {
      return invalid("Vigane toote kogus.");
    }
    requested.set(line.slug, line);
  }

  try {
    const products = await getProducts({ strict: true });
    const quotes: { product: Product; quantity: number; pricing: ReturnType<typeof priceQuantity> }[] = [];
    for (const [slug, line] of requested) {
      const product = products.find((entry) => entry.slug === slug);
      if (!product || line.quantity > 2147483647) return invalid("Vigane toode või kogus.");
      const pricing = priceQuantity(product, line.quantity);
      if (line.totalCents !== undefined && line.totalCents !== pricing.totalCents) return pricesChanged();
      quotes.push({ product, quantity: line.quantity, pricing });
    }
    const items = quotes.flatMap(({ product, pricing }) => {
      const item = { productSlug: product.slug, productName: product.name, volume: product.volume, productId: product.id };
      const regular = { ...item, unitPriceCents: product.priceCents, quantity: pricing.regularQuantity };
      const sale = pricing.sale && { ...item, unitPriceCents: pricing.sale.priceCents, quantity: pricing.saleQuantity };
      return [...(sale ? [sale] : []), ...(regular.quantity > 0 ? [regular] : [])];
    });
    const subtotalCents = quotes.reduce((total, { pricing }) => total + pricing.totalCents, 0);
    const shippingCents = shippingCentsFor(deliveryMethod);
    const grandTotalCents = subtotalCents + shippingCents;
    if (grandTotalCents > 2147483647) return invalid("Tellimuse summa on liiga suur.");

    const id = crypto.randomUUID();
    const createdAt = new Date();
    const reference = "MS-" + createdAt.toISOString().slice(0, 10).replaceAll("-", "") + "-" + id.slice(0, 8).toUpperCase();
    const orderData = {
      id,
      reference,
      createdAt,
      customerName: name.trim(),
      email: email.trim(),
      phone: phone.trim(),
      deliveryMethod,
      comments: typeof comments === "string" ? comments.trim() || null : null,
      subtotalCents,
      shippingCents,
      currency: "EUR",
      status: "invoice",
      paymentStatus: "INVOICE",
      paymentMethod: "invoice",
      paymentProvider: null,
      montonioUuid: null,
      shippingCarrier: null,
      shippingMethodType: deliveryMethod === "pickup" ? "pickupPoint" : deliveryMethod,
      pickupPointId: null,
      pickupPointName: deliveryMethod === "pickup" ? pickupPointName?.trim() ?? null : null,
      shipmentStatus: null,
    };

    let order;
    if (isNetlifyRuntime()) {
      const held = [];
      order = { ...orderData, items: items.map((item) => ({ ...item, id: crypto.randomUUID() })) };
      try {
        for (const { product, quantity, pricing } of quotes) {
          if (pricing.sale && pricing.sale.remaining !== null) held.push(product.id);
          await reserveSaleUnits(product.id, id, quantity, pricing, product.priceCents);
        }
        await saveInvoiceOrder(order);
      } catch (error) {
        if (!(error instanceof InvoiceWriteUncertainError)) {
          await Promise.all(held.map((productId) => settleSaleReservation(productId, id, false)));
        }
        throw error;
      }
      await Promise.all(held.map((productId) =>
        settleSaleReservation(productId, id, true).catch((error) => console.error("Invoice reservation cleanup failed:", error)),
      ));
    } else {
      const { prisma } = await import("@/lib/db");
      order = await prisma.$transaction(async (tx) => {
        for (const { product, quantity, pricing } of quotes) {
          await reserveSaleUnits(product.id, id, quantity, pricing, product.priceCents, tx);
        }
        return tx.order.create({ data: { ...orderData, items: { create: items } }, include: { items: true } });
      });
    }

    await sendAdminNewOrderEmail(order).catch((error) => console.error("Invoice notification failed:", error));
    return NextResponse.json({ ok: true, mode: "invoice", reference, subtotalCents, shippingCents, grandTotalCents });
  } catch (error) {
    if (error instanceof ProductPricesChangedError) return pricesChanged();
    console.error("Invoice order could not be saved:", error);
    return NextResponse.json({ error: "Tellimuse salvestamine ebaõnnestus. Proovi uuesti." }, { status: 503 });
  }
}
