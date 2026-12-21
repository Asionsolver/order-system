import { OrderPage } from "@/components/order-page";
import { DEFAULT_PRODUCT } from "@/db/seed";
import { getStorefrontSnapshot } from "@/lib/services/order.service";
import { getServerViewerHash } from "@/lib/session";
import type { OrdersPageData } from "@/lib/validators/order";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let pageData: OrdersPageData;
  let connectionError: string | null = null;

  try {
    const viewerHash = await getServerViewerHash();
    pageData = await getStorefrontSnapshot(viewerHash);
  } catch (error) {
    console.error("[HomePage]", error);
    connectionError =
      "Could not connect to PostgreSQL. Check DATABASE_URL in .env.local and run pnpm db:push.";
    pageData = {
      databaseConnected: false,
      product: {
        id: "fallback-product-id",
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

  return (
    <OrderPage initialData={pageData} connectionError={connectionError} />
  );
}
