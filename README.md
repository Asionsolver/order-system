# Shoe Order System (Idempotent Checkout)

A small full-stack order checkout system built with **Next.js (App Router)**, **Drizzle ORM**, and **PostgreSQL (Supabase)** to prevent duplicate orders on slow or unstable networks.

## Problem

When a customer submits an order over a slow connection, they often tap the order button twice, refresh and resubmit, or trigger automatic network retries. Simply disabling the submit button in React is not enough:

- Fast double-taps or `Enter` + click can fire before state re-renders.
- If a response drops on a slow connection and the user retries or reloads the page, a brand-new request reaches the server.
- On serverless deployments (like Vercel), in-memory locks do not work across separate function instances, and naive `SELECT` followed by `INSERT` suffers from race conditions when two requests arrive at the same time.

## How Duplicate Prevention Works

### 1. Frontend (`src/hooks/use-idempotent-order.ts`)
- **Synchronous click guard (`useRef`):** Blocks rapid double-clicks immediately without waiting for React's next render cycle, alongside disabling the form while submitting.
- **Persistent `Idempotency-Key` (`sessionStorage`):** Generates a UUID tied to the current checkout form values. If the network drops or the user refreshes and retries the same order, the exact same `Idempotency-Key` is sent. A new key is generated only when the user edits the order items or starts a new order after confirmation.
- **In-flight status recovery:** If a retry hits `409 ORDER_IN_PROGRESS` while the original request is still finishing on the server, the client polls `/api/orders/status` and resolves to that existing order.

### 2. Backend & PostgreSQL (`src/lib/services/order.service.ts`, `src/db/schema.ts`)
- **Atomic lock acquisition:** Claims the key via `INSERT INTO idempotency_keys ... ON CONFLICT (key) DO NOTHING RETURNING *`, plus a hard `UNIQUE` constraint on `orders.idempotency_key`. Only one concurrent request can win.
- **Payload hash validation:** Stores a SHA-256 hash of the normalized request payload. Reusing the same `Idempotency-Key` with modified order fields returns `422 Unprocessable Entity`.
- **Cached response replay & stale lock recovery:** Completed keys return the saved order (`200 OK`) without creating another row or deducting stock twice. A 30-second `locked_until` lease allows safe recovery if a serverless worker crashes mid-request.
- **Multi-tab / distinct-key burst guard:** Inside the order transaction, `pg_advisory_xact_lock(hashtext(fingerprint))` serializes concurrent requests from the same customer phone + product + size + quantity and blocks accidental duplicates within a 15-second window (unless the user explicitly clicks "Place Another Order").
- **Atomic stock & server-side pricing:** Stock is decremented with `WHERE stock >= quantity` (`CHECK (stock >= 0)`), and totals are calculated strictly from database prices.
- **Browser-scoped guest privacy (`HttpOnly` cookie):** Middleware issues an automatic `HttpOnly` session cookie (`stride_sid`) and stores only its SHA-256 `viewer_hash` on orders, so visitors only see orders placed from their own browser session without needing an account.

## Tech Stack

- Next.js 15 (App Router, TypeScript, Tailwind CSS v4)
- Supabase PostgreSQL (Transaction Pooler on port `6543` with `prepare: false`)
- Drizzle ORM & Zod
- `pnpm`

## Local Setup

1. Install dependencies:
   ```bash
   pnpm install
   ```

2. Create `.env.local` from `.env.example` and add your Supabase Postgres connection URLs:
   ```bash
   cp .env.example .env.local
   ```

3. Push schema and seed the initial shoe product:
   ```bash
   pnpm db:push
   pnpm db:seed
   ```

4. Start the development server:
   ```bash
   pnpm dev
   ```
   Open `http://localhost:3000`.

## Testing Duplicate Protection

- **From the UI:** Use the **Network & Duplicate Test** panel on the right side of the checkout page to switch on **Slow 3G (2.5s)** latency and fire **5 parallel requests** (with either the same `Idempotency-Key` or 5 different keys). Only 1 order row will be created.
- **From the CLI:**
  ```bash
  pnpm test:concurrency
  ```

## Deployment (Vercel)

1. Push the repository to GitHub and import it into Vercel.
2. Set `DATABASE_URL` (Supabase Transaction Pooler, port `6543`) in Vercel Environment Variables.
3. Deploy.
