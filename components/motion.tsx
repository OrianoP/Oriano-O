"use client";

import { MotionConfig, motion, useInView, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";

/** Honours the OS "reduce motion" setting for every animation on the site. */
export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user" transition={{ type: "spring", stiffness: 260, damping: 30 }}>{children}</MotionConfig>;
}

export const spring = { type: "spring", stiffness: 300, damping: 32, mass: 0.9 } as const;
export const softSpring = { type: "spring", stiffness: 180, damping: 26 } as const;
export const easeOut = [0.16, 1, 0.3, 1] as const;

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Scroll-reveal that never hides server-rendered content: the HTML arrives visible (fast first paint, and
 * still readable if a script fails). After hydration, only what is still below the fold is tucked away
 * (off screen, so nobody sees it go) and then fades/rises in as it scrolls into view, as before.
 */
function useReveal(once: boolean) {
  const ref = useRef<HTMLElement>(null);
  const inView = useInView(ref, { once, margin: "0px 0px -8% 0px" });
  const [armed, setArmed] = useState(false);
  useIsoLayoutEffect(() => {
    const el = ref.current;
    if (el && el.getBoundingClientRect().top > window.innerHeight * 0.92) setArmed(true);
  }, []);
  return { ref, show: !armed || inView };
}
const instant = { duration: 0 } as const;

/** Fades + rises content into view the first time it scrolls on screen. */
export function Reveal({ children, delay = 0, y = 22, className, as = "div", once = true }: {
  children: ReactNode; delay?: number; y?: number; className?: string; as?: "div" | "section" | "li" | "p" | "span"; once?: boolean;
}) {
  const M = motion[as] as typeof motion.div;
  const { ref, show } = useReveal(once);
  return (
    <M
      ref={ref as RefObject<HTMLDivElement>}
      initial={false}
      animate={show ? { opacity: 1, y: 0 } : { opacity: 0, y }}
      transition={show ? { duration: 0.7, ease: easeOut, delay } : instant}
      className={className}
    >
      {children}
    </M>
  );
}

/** Staggers its children (each wrapped in <Item>) as the group enters view. */
export function Stagger({ children, className, gap = 0.07 }: { children: ReactNode; className?: string; gap?: number }) {
  const { ref, show } = useReveal(true);
  return (
    <motion.div
      ref={ref as RefObject<HTMLDivElement>}
      initial={false}
      animate={show ? "show" : "hidden"}
      variants={{ hidden: {}, show: { transition: { staggerChildren: gap } } }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
export function Item({ children, className, as = "div" }: { children: ReactNode; className?: string; as?: "div" | "li" }) {
  const M = motion[as] as typeof motion.div;
  return (
    <M variants={{ hidden: { opacity: 0, y: 18, transition: instant }, show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: easeOut } } }} className={className}>
      {children}
    </M>
  );
}

/** Slow vertical drift tied to scroll, for hero and story photos. */
export function Parallax({ children, className, amount = 60 }: { children: ReactNode; className?: string; amount?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useSpring(useTransform(scrollYProgress, [0, 1], [reduce ? 0 : -amount, reduce ? 0 : amount]), { stiffness: 120, damping: 28 });
  return (
    <div ref={ref} className={className}>
      <motion.div style={{ y }} className="h-full w-full">{children}</motion.div>
    </div>
  );
}

/** Number that counts up when it scrolls into view (e.g. "45"). */
export function Pop({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const { ref, show } = useReveal(true);
  return (
    <motion.span
      ref={ref as RefObject<HTMLSpanElement>}
      initial={false}
      animate={show ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.85 }}
      transition={show ? { ...spring, delay } : instant}
      className={className}
    >
      {children}
    </motion.span>
  );
}
