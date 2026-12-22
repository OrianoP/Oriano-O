import { NextResponse, type NextRequest } from "next/server";
import { getMenuFresh, PosError } from "@/lib/pos";
import { withPhotos } from "@/lib/photos";
import { clientIp, limited } from "@/lib/guard";

/** Today's menu, straight from the POS: asked for by a page whose own saved copy is old, and by the checkout. Shared for 10 s ("?f=" skips that). */
export async function GET(req: NextRequest) {
  if (limited(`menu:${clientIp(req)}`, 120, 60_000)) return NextResponse.json({ message: "Slow down" }, { status: 429 });
  try {
    return NextResponse.json(withPhotos(await getMenuFresh()), { headers: { "Cache-Control": "public, max-age=0, s-maxage=10" } });
  } catch (e) {
    return NextResponse.json({ message: e instanceof Error ? e.message : "Error" }, { status: e instanceof PosError ? e.status : 500 });
  }
}
