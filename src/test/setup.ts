import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";

// The first view of a run also has to load its code, which takes a while on a busy machine.
configure({ asyncUtilTimeout: 20_000 });

class ResizeObserverStub implements ResizeObserver {
  observe(): void {
    // jsdom has no layout, so there is never a size to report.
  }
  unobserve(): void {
    // See above.
  }
  disconnect(): void {
    // See above.
  }
}

window.ResizeObserver = ResizeObserverStub;
// Without a layout nothing ever comes into view or leaves it.
window.IntersectionObserver = class extends ResizeObserverStub implements IntersectionObserver {
  readonly root = null;
  readonly rootMargin = "";
  readonly scrollMargin = "";
  readonly thresholds = [];
  takeRecords() {
    return [];
  }
};
window.scrollTo = () => undefined;
window.scrollBy = () => undefined;
// jsdom cannot draw. without a context the story shows everything except the picture.
HTMLCanvasElement.prototype.getContext = () => null;
window.matchMedia = (query) =>
  Object.assign(new EventTarget(), { matches: false, media: query }) as MediaQueryList;

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

// jsdom has no fonts to wait for.
Object.defineProperty(document, "fonts", { value: { ready: Promise.resolve() } });
