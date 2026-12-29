import { useLayoutEffect, useRef, useState, type RefObject } from "react";

/** The width of an element in pixels, so that a chart can be drawn to measure. */
export function useElementWidth<Target extends Element>(
  initial: number,
): readonly [RefObject<Target | null>, number] {
  const ref = useRef<Target>(null);
  const [width, setWidth] = useState(initial);
  // Before the first picture, because a chart in the wrong size would flash up on phones.
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const measure = () => {
      const measured = Math.round(element.getBoundingClientRect().width);
      if (measured > 0) setWidth(measured);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);
  return [ref, width];
}
