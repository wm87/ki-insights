/** Kept apart from the models, so that reading an address does not need the data. */
export const AREAS = [
  "language",
  "vision",
  "audio",
  "games",
  "science",
  "robotics",
  "other",
] as const;
export type Area = (typeof AREAS)[number];

export const AREA_LABELS: Record<Area, string> = {
  language: "Sprache",
  vision: "Bild und Video",
  audio: "Hören und Sprechen",
  games: "Spiele",
  science: "Wissenschaft",
  robotics: "Roboter",
  other: "Weiteres",
};
