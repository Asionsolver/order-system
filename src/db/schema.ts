import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const idempotencyStatusEnum = pgEnum("idempotency_status", [
  "PROCESSING",
  "COMPLETED",
]);

export const products = pgTable(
  "products",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slug: varchar("slug", { length: 120 }).notNull(),
    name: varchar("name", { length: 180 }).notNull(),
    subtitle: varchar("subtitle", { length: 280 }).notNull(),
    priceBdt: integer("price_bdt").notNull(),
    stock: integer("stock").notNull().default(25),
    sizes: jsonb("sizes")
      .$type<string[]>()
      .notNull()
      .default(["40", "41", "42", "43", "44"]),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("products_slug_unique").on(table.slug),
    check("products_stock_non_negative", sql`${table.stock} >= 0`),
    check("products_price_positive", sql`${table.priceBdt} > 0`),
  ],
).enableRLS();

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderNumber: varchar("order_number", { length: 32 }).notNull(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    customerName: varchar("customer_name", { length: 120 }).notNull(),
    customerPhone: varchar("customer_phone", { length: 24 }).notNull(),
    shippingAddress: text("shipping_address").notNull(),
    size: varchar("size", { length: 16 }).notNull(),
    quantity: integer("quantity").notNull(),
    unitPriceBdt: integer("unit_price_bdt").notNull(),
    totalPriceBdt: integer("total_price_bdt").notNull(),
    idempotencyKey: varchar("idempotency_key", { length: 128 }).notNull(),
    fingerprintHash: varchar("fingerprint_hash", { length: 64 }).notNull(),
    viewerHash: varchar("viewer_hash", { length: 64 }),
    status: varchar("status", { length: 24 }).notNull().default("CONFIRMED"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("orders_order_number_unique").on(table.orderNumber),
    uniqueIndex("orders_idempotency_key_unique").on(table.idempotencyKey),
    index("orders_product_id_idx").on(table.productId),
    index("orders_fingerprint_created_idx").on(
      table.fingerprintHash,
      table.createdAt,
    ),
    index("orders_viewer_created_idx").on(table.viewerHash, table.createdAt),
    index("orders_created_at_idx").on(table.createdAt),
    check(
      "orders_quantity_bounds",
      sql`${table.quantity} > 0 AND ${table.quantity} <= 5`,
    ),
    check("orders_total_non_negative", sql`${table.totalPriceBdt} >= 0`),
  ],
).enableRLS();

export const idempotencyKeys = pgTable(
  "idempotency_keys",
  {
    key: varchar("key", { length: 128 }).primaryKey(),
    requestHash: varchar("request_hash", { length: 64 }).notNull(),
    status: idempotencyStatusEnum("status").notNull().default("PROCESSING"),
    responseStatus: integer("response_status"),
    responseBody: jsonb("response_body").$type<Record<string, unknown> | null>(),
    orderId: uuid("order_id").references(() => orders.id, {
      onDelete: "set null",
    }),
    lockedUntil: timestamp("locked_until", { withTimezone: true }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("idempotency_keys_order_id_idx").on(table.orderId),
    index("idempotency_keys_expires_at_idx").on(table.expiresAt),
  ],
).enableRLS();

export type ProductRow = typeof products.$inferSelect;
export type NewProductRow = typeof products.$inferInsert;
export type OrderRow = typeof orders.$inferSelect;
export type NewOrderRow = typeof orders.$inferInsert;
export type IdempotencyKeyRow = typeof idempotencyKeys.$inferSelect;
