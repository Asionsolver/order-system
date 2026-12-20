import { existsSync } from "node:fs";
import { sql } from "drizzle-orm";
import { closeDbConnection, getDb } from "@/db";
import { products, type ProductRow } from "@/db/schema";

export const DEFAULT_PRODUCT = {
  slug: "dhaka-stride-carbon-runner",
  name: "Dhaka Stride Runner",
  subtitle:
    "Lightweight mesh running shoe with cushioned midsole for everyday wear.",
  priceBdt: 3490,
  stock: 25,
  sizes: ["40", "41", "42", "43", "44"],
} as const;

export async function ensureDefaultProductSeeded(): Promise<ProductRow> {
  const db = getDb();

  const [seeded] = await db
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
      set: {
        name: DEFAULT_PRODUCT.name,
        subtitle: DEFAULT_PRODUCT.subtitle,
        priceBdt: DEFAULT_PRODUCT.priceBdt,
        updatedAt: sql`now()`,
      },
    })
    .returning();

  if (!seeded) {
    throw new Error("Failed to seed default product.");
  }

  return seeded;
}

async function runCliSeed() {
  if (typeof process.loadEnvFile === "function") {
    if (existsSync(".env.local")) process.loadEnvFile(".env.local");
    if (existsSync(".env")) process.loadEnvFile(".env");
  }

  const product = await ensureDefaultProductSeeded();
  console.log(
    `[db:seed] ${product.name} (${product.slug}) -> stock: ${product.stock}, price: BDT ${product.priceBdt}`,
  );
  await closeDbConnection();
}

const isDirectExecution =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv[1]?.endsWith("seed.ts");

if (isDirectExecution) {
  runCliSeed().catch(async (error) => {
    console.error("[db:seed] Failed:", error);
    await closeDbConnection();
    process.exit(1);
  });
}
