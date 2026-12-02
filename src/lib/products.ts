import { getStore } from "@netlify/blobs";
import type { Prisma } from "@prisma/client";
import { staticProducts } from "./products.static";
import { isNetlifyRuntime } from "./runtime";
import type { Product, ProductSale } from "./types";
import { priceQuantity } from "./pricing";

const PRODUCT_STORE = "aura-product-inventory";

interface ProductInventory {
  priceCents: number;
  stock: number;
  saleState?: SaleState | null;
}

interface SaleState extends ProductSale {
  reservations: Record<string, number>;
}

type SaleEdit = Omit<ProductSale, "remaining"> & { remaining?: number | null };

export class ProductPricesChangedError extends Error {}

export class InvalidProductSaleError extends Error {}

export class ProductNotFoundError extends Error {
  constructor(id: string) {
    super(`Product not found: ${id}`);
    this.name = "ProductNotFoundError";
  }
}

function inventoryKey(id: string) {
  return `products/${id}`;
}

function isProductInventory(value: unknown): value is ProductInventory {
  if (!value || typeof value !== "object") return false;
  const inventory = value as Partial<ProductInventory>;
  return (
    Number.isSafeInteger(inventory.priceCents) &&
    inventory.priceCents! >= 0 &&
    Number.isSafeInteger(inventory.stock) &&
    inventory.stock! >= 0
  );
}

function productStore() {
  // Strong reads make an admin save visible on the storefront immediately.
  return getStore({ name: PRODUCT_STORE, consistency: "strong" });
}

async function getNetlifyProducts(): Promise<Product[]> {
  const store = productStore();

  return Promise.all(
    staticProducts.map(async (product) => {
      const inventory: unknown = await store.get(inventoryKey(product.id), {
        type: "json",
      });

      return isProductInventory(inventory) ? { ...product, ...publicInventory(inventory) } : product;
    })
  );
}

/** Fetch all products (with images + notes) ordered for display. */
export async function getProducts({ strict = false } = {}): Promise<Product[]> {
  if (isNetlifyRuntime()) {
    try {
      return await getNetlifyProducts();
    } catch (error) {
      if (strict) throw error;
      console.error("Product inventory unavailable, using static catalog:", error);
      return staticProducts;
    }
  }

  try {
    const { prisma } = await import("./db");
    const rows = await prisma.product.findMany({
      orderBy: { order: "asc" },
      include: {
        images: { orderBy: { order: "asc" } },
        notes: { orderBy: { order: "asc" } },
      },
    });
    if (rows.length > 0) {
      return rows.map(({ saleState, ...row }) => ({
        ...row,
        ...publicInventory({ ...row, saleState: parseSaleState(saleState) }),
      })) as Product[];
    }
  } catch (error) {
    if (strict) throw error;
    console.error("Product DB unavailable, using static catalog:", error);
  }

  return staticProducts;
}

function parseSaleState(value: string | null): SaleState | null {
  return value ? JSON.parse(value) : null;
}

function publicInventory({ priceCents, stock, saleState }: ProductInventory) {
  const sale: ProductSale | null = saleState ? {
    priceCents: saleState.priceCents,
    startsOn: saleState.startsOn,
    endsOn: saleState.endsOn,
    remaining: saleState.remaining,
  } : null;
  return { priceCents, stock, sale };
}

// Compare and swap the whole inventory snapshot so two checkouts cannot reserve the same unit.
async function changeProductInventory(
  id: string,
  change: (current: ProductInventory) => ProductInventory,
  tx?: Prisma.TransactionClient,
): Promise<ProductInventory> {
  if (isNetlifyRuntime()) {
    const product = staticProducts.find((entry) => entry.id === id);
    if (!product) throw new ProductNotFoundError(id);
    const store = productStore();
    const key = inventoryKey(id);
    for (let attempt = 0; attempt < 8; attempt++) {
      const blob = await store.getWithMetadata(key, { type: "json" });
      if (blob && !blob.etag) throw new Error("Missing inventory ETag");
      const current = isProductInventory(blob?.data)
        ? blob.data
        : { priceCents: product.priceCents, stock: product.stock };
      const updated = change(current);
      if (updated === current) return current;
      const { modified, etag } = await store.set(
        key, JSON.stringify(updated), blob?.etag ? { onlyIfMatch: blob.etag } : { onlyIfNew: true },
      );
      if (modified) {
        if (!etag) throw new Error("Inventory write was not confirmed");
        return updated;
      }
    }
  } else {
    const prisma = tx ?? (await import("./db")).prisma;
    for (let attempt = 0; attempt < 8; attempt++) {
      const row = await prisma.product.findUnique({
        where: { id }, select: { priceCents: true, stock: true, saleState: true },
      });
      if (!row) throw new ProductNotFoundError(id);
      const current = { ...row, saleState: parseSaleState(row.saleState) };
      const updated = change(current);
      if (updated === current) return current;
      const { count } = await prisma.product.updateMany({
        where: { id, ...row },
        data: { ...updated, saleState: updated.saleState ? JSON.stringify(updated.saleState) : null },
      });
      if (count) return updated;
    }
  }

  throw new Error("Product inventory changed too often");
}

export async function updateProductInventory(
  id: string,
  { priceCents, stock, sale }: { priceCents: number; stock: number; sale?: SaleEdit | null },
) {
  const updated = await changeProductInventory(id, (current) => {
    const remaining = sale?.remaining !== undefined ? sale.remaining : current.saleState?.remaining ?? null;
    const saleState = sale === undefined ? current.saleState : sale && {
      ...sale,
      remaining,
      reservations: remaining === null ? {} : current.saleState?.reservations ?? {},
    };
    if (saleState && saleState.priceCents >= priceCents) {
      throw new InvalidProductSaleError("Soodushind peab olema tavahinnast väiksem.");
    }
    return { priceCents, stock, saleState };
  });
  return { id, ...publicInventory(updated) };
}

export async function reserveSaleUnits(
  id: string,
  orderId: string,
  quantity: number,
  quote: ReturnType<typeof priceQuantity>,
  regularPriceCents: number,
  tx?: Prisma.TransactionClient,
) {
  await changeProductInventory(id, (current) => {
    const { saleState } = current;
    const actual = priceQuantity(publicInventory(current), quantity);
    if (
      actual.saleQuantity !== quote.saleQuantity ||
      actual.sale?.priceCents !== quote.sale?.priceCents ||
      (actual.sale?.remaining === null) !== (quote.sale?.remaining === null) ||
      current.priceCents !== regularPriceCents
    ) throw new ProductPricesChangedError();
    if (!saleState || saleState.remaining === null || actual.saleQuantity === 0) return current;

    return {
      ...current,
      saleState: {
        ...saleState,
        remaining: saleState.remaining - actual.saleQuantity,
        reservations: tx ? saleState.reservations : { ...saleState.reservations, [orderId]: actual.saleQuantity },
      },
    };
  }, tx);
}

export async function settleSaleReservation(id: string, orderId: string, paid: boolean) {
  try {
    await changeProductInventory(id, (current) => {
      const { saleState } = current;
      if (!saleState || saleState.remaining === null) return current;
      const { [orderId]: reserved, ...reservations } = saleState.reservations;
      if (!reserved) return current;
      return {
        ...current,
        saleState: {
          ...saleState,
          remaining: saleState.remaining + (paid ? 0 : reserved),
          reservations,
        },
      };
    });
  } catch (error) {
    if (!(error instanceof ProductNotFoundError)) throw error;
  }
}
