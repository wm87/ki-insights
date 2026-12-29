import { useEffect, useState } from "react";
import type { Part } from "./lessons";
import { FACE_PIXELS } from "./screen";

interface DemoProps {
  readonly part: Part;
  readonly isStill: boolean;
}

/** A small show for each part of the robot. */
export function Demo({ part, isStill }: DemoProps) {
  switch (part) {
    case "think":
      return <NextWord isStill={isStill} />;
    case "see":
      return <Pixels />;
    case "hear":
      return <Wave />;
    case "speak":
      return <Fluent />;
    case "feel":
      return <Hearts />;
    case "compute":
      return <Arithmetic />;
    case "act":
      return <Steps isStill={isStill} />;
  }
}

/** Counts up to `last`, one step at a time. Without motion the end is there at once. */
function useSteps(last: number, delay: number, isStill: boolean): number {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (isStill || step >= last) return undefined;
    const timer = setTimeout(() => {
      setStep(step + 1);
    }, delay);
    return () => {
      clearTimeout(timer);
    };
  }, [step, last, delay, isStill]);
  return isStill ? last : step;
}

const SENTENCE = ["Der", "Himmel", "ist", "heute"] as const;
const CHOICES = [
  { word: "blau", share: 61 },
  { word: "grau", share: 27 },
  { word: "aus Käse", share: 1 },
] as const;

function NextWord({ isStill }: { readonly isStill: boolean }) {
  const step = useSteps(SENTENCE.length + 2, 420, isStill);
  const isDecided = step > SENTENCE.length + 1;
  return (
    <figure className="demo">
      <p className="demo-sentence">
        {SENTENCE.slice(0, step).join(" ")} {isDecided ? <strong>blau</strong> : <span>…</span>}
      </p>
      <ul className="demo-bars" data-shown={step > SENTENCE.length - 1 ? "" : undefined}>
        {CHOICES.map(({ word, share }) => (
          <li key={word}>
            <span>{word}</span>
            <span className="demo-bar">
              <span style={{ inlineSize: `${share}%` }} />
            </span>
            <span>{share} %</span>
          </li>
        ))}
      </ul>
      <figcaption>Beispielwerte zur Veranschaulichung</figcaption>
    </figure>
  );
}

function Pixels() {
  return (
    <figure className="demo">
      <div aria-hidden className="demo-pixels">
        {FACE_PIXELS.flatMap((row, rowIndex) =>
          row.map((value, column) => (
            <span
              data-dark={value < 50 ? "" : undefined}
              key={`${rowIndex}-${column}`}
              style={{ backgroundColor: `hsl(200 45% ${value * 0.9}%)` }}
            >
              {value}
            </span>
          )),
        )}
      </div>
      <figcaption>Von Weitem ein Gesicht, für mich 64 Zahlen</figcaption>
    </figure>
  );
}

function Wave() {
  return (
    <figure className="demo">
      <div aria-hidden className="demo-wave">
        {Array.from({ length: 28 }, (_, index) => (
          <span
            key={index}
            style={{
              animationDelay: `${index * 60}ms`,
              blockSize: `${22 + Math.abs(Math.sin(index * 0.9) * Math.cos(index * 0.31)) * 78}%`,
            }}
          />
        ))}
      </div>
      <figcaption>„Hallo Milli“ als Schallwelle, schematisch</figcaption>
    </figure>
  );
}

function Fluent() {
  return (
    <figure className="demo">
      <ul className="demo-claims">
        <li data-true>
          „Berlin ist die Hauptstadt von Deutschland.“ <strong>stimmt</strong>
        </li>
        <li>
          „Goethe erfand 1801 das Fahrrad.“ <strong>erfunden</strong>
        </li>
      </ul>
      <figcaption>Beides klingt gleich sicher</figcaption>
    </figure>
  );
}

function Hearts() {
  return (
    <figure className="demo">
      <ul className="demo-claims">
        <li data-true>
          Mensch: <strong>erlebt</strong> Freude, Angst, Liebe
        </li>
        <li>
          KI: <strong>beschreibt</strong> Freude, Angst, Liebe
        </li>
      </ul>
      <figcaption>
        Ob Maschinen je etwas erleben können, ist in der Philosophie umstritten
      </figcaption>
    </figure>
  );
}

function Arithmetic() {
  return (
    <figure className="demo">
      <p aria-hidden className="demo-formula">
        0,8 × <b>3</b> + 0,1 × <b>7</b> − 0,5 × <b>2</b> = <strong>2,1</strong>
      </p>
      <figcaption>
        Ein künstliches Neuron: Eingaben mal Gewichte. Beim Lernen ändern sich die Gewichte.
      </figcaption>
    </figure>
  );
}

const TASKS = ["Kalender lesen", "Freien Termin finden", "Dich um Erlaubnis fragen", "Eintragen"];

function Steps({ isStill }: { readonly isStill: boolean }) {
  const done = useSteps(TASKS.length, 650, isStill);
  return (
    <figure className="demo">
      <ol className="demo-steps">
        {TASKS.map((task, index) => (
          <li data-done={index < done ? "" : undefined} key={task}>
            {task}
          </li>
        ))}
      </ol>
      <figcaption>So arbeitet ein Agent einen Auftrag ab</figcaption>
    </figure>
  );
}
