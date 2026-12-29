import { MapPin, Pause, Play, RotateCcw } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { useMediaQuery } from "../../app/useMediaQuery";
import { DESTINATIONS, getRoundTrip } from "../../domain/network";
import { formatNumber } from "../../lib/format";
import { createRide, type RideFrame, type RidePhase } from "./ride";
import { useRide } from "./useRide";

const PHASE_LABELS: Record<RidePhase, string> = {
  question: "Deine Frage ist unterwegs",
  compute: "Die KI rechnet",
  answer: "Die Antwort kommt zurück",
};
const buildRoute = (destination: (typeof DESTINATIONS)[number]) => ({
  ...destination,
  ride: createRide(destination),
});
const [first, ...others] = DESTINATIONS;
const routes = [buildRoute(first), ...others.map(buildRoute)] as const;
const longest = Math.max(...routes.map(({ ride }) => ride.kilometres));

/** A drive along the data highway: there as a question, back as an answer. */
export function Highway() {
  const prefersStillness = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [isPaused, setIsPaused] = useState(false);
  const [destination, setDestination] = useState<(typeof routes)[number]>(routes[0]);
  const [speed, setSpeed] = useState(1);
  const [stage, setStage] = useState(0);
  const [phase, setPhase] = useState<RidePhase>("question");
  const { ride } = destination;
  const kilometresRef = useRef<HTMLElement>(null);
  const timeRef = useRef<HTMLElement>(null);

  const onFrame = useCallback((frame: RideFrame) => {
    if (kilometresRef.current) {
      kilometresRef.current.textContent = formatNumber(Math.round(frame.kilometres / 10) * 10);
    }
    if (timeRef.current) {
      // One way takes half a round trip.
      timeRef.current.textContent = formatNumber(getRoundTrip(frame.kilometres) / 2);
    }
    setStage(frame.stage);
    setPhase(frame.phase);
  }, []);
  const { canvasRef, seek, steer, letGo } = useRide(
    ride,
    prefersStillness || isPaused,
    onFrame,
    speed,
  );

  return (
    <section aria-label="Fahrt über die Datenautobahn" className="highway">
      <div className="route-planner">
        <h2>
          <MapPin size={19} aria-hidden />
          Von Berlin nach
        </h2>
        <div aria-label="Wohin soll deine Frage?" className="highway-goals" role="group">
          {routes.map((entry) => (
            <button
              type="button"
              key={entry.id}
              aria-pressed={destination === entry}
              onClick={() => {
                setDestination(entry);
                seek(0);
              }}
            >
              <strong>{entry.label}</strong>{" "}
              <span>
                {formatNumber(Math.round(entry.ride.kilometres))} km ·{" "}
                {formatNumber(getRoundTrip(entry.ride.kilometres))} ms
              </span>
              <span className="route-distance" aria-hidden>
                <i style={{ width: `${(entry.ride.kilometres / longest) * 100}%` }} />
              </span>
            </button>
          ))}
        </div>
        <p>
          Die Routen zeigen die einfache Strecke und die Signallaufzeit hin und zurück. Der Zähler
          im Bild summiert die zurückgelegten Kilometer und die geschätzte Laufzeit ohne Rechenzeit.
        </p>
      </div>
      <div
        className="highway-screen"
        data-phase={phase}
        onPointerLeave={letGo}
        onPointerMove={steer}
      >
        <canvas className="highway-canvas" ref={canvasRef}>
          Nächtliche Fahrt über eine mehrspurige Autobahn aus Licht, vorbei an Schildern, Städten,
          durch einen Glastunnel im Meer bis zwischen Servertürme.
        </canvas>
        <p className="highway-phase">
          <strong>{PHASE_LABELS[phase]}</strong>
          <span>{ride.stages[stage]?.label}</span>
        </p>
        <dl className="highway-meter">
          <div>
            <dd ref={kilometresRef} />
            <dt>Kilometer</dt>
          </div>
          <div>
            <dd ref={timeRef} />
            <dt>Millisekunden</dt>
          </div>
        </dl>
        <div className="ride-controls">
          <button
            type="button"
            onClick={() => {
              seek(0);
            }}
            aria-label="Zurück zum Start"
            title="Zurück zum Start"
          >
            <RotateCcw aria-hidden size={17} />
          </button>
          {!prefersStillness && (
            <>
              <div role="group" aria-label="Abspieltempo">
                {[0.5, 1, 2].map((rate) => (
                  <button
                    key={rate}
                    aria-pressed={speed === rate}
                    type="button"
                    onClick={() => {
                      setSpeed(rate);
                    }}
                  >
                    {rate.toLocaleString("de-DE")}×
                  </button>
                ))}
              </div>
              <button
                aria-label={isPaused ? "Fahrt fortsetzen" : "Fahrt anhalten"}
                className="highway-pause"
                onClick={() => {
                  setIsPaused(!isPaused);
                }}
                type="button"
              >
                {isPaused ? <Play aria-hidden size={18} /> : <Pause aria-hidden size={18} />}
              </button>
            </>
          )}
        </div>
        <div
          aria-label="Etappen"
          className="highway-stages"
          role="group"
          data-homeward={phase === "answer" ? "" : undefined}
        >
          {ride.stages.map(({ label }, index) => (
            <button
              aria-current={index === stage ? "step" : undefined}
              data-passed={(phase === "answer" ? index > stage : index < stage) ? "" : undefined}
              key={label}
              onClick={() => {
                // A little into the stage, so that its sign is already in sight.
                seek(ride.getSecondsAtStage(index) + 0.05);
              }}
              type="button"
            >
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>
      <p className="caveat">
        Kurze Lichter sind Texte, mittlere Bilder, lange Filme. Ein Text mit 2.000 ASCII-Zeichen
        belegt in UTF-8 rund 2 Kilobyte. Eine Sekunde HD-Video mit 5 Mbit/s braucht etwa 300-mal so
        viel. Kilometer und Millisekunden sind berechnet, die Fahrt selbst ist ein Bild und läuft
        viel langsamer als in Wirklichkeit.
      </p>
    </section>
  );
}
