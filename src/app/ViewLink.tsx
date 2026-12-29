import type { ComponentPropsWithoutRef, MouseEvent } from "react";
import { serializeAppState, type AppState, type View } from "./appState";
import type { UpdateApp } from "./useAppState";

interface ViewLinkProps extends Omit<ComponentPropsWithoutRef<"a">, "href" | "onClick"> {
  readonly view: View;
  readonly state: AppState;
  readonly update: UpdateApp;
  readonly onNavigate?: () => void;
}

/** A real link, so that "open in new tab" and copying the address work as expected. */
export function ViewLink({ view, state, update, onNavigate, children, ...props }: ViewLinkProps) {
  const openInPlace = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onNavigate?.();
    update({ view }, { addToHistory: true });
  };
  return (
    <a {...props} href={serializeAppState({ ...state, view }) || "./"} onClick={openInPlace}>
      {children}
    </a>
  );
}
