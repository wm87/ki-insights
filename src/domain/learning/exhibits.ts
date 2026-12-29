/**
 * The exhibits of the view "learn" in the order of the visit: the Earth from distances, the glass
 * ball and its error. Kept apart from the view, so that reading an address does not need its code.
 */
export const EXHIBITS = ["earth", "net", "error"] as const;
export type ExhibitId = (typeof EXHIBITS)[number];
