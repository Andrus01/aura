import { getStore } from "@netlify/blobs";
import { isNetlifyRuntime } from "./runtime";

const invoiceStore = () => getStore({ name: "aura-orders", consistency: "strong" });
const invoiceKey = (id: string) => `orders/${id}.json`;

export class InvoiceWriteUncertainError extends Error {}

export interface AdminOrder {
  id: string;
  reference: string;
  customerName: string;
  email: string;
  phone: string;
  deliveryMethod: string;
  comments: string | null;
  subtotalCents: number;
  shippingCents: number;
  currency: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  paymentProvider: string | null;
  montonioUuid: string | null;
  shippingCarrier: string | null;
  shippingMethodType: string | null;
  pickupPointId: string | null;
  pickupPointName: string | null;
  shipmentStatus: string | null;
  createdAt: Date;
  items: {
    id: string;
    productName: string;
    volume: string;
    unitPriceCents: number;
    quantity: number;
  }[];
}

export async function getOrders(): Promise<AdminOrder[]> {
  try {
    if (isNetlifyRuntime()) {
      const store = invoiceStore();
      const { blobs } = await store.list({ prefix: "orders/" });
      const orders = await Promise.all(blobs.map(async ({ key }) => {
        const order: (Omit<AdminOrder, "createdAt"> & { createdAt: string }) | null =
          await store.get(key, { type: "json" });
        return order && { ...order, createdAt: new Date(order.createdAt) };
      }));
      return orders.filter((order) => order !== null).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }

    const { prisma } = await import("./db");
    const rows = await prisma.order.findMany({
      orderBy: { createdAt: "desc" },
      include: { items: { orderBy: { productName: "asc" } } },
    });
    return rows as unknown as AdminOrder[];
  } catch (error) {
    console.error("Order DB unavailable:", error);
    return [];
  }
}

export async function saveInvoiceOrder(order: AdminOrder) {
  const store = invoiceStore();
  const key = invoiceKey(order.id);
  try {
    const result = await store.set(key, JSON.stringify(order), { onlyIfNew: true });
    if (!result.modified || !result.etag) throw new Error("Invoice write was not confirmed");
  } catch (error) {
    // A write can succeed even when its response is lost.
    const stored = await store.get(key, { type: "json" }).catch((cause) => {
      throw new InvoiceWriteUncertainError("Could not verify whether the order was saved", { cause });
    });
    if (!stored) throw error;
  }
}
