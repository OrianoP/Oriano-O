"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { create } from "zustand";
import type { Menu, ShopConfig } from "./types";

/*
 * Pages are served from a saved copy so they open instantly, but the first visitor after a quiet spell
 * gets a copy that can be hours old: "Closed right now" when the shop just opened, or yesterday's deals.
 * So every page asks for the live status as soon as it opens (and when the customer comes back to it),
 * and loads today's menu when its own copy is old.
 */

type LiveState = { config: ShopConfig | null; /** Site clock minus this phone's clock, so ages don't depend on the phone's time. */ skew: number; at: number };
const useLive = create<LiveState>(() => ({ config: null, skew: 0, at: 0 }));

let loading: Promise<void> | null = null;
function loadConfig(): Promise<void> {
  loading ??= (async () => {
    try {
      const r = await fetch("/api/config", { cache: "no-store" });
      if (!r.ok) return;
      const { now, ...config } = (await r.json()) as ShopConfig & { now?: number };
      useLive.setState({ config, at: Date.now(), skew: typeof now === "number" ? now - Date.now() : 0 });
    } catch { /* offline: keep what the page shows */ } finally { loading = null; }
  })();
  return loading;
}

// One timer for the whole page, however many components follow the status.
let followers = 0;
let stop: (() => void) | null = null;
function follow() {
  if (followers++ === 0) {
    const tick = () => { if (document.visibilityState === "visible") void loadConfig(); };
    const id = setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    stop = () => { clearInterval(id); document.removeEventListener("visibilitychange", tick); };
  }
  if (Date.now() - useLive.getState().at > 10_000) void loadConfig();
  return () => { if (--followers === 0) { stop?.(); stop = null; } };
}

/** The shop's status right now; the page's own copy until the first answer arrives. */
export function useLiveConfig(initial: ShopConfig): ShopConfig {
  const live = useLive((s) => s.config);
  useEffect(follow, []);
  return live ?? initial;
}

/** Today's menu from the POS, or null when it can't be reached. `latest` skips the 10-second shared copy. */
export async function fetchMenu(latest = false): Promise<Menu | null> {
  try {
    const r = await fetch(latest ? `/api/menu?f=${Date.now()}` : "/api/menu", { cache: "no-store" });
    return r.ok ? ((await r.json()) as Menu) : null;
  } catch {
    return null;
  }
}

const OLD_MS = 60_000;

/**
 * The page's menu, replaced by today's when the page's copy is more than a minute old (or is the bundled
 * one shown while the POS was down). `sure` is true once the menu is known to be current: only then may a
 * cart be checked against it, so an old page can never throw a good order away.
 */
export function useLiveMenu(initial: Menu): { menu: Menu; sure: boolean; reload: (latest?: boolean) => Promise<void> } {
  const [fresh, setFresh] = useState<Menu | null>(null);
  const [initialOk, setInitialOk] = useState(false);
  const liveAt = useLive((s) => s.at);
  const busy = useRef(false);
  const reload = useCallback(async (latest = false) => {
    if (busy.current) return;
    busy.current = true;
    const m = await fetchMenu(latest);
    busy.current = false;
    if (m) setFresh(m);
  }, []);
  // Runs each time the live status arrives: on opening, every minute, and when the customer comes back.
  const shown = fresh ?? initial;
  useEffect(() => {
    if (!liveAt) return;
    const age = Date.now() + useLive.getState().skew - (shown.at ?? 0);
    if (shown.offline || age > (fresh ? 5 * OLD_MS : OLD_MS)) void reload();
    else if (!fresh) setInitialOk(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveAt]);
  return { menu: shown, sure: !shown.offline && (!!fresh || initialOk), reload };
}
