"use client";

import Link from "next/link";
import { RotateCcw } from "lucide-react";
import { useCart, type CartLine } from "@/lib/cart";
import { fetchMenu } from "@/lib/live";
import type { Locale } from "@/lib/i18n";
import type { Messages } from "@/messages/en";

/**
 * Puts an earlier order back in the cart and opens it, then checks it against today's menu: new prices are
 * applied, sold-out items come off, and the cart says so. Orders from before this was kept go to the menu.
 */
export function OrderAgain({ lines, lang, t, className, icon }: { lines?: CartLine[]; lang: Locale; t: Messages; className: string; icon?: boolean }) {
  if (!lines?.length) return <Link href={`/${lang}#menu`} className={className}>{t.track.orderAgain}</Link>;
  const again = async () => {
    useCart.getState().putBack(lines);
    const menu = await fetchMenu(true);
    if (menu && !menu.offline) useCart.getState().reconcile(menu);
  };
  return (
    <button type="button" onClick={() => void again()} className={className} data-testid="order-again">
      {icon && <RotateCcw className="h-4 w-4" aria-hidden />}{t.track.orderAgain}
    </button>
  );
}
