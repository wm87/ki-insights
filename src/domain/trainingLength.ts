import { formatDistance, formatLargeNumber } from "../lib/format";
import { getModel } from "./models";
import { toMetres } from "./scale";

/** Two digits, as people say it. More would pretend that anybody has to remember them. */
const round = (value: number) => Number(value.toPrecision(2));

const sayLength = (operations: number) => formatDistance(round(toMetres(operations)));

/** How long a training on the device of the visitor is on the scale of the app. */
export const describeLength = (operations: number): string =>
  `Das Training hatte ${formatLargeNumber(round(operations))} Rechenschritte. Auf unserem Maßstab sind das ${sayLength(operations)}.`;

/** The same training beside the one of GPT-3, on the same scale. */
export function describeComparison(operations: number): string {
  const steps = getModel("GPT-3 175B (davinci)").compute ?? 0;
  const ratio = formatLargeNumber(round(steps / operations));
  return `Das Training von GPT-3 brauchte rund ${formatLargeNumber(round(steps))} Rechenschritte, etwa ${ratio} Mal so viele. Auf unserem Maßstab sind das ${sayLength(steps)}.`;
}
