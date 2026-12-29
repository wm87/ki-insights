import { useState, type PointerEvent } from "react";
import { getTooltipPosition } from "../../lib/tooltipPosition";
import { PointerTooltip, type PointerTooltipProps } from "../../ui/PointerTooltip";
import { GRATICULE_PATH, MAP_HEIGHT, MAP_SHAPES, MAP_WIDTH, SPHERE_PATH } from "./mapShapes";

interface WorldMapProps {
  readonly description: string;
  readonly selectedCode: string;
  readonly getFill: (code: string) => string | null;
  readonly getText: (code: string) => string | null;
  readonly onSelect: (code: string) => void;
}

/**
 * An image with a text description. Clicking is a shortcut for the country field above, which
 * keyboard and screen reader users can use instead of 177 tab stops.
 */
export function WorldMap({ description, selectedCode, getFill, getText, onSelect }: WorldMapProps) {
  const [hovered, setHovered] = useState<PointerTooltipProps | null>(null);

  const findShape = (target: EventTarget) => {
    const key = (target as Element).closest<SVGElement>("[data-shape]")?.dataset["shape"];
    return MAP_SHAPES.find((shape) => shape.key === key);
  };
  const showShape = (event: PointerEvent<SVGSVGElement>) => {
    const shape = findShape(event.target);
    setHovered(
      shape
        ? {
            title: shape.name,
            detail: (shape.country && getText(shape.country.code)) ?? "keine Daten",
            position: getTooltipPosition(event.currentTarget, event),
          }
        : null,
    );
  };

  return (
    <div className="tooltip-anchor world-map">
      <svg
        aria-label={description}
        onClick={({ target }) => {
          const code = findShape(target)?.country?.code;
          if (code && getText(code) !== null) onSelect(code);
        }}
        onPointerLeave={() => {
          setHovered(null);
        }}
        onPointerMove={showShape}
        role="img"
        viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
      >
        <path className="map-sphere" d={SPHERE_PATH} />
        <path className="map-graticule" d={GRATICULE_PATH} />
        {MAP_SHAPES.map(({ key, path, country }) => (
          <path
            className="map-country"
            d={path}
            data-selectable={country && getText(country.code) !== null ? "" : undefined}
            data-selected={country?.code === selectedCode ? "" : undefined}
            data-shape={key}
            key={key}
            style={{ fill: (country && getFill(country.code)) ?? undefined }}
          />
        ))}
      </svg>
      {hovered && <PointerTooltip {...hovered} />}
    </div>
  );
}
