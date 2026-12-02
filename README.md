# Aura & Ood — Morning Spirit

A cinematic, scroll-driven e-commerce campaign site for the luxury unisex fragrance
**Morning Spirit** ("Koidiku Kaja / The Echo of Dawn"). Estonian-first, mobile-first,
production-ready.

## Stack

- **Next.js 15** (App Router) · **TypeScript** · **Tailwind CSS v3**
- **Framer Motion** — scroll reveals, parallax, pinned storytelling
- **Lenis** — smooth scroll (disabled under `prefers-reduced-motion`)
- **Prisma + SQLite** — products, images, notes, demo orders
- **Zustand** — local cart with `localStorage` persistence
- **sharp / ffmpeg** — asset optimisation pipeline

## Getting started

```bash
npm install                 # installs deps + runs `prisma generate`
npm run assets              # optimise /resources -> /public (webp + mp4/webm + posters)
npx prisma migrate dev      # create SQLite db + run seed (2 products)
npm run dev                 # http://localhost:3000
```

> `npm install` and `npm run assets` and the migration have already been run in this
> workspace. Just `npm run dev` to start.

## Editing content & catalogue

| What | Where |
|---|---|
| Prices, stock, product copy, images, notes | `prisma/seed.ts` → re-run `npx prisma db seed` |
| All on-page Estonian copy (i18n-ready) | `src/lib/content.ts` |
| Brand colours / typography / motion tokens | `tailwind.config.ts` |
| Which source assets map to which slugs | `scripts/optimize-assets.mjs` |

Prices are stored in **euro cents** (`12900` = €129,00). Current placeholders:
Morning Spirit 100 ml = **€129**, Discovery 10 ml = **€29**.

## Structure

```
src/
  app/
    page.tsx            # single cinematic long-scroll page
    checkout/           # demo checkout (form -> /api/orders -> SQLite)
    api/orders/route.ts # server re-prices from DB, saves demo order
    layout.tsx          # fonts, SEO metadata, JSON-LD, SmoothScroll
  components/
    sections/           # Hero, Story, Pyramid, ProductReveal, Shop, Why, Packaging, FinalCta
    site/               # Navigation, CartDrawer, Footer
    motion/             # Reveal, Parallax primitives
    providers/          # SmoothScroll (Lenis)
  lib/                  # db, products, content, format, types, hooks
  store/cart.ts         # zustand cart
prisma/                 # schema.prisma + seed.ts + dev.db
public/optimized/       # webp images   public/video/  mp4+webm+posters
```

## Sections

1. Cinematic hero (parallax bottle, dual CTA, scroll cue)
2. Pinned story "Koidiku Kaja" — dawn-blue → sunrise-amber transition + ambient video
3. Fragrance pyramid — Äratus / Koidiku kuma / Päeva aura with scroll-revealed notes
4. Product reveal — rotating bottle video + premium callouts
5. Shop — 2 product cards, quantity, add-to-cart, cart drawer
6. Why Morning Spirit — 4 benefits
7. Packaging — black & gold gifting
8. Final CTA — "Alusta päeva valgusega."

## Admin (`/admin`)

Password-protected admin panel to edit the catalogue and view orders — no code needed.

```
http://localhost:3000/admin
```

- **Password:** set `ADMIN_PASSWORD` in `.env` (default `aura-admin`). Login sets an
  httpOnly cookie (8h).
- **Tooted (Products):** edit the regular price, stock and optional sale price. The
  sale settings accept an optional start date, an inclusive end date in Tallinn time
  and a limit on the number of units sold at that price. Saving an invoice order uses
  the available sale units first and charges the regular price for the rest.
- Product edits and invoice orders use Netlify Blobs on Netlify and SQLite locally.
  Run `npx prisma migrate deploy` before using an existing local database with this schema.
- **Tellimused (Orders):** saved orders with customer details, delivery method,
  comments and line items.

> This is a lightweight demo auth (single shared password). Before going public, replace
> `src/lib/auth.ts` with hashed credentials + real sessions.

For raw DB access you can still use **Prisma Studio**: `npx prisma studio` → localhost:5555.

## Invoice orders and legacy Montonio integration

The storefront accepts invoice orders. It saves the selected delivery method and
parcel locker name with the order, then notifies the shop if SMTP is configured.
The Montonio return page and webhook remain available for historical orders.

## Accessibility & performance

- Full `prefers-reduced-motion` support (Lenis off, animations neutralised)
- All imagery via `next/image` (AVIF/WebP, responsive); optimised assets total ~3 MB
- Videos are muted, `playsInline`, poster-backed, and compressed (<650 KB each)
