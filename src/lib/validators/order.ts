import { z } from "zod";

export const ALLOWED_SHOE_SIZES = ["40", "41", "42", "43", "44"] as const;
export type ShoeSize = (typeof ALLOWED_SHOE_SIZES)[number];

export const MAX_ORDER_QUANTITY = 5;
export const DEFAULT_DEMO_STOCK = 25;
export const MAX_SIMULATED_LATENCY_MS = 4000;
export const DUPLICATE_FINGERPRINT_COOLDOWN_SECONDS = 15;

export const idempotencyKeyHeaderSchema = z
  .string({
    required_error: "Missing required Idempotency-Key header.",
  })
  .trim()
  .min(12, "Idempotency-Key must be at least 12 characters.")
  .max(128, "Idempotency-Key must not exceed 128 characters.")
  .regex(
    /^[A-Za-z0-9._:-]+$/,
    "Idempotency-Key contains invalid characters.",
  );

export const simulateLatencyHeaderSchema = z
  .string()
  .optional()
  .transform((raw) => {
    if (!raw) return 0;
    const parsed = Number.parseInt(raw, 10);
    if (Number.isNaN(parsed) || parsed < 0) return 0;
    return Math.min(parsed, MAX_SIMULATED_LATENCY_MS);
  });

export function normalizeBdPhone(raw: string): string {
  return raw
    .trim()
    .replace(/[\s()-]/g, "")
    .replace(/^\+?88/, "");
}

export const createOrderPayloadSchema = z.object({
  productSlug: z
    .string()
    .trim()
    .min(2, "Product identifier is required.")
    .max(120)
    .regex(/^[a-z0-9-]+$/, "Invalid product slug."),
  size: z.enum(ALLOWED_SHOE_SIZES, {
    errorMap: () => ({ message: "Select a shoe size between 40 and 44." }),
  }),
  quantity: z
    .number({ invalid_type_error: "Quantity must be a whole number." })
    .int("Quantity must be a whole number.")
    .min(1, "Minimum order quantity is 1 pair.")
    .max(MAX_ORDER_QUANTITY, `Maximum ${MAX_ORDER_QUANTITY} pairs per order.`),
  customerName: z
    .string()
    .trim()
    .min(2, "Enter your full name (at least 2 characters).")
    .max(100, "Name must be under 100 characters."),
  customerPhone: z
    .string()
    .trim()
    .transform(normalizeBdPhone)
    .refine(
      (val) => /^01[3-9]\d{8}$/.test(val),
      "Enter a valid 11-digit mobile number (01XXXXXXXXX).",
    ),
  shippingAddress: z
    .string()
    .trim()
    .min(8, "Enter a full delivery address (at least 8 characters).")
    .max(300, "Delivery address must be under 300 characters."),
  confirmRepeatOrder: z.boolean().optional().default(false),
});

export type CreateOrderInput = z.infer<typeof createOrderPayloadSchema>;

export type DeduplicationSource =
  | "PRIMARY_CREATED"
  | "IDEMPOTENCY_KEY_REPLAY"
  | "FINGERPRINT_COOLDOWN_GUARD";

export interface Product {
  id: string;
  slug: string;
  name: string;
  subtitle: string;
  priceBdt: number;
  stock: number;
  sizes: string[];
}

export interface OrderConfirmation {
  id: string;
  orderNumber: string;
  productSlug: string;
  productName: string;
  size: string;
  quantity: number;
  unitPriceBdt: number;
  totalPriceBdt: number;
  customerName: string;
  customerPhoneMasked: string;
  status: string;
  idempotencyKeyPreview: string;
  createdAt: string;
}

export interface PlaceOrderResult {
  order: OrderConfirmation;
  replayed: boolean;
  deduplicationLayer: DeduplicationSource;
  stockRemaining: number;
  message: string;
}

export interface OrderSummary {
  id: string;
  orderNumber: string;
  customerName: string;
  customerPhoneMasked: string;
  size: string;
  quantity: number;
  totalPriceBdt: number;
  status: string;
  idempotencyKeyPreview: string;
  createdAt: string;
}

export interface OrdersPageData {
  databaseConnected: boolean;
  product: Product;
  recentOrders: OrderSummary[];
  totalOrdersCount: number;
}
