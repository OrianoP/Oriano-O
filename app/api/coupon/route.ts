import { NextResponse, type NextRequest } from "next/server";
import { checkCoupon, PosError } from "@/lib/pos";
import { clientIp, limited, sameOrigin } from "@/lib/guard";

const fail = (status: number, code: string) => NextResponse.json({ code }, { status });

/** "Is this promo code good for this order?" The order itself checks it again; nothing is used up here. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail(403, "origin");
  const ip = clientIp(req);
  if (limited(`coupon:${ip}`, 90, 10 * 60_000)) return fail(429, "rate");
  const body = await req.json().catch(() => null);
  const code = typeof body?.code === "string" ? body.code.trim().toUpperCase().slice(0, 50) : "";
  const subtotal = Number(body?.subtotal);
  if (!code || !Number.isFinite(subtotal) || subtotal < 0) return fail(400, "invalid");
  try {
    return NextResponse.json(await checkCoupon(code, Math.round(subtotal * 100) / 100, ip), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return fail(e instanceof PosError ? e.status : 500, e instanceof PosError ? e.code : "server");
  }
}
