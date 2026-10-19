"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check, Minus, Plus, X } from "lucide-react";
import { MAX_QTY, useCart } from "@/lib/cart";
import { addonPrice, allowsExtras, allowsNotes, describe, extraName, halfName, halfUnitPrice, isXl, money, unitPrice } from "@/lib/menu";
import { sizeLabel, type Locale } from "@/lib/i18n";
import type { MenuProduct } from "@/lib/types";
import type { Messages } from "@/messages/en";
import { Photo } from "./Photo";
import { spring } from "./motion";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function ItemSheet({ product: p, lang, t, canOrder, onClose, drinks = [], halfOptions = [] }: {
  product: MenuProduct; lang: Locale; t: Messages; canOrder: boolean; onClose: () => void;
  drinks?: MenuProduct[]; // for "Complete your meal": the customer picks one
  halfOptions?: MenuProduct[]; // pizzas with the same base that can be the other half
}) {
  const add = useCart((s) => s.add);
  const reduce = useReducedMotion();
  const panel = useRef<HTMLDivElement>(null);
  const [sizeId, setSizeId] = useState<number | undefined>((p.sizes.find((s) => !s.soldOut) ?? p.sizes[0])?.id);
  const [addonIds, setAddonIds] = useState<number[]>([]);
  const [notes, setNotes] = useState("");
  const [qty, setQty] = useState(1);
  const [titleBar, setTitleBar] = useState(false);

  const size = p.sizes.find((s) => s.id === sizeId) || null;
  // Drinks: nothing to customise. Fries / sides: instructions only. Dips: no extras.
  const showExtras = allowsExtras(p);
  const showNotes = allowsNotes(p);
  // "Complete your meal" is an offer, not an extra: its own card, with a drink to choose.
  const meal = showExtras ? p.addons.find((a) => a.category === "combo" && !a.soldOut) : undefined;
  // Sold-out extras stay visible (greyed, last) so customers know they exist.
  const others = p.addons.filter((a) => a.category !== "combo").sort((a, b) => Number(!!a.soldOut) - Number(!!b.soldOut));
  const paidExtras = others.filter((a) => addonPrice(a, size) > 0);
  const freeExtras = others.filter((a) => addonPrice(a, size) === 0);
  const [drinkId, setDrinkId] = useState<number | null>(null);
  const mealOn = !!meal && addonIds.includes(meal.id);
  const drink = drinks.find((d) => d.id === drinkId) || null;
  const needsDrink = mealOn && drinks.length > 0 && !drink;
  // Half & half: the other half has the same base; priced as the average of the two pies.
  const [halfOn, setHalfOn] = useState(false);
  const [halfId, setHalfId] = useState<number | null>(null);
  const partner = halfOn ? halfOptions.find((o) => o.id === halfId) || null : null;
  const halfEach = partner ? halfUnitPrice(p, size, partner, showExtras ? addonIds : []) : null;
  const needsHalf = halfOn && halfEach === null;
  const halfList = useRef<HTMLDivElement>(null);
  // Switching half & half on: bring the pizzas to choose from into view.
  useEffect(() => {
    if (halfOn) requestAnimationFrame(() => halfList.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "nearest" }));
  }, [halfOn, reduce]);
  const each = halfEach ?? unitPrice(p, size, allowsExtras(p) ? addonIds : []);
  const desc = describe(p.description, t);

  // Dialog behaviour: lock the page, trap Tab, Escape closes, focus returns to the opener.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const first = panel.current?.querySelector<HTMLElement>("[data-autofocus]");
    first?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onClose();
      if (e.key !== "Tab" || !panel.current) return;
      const items = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const [a, z] = [items[0], items[items.length - 1]];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; opener?.focus?.({ preventScroll: true }); };
  }, [onClose]);

  const onScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const title = el.querySelector<HTMLElement>("#item-title");
    const show = !!title && el.scrollTop > title.offsetTop + title.offsetHeight - 64;
    if (show !== titleBar) setTitleBar(show);
  };

  const toggleAddon = (id: number) => setAddonIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  const submit = () => {
    add({
      productId: p.id, sizeId: size?.id, addonIds: showExtras ? addonIds : [],
      notes: [showNotes ? notes.trim() : "", mealOn && drink ? `${t.item.mealDrink}: ${drink.name}` : ""].filter(Boolean).join(" · "),
      name: partner && halfEach !== null ? halfName(p, partner) : p.name, sizeName: size?.name,
      ...(partner && halfEach !== null ? { halfProductId: partner.id } : {}),
      addonNames: showExtras ? p.addons.filter((a) => addonIds.includes(a.id)).map((a) => (a.category === "combo" && drink ? `${a.name} (+ ${drink.name})` : a.name)) : [],
      unitPrice: each, imageUrl: p.imageUrl,
    }, qty);
    onClose();
  };

  const sizeHint = (name: string) => (isXl({ name }) ? t.item.xlHint : /regular|30/i.test(name) ? t.item.regularHint : null);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="item-title">
      <motion.button
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        className="absolute inset-0 bg-coal/60 backdrop-blur-[2px]" onClick={onClose} aria-label={t.item.close}
      />
      <motion.div
        ref={panel}
        initial={{ y: reduce ? 0 : "100%", opacity: reduce ? 0 : 1 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: reduce ? 0 : "100%", opacity: reduce ? 0 : 1 }}
        transition={{ ...spring, stiffness: 320, damping: 34 }}
        drag={reduce ? false : "y"}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.6 }}
        onDragEnd={(_, info) => { if (info.offset.y > 120 || info.velocity.y > 800) onClose(); }}
        className="relative flex max-h-[calc(100dvh-max(1.5rem,env(safe-area-inset-top)))] w-full flex-col overflow-hidden rounded-t-[28px] bg-surface shadow-2xl sm:max-h-[90dvh] sm:max-w-xl sm:rounded-[28px]"
      >
        {/* Drag handle on phones */}
        <div className="absolute inset-x-0 top-0 z-20 flex justify-center pt-2.5 sm:hidden" aria-hidden><span className="h-1.5 w-10 rounded-full bg-white/70 shadow" /></div>

        <button
          onClick={onClose}
          data-autofocus
          className="absolute end-3 top-3 z-20 grid h-11 w-11 place-items-center rounded-full bg-surface/95 text-ink shadow-soft hover:bg-paper-2"
          aria-label={t.item.close}
        >
          <X className="h-5 w-5" />
        </button>

        <div aria-hidden className={`absolute inset-x-0 top-0 z-10 flex h-16 items-center border-b border-line bg-surface/95 ps-5 pe-16 backdrop-blur transition-opacity duration-150 sm:ps-6 ${titleBar ? "opacity-100" : "pointer-events-none opacity-0"}`}>
          <p className="truncate text-base font-semibold text-ink">{partner && halfEach !== null ? halfName(p, partner) : p.name}</p>
        </div>

        <div onScroll={onScroll} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {p.imageUrl ? (
            <div className="relative">
              <Photo src={p.imageUrl} alt={p.name} fill sizes="(max-width: 640px) 100vw, 576px" className="aspect-[16/10] sm:aspect-[3/2]" priority />
              {/* Half & half: the other pizza fills the right half of the photo */}
              {partner?.imageUrl && halfEach !== null && (
                <div className="absolute inset-0 [clip-path:inset(0_0_0_50%)] rtl:[clip-path:inset(0_50%_0_0)]" data-testid="half-photo">
                  <Photo src={partner.imageUrl} alt={partner.name} fill sizes="(max-width: 640px) 100vw, 576px" className="h-full w-full" />
                  <span className="absolute inset-y-0 start-1/2 w-1 -translate-x-1/2 bg-white/90 shadow rtl:translate-x-1/2" aria-hidden />
                </div>
              )}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-linear-to-t from-surface to-transparent" />
            </div>
          ) : (
            <div className="h-6" />
          )}

          <div className="space-y-7 px-5 pb-5 sm:px-7">
            {/* relative: paints above the photo's gradient even when the Arabic font sits taller */}
            <div className={`relative ${p.imageUrl ? "-mt-2 rtl:mt-1" : "pe-12 pt-6"}`}>
              {partner && halfEach !== null ? (
                <h2 id="item-title" className="font-display text-3xl leading-[1.05] text-ink sm:text-4xl">
                  <span className="block">{`\u2066½ ${p.name}\u2069`}</span><span className="block text-brand-700">{`\u2066½ ${partner.name}\u2069`}</span>
                </h2>
              ) : (
                <h2 id="item-title" className="font-display text-4xl leading-none text-ink sm:text-5xl">{p.name}</h2>
              )}
              {desc && <p className="mt-2.5 text-[15px] leading-relaxed text-muted">{desc}</p>}
            </div>

            {p.sizes.length > 0 && (
              <fieldset>
                <legend className="mb-3 flex w-full items-center justify-between">
                  <span className="text-sm font-semibold text-ink">{t.item.size}</span>
                  <span className="text-xs font-medium uppercase tracking-wider text-muted">{t.item.required}</span>
                </legend>
                <div className="grid grid-cols-2 gap-2.5">
                  {p.sizes.map((s) => {
                    const on = sizeId === s.id;
                    const hint = s.soldOut ? t.menu.soldOut : sizeHint(s.name);
                    return (
                      <label key={s.id} className={`relative rounded-2xl border-2 px-4 py-3.5 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand ${s.soldOut ? "cursor-not-allowed border-line opacity-50" : on ? "cursor-pointer border-ink bg-paper" : "cursor-pointer border-line hover:border-line-strong"}`}>
                        <input type="radio" name="size" className="sr-only" checked={on} disabled={!!s.soldOut} onChange={() => setSizeId(s.id)} />
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="font-semibold text-ink">{sizeLabel(s.name, lang)}</span>
                          <span className="text-sm font-semibold tabular-nums text-ink">{money(partner ? halfUnitPrice(p, s, partner, []) ?? s.price : s.price)}</span>
                        </span>
                        {hint && <span className={`mt-1 block text-xs ${s.soldOut ? "font-semibold text-brand-700" : "text-muted"}`}>{hint}</span>}
                        {on && <motion.span layoutId="size-check" transition={spring} className="absolute -end-1.5 -top-1.5 grid h-6 w-6 place-items-center rounded-full bg-ink text-white"><Check className="h-3.5 w-3.5" strokeWidth={3} /></motion.span>}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            )}

            {halfOptions.length > 0 && (
              <section data-testid="half-half">
                <button type="button" onClick={() => { setHalfOn((on) => !on); setHalfId(null); }} aria-pressed={halfOn} aria-expanded={halfOn}
                  className={`flex w-full items-center gap-3.5 rounded-3xl border-2 p-3.5 text-start transition-colors ${halfOn ? "border-ink bg-paper" : "border-line hover:border-line-strong"}`} data-testid="half-toggle">
                  <span className="relative grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full border-2 border-ink" aria-hidden>
                    <span className="absolute inset-y-0 start-0 w-1/2 bg-brand" /><span className="absolute inset-y-0 end-0 w-1/2 bg-yolk" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-ink">{t.item.half}</span>
                    <span className="block text-sm text-muted">{t.item.halfSub}</span>
                  </span>
                  <span className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${halfOn ? "bg-ink" : "bg-line-strong"}`} aria-hidden>
                    <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-[inset-inline-start] ${halfOn ? "start-6" : "start-1"}`} />
                  </span>
                </button>
                {halfOn && (
                  <div ref={halfList} className="mt-3 scroll-mb-28">
                    <p className="mb-2 text-sm font-semibold text-ink">{t.item.halfPick}</p>
                    <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t.item.halfPick}>
                      {halfOptions.map((o) => {
                        const price = halfUnitPrice(p, size, o, []);
                        const on = o.id === halfId;
                        return (
                          <button key={o.id} type="button" role="radio" aria-checked={on} disabled={price === null} onClick={() => setHalfId(o.id)}
                            className={`relative flex min-h-16 items-center gap-2.5 rounded-2xl border-2 p-2 text-start transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${on ? "border-ink bg-ink text-white" : "border-line text-ink hover:border-line-strong"}`}
                            data-testid={`half-option-${o.id}`}>
                            <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-full bg-paper-2">
                              {o.imageUrl && <Photo src={o.imageUrl} alt="" fill sizes="44px" className="h-full w-full" />}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="line-clamp-2 block text-[13px] font-semibold leading-tight">{o.name}</span>
                              <span className={`block text-xs tabular-nums ${on ? "text-white/75" : "text-muted"}`}>{price === null ? t.menu.soldOut : money(price)}</span>
                            </span>
                            {on && <Check className="absolute end-2 top-2 h-4 w-4" strokeWidth={3} aria-hidden />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>
            )}

            {meal && (
              <div data-testid="meal-offer">
                <button type="button" onClick={() => { toggleAddon(meal.id); if (mealOn) setDrinkId(null); }} aria-pressed={mealOn}
                  className={`relative flex w-full items-center gap-4 overflow-hidden rounded-3xl border-2 p-4 text-start transition-colors ${mealOn ? "border-brand bg-brand text-white" : "border-brand/40 bg-gradient-to-br from-yolk/40 to-brand/10 text-ink hover:border-brand"}`}>
                  <span className="text-4xl leading-none" aria-hidden>🍟🥤</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-display text-2xl leading-none">{t.item.meal}</span>
                    <span className={`mt-1 block text-sm ${mealOn ? "text-white/85" : "text-muted"}`}>{t.item.mealSub}</span>
                  </span>
                  <span className="shrink-0 text-end">
                    <span className="block font-semibold tabular-nums" dir="ltr">+{money(addonPrice(meal, size))}</span>
                    <span className={`mt-1 ms-auto grid h-7 w-7 place-items-center rounded-full border-2 ${mealOn ? "border-white bg-white text-brand" : "border-brand/50"}`}>{mealOn && <Check className="h-4 w-4" strokeWidth={3} />}</span>
                  </span>
                </button>
                {mealOn && drinks.length > 0 && (
                  <fieldset className="mt-3" data-testid="meal-drinks">
                    <legend className="mb-2 flex w-full items-center justify-between">
                      <span className="text-sm font-semibold text-ink">{t.item.chooseDrink}</span>
                      <span className="text-xs font-medium uppercase tracking-wider text-brand-700">{t.item.required}</span>
                    </legend>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {drinks.map((d) => {
                        const on = d.id === drinkId;
                        return (
                          <button type="button" key={d.id} onClick={() => setDrinkId(d.id)} aria-pressed={on}
                            className={`rounded-2xl border-2 px-3 py-2.5 text-start text-sm font-semibold transition-colors ${on ? "border-ink bg-ink text-white" : "border-line text-ink hover:border-line-strong"}`}>
                            {d.name}
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                )}
              </div>
            )}

            {showExtras && [{ title: t.item.extras, list: paidExtras, id: "paid" }, { title: t.item.freeExtras, list: freeExtras, id: "free" }].map((sec) => sec.list.length > 0 && (
              <fieldset key={sec.id} data-testid={`extras-${sec.id}`}>
                <legend className="mb-3 flex w-full items-center justify-between">
                  <span className="text-sm font-semibold text-ink">{sec.title}</span>
                  <span className="text-xs font-medium uppercase tracking-wider text-muted">{t.item.optional}</span>
                </legend>
                {/* Two-column tiles: half the scrolling of a one-per-row list. */}
                <div className="grid grid-cols-2 gap-2">
                  {sec.list.map((a) => {
                    const price = addonPrice(a, size);
                    const on = addonIds.includes(a.id);
                    const out = !!a.soldOut && !on;
                    return (
                      <label key={a.id} data-testid={`extra-${a.id}`} className={`relative flex min-h-14 flex-col justify-center rounded-2xl border-2 px-3 py-2 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand ${out ? "cursor-not-allowed border-dashed border-line text-muted opacity-60" : on ? "cursor-pointer border-ink bg-ink text-white" : "cursor-pointer border-line text-ink hover:border-line-strong"}`}>
                        <input type="checkbox" checked={on} disabled={out} onChange={() => toggleAddon(a.id)} className="sr-only" />
                        <span className={`pe-5 text-sm font-semibold leading-snug ${out ? "line-through decoration-1" : ""}`}>{extraName(a.name, t)}</span>
                        {out ? <span className="text-xs font-semibold text-brand-700">{t.menu.soldOut}</span>
                          : price > 0 && <span className={`text-xs tabular-nums ${on ? "text-white/75" : "text-muted"}`} dir="ltr">+{money(price)}</span>}
                        {on && <Check className="absolute end-2.5 top-2.5 h-4 w-4" strokeWidth={3} aria-hidden />}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ))}

            {showNotes && <div>
              <label htmlFor="item-notes" className="text-sm font-semibold text-ink">{t.item.notes}</label>
              <textarea
                id="item-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value.slice(0, 200))}
                rows={2}
                placeholder={t.item.notesPlaceholder}
                className="mt-2 w-full rounded-2xl border border-line bg-surface px-4 py-3 text-ink outline-none placeholder:text-muted/60 focus:border-ink"
              />
            </div>}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-3 border-t border-line bg-surface px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-4">
          <div className="flex items-center rounded-full border border-line" role="group" aria-label={t.item.quantity}>
            <button className="grid h-12 w-10 place-items-center text-ink disabled:opacity-30 min-[400px]:w-12" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1} aria-label={t.item.decrease}><Minus className="h-4 w-4" /></button>
            <span className="w-6 text-center font-semibold tabular-nums" aria-live="polite">{qty}</span>
            <button className="grid h-12 w-10 place-items-center text-ink disabled:opacity-30 min-[400px]:w-12" onClick={() => setQty((q) => Math.min(MAX_QTY, q + 1))} disabled={qty >= MAX_QTY} aria-label={t.item.increase}><Plus className="h-4 w-4" /></button>
          </div>
          <motion.button
            onClick={submit}
            whileTap={{ scale: 0.98 }}
            disabled={!canOrder || p.soldOut || (p.sizes.length > 0 && (!size || size.soldOut)) || needsDrink || needsHalf}
            className="flex h-12 min-w-0 flex-1 items-center justify-between gap-2 rounded-full bg-brand px-4 font-semibold text-white min-[400px]:gap-3 min-[400px]:px-5 hover:bg-brand-600 disabled:bg-paper-2 disabled:text-muted"
          >
            <span className="truncate">{p.soldOut ? t.menu.soldOut : !canOrder ? t.menu.unavailable : needsHalf ? t.item.halfPickShort : needsDrink ? t.item.pickDrink : t.item.addToOrder}</span>
            {canOrder && !p.soldOut && (
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span key={each * qty} initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -10, opacity: 0 }} transition={{ duration: 0.18 }} className="tabular-nums">
                  {money(each * qty)}
                </motion.span>
              </AnimatePresence>
            )}
          </motion.button>
        </div>
      </motion.div>
    </div>
  );
}
