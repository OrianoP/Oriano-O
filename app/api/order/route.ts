import { NextResponse, type NextRequest } from "next/server";
import { revalidateTag } from "next/cache";
import { placeOrder, PosError, warmPos } from "@/lib/pos";
import { clientIp, limited, sameOrigin, verifyTurnstile } from "@/lib/guard";
import { lebaneseMobileNational } from "@/lib/phone";

const fail = (status: number, code: string, message: string) => NextResponse.json({ code, message }, { status });

/**
 * Warm-up, called when the checkout page opens: starts this function (no cold
 * start when "Place order" is tapped) and opens the connection to the POS,
 * waking it if the host had put it to sleep. No data is sent or returned.
 */
export async function GET() {
  await warmPos();
  return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail(403, "origin", "Please order from the Oriano website.");
  const ip = clientIp(req);
  // Loose cap on raw attempts (bots hammering the route); real orders are counted below, once they pass the checks.
  if (limited(`order-raw:${ip}`, 60, 10 * 60_000)) return fail(429, "rate", "Too many orders. Please wait a few minutes or call us.");

  let body: any;
  try {
    body = await req.json();
  } catch {
    return fail(400, "invalid", "Invalid request.");
  }

  // Bot traps: a hidden field humans never fill, and a minimum time on the form.
  if (body?.website) return fail(400, "invalid", "Invalid request.");
  if (typeof body?.formMs !== "number" || body.formMs < 1200) return fail(400, "too_fast", "Please review your order and try again.");
  if (!(await verifyTurnstile(body?.turnstileToken, ip))) return fail(400, "captcha", "Please complete the security check.");
  const national = lebaneseMobileNational(String(body?.customer?.phone || ""));
  if (!national) {
    return fail(422, "phone", "Please enter a valid Lebanese mobile number (03, 70, 71, 76, 78, 79 or 81).");
  }
  // Only attempts that pass validation count. Many customers share a carrier IP (Alfa/Touch),
  // so the per-IP ceiling is generous and each phone number has its own, tighter one.
  if (limited(`order:${ip}`, 20, 10 * 60_000) || limited(`order-phone:${national}`, 6, 10 * 60_000)) {
    return fail(429, "rate", "Too many orders. Please wait a few minutes or call us.");
  }

  // Forward only the fields the POS expects; it recalculates every price.
  const order = {
    orderType: body.orderType,
    customer: { name: String(body.customer?.name || ""), phone: String(body.customer?.phone || "") },
    address: body.orderType === "delivery" ? body.address : undefined,
    items: Array.isArray(body.items)
      ? body.items.slice(0, 30).map((i: any) => ({
          productId: Number(i.productId),
          sizeId: i.sizeId ? Number(i.sizeId) : undefined,
          quantity: Number(i.quantity),
          addonIds: Array.isArray(i.addonIds) ? i.addonIds.map(Number) : [],
          notes: typeof i.notes === "string" ? i.notes : "",
          ...(i.halfProductId ? { halfProductId: Number(i.halfProductId) } : {}),
        }))
      : [],
    deals: Array.isArray(body.deals)
      ? body.deals.slice(0, 10).map((d: any) => ({
          dealId: Number(d.dealId),
          quantity: Number(d.quantity),
          picks: Array.isArray(d.picks) ? d.picks.slice(0, 40).map((p: any) => ({ slotId: String(p.slotId).slice(0, 20), productId: Number(p.productId), sizeId: p.sizeId ? Number(p.sizeId) : null })) : [],
          notes: typeof d.notes === "string" ? d.notes : "",
        }))
      : [],
    notes: typeof body.notes === "string" ? body.notes : "",
    couponCode: typeof body.couponCode === "string" && body.couponCode.trim() ? body.couponCode.trim().toUpperCase().slice(0, 50) : undefined,
    // What the customer was shown (items + delivery fee, before a promo code); the POS refuses if prices changed.
    expectedTotal: typeof body.expectedTotal === "number" && Number.isFinite(body.expectedTotal) && body.expectedTotal >= 0 ? body.expectedTotal : undefined,
    // So the POS can WhatsApp the customer in the language they ordered in.
    lang: body.lang === "ar" ? "ar" : "en",
  };

  try {
    const result = await placeOrder(order, ip);
    return NextResponse.json(result, { status: 201 });
  } catch (e) {
    if (e instanceof PosError) {
      // The cart no longer matches the menu: drop the cached menu so the checkout's refresh shows what changed.
      if (["sold_out", "menu_changed", "half_base"].includes(e.code)) revalidateTag("menu", { expire: 0 });
      return fail(e.status, e.code, e.message);
    }
    return fail(500, "server", "Something went wrong. Please try again or call us.");
  }
}
