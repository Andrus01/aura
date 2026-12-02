import { NextResponse } from "next/server";
import { getProducts } from "@/lib/products";
import { catalogPrices } from "@/lib/pricing";

export async function GET() {
  const products = await getProducts({ strict: true });
  return NextResponse.json(catalogPrices(products), { headers: { "Cache-Control": "no-store" } });
}
