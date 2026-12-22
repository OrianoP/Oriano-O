import { NextResponse } from "next/server";
import { getConfigFresh, PosError } from "@/lib/pos";

export async function GET() {
  try {
    return NextResponse.json({ ...(await getConfigFresh()), now: Date.now() }, // One answer shared by every visitor for 10 s, so a busy evening on the site never slows the till.
      { headers: { "Cache-Control": "public, max-age=0, s-maxage=10" } });
  } catch (e) {
    return NextResponse.json({ message: e instanceof Error ? e.message : "Error" }, { status: e instanceof PosError ? e.status : 500 });
  }
}
