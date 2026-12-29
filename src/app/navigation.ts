import {
  BrainCircuit,
  ChartScatter,
  Earth,
  Building2,
  FileText,
  Landmark,
  MessageSquareText,
  Orbit,
  Bot,
  Route,
  Waypoints,
  type LucideIcon,
} from "lucide-react";
import type { View } from "./appState";

interface NavigationItem {
  readonly view: View;
  /** Shared visible and accessible name, also used in search. */
  readonly label: string;
  readonly title: string;
  readonly icon: LucideIcon;
  /** Has a place of its own in the bottom bar of a phone. All others are behind "Mehr". */
  readonly isMain?: boolean;
  /** Gets half a row behind "Mehr", because its label is long. */
  readonly isWide?: boolean;
}

export const NAVIGATION: readonly NavigationItem[] = [
  {
    view: "story",
    label: "Start",
    title: "Vom Millimeter zu den Sternen",
    icon: Orbit,
    isMain: true,
  },
  {
    view: "learn",
    label: "Neuronale Netze",
    title: "Maschinelles Lernen und neuronale Netze",
    icon: Waypoints,
    isWide: true,
  },
  {
    view: "language",
    label: "Sprachmodelle",
    title: "Sprachmodelle: gestern, heute, morgen",
    icon: MessageSquareText,
    isWide: true,
  },
  {
    view: "history",
    label: "Historie",
    title: "Historie der künstlichen Intelligenz",
    icon: Landmark,
    isMain: true,
  },
  { view: "robot", label: "Roboter", title: "Triff Milli, den Roboter", icon: Bot, isMain: true },
  {
    view: "companies",
    label: "Konzerne",
    title: "Die Konzerne und ihre Folgen",
    icon: Building2,
    isMain: true,
  },
  { view: "network", label: "Datennetz", title: "Datenautobahnen der KI", icon: Route },
  { view: "skills", label: "Können", title: "Was KI kann und was nicht", icon: BrainCircuit },
  { view: "models", label: "Modelle", title: "KI-Modelle seit 1950", icon: ChartScatter },
  { view: "world", label: "Welt", title: "Wer KI nutzt, wer sie baut", icon: Earth },
  { view: "sources", label: "Quellen", title: "Daten und Quellen", icon: FileText },
];

/** Views whose picture fills the window. The navigation lies above it as a slim rail. */
export const IMMERSIVE_VIEWS = ["story", "learn", "language"] as const satisfies readonly View[];
export type ImmersiveView = (typeof IMMERSIVE_VIEWS)[number];

export const isImmersive = (view: View): view is ImmersiveView =>
  IMMERSIVE_VIEWS.some((immersive) => immersive === view);

export function getViewTitle(view: View): string {
  return NAVIGATION.find((item) => item.view === view)?.title ?? "";
}
