import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { eq } from "drizzle-orm";
import { closeDbConnection, getDb } from "@/db";
import { idempotencyKeys, orders } from "@/db/schema";
import { DEFAULT_PRODUCT } from "@/db/seed";
import { AppError } from "@/lib/api-response";
import { sha256Hex } from "@/lib/crypto";
import { isDatabaseConfigured } from "@/lib/env";
import {
  getStorefrontSnapshot,
  placeOrderIdempotently,
  resetDemoProductStock,
} from "@/lib/services/order.service";

if (typeof process.loadEnvFile === "function") {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  if (existsSync(".env")) process.loadEnvFile(".env");
}

async function runConcurrencyVerification() {
  if (!isDatabaseConfigured()) {
    console.error(
      "[test:concurrency] DATABASE_URL is missing in .env.local or .env.",
    );
    process.exit(1);
  }

  const testViewerHash = sha256Hex(`cli-test:${randomUUID()}`);
  const otherViewerHash = sha256Hex(`other-browser:${randomUUID()}`);
  const usedKeys: string[] = [];

  try {
    const before = await getStorefrontSnapshot(testViewerHash);
    console.log(
      `Initial session state -> Session orders: ${before.totalOrdersCount}, Stock: ${before.product.stock}`,
    );

    // 1. Same Idempotency-Key across 5 parallel requests
    const sharedKey = randomUUID();
    usedKeys.push(sharedKey);
    const phoneA = `017${String(Math.floor(10000000 + Math.random() * 89999999))}`;

    console.log(
      "\n1) Sending 5 parallel requests with the same Idempotency-Key...",
    );
    const sameKeyResults = await Promise.all(
      Array.from({ length: 5 }, async (_, i) => {
        try {
          const res = await placeOrderIdempotently({
            idempotencyKey: sharedKey,
            viewerHash: testViewerHash,
            input: {
              productSlug: DEFAULT_PRODUCT.slug,
              size: "42",
              quantity: 1,
              customerName: "Test Buyer A",
              customerPhone: phoneA,
              shippingAddress: "House 10, Road 4, Banani, Dhaka",
              confirmRepeatOrder: false,
            },
            simulateLatencyMs: 250,
          });
          return {
            req: i + 1,
            status: res.httpStatus,
            replayed: res.result.replayed,
          };
        } catch (err) {
          if (err instanceof AppError && err.code === "ORDER_IN_PROGRESS") {
            return { req: i + 1, status: 409, replayed: true };
          }
          throw err;
        }
      }),
    );

    console.table(sameKeyResults);
    const sameKeyCreated = sameKeyResults.filter(
      (item) => item.status === 201 && !item.replayed,
    ).length;
    if (sameKeyCreated !== 1) {
      throw new Error(`Expected 1 created order, got ${sameKeyCreated}`);
    }

    // 2. Five different Idempotency-Keys for the exact same customer + shoe at once
    const phoneB = `018${String(Math.floor(10000000 + Math.random() * 89999999))}`;
    console.log("\n2) Sending 5 parallel requests with 5 different keys...");
    const distinctKeys = Array.from({ length: 5 }, () => randomUUID());
    usedKeys.push(...distinctKeys);

    const distinctKeyResults = await Promise.all(
      distinctKeys.map(async (key, i) => {
        const res = await placeOrderIdempotently({
          idempotencyKey: key,
          viewerHash: testViewerHash,
          input: {
            productSlug: DEFAULT_PRODUCT.slug,
            size: "43",
            quantity: 1,
            customerName: "Test Buyer B",
            customerPhone: phoneB,
            shippingAddress: "Sector 7, Uttara, Dhaka 1230",
            confirmRepeatOrder: false,
          },
          simulateLatencyMs: 150,
        });
        return {
          req: i + 1,
          status: res.httpStatus,
          replayed: res.result.replayed,
        };
      }),
    );

    console.table(distinctKeyResults);
    const distinctKeyCreated = distinctKeyResults.filter(
      (item) => item.status === 201 && !item.replayed,
    ).length;
    if (distinctKeyCreated !== 1) {
      throw new Error(`Expected 1 created order, got ${distinctKeyCreated}`);
    }

    // 3. Reusing an existing Idempotency-Key with modified quantity must fail with 422
    console.log("\n3) Checking payload mismatch rejection (422)...");
    let rejectedMismatch = false;
    try {
      await placeOrderIdempotently({
        idempotencyKey: sharedKey,
        viewerHash: testViewerHash,
        input: {
          productSlug: DEFAULT_PRODUCT.slug,
          size: "42",
          quantity: 3,
          customerName: "Test Buyer A",
          customerPhone: phoneA,
          shippingAddress: "House 10, Road 4, Banani, Dhaka",
          confirmRepeatOrder: false,
        },
      });
    } catch (err) {
      if (
        err instanceof AppError &&
        err.statusCode === 422 &&
        err.code === "IDEMPOTENCY_PAYLOAD_MISMATCH"
      ) {
        rejectedMismatch = true;
      } else {
        throw err;
      }
    }

    if (!rejectedMismatch) {
      throw new Error("Expected 422 IDEMPOTENCY_PAYLOAD_MISMATCH");
    }

    // 4. Verify session privacy: another visitor session must see 0 of these orders
    const afterOwner = await getStorefrontSnapshot(testViewerHash);
    const afterStranger = await getStorefrontSnapshot(otherViewerHash);

    console.log(
      `\nSession isolation -> Owner sees: ${afterOwner.totalOrdersCount} orders, Other visitor sees: ${afterStranger.totalOrdersCount} orders`,
    );

    if (afterOwner.totalOrdersCount !== 2) {
      throw new Error(
        `Expected owner session to see 2 orders, got ${afterOwner.totalOrdersCount}`,
      );
    }
    if (afterStranger.totalOrdersCount !== 0) {
      throw new Error(
        `Privacy leak: other visitor saw ${afterStranger.totalOrdersCount} orders!`,
      );
    }

    console.log(
      "Passed: all duplicate prevention and session privacy checks succeeded.",
    );
  } finally {
    // Clean up CLI test rows and replenish stock
    const db = getDb();
    for (const k of usedKeys) {
      await db.delete(idempotencyKeys).where(eq(idempotencyKeys.key, k));
    }
    await db.delete(orders).where(eq(orders.viewerHash, testViewerHash));
    await resetDemoProductStock();
  }
}

runConcurrencyVerification()
  .then(async () => {
    await closeDbConnection();
    process.exit(0);
  })
  .catch(async (error) => {
    console.error("\n[test:concurrency] Failed:", error);
    await closeDbConnection();
    process.exit(1);
  });
