import { jsonError, jsonSuccess } from "@/lib/api-response";
import { resetDemoProductStock } from "@/lib/services/order.service";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const product = await resetDemoProductStock();
    return jsonSuccess(
      {
        product,
        message: `Demo stock replenished to ${product.stock} pairs.`,
      },
      { status: 200 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
