import { Globe, Minus, Pause, Play, Plus } from "lucide-react";
import { useRef, useState } from "react";
import { useMediaQuery } from "../../app/useMediaQuery";
import { getCompany } from "../../domain/companies";
import { HUBS } from "../../domain/hubs";
import { CABLE_OWNERS, CABLES, type CableOwner } from "../../domain/network";
import { PointerTooltip } from "../../ui/PointerTooltip";
import { GlobeCard } from "./GlobeCard";
import type { Choice } from "./globeLabels";
import { useCableGlobe } from "./useCableGlobe";

const ZOOM_STEP = 1.8;

/** Where the networks meet and who owns the cables, on a globe to turn, push and look at closely. */
export function CableGlobe() {
  const prefersStillness = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [isPaused, setIsPaused] = useState(false);
  const [topic, setTopic] = useState<Choice["kind"]>("hub");
  const [owner, setOwner] = useState<CableOwner | null>(null);
  const [chosen, setChosen] = useState<Choice | null>(null);
  const globeRef = useRef<HTMLDivElement>(null);
  const { canvasRef, labelsRef, hovered, isZoomed, isTouched, zoomBy, reset } = useCableGlobe(
    { owner, chosen, isStill: prefersStillness || isPaused, prefersStillness },
    (choice) => {
      setTopic(choice.kind);
      if (choice.kind === "hub") setOwner(null);
      setChosen(choice);
    },
  );

  const chooseTopic = (next: Choice["kind"]) => {
    if (next === topic) return;
    setTopic(next);
    setOwner(null);
    setChosen(null);
  };
  const chooseOwner = (next: CableOwner | null) => {
    setOwner(next);
    setChosen(null);
  };
  const isChosen = (index: number) => chosen?.kind === topic && chosen.index === index;
  /** A second click on the same name takes the choice back. */
  const chooseFromList = (index: number) => {
    if (isChosen(index)) {
      setChosen(null);
      return;
    }
    setChosen({ kind: topic, index });
    // On phones the globe may be out of sight, far above the list.
    globeRef.current?.scrollIntoView({
      block: "nearest",
      behavior: prefersStillness ? "instant" : "smooth",
    });
  };

  return (
    <section aria-labelledby="cables-title" className="cables">
      <div className="cables-globe" data-zoomed={isZoomed || undefined} ref={globeRef}>
        <canvas
          aria-label="Drehbarer Globus mit Internetknoten und Seekabeln. Pfeiltasten drehen ihn, Plus und Minus zoomen."
          className="cables-canvas"
          data-pointing={hovered !== null || undefined}
          ref={canvasRef}
          // The arrow keys turn the globe instead of moving a screen reader.
          // eslint-disable-next-line jsx-a11y-x/no-interactive-element-to-noninteractive-role
          role="application"
          tabIndex={0}
        />
        <canvas aria-hidden className="cables-labels" ref={labelsRef} />
        {hovered && <PointerTooltip {...hovered} />}
        <div className="cables-controls">
          {!prefersStillness && (
            <button
              aria-label={isPaused ? "Globus weiterdrehen" : "Globus anhalten"}
              onClick={() => {
                setIsPaused(!isPaused);
              }}
              type="button"
            >
              {isPaused ? <Play aria-hidden size={18} /> : <Pause aria-hidden size={18} />}
            </button>
          )}
          <button
            aria-label="Näher heran"
            onClick={() => {
              zoomBy(ZOOM_STEP);
            }}
            type="button"
          >
            <Plus aria-hidden size={18} />
          </button>
          <button
            aria-label="Weiter weg"
            onClick={() => {
              zoomBy(1 / ZOOM_STEP);
            }}
            type="button"
          >
            <Minus aria-hidden size={18} />
          </button>
          {isZoomed && (
            <button aria-label="Ganze Erde zeigen" onClick={reset} type="button">
              <Globe aria-hidden size={18} />
            </button>
          )}
        </div>
        <p
          aria-hidden
          className="cables-hint"
          data-done={isTouched || chosen !== null || undefined}
        >
          <span data-for="mouse">Ziehen dreht, Mausrad zoomt</span>
          <span data-for="touch">Wischen dreht, zwei Finger zoomen</span>
        </p>
      </div>

      <div className="cables-text">
        <div aria-label="Was der Globus erklärt" className="cables-topics" role="group">
          <button
            aria-pressed={topic === "hub"}
            onClick={() => {
              chooseTopic("hub");
            }}
            type="button"
          >
            Knotenpunkte
          </button>
          <button
            aria-pressed={topic === "cable"}
            onClick={() => {
              chooseTopic("cable");
            }}
            type="button"
          >
            Seekabel
          </button>
        </div>
        <h2 id="cables-title">
          {topic === "hub" ? "Wo läuft das Internet zusammen?" : "Wem gehören die Datenautobahnen?"}
        </h2>
        <p>
          {topic === "hub"
            ? "An Knoten wie Frankfurt am Main tauschen die Netze ihre Daten aus. Dorthin führen die Leitungen von den Küsten, an denen die Seekabel ankommen."
            : "Google, Meta, Microsoft und Amazon bauen nicht nur KI. Ihnen gehören auch Kabel, durch die sie zu uns kommt."}
        </p>
        {topic === "cable" && (
          <div aria-label="Kabel nach Eigentümer" className="cables-owners" role="group">
            {[null, ...CABLE_OWNERS].map((id) => (
              <button
                aria-pressed={owner === id}
                key={id}
                onClick={() => {
                  chooseOwner(id);
                }}
                type="button"
              >
                {id === null ? "Alle" : getCompany(id).name}
              </button>
            ))}
          </div>
        )}
        <ul
          aria-label={topic === "hub" ? "Knotenpunkte" : "Kabel"}
          className="cables-list"
          data-topic={topic}
        >
          {(topic === "hub" ? HUBS : CABLES).map((entry, index) =>
            owner === null || ("owners" in entry && entry.owners.includes(owner)) ? (
              <li key={entry.name}>
                <button
                  aria-pressed={isChosen(index)}
                  onClick={() => {
                    chooseFromList(index);
                  }}
                  type="button"
                >
                  {("short" in entry && entry.short) || entry.name}
                </button>
              </li>
            ) : null,
          )}
        </ul>
        <p className="cables-key">
          <span data-mark="hub">Internetknoten</span>
          <span data-mark="landing">Seekabel kommt an Land</span>
        </p>
      </div>

      <GlobeCard
        cable={chosen?.kind === "cable" ? CABLES[chosen.index] : undefined}
        hub={chosen?.kind === "hub" ? HUBS[chosen.index] : undefined}
        invitation={
          topic === "hub"
            ? "Wähle einen Knoten auf dem Globus oder in der Liste. Dann fliegst du hin."
            : "Wähle ein Kabel auf dem Globus oder in der Liste. Dann fliegst du hin."
        }
        onClose={() => {
          setChosen(null);
        }}
      />
    </section>
  );
}
