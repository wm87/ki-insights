import type { AppState } from "./appState";
import type { UpdateApp } from "./useAppState";

/** What every view receives. */
export interface ViewProps {
  readonly state: AppState;
  readonly update: UpdateApp;
}
