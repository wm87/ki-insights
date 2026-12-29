import { useCallback, useMemo, useSyncExternalStore } from "react";
import { blend } from "../lib/blend";
import { parseAppState, serializeAppState, type AppState, type View } from "./appState";

const CHANGE_EVENT = "appstatechange";

export type UpdateApp = (
  changes: Partial<AppState>,
  options?: { readonly addToHistory?: boolean },
) => void;

function subscribe(notify: () => void): () => void {
  window.addEventListener("popstate", notify);
  window.addEventListener(CHANGE_EVENT, notify);
  return () => {
    window.removeEventListener("popstate", notify);
    window.removeEventListener(CHANGE_EVENT, notify);
  };
}

const getSearch = () => window.location.search;

/**
 * What stands after # in a shared address stays there. An anchor on this page is something else: the
 * skip link leaves one behind, and it would soon point to a view that is no longer open.
 */
function getFragment(): string {
  const { hash } = window.location;
  return document.getElementById(hash.slice(1)) ? "" : hash;
}

/**
 * The URL is the only place where the selection and the current view are stored. `prepareView` fetches
 * the code of a view that is about to open.
 */
export function useAppState(
  prepareView: (view: View) => Promise<unknown>,
): readonly [AppState, UpdateApp] {
  const search = useSyncExternalStore(subscribe, getSearch);
  const state = useMemo(() => parseAppState(search), [search]);

  const update = useCallback<UpdateApp>(
    (changes, { addToHistory = false } = {}) => {
      const current = parseAppState(getSearch());
      const next = { ...current, ...changes };
      const search = serializeAppState(next);
      if (search === getSearch()) return;
      const url = `${window.location.pathname}${search}${getFragment()}`;
      if (addToHistory) window.history.pushState(null, "", url);
      else window.history.replaceState(null, "", url);
      const notify = () => {
        window.dispatchEvent(new Event(CHANGE_EVENT));
      };
      if (next.view === current.view) notify();
      else blend(notify, () => prepareView(next.view));
    },
    [prepareView],
  );

  return [state, update];
}
