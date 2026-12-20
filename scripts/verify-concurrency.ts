import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { closeDbConnection } from "@/db";
import { DEFAULT_PRODUCT } from "@/db/seed";
import { AppError } from "@/lib/api-response";
import { isDatabaseConfigured } from "@/lib/env";
import {
  getStorefrontSnapshot,
  placeOrderIdempotently,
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

  const before = await getStorefrontSnapshot();
  console.log(
    `Initial state -> Orders: ${before.totalOrdersCount}, Stock: ${before.product.stock}`,
  );

  // 1. Same Idempotency-Key across 5 parallel requests
  const sharedKey = randomUUID();
  const phoneA = `017${String(Math.floor(10000000 + Math.random() * 89999999))}`;

  console.log("\n1) Sending 5 parallel requests with the same Idempotency-Key...");
  const sameKeyResults = await Promise.all(
    Array.from({ length: 5 }, async (_, i) => {
      try {
        const res = await placeOrderIdempotently({
          idempotencyKey: sharedKey,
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
  const distinctKeyResults = await Promise.all(
    Array.from({ length: 5 }, async (_, i) => {
      const res = await placeOrderIdempotently({
        idempotencyKey: randomUUID(),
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

  const after = await getStorefrontSnapshot();
  const createdDelta = after.totalOrdersCount - before.totalOrdersCount;

  console.log(
    `\nFinal state -> Orders: ${after.totalOrdersCount} (+${createdDelta} across 10 parallel requests), Stock: ${after.product.stock}`,
  );

  if (createdDelta !== 2) {
    throw new Error(`Expected +2 total orders, got +${createdDelta}`);
  }

  console.log("Passed: all duplicate prevention checks succeeded.");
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
