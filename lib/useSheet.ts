"use client";

import { useCallback, useEffect, useRef, type RefObject } from "react";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Keeps the latest callback without re-running effects when a parent passes a new arrow function. */
function useLatest<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => { ref.current = value; });
  return ref;
}

/**
 * Dialog behaviour while `open`: lock the page, move focus in (the `[data-autofocus]` element),
 * trap Tab inside the panel, Escape closes, and focus returns to whatever opened it.
 */
export function useDialog(open: boolean, panel: RefObject<HTMLElement | null>, onClose: () => void) {
  const close = useLatest(onClose);
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusIn = () => {
      const el = panel.current;
      if (!el || el.contains(document.activeElement)) return;
      (el.querySelector<HTMLElement>("[data-autofocus]") ?? el.querySelector<HTMLElement>(FOCUSABLE))?.focus({ preventScroll: true });
    };
    focusIn();
    const raf = requestAnimationFrame(focusIn); // panels inside AnimatePresence can attach a frame later
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return close.current();
      if (e.key !== "Tab" || !panel.current) return;
      const items = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const [a, z] = [items[0], items[items.length - 1]];
      if (!panel.current.contains(document.activeElement)) { e.preventDefault(); (e.shiftKey ? z : a).focus(); }
      else if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open, panel, close]);
}

/**
 * The phone's back button closes an open sheet instead of leaving the site: opening the sheet adds a
 * history entry (same URL), and going back closes it. Closing it any other way (X, Escape, backdrop,
 * adding to the order) removes that entry again, so the history stays as it was.
 *
 * Returns `release()`: call it just before a link inside the sheet navigates (use a `replace` link),
 * so the navigation takes the sheet's entry over instead of the sheet stepping back first.
 */
export function useBackClose(open: boolean, onClose: () => void) {
  const close = useLatest(onClose);
  const released = useRef(false);
  useEffect(() => {
    if (!open) return;
    released.current = false;
    const marker = Math.random().toString(36).slice(2);
    // Keep Next's own state on the entry (it reloads on a popstate without it).
    window.history.pushState({ ...(window.history.state ?? {}), __sheet: marker }, "");
    let popped = false;
    const onPop = () => {
      // A sheet opened on top of this one was closed: this one stays.
      if (window.history.state?.__sheet === marker) return;
      popped = true;
      close.current();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if (!popped && !released.current && window.history.state?.__sheet === marker) window.history.back();
    };
  }, [open, close]);
  return useCallback(() => { released.current = true; }, []);
}
