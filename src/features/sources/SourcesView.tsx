import { BRAIN_SOURCE } from "../../domain/energy";
import { PERCEPTRON_YEARS } from "../../domain/epochs";
import { ONE_EURO } from "../../domain/landmarks";
import { MILESTONES } from "../../domain/milestones";
import {
  CONFIDENCE_LABELS,
  getModel,
  MODELS,
  MODELS_RETRIEVED,
  type Confidence,
  type Model,
} from "../../domain/models";
import { LATEST_RECORD } from "../../domain/records";
import { LIGHT_YEAR, PERCEPTRON_COMPUTE, toMetres } from "../../domain/scale";
import { CONFIDENCE_SOURCE, getRange } from "../../domain/uncertainty";
import { USAGE, USAGE_SOURCE } from "../../domain/usage";
import { formatDate, formatDistance, formatLargeNumber, formatNumber } from "../../lib/format";
import { PanelHeader } from "../../ui/PanelHeader";

const GUIDE = [
  ["scale", "So rechnen wir"],
  ["certainty", "Wie sicher die Zahlen sind"],
  ["illustration", "Was erfunden ist"],
  ["datasets", "Daten"],
  ["definitions", "Was gemessen wird"],
  ["privacy", "Belege und Datenschutz"],
] as const;

/** The texts below need these ranges. If an update of the data drops one, a test has to notice. */
function measureRange(model: Model) {
  const range = getRange(model);
  if (!range) throw new Error(`${model.name} has no estimate with a known accuracy.`);
  return { factor: range.factor, low: toMetres(range.low), high: toMetres(range.high) };
}

const latest = LATEST_RECORD.model;
const latestLength = toMetres(latest.compute ?? 0);
const latestRange = measureRange(latest);
const perceptron = getModel("Perceptron Mark I");
const perceptronRange = measureRange(perceptron);
const demonstration = MILESTONES.find(({ title }) => title === "Perceptron");

const ESTIMATED = MODELS.filter(({ compute }) => compute !== null);
const WITHOUT_ESTIMATE = MODELS.length - ESTIMATED.length;
const CLASSES: readonly Confidence[] = ["confident", "likely", "speculative"];

const toLightYears = (metres: number) => formatNumber(metres / LIGHT_YEAR);

/** Everything in the pictures that no source backs, in the order in which it appears. */
const INVENTED: readonly (readonly [what: string, text: string])[] = [
  [
    "Milli und der Tisch",
    "Beide sind ausgedacht. Lineal und Ein-Euro-Münze haben ihre wirkliche Größe, das Bild auf der Münze ist vereinfacht.",
  ],
  [
    "Dach, Mensch und Stadt",
    "Diese Stadt gibt es nicht. Häuser, Straßen und der Mensch auf dem Dach sind gezeichnet. Wie weit das Licht in die Stadt hineinreicht, folgt aus den Daten.",
  ],
  [
    "Alle Richtungen im All",
    "Ein Modell hat eine Entfernung, aber keine Richtung. Auch Planeten und Sterne liegen nicht dort, wo sie am Himmel stehen. Wir haben alle Richtungen gewählt.",
  ],
  [
    "Größe der Lichter",
    "Modelle, Planeten, Sterne und die Sonde Voyager 1 sind größer gezeichnet, als sie im Maßstab wären. Sonst wären sie nicht zu sehen.",
  ],
  [
    "Sterne im Hintergrund",
    "Nur die Sterne mit Namen stehen in einem Katalog. Die schwachen Punkte dahinter hat der Zufall gesetzt.",
  ],
  [
    "Lichtfiguren",
    "Ziffer, Schachkönig, Go-Brett und gefaltete Kette sind Illustrationen. Die Kette ist kein echtes Protein, das Brett zeigt keine echte Partie.",
  ],
  [
    "Das Gesicht aus Lichtern",
    `Es steckt nicht in den Daten. Wir haben die Richtungen so gewählt, dass die Lichter von einem einzigen Punkt aus einen Kopf zeigen. Damit alle in ein Bild passen, sind die Abstände dort gestaucht. Die ${formatNumber(WITHOUT_ESTIMATE)} Modelle ohne Schätzung haben keinen Abstand und füllen die Lücken.`,
  ],
  [
    "Sanduhren",
    "Gläser und Körner sind ausgedacht. Die Zeiten von METR beschreiben den Aufwand menschlicher Fachleute für die Aufgaben.",
  ],
  [
    "Die Fahrt im Datennetz",
    "Häuser, Bäume und Schilder sind gezeichnet, und der gezeigte Weg ist nur einer von mehreren möglichen. Kilometer und Reisezeit des Lichts sind berechnet.",
  ],
];

export default function SourcesView() {
  return (
    <div className="reference-layout">
      <aside className="reference-guide">
        <p className="data-label">Inhalt</p>
        {GUIDE.map(([id, label], i) => (
          <a href={"#" + id} key={id}>
            <span>0{i + 1}</span>
            {label}
          </a>
        ))}
      </aside>
      <div className="reference-sections">
        <div className="source-coverage">
          <p className="data-label">Modellsammlung · {formatDate(MODELS_RETRIEVED)}</p>
          <p>
            <strong>{formatNumber(ESTIMATED.length)}</strong> von {formatNumber(MODELS.length)}{" "}
            Modellen mit Angaben zum Rechenaufwand
          </p>
          <div aria-hidden>
            <i style={{ width: String((100 * ESTIMATED.length) / MODELS.length) + "%" }} />
          </div>
          <small>{formatNumber(WITHOUT_ESTIMATE)} ohne Schätzung</small>
        </div>
        <section id="scale" tabIndex={-1} className="panel prose">
          <PanelHeader title="So rechnen wir" />
          <p>
            Beim Training rechnet ein Modell. Diese Rechenschritte lassen sich zählen oder schätzen,
            Fachleute nennen sie FLOP. Für das Perceptron nennt Epoch AI{" "}
            {formatNumber(PERCEPTRON_COMPUTE)}. Diese Menge ist bei uns genau einen Millimeter lang.
            Ein Modell mit doppelt so vielen Schritten ist zwei Millimeter lang, und so weiter bis
            zu {latest.name}: {formatLargeNumber(latest.compute ?? 0)} Schritte,{" "}
            {formatDistance(latestLength)}.
          </p>
          <h3>Was der Maßstab nicht sagt</h3>
          <ul>
            <li>Mehr Rechenaufwand heißt nicht klüger. Er zeigt nur, wie groß das Training war.</li>
            <li>
              Für {formatNumber(WITHOUT_ESTIMATE)} von {formatNumber(MODELS.length)} Modellen gibt
              es keine Schätzung. Bei manchen kann sie noch kommen. Ein größeres Training als das
              von {latest.name} kann es längst geben.
            </li>
            <li>
              Zwischen zwei Rekorden steht die leuchtende Grenze still, während die Kamera
              weiterzieht. Kurz vor dem nächsten Rekord wächst sie auf ihn zu. Das ist ein Übergang
              im Bild, keine Messung.
            </li>
          </ul>
          <h3>Das Perceptron hat zwei Jahreszahlen</h3>
          <p>
            {PERCEPTRON_YEARS}. Die Zeitreise beginnt mit dem Entwurf, weil Epoch AI das Modell so
            datiert. In der Historie steht es im Jahr der Vorführung. Belege:{" "}
            {perceptron.link !== null && (
              <>
                <a href={perceptron.link}>Rosenblatt, Bericht von 1957</a>,{" "}
              </>
            )}
            {demonstration && <a href={demonstration.source.url}>{demonstration.source.label}</a>}
          </p>
        </section>

        <section id="certainty" tabIndex={-1} className="panel prose">
          <PanelHeader title="Wie sicher die Zahlen sind" />
          <p>
            Epoch AI ordnet jede Schätzung einer Klasse zu. Die Klasse sagt, um welchen Faktor der
            Wert zu hoch oder zu niedrig sein kann. Wir übernehmen sie unverändert.
          </p>
          <p>
            Das sind keine festen Grenzen. Gemeint ist ein Bereich, in dem der wahre Wert mit 90
            {"\u00A0"}Prozent Sicherheit liegt. Bewertet wird dabei die unsicherste von drei
            Angaben: Rechenaufwand, Parameter und Datenmenge. Beleg:{" "}
            <a href={CONFIDENCE_SOURCE.url}>{CONFIDENCE_SOURCE.label}</a>
          </p>
          <dl className="facts">
            {CLASSES.map((confidence) => (
              <div key={confidence}>
                <dt>
                  {formatNumber(
                    ESTIMATED.filter((model) => model.confidence === confidence).length,
                  )}{" "}
                  Modelle
                </dt>
                <dd>{CONFIDENCE_LABELS[confidence]}</dd>
              </div>
            ))}
            <div>
              <dt>{formatNumber(WITHOUT_ESTIMATE)} Modelle</dt>
              <dd>ohne Schätzung</dd>
            </div>
          </dl>
          <h3>Das größte Training</h3>
          <p>
            {latest.name} kann nach Angaben von Epoch AI um den Faktor {latestRange.factor}{" "}
            danebenliegen, nach oben wie nach unten. Statt {toLightYears(latestLength)}
            {"\u00A0"}Lichtjahren wären es dann {toLightYears(latestRange.low)} oder{" "}
            {toLightYears(latestRange.high)}.
          </p>
          <h3>Der erste Millimeter</h3>
          <p>
            Auch der Millimeter selbst ist eine Schätzung. Für das Perceptron gilt der Faktor{" "}
            {perceptronRange.factor}, sein Training könnte also auch{" "}
            {formatDistance(perceptronRange.low)} oder {formatDistance(perceptronRange.high)} lang
            sein. Fest ist nur der Maßstab: Ein Millimeter sind immer{" "}
            {formatNumber(PERCEPTRON_COMPUTE)} Rechenschritte.
          </p>
          <p>Wer zwei Modelle vergleicht, muss mit der Unsicherheit beider rechnen.</p>
        </section>

        <section id="illustration" tabIndex={-1} className="panel prose">
          <PanelHeader title="Was erfunden ist" />
          <p>
            Die Bilder sollen Entfernungen begreifbar machen. Dafür haben wir eine Kulisse gebaut.
            Für diese Teile gibt es keine Quelle:
          </p>
          <dl className="facts">
            {INVENTED.map(([what, text]) => (
              <div key={what}>
                <dt>{what}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section id="datasets" tabIndex={-1} className="panel prose">
          <PanelHeader title="Daten" />
          <dl className="facts">
            <div>
              <dt>{formatNumber(MODELS.length)} KI-Modelle</dt>
              <dd>
                <a href="https://epoch.ai/data/ai-models">Epoch AI, Data on AI Models</a>, CC BY,
                abgerufen am {formatDate(MODELS_RETRIEVED)}. Gekürzt auf die Spalten, die wir
                zeigen.
              </dd>
            </div>
            <div>
              <dt>Nutzung generativer KI in {USAGE.length} Ländern</dt>
              <dd>
                <a href={USAGE_SOURCE}>Microsoft, Global AI Diffusion Q2 2026</a>, Tabellen auf den
                Seiten 13 bis 16. Alle 147 Länderwerte wurden am 28. Dezember 2026 mit dem Bericht
                abgeglichen. Die{" "}
                <a href="https://github.com/microsoft/ai-diffusion-report/blob/main/data/AI_Diffusion_Q22026_Update.csv">
                  Begleitdaten
                </a>{" "}
                weichen bei vier Vorquartalswerten um je 0,1 Prozentpunkte ab. Hier gelten die Werte
                im Bericht.
              </dd>
            </div>
            <div>
              <dt>Länge der Aufgaben</dt>
              <dd>
                <a href="https://metr.org/time-horizons/">METR, Time Horizons 1.1</a>, CC BY 4.0,
                Stand 8. September 2026. Die 18 Messpunkte wurden am 28. Dezember 2026 mit den{" "}
                <a href="https://metr.org/assets/benchmark_results_1_1.yaml">Originaldaten</a>{" "}
                abgeglichen.
              </dd>
            </div>
            <div>
              <dt>Leistung des Gehirns</dt>
              <dd>
                <a href={BRAIN_SOURCE.url}>{BRAIN_SOURCE.label}</a>: 17 bis 20 Watt
              </dd>
            </div>
            <div>
              <dt>Entfernungen im All</dt>
              <dd>
                <a href="https://nssdc.gsfc.nasa.gov/planetary/factsheet/">NASA, Planeten</a>,{" "}
                <a href="https://science.nasa.gov/mission/voyager/voyager-1/voyager-1-what-is-a-light-day/">
                  NASA, Voyager 1
                </a>
                , <a href="https://www.cosmos.esa.int/web/hipparcos/catalogues">ESA, Hipparcos</a>,{" "}
                <a href="https://www.cosmos.esa.int/web/gaia">ESA, Gaia</a>
              </dd>
            </div>
            <div>
              <dt>Maße der Ein-Euro-Münze</dt>
              <dd>
                <a href={ONE_EURO.source.url}>{ONE_EURO.source.label}</a>
              </dd>
            </div>
            <div>
              <dt>Karte</dt>
              <dd>
                <a href="https://www.naturalearthdata.com/">Natural Earth</a>, gemeinfrei. Singapur
                und Hongkong sind darauf zu klein für eine Fläche und stehen als Punkt.
              </dd>
            </div>
          </dl>
          <h3>Ereignisse in Zeitreise und Können</h3>
          <ul>
            {MILESTONES.map(({ date, title, source }) => (
              <li key={date}>
                {title}, {formatDate(date)}: <a href={source.url}>{source.label}</a>
              </li>
            ))}
          </ul>
        </section>

        <section id="definitions" tabIndex={-1} className="panel prose">
          <PanelHeader title="Was gemessen wird" />
          <p>
            In „Neuronale Netze“ trainiert dein Gerät kleine Modelle mit Entfernungen zwischen Orten
            und mit künstlich erzeugten Ziffern. Die App erfasst dabei keine Handschrift.
          </p>
          <dl className="facts">
            <div>
              <dt>Dein Training</dt>
              <dd>
                Die App berechnet den Trainingsaufwand aus den Rechenschritten der Lernverfahren.
                Beim Erdmodell zählen etwa Addition, Subtraktion, Multiplikation, Division und
                Quadratwurzel je als ein Schritt. Die Darstellung auf dem Bildschirm zählt nicht
                mit.
              </dd>
            </div>
            <div>
              <dt>Dein Tempo</dt>
              <dd>
                Die angezeigte Rechenzeit gilt für das jeweilige Experiment auf deinem Gerät. Der
                Film kann länger dauern, damit du die Zwischenschritte erkennst. Aus der Rechenzeit
                lässt sich die Trainingsdauer eines großen Sprachmodells nicht ablesen.
              </dd>
            </div>
            <div>
              <dt>Der Vergleich mit Sprachmodellen</dt>
              <dd>
                Das Ziffernnetz wird auch mit neuen, vom selben Programm gezeichneten Ziffern
                geprüft. Die Trefferquote beschreibt diesen Test. Wie gut das Netz menschliche
                Handschrift liest oder ein Sprachmodell auf neue Fragen antwortet, bleibt offen.
              </dd>
            </div>
          </dl>
        </section>

        <section id="privacy" tabIndex={-1} className="panel prose">
          <PanelHeader title="Belege und Datenschutz" />
          <h3>Konzerne, Historie und Datennetz</h3>
          <p>
            Die Quellen stehen bei den jeweiligen Beispielen. In „Konzerne“ kennzeichnet ein Hinweis
            unter anderem Studien, Firmenangaben und Gerichtsverfahren. Stand ist Dezember 2026,
            laufende Verfahren können sich ändern.
          </p>
          <h3>Datenschutz</h3>
          <p>
            Kein Konto, keine Cookies, kein Tracking. Alle Daten sind Teil der Seite, sie lädt beim
            normalen Betrieb keine externen Inhalte nach. Wenn du einem Quellenlink folgst, ruft
            dein Browser die verlinkte Website auf. Dein Browser merkt sich das Farbschema und die
            Breite der Navigation.
          </p>
        </section>
      </div>
    </div>
  );
}
