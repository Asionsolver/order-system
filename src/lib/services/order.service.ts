import { and, count, desc, eq, gte, lt, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  idempotencyKeys,
  orders,
  products,
  type OrderRow,
  type ProductRow,
} from "@/db/schema";
import { DEFAULT_PRODUCT, ensureDefaultProductSeeded } from "@/db/seed";
import { AppError } from "@/lib/api-response";
import {
  computeFingerprintHash,
  computeRequestHash,
  generateOrderNumber,
  maskIdempotencyKey,
  maskPhoneNumber,
} from "@/lib/crypto";
import { isDatabaseConfigured } from "@/lib/env";
import {
  type CreateOrderInput,
  DUPLICATE_FINGERPRINT_COOLDOWN_SECONDS,
  type OrderConfirmation,
  type OrdersPageData,
  type PlaceOrderResult,
  type Product,
} from "@/lib/validators/order";

const LOCK_LEASE_MS = 30_000;
const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

function mapProduct(row: ProductRow): Product {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    subtitle: row.subtitle,
    priceBdt: row.priceBdt,
    stock: row.stock,
    sizes: row.sizes,
  };
}

function mapOrderConfirmation(
  order: OrderRow,
  product: { slug: string; name: string },
): OrderConfirmation {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    productSlug: product.slug,
    productName: product.name,
    size: order.size,
    quantity: order.quantity,
    unitPriceBdt: order.unitPriceBdt,
    totalPriceBdt: order.totalPriceBdt,
    customerName: order.customerName,
    customerPhoneMasked: maskPhoneNumber(order.customerPhone),
    status: order.status,
    idempotencyKeyPreview: maskIdempotencyKey(order.idempotencyKey),
    createdAt: order.createdAt.toISOString(),
  };
}

export async function getStorefrontSnapshot(
  viewerHash?: string | null,
): Promise<OrdersPageData> {
  if (!isDatabaseConfigured()) {
    return {
      databaseConnected: false,
      product: {
        id: "preview-product-id",
        slug: DEFAULT_PRODUCT.slug,
        name: DEFAULT_PRODUCT.name,
        subtitle: DEFAULT_PRODUCT.subtitle,
        priceBdt: DEFAULT_PRODUCT.priceBdt,
        stock: DEFAULT_PRODUCT.stock,
        sizes: [...DEFAULT_PRODUCT.sizes],
      },
      recentOrders: [],
      totalOrdersCount: 0,
    };
  }

  const db = getDb();

  let [product] = await db
    .select()
    .from(products)
    .where(eq(products.slug, DEFAULT_PRODUCT.slug))
    .limit(1);

  if (!product) {
    product = await ensureDefaultProductSeeded();
  }

  if (!viewerHash) {
    return {
      databaseConnected: true,
      product: mapProduct(product),
      recentOrders: [],
      totalOrdersCount: 0,
    };
  }

  const [recentRows, [totals]] = await Promise.all([
    db
      .select()
      .from(orders)
      .where(eq(orders.viewerHash, viewerHash))
      .orderBy(desc(orders.createdAt))
      .limit(15),
    db
      .select({ total: count() })
      .from(orders)
      .where(eq(orders.viewerHash, viewerHash)),
  ]);

  return {
    databaseConnected: true,
    product: mapProduct(product),
    recentOrders: recentRows.map((row) => ({
      id: row.id,
      orderNumber: row.orderNumber,
      customerName: row.customerName,
      customerPhoneMasked: maskPhoneNumber(row.customerPhone),
      size: row.size,
      quantity: row.quantity,
      totalPriceBdt: row.totalPriceBdt,
      status: row.status,
      idempotencyKeyPreview: maskIdempotencyKey(row.idempotencyKey),
      createdAt: row.createdAt.toISOString(),
    })),
    totalOrdersCount: totals?.total ?? 0,
  };
}

export async function placeOrderIdempotently(params: {
  idempotencyKey: string;
  input: CreateOrderInput;
  viewerHash?: string | null;
  simulateLatencyMs?: number;
}): Promise<{ httpStatus: number; result: PlaceOrderResult }> {
  const {
    idempotencyKey,
    input,
    viewerHash = null,
    simulateLatencyMs = 0,
  } = params;
  const db = getDb();

  const requestHash = computeRequestHash(input);
  const fingerprintHash = computeFingerprintHash({
    ...input,
    viewerHash,
  });
  const now = new Date();
  const lockedUntil = new Date(now.getTime() + LOCK_LEASE_MS);
  const expiresAt = new Date(now.getTime() + IDEMPOTENCY_TTL_MS);

  // Claim the idempotency key atomically; only one concurrent request wins RETURNING
  const claimedRows = await db
    .insert(idempotencyKeys)
    .values({
      key: idempotencyKey,
      requestHash,
      status: "PROCESSING",
      lockedUntil,
      expiresAt,
    })
    .onConflictDoNothing({ target: idempotencyKeys.key })
    .returning();

  let hasLock = claimedRows.length > 0;

  if (!hasLock) {
    const [existing] = await db
      .select()
      .from(idempotencyKeys)
      .where(eq(idempotencyKeys.key, idempotencyKey))
      .limit(1);

    if (existing) {
      if (existing.requestHash !== requestHash) {
        throw new AppError(
          "IDEMPOTENCY_PAYLOAD_MISMATCH",
          422,
          "This Idempotency-Key was already used with different order details.",
          { idempotencyKey: maskIdempotencyKey(idempotencyKey) },
          { "X-Idempotency-Key": idempotencyKey },
        );
      }

      if (existing.status === "COMPLETED" && existing.responseBody) {
        const cached = existing.responseBody as unknown as PlaceOrderResult;
        return {
          httpStatus: 200,
          result: {
            ...cached,
            replayed: true,
            deduplicationLayer: "IDEMPOTENCY_KEY_REPLAY",
            message:
              "Duplicate request skipped. Returning your existing order.",
          },
        };
      }

      // Take over stale lock if an earlier worker crashed before completing
      if (
        existing.status === "PROCESSING" &&
        existing.lockedUntil.getTime() < Date.now()
      ) {
        const recovered = await db
          .update(idempotencyKeys)
          .set({ lockedUntil: new Date(Date.now() + LOCK_LEASE_MS) })
          .where(
            and(
              eq(idempotencyKeys.key, idempotencyKey),
              eq(idempotencyKeys.status, "PROCESSING"),
              lt(idempotencyKeys.lockedUntil, new Date()),
            ),
          )
          .returning();

        hasLock = recovered.length > 0;
      }

      if (!hasLock) {
        throw new AppError(
          "ORDER_IN_PROGRESS",
          409,
          "Order is already being processed.",
          {
            idempotencyKey: maskIdempotencyKey(idempotencyKey),
            retryable: true,
          },
          {
            "Retry-After": "1",
            "X-Idempotency-Key": idempotencyKey,
          },
        );
      }
    }
  }

  try {
    // Keep simulated network delay outside the DB transaction so pool connections aren't held idle
    if (simulateLatencyMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, simulateLatencyMs));
    }

    const txOutcome = await db.transaction(async (tx) => {
      // Serialize concurrent requests for the same customer + item (handles multi-tab bursts)
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${fingerprintHash}))`,
      );

      let [product] = await tx
        .select()
        .from(products)
        .where(eq(products.slug, input.productSlug))
        .limit(1);

      if (!product && input.productSlug === DEFAULT_PRODUCT.slug) {
        const [seeded] = await tx
          .insert(products)
          .values({
            slug: DEFAULT_PRODUCT.slug,
            name: DEFAULT_PRODUCT.name,
            subtitle: DEFAULT_PRODUCT.subtitle,
            priceBdt: DEFAULT_PRODUCT.priceBdt,
            stock: DEFAULT_PRODUCT.stock,
            sizes: [...DEFAULT_PRODUCT.sizes],
          })
          .onConflictDoUpdate({
            target: products.slug,
            set: { updatedAt: sql`now()` },
          })
          .returning();
        product = seeded;
      }

      if (!product) {
        throw new AppError("PRODUCT_NOT_FOUND", 404, "Product not found.");
      }

      if (!product.sizes.includes(input.size)) {
        throw new AppError(
          "INVALID_SHOE_SIZE",
          400,
          `Size ${input.size} is not available for ${product.name}.`,
        );
      }

      const [alreadyByKey] = await tx
        .select()
        .from(orders)
        .where(eq(orders.idempotencyKey, idempotencyKey))
        .limit(1);

      if (alreadyByKey) {
        const replayResult: PlaceOrderResult = {
          order: mapOrderConfirmation(alreadyByKey, product),
          replayed: true,
          deduplicationLayer: "IDEMPOTENCY_KEY_REPLAY",
          stockRemaining: product.stock,
          message: "Existing order returned for this Idempotency-Key.",
        };

        await tx
          .update(idempotencyKeys)
          .set({
            status: "COMPLETED",
            orderId: alreadyByKey.id,
            responseStatus: 200,
            responseBody: replayResult as unknown as Record<string, unknown>,
          })
          .where(eq(idempotencyKeys.key, idempotencyKey));

        return { httpStatus: 200, result: replayResult };
      }

      if (!input.confirmRepeatOrder) {
        const cooldownCutoff = new Date(
          Date.now() - DUPLICATE_FINGERPRINT_COOLDOWN_SECONDS * 1000,
        );
        const [recentSameIntent] = await tx
          .select()
          .from(orders)
          .where(
            and(
              eq(orders.fingerprintHash, fingerprintHash),
              gte(orders.createdAt, cooldownCutoff),
            ),
          )
          .orderBy(desc(orders.createdAt))
          .limit(1);

        if (recentSameIntent) {
          const coalescedResult: PlaceOrderResult = {
            order: mapOrderConfirmation(recentSameIntent, product),
            replayed: true,
            deduplicationLayer: "FINGERPRINT_COOLDOWN_GUARD",
            stockRemaining: product.stock,
            message: `Matching order placed within the last ${DUPLICATE_FINGERPRINT_COOLDOWN_SECONDS}s. Returning existing order.`,
          };

          await tx
            .update(idempotencyKeys)
            .set({
              status: "COMPLETED",
              orderId: recentSameIntent.id,
              responseStatus: 200,
              responseBody: coalescedResult as unknown as Record<
                string,
                unknown
              >,
            })
            .where(eq(idempotencyKeys.key, idempotencyKey));

          return { httpStatus: 200, result: coalescedResult };
        }
      }

      const [updatedProduct] = await tx
        .update(products)
        .set({
          stock: sql`${products.stock} - ${input.quantity}`,
          updatedAt: sql`now()`,
        })
        .where(
          and(
            eq(products.id, product.id),
            gte(products.stock, input.quantity),
          ),
        )
        .returning();

      if (!updatedProduct) {
        throw new AppError(
          "OUT_OF_STOCK",
          409,
          `Not enough stock. Only ${product.stock} pair(s) left.`,
          { stockRemaining: product.stock },
        );
      }

      const unitPriceBdt = updatedProduct.priceBdt;
      const totalPriceBdt = unitPriceBdt * input.quantity;

      const [createdOrder] = await tx
        .insert(orders)
        .values({
          orderNumber: generateOrderNumber(),
          productId: updatedProduct.id,
          customerName: input.customerName,
          customerPhone: input.customerPhone,
          shippingAddress: input.shippingAddress,
          size: input.size,
          quantity: input.quantity,
          unitPriceBdt,
          totalPriceBdt,
          idempotencyKey,
          fingerprintHash,
          viewerHash,
          status: "CONFIRMED",
        })
        .returning();

      if (!createdOrder) {
        throw new AppError(
          "ORDER_CREATION_FAILED",
          500,
          "Failed to save order.",
        );
      }

      const freshResult: PlaceOrderResult = {
        order: mapOrderConfirmation(createdOrder, updatedProduct),
        replayed: false,
        deduplicationLayer: "PRIMARY_CREATED",
        stockRemaining: updatedProduct.stock,
        message: "Order placed successfully.",
      };

      await tx
        .update(idempotencyKeys)
        .set({
          status: "COMPLETED",
          orderId: createdOrder.id,
          responseStatus: 201,
          responseBody: freshResult as unknown as Record<string, unknown>,
        })
        .where(eq(idempotencyKeys.key, idempotencyKey));

      return { httpStatus: 201, result: freshResult };
    });

    return txOutcome;
  } catch (error) {
    await db
      .delete(idempotencyKeys)
      .where(
        and(
          eq(idempotencyKeys.key, idempotencyKey),
          eq(idempotencyKeys.status, "PROCESSING"),
        ),
      )
      .catch((cleanupErr) => {
        console.error("[idempotency cleanup]", cleanupErr);
      });

    throw error;
  }
}

export async function getOrderAttemptStatus(idempotencyKey: string): Promise<{
  attemptStatus: "NOT_FOUND" | "PROCESSING" | "COMPLETED";
  result?: PlaceOrderResult;
}> {
  const db = getDb();
  const [record] = await db
    .select()
    .from(idempotencyKeys)
    .where(eq(idempotencyKeys.key, idempotencyKey))
    .limit(1);

  if (!record) {
    return { attemptStatus: "NOT_FOUND" };
  }

  if (record.status === "COMPLETED" && record.responseBody) {
    const cached = record.responseBody as unknown as PlaceOrderResult;
    return {
      attemptStatus: "COMPLETED",
      result: {
        ...cached,
        replayed: true,
        deduplicationLayer: "IDEMPOTENCY_KEY_REPLAY",
      },
    };
  }

  return { attemptStatus: "PROCESSING" };
}

export async function resetDemoProductStock(): Promise<Product> {
  const db = getDb();
  await ensureDefaultProductSeeded();

  const [updated] = await db
    .update(products)
    .set({
      stock: DEFAULT_PRODUCT.stock,
      updatedAt: sql`now()`,
    })
    .where(eq(products.slug, DEFAULT_PRODUCT.slug))
    .returning();

  if (!updated) {
    throw new AppError("PRODUCT_NOT_FOUND", 404, "Product record not found.");
  }

  return mapProduct(updated);
}
