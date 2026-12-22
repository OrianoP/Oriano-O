import "server-only";
import { createHmac } from "crypto";
import { unstable_cache } from "next/cache";
import sampleMenu from "@/data/sample-menu.json";
import type { Menu, ShopConfig, TrackedOrder } from "./types";

/**
 * Server-side client for the POS public API. Every request is signed with
 * ONLINE_ORDERS_SECRET (HMAC-SHA256 of `timestamp.METHOD.path.body`) — the
 * secret never reaches the browser and never travels over the network.
 */
const POS_URL = process.env.POS_API_URL?.replace(/\/$/, "");
const SECRET = process.env.ONLINE_ORDERS_SECRET;

/** Without POS settings the site runs in preview mode on a bundled sample menu, with ordering disabled. */
export const PREVIEW_MODE = !POS_URL || !SECRET;
if (PREVIEW_MODE && process.env.NODE_ENV === "production") {
  console.warn("[pos] POS_API_URL / ONLINE_ORDERS_SECRET not set — preview mode (ordering disabled).");
}

export class PosError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

type FetchOpts = { body?: unknown; customerIp?: string; customerToken?: string; revalidate?: number | false; tags?: string[] };

export async function posFetch<T>(method: "GET" | "POST" | "PATCH" | "DELETE", path: string, opts: FetchOpts = {}): Promise<T> {
  if (PREVIEW_MODE) throw new PosError(503, "preview", "Online ordering is not connected yet.");
  const body = opts.body === undefined ? "" : JSON.stringify(opts.body);
  const ts = String(Date.now());
  const signature = createHmac("sha256", SECRET!).update(`${ts}.${method}.${path}.${body}`).digest("hex");
  const headers: Record<string, string> = {
    "x-oriano-timestamp": ts,
    "x-oriano-signature": signature,
  };
  if (body) headers["content-type"] = "application/json";
  if (opts.customerIp) headers["x-customer-ip"] = opts.customerIp;
  if (opts.customerToken) headers["x-customer-token"] = opts.customerToken;

  let res: Response;
  try {
    res = await fetch(`${POS_URL}${path}`, {
      method,
      headers,
      body: body || undefined,
      signal: AbortSignal.timeout(12_000),
      ...(opts.revalidate === false || opts.revalidate === undefined
        ? { cache: "no-store" as const }
        : { next: { revalidate: opts.revalidate, tags: opts.tags } }),
    });
  } catch {
    throw new PosError(503, "unreachable", "We can't reach the restaurant right now. Please try again or call us.");
  }
  // An old POS build (without the online-ordering API) answers with its web page instead of JSON.
  if (!(res.headers.get("content-type") || "").includes("application/json")) {
    throw new PosError(502, "pos_outdated", "The POS isn't running the online-ordering version yet.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new PosError(res.status, data.code || "error", data.message || "Something went wrong.");
  return data as T;
}

// Signed requests carry a fresh timestamp and signature, so the fetch cache would never match them: menu and
// config are cached by a fixed key instead (15 s, same tags, so revalidateTag("menu"/"config") still works).
// Errors aren't cached. Tracking and orders don't go through here and stay uncached.
const readMenu = async (): Promise<Menu> => ({ ...withoutInStoreOnly(await posFetch<Menu>("GET", "/api/public/menu")), at: Date.now() });
const cachedMenu = unstable_cache(
  readMenu,
  ["pos-menu"], { revalidate: 15, tags: ["menu"] },
);
const cachedConfig = unstable_cache(
  () => posFetch<ShopConfig>("GET", "/api/public/config"),
  ["pos-config"], { revalidate: 15, tags: ["config"] },
);

export async function getMenu(): Promise<Menu> {
  if (PREVIEW_MODE) return sampleMenu as Menu;
  return cachedMenu();
}

export async function getMenuFresh(): Promise<Menu> {
  if (PREVIEW_MODE) return { ...(sampleMenu as Menu), at: Date.now() };
  return readMenu();
}

/**
 * Slices are sold at the counter only: drop them, and any category left empty.
 * Anything in the Dips category is a dip, whatever type it was saved with in the POS.
 */
function withoutInStoreOnly(menu: Menu): Menu {
  const dipCats = new Set(menu.categories.filter((c) => /dip|sauce/i.test(c.slug || c.name)).map((c) => c.id));
  const products = menu.products
    .filter((p) => p.itemType !== "slice")
    .map((p) => (p.categoryId != null && dipCats.has(p.categoryId) && p.itemType !== "dip" ? { ...p, itemType: "dip" } : p));
  const used = new Set(products.map((p) => p.categoryId));
  const ids = new Set(products.map((p) => p.id));
  // Deals keep only what can still be picked; a deal with an empty step is dropped.
  const deals = (menu.deals ?? [])
    .map((d) => ({ ...d, slots: d.slots.map((s) => ({ ...s, options: s.options.filter((o) => ids.has(o.productId)) })) }))
    .filter((d) => d.slots.every((s) => s.options.length));
  return { ...menu, products, deals, categories: menu.categories.filter((c) => used.has(c.id) && !/^slices?$/i.test(c.slug || c.name)) };
}

const PREVIEW_CONFIG: ShopConfig = {
  open: false,
  reason: "paused",
  message: null, // the site shows its own translated "opens soon" text
  pickupEnabled: true,
  deliveryEnabled: false,
  openingHours: Object.fromEntries(Array.from({ length: 7 }, (_, d) => [String(d), { open: "12:00", close: "23:30" }])),
  maxOrderUsd: 150,
  pickupMinutes: 20,
  shopPhone: "+961 3 515 078",
  whatsapp: "9613515078",
  zones: [],
};

/** Shop status changes minute to minute (pause switch, hours) — cache briefly. */
export async function getConfig(): Promise<ShopConfig> {
  if (PREVIEW_MODE) return PREVIEW_CONFIG;
  return cachedConfig();
}

export async function getConfigFresh(): Promise<ShopConfig> {
  if (PREVIEW_MODE) return PREVIEW_CONFIG;
  return posFetch<ShopConfig>("GET", "/api/public/config");
}

/**
 * Page-safe versions: if the POS is unreachable (asleep, redeploying, misconfigured)
 * the site still renders the menu and shows ordering as unavailable instead of
 * failing — and recovers on its own once the POS answers again.
 */
export async function getMenuSafe(): Promise<Menu> {
  try {
    return await getMenu();
  } catch (e) {
    console.error("[pos] menu unavailable, showing bundled menu:", (e as Error).message);
    return { ...(sampleMenu as Menu), offline: true };
  }
}

/** Unknown hours and no message: the UI says "call us" in the visitor's language instead of inventing a timetable. */
const UNREACHABLE_CONFIG: ShopConfig = { ...PREVIEW_CONFIG, openingHours: {}, unreachable: true };

export async function getConfigSafe(fresh = false): Promise<ShopConfig> {
  try {
    return await (fresh ? getConfigFresh() : getConfig());
  } catch (e) {
    console.error("[pos] config unavailable:", (e as Error).message);
    return UNREACHABLE_CONFIG;
  }
}

/**
 * Menu + config together. If the live menu couldn't be loaded, ordering is switched
 * off even when the config says open: the bundled menu is only for browsing.
 */
export async function getSiteData(fresh = false): Promise<{ menu: Menu; config: ShopConfig }> {
  const [menuResult, config] = await Promise.all([
    getMenu().then((menu) => ({ menu, live: true })).catch((e) => {
      console.error("[pos] menu unavailable, showing bundled menu:", (e as Error).message);
      return { menu: { ...(sampleMenu as Menu), offline: true }, live: false };
    }),
    getConfigSafe(fresh),
  ]);
  const menuIsLive = PREVIEW_MODE || menuResult.live;
  return { menu: menuResult.menu, config: menuIsLive ? config : { ...config, open: false, unreachable: true } };
}

export function placeOrder(body: unknown, customerIp: string) {
  return posFetch<{ orderNumber: string; trackingToken: string; total: number; duplicate?: boolean }>(
    "POST", "/api/public/orders", { body, customerIp },
  );
}

export function checkCoupon(code: string, subtotal: number, customerIp: string) {
  return posFetch<{ ok: true; code: string; discount: number } | { ok: false; minOrder: number | null }>(
    "POST", "/api/public/coupons/check", { body: { code, subtotal }, customerIp },
  );
}

export function trackOrder(token: string) {
  return posFetch<TrackedOrder>("GET", `/api/public/orders/${encodeURIComponent(token)}`);
}

/** Opens the POS's live status stream (server-sent events) for one order; the caller pipes the body to the browser. */
export async function openTrackStream(token: string): Promise<Response> {
  if (PREVIEW_MODE) throw new PosError(503, "preview", "Online ordering is not connected yet.");
  const path = `/api/public/orders/${encodeURIComponent(token)}/stream`;
  const ts = String(Date.now());
  const signature = createHmac("sha256", SECRET!).update(`${ts}.GET.${path}.`).digest("hex");
  let res: Response;
  try {
    res = await fetch(`${POS_URL}${path}`, { headers: { "x-oriano-timestamp": ts, "x-oriano-signature": signature, accept: "text/event-stream" }, cache: "no-store" });
  } catch {
    throw new PosError(503, "unreachable", "We can't reach the restaurant right now.");
  }
  if (!res.ok || !res.body) throw new PosError(res.status || 502, "stream", "Live updates unavailable.");
  return res;
}

/** Touches the POS health check so the TCP/TLS connection is open and the server awake. Never throws. */
export async function warmPos(): Promise<void> {
  if (PREVIEW_MODE) return;
  try { await fetch(`${POS_URL}/api/health`, { cache: "no-store", signal: AbortSignal.timeout(8_000) }); } catch {}
}
