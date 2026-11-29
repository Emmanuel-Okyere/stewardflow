"use client";
import { useLayoutEffect, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

const GAP = 6;
const EDGE = 12;
const MAX_HEIGHT = 360;

type Place = { left: number; width: number; top?: number; bottom?: number; maxHeight: number };

/**
 * A dropdown panel drawn on top of the page (not inside its card), so a card's rounded,
 * clipped edges can't hide it. Opens below the anchor, or above when there's more room there,
 * and follows the anchor when the page or a list scrolls.
 */
export function FloatingPanel({
  anchor, panelRef, minWidth = 220, children,
}: {
  anchor: RefObject<HTMLElement | null>;
  panelRef: RefObject<HTMLDivElement | null>;
  minWidth?: number;
  children: ReactNode;
}) {
  const [place, setPlace] = useState<Place | null>(null);

  useLayoutEffect(() => {
    let frame = 0;
    const measure = () => {
      const el = anchor.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const width = Math.min(Math.max(r.width, minWidth), vw - EDGE * 2);
      const left = Math.min(Math.max(r.left, EDGE), vw - width - EDGE);
      const below = vh - r.bottom - GAP - EDGE;
      const above = r.top - GAP - EDGE;
      const down = below >= Math.min(MAX_HEIGHT, 240) || below >= above;
      setPlace(
        down
          ? { left, width, top: r.bottom + GAP, maxHeight: Math.min(MAX_HEIGHT, below) }
          : { left, width, bottom: vh - r.top + GAP, maxHeight: Math.min(MAX_HEIGHT, above) },
      );
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); };
    measure();
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true); // capture: any scrolling container
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
    };
  }, [anchor, minWidth]);

  if (!place) return null;
  return createPortal(
    <div
      ref={panelRef}
      style={{ position: "fixed", left: place.left, width: place.width, top: place.top, bottom: place.bottom, maxHeight: place.maxHeight }}
      className="z-[70] flex flex-col overflow-hidden rounded-[14px] border border-line bg-white shadow-[0_16px_40px_-12px_rgba(15,35,56,0.28)]"
    >
      {children}
    </div>,
    document.body,
  );
}
