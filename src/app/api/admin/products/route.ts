import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { isAdmin } from "@/lib/auth";
import { InvalidProductSaleError, ProductNotFoundError, updateProductInventory } from "@/lib/products";
import type { ProductSale } from "@/lib/types";

type SaleEdit = Omit<ProductSale, "remaining"> & { remaining?: number | null };

function isInteger(value: unknown, min = 0): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= 2147483647;
}

function isDate(value: unknown): value is string | null {
  if (value === null) return true;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isSaleEdit(value: unknown): value is SaleEdit | null | undefined {
  if (value == null) return true;
  if (typeof value !== "object") return false;
  const { priceCents, startsOn, endsOn, remaining } = value as Partial<SaleEdit>;
  return isInteger(priceCents, 1)
    && isDate(startsOn) && isDate(endsOn)
    && (!startsOn || !endsOn || startsOn <= endsOn)
    && (remaining == null || isInteger(remaining));
}

export async function PATCH(req: Request) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Puudub ligipääs." }, { status: 401 });
  }

  let body: { id?: string; priceCents?: number; stock?: number; sale?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Vigane päring." }, { status: 400 });
  }

  if (!body || typeof body.id !== "string" || !body.id) {
    return NextResponse.json({ error: "Toote ID puudub." }, { status: 422 });
  }

  const { id, priceCents, stock, sale } = body;
  if (!isInteger(priceCents) || !isInteger(stock)) {
    return NextResponse.json(
      { error: "Hind ja laoseis on mõlemad kohustuslikud." },
      { status: 422 }
    );
  }
  if (!isSaleEdit(sale)) {
    return NextResponse.json({ error: "Kontrolli soodushinda, kuupäevi ja koguselimiiti." }, { status: 422 });
  }

  let updated;
  try {
    updated = await updateProductInventory(id, { priceCents, stock, sale });
  } catch (error) {
    if (error instanceof ProductNotFoundError) {
      return NextResponse.json({ error: "Toodet ei leitud." }, { status: 404 });
    }
    if (error instanceof InvalidProductSaleError) {
      return NextResponse.json({ error: error.message }, { status: 422 });
    }
    console.error("Product inventory update failed:", error);
    return NextResponse.json(
      { error: "Salvestamine ebaõnnestus. Proovi uuesti." },
      { status: 500 }
    );
  }

  // Reflect changes on the public homepage (ISR)
  revalidatePath("/");

  return NextResponse.json({
    ok: true,
    product: updated,
  });
}
