import type { Area } from "../../domain/areas";
import type { Model } from "../../domain/models";
import { matchesSearch } from "../../lib/format";

export function filterModels(
  models: readonly Model[],
  area: Area | null,
  query: string,
): readonly Model[] {
  return models.filter(
    ({ areas, name, organization }) =>
      (area === null || areas.includes(area)) &&
      (query.trim() === "" || matchesSearch(`${name} ${organization}`, query)),
  );
}
