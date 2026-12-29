# Architektur

## Schichten

Abhängigkeiten zeigen nur nach unten.

```mermaid
flowchart TD
  app["app: Zustand, Navigation"] --> features["features: Zeitreise und Ansichten"]
  features --> ui["ui: Bausteine und Diagramme"]
  features --> stage["stage: gemeinsame 3D-Bühne"]
  stage --> universe["universe: Kamera und Ebenen"]
  features --> domain["domain: Maßstab, Modelle, Länder, lernende Netze"]
  domain --> data["data: geprüfte JSON-Dateien"]
  universe --> domain
  universe --> lib
  features --> lib["lib: Formate, Farben, WebGL, Worker"]
```

Ausnahme: Die Ansichten verwenden aus `app` die Typen des Zustands und den Link zwischen Ansichten.

## Entscheidungen

### Ein Maßstab für alles

`scale.ts` legt fest, dass der Rechenaufwand des Perceptrons ein Millimeter ist. Alle Entfernungen in
Texten, Diagrammen und der Zeitreise laufen durch dieses Modul. Gerechnet wird in Zehnerpotenzen über
einem Millimeter (`decades`), weil 21 davon zwischen dem ersten und dem größten Modell liegen.

### Texte rechnen, statt zu behaupten

Entfernungen in `chapters.ts` kommen aus den Daten. Fehlt ein Modell nach einer Aktualisierung, bricht
der Test ab. Jedes Ereignis nennt eine Quelle.

### Kamera und Kreis sind zweierlei

Die Kamera fährt gleichmäßig von Rekord zu Rekord (`getPathAt`). Der leuchtende Kreis zeigt nur, was
wirklich erreicht war (`getReachAt`). In den langen Jahren ohne Fortschritt schrumpft er deshalb im Bild
und springt beim nächsten Rekord wieder auf. Zwei Rekorde am selben Tag zählen als einer, sonst würde
die Kamera springen.

### Das Bild besteht aus Stempeln

Lichtpunkte sind einmal gemalte Bilder, die nur noch kopiert werden. Die Erde dreht sich nicht unter der
Kamera, ihre Umrisse werden deshalb einmal berechnet und dann skaliert. Gesicht, Körper und Erde
entstehen erst nach dem ersten Bild. Ohne Canvas bleibt die Zeitreise als Text mit Zahlen vollständig.
Bei reduzierter Bewegung startet sie nicht von selbst.

### Warm ist der Mensch, kühl die Maschine

Die zwei Farben haben überall dieselbe Bedeutung. Beide sind für hell und dunkel getrennt gewählt und
auf Farbfehlsichtigkeit geprüft. Farbe ist nie der einzige Hinweis: Jedes Diagramm hat eine Tabelle
oder eine Liste.

### Jede Aussage über eine Firma trägt ein Etikett

`impacts.ts` verlangt zu jedem Beispiel eine Quelle und einen Status. Eine Klage ist kein Urteil, die
Angabe einer Firma keine Studie. Ein Test verlangt für jeden Bereich Nutzen und Schaden. Zahlen zu Modellen
und Offenheit rechnet `companies.ts` aus den Daten. Weil die App mit Hilfe von Claude entstand, steht das
in der Ansicht, und Anthropic wird nach denselben Regeln behandelt.

### Die neuronalen Netze lernen wirklich

In „Neuronale Netze“ ist nichts vorgespielt. Die Netze stehen in `domain/learning` und lernen nach
jedem Laden der Seite neu, in einem Worker, damit alles bedienbar bleibt. Der erste Durchlauf hat einen
festen Startwert, „Noch einmal“ bei der Erde beginnt zufällig.

- `earthNet.ts` ordnet Orte so an, dass ihre Entfernungen stimmen. Eine Karte bekommt es nie.
- `windowNet.ts` lernt Ziffern, die `digits.ts` zeichnet. Jedes Fenster der Glaskugel zeigt die Zahlen
  eines Neurons. Die Zwischenstände bleiben erhalten und liegen beim Aufschneiden übereinander.
- `oneStep.ts` rechnet einen einzelnen Lernschritt zurück und zeigt, was er an anderen Ziffern ändert.

### Die Sprachmodelle sind klein, aber echt

In `domain/language` steht eine kleine erfundene Welt, in der Personen Dinge in farbige Behälter legen.
Die Maschine von 1948 zählt Wortfolgen direkt im Browser. Alle anderen Netze trainiert
`scripts/train-language.ts` vorher. Ausgeliefert werden nur ihre Gewichte, gerechnet wird in reinem
TypeScript in einem Worker, weil die Content-Security-Policy kein WebAssembly erlaubt.

Jede Zahl, die ein Text über diese Netze nennt, steht in `report.json` und wurde mit den ausgelieferten
Gewichten gemessen. `claims.test.ts` prüft die Sätze dazu. Ein neues Training kann deshalb keine alte
Zahl stehen lassen.

### Eine Bühne für viele Szenen

Neuronale Netze und Sprachmodelle teilen sich eine Zeichenfläche und eine Kamera, siehe `stage/scene.ts`.
Eine Szene liefert nur Licht. Belichtung, Schimmer und Übergänge macht die Bühne. Wo sich nichts bewegt,
zeichnet sie nichts. Ohne WebGL 2 zeigen die Ansichten flache Bilder derselben Rechnung.

### Der Roboter ist ein Bild mit Stimmungen

`Robot.tsx` zeichnet nur. Was Milli tut, steht als `data-mood` am Bild, und das Stylesheet bewegt die
Teile. Jede Stimmung ist auch ohne Bewegung erkennbar. Über dem Bild liegen echte Schaltflächen, damit
Tastatur und Screenreader dieselben Stellen erreichen. Die Augen folgen dem Zeiger an React vorbei.

### Der Roboter ist eine Figur, keine Zeichnung

Milli steht als 3D-Figur in einem Studio, gezeichnet mit WebGL 2 und ohne 3D-Bibliothek.

- `robotGeometry.ts` formt die Körper aus wenigen Regeln, ohne Modelldateien.
- `robotPoses.ts` sagt, wo Kopf, Arme und Lichter bei jeder Stimmung sind. Eine Stimmung fließt in die
  nächste, weil jeder Wert nur ein Stück des Weges geht.
- `robotFace.ts` malt Gesicht und Bauchbildschirm, `robotShaders.ts` Lack, Glas, Metall, Schatten und
  die Spiegelung im Boden. Bei Tag und bei Nacht ist das Studio verschieden beleuchtet.
- `robotStage.ts` lässt die Zeit laufen. Kopf und Augen folgen dem Zeiger, und wer zieht, dreht die Figur.

`RobotDrawing.tsx` ist dieselbe Figur als SVG für Browser ohne WebGL.

### Die Datenautobahn ist eine Fahrt, die rechnet

`ride.ts` macht aus den Etappen eines Ziels eine Zeitachse: hin als Frage, rechnen, zurück als Antwort.
Kilometer kommen aus den Koordinaten, Millisekunden aus der Geschwindigkeit von Licht in Glasfaser. Die
Fahrt selbst ist ein Bild und nicht maßstäblich, das steht auch in der Ansicht.

`highwayRenderer.ts` zeichnet perspektivisch auf Canvas, ohne 3D-Bibliothek. Häuser, Bäume, Tunnelringe
und Schilder haben feste Plätze an der Straße. Welche Landschaft an einem Platz steht, folgt aus der
Etappe. Dadurch taucht die nächste Umgebung von selbst am Horizont auf, und jedes Bild hängt nur von Ort
und Zeit ab. Alles ist anhaltbar, und bei reduzierter Bewegung steht das Bild.

### Der Globus läuft auf der Grafikkarte

Er zeigt, wo die Netze zusammenlaufen und wem die Kabel gehören. Das sind zwei verschiedene Arten von
Orten: In `hubs.ts` stehen die Internetknoten wie Frankfurt am Main, in `network.ts` die Stellen, an
denen Seekabel an Land kommen. Leitungen über Land verbinden beides. Sie sind schematisch, also wer mit
wem verbunden ist und nicht, wo die Glasfaser liegt.

Knoten, Spitzenwerte, Endpunkte und Eigentümer sind belegt, der Verlauf auf See ist vereinfacht.
`cables.test.ts` prüft, dass kein Seekabel über Land führt, `hubs.test.ts`, dass jeder Knoten in seinem
Land liegt und von jeder Küste Europas ein Weg nach Frankfurt führt. Geplante Kabel fehlen.

- `globeMotion.ts` ist das Verhalten in der Hand: Der gegriffene Ort bleibt unter dem Finger, ein
  Schubs lässt die Kugel ausschwingen, und beim Zoomen bleibt der Ort unter dem Zeiger stehen. Die
  Datei kennt weder Bildschirm noch Uhr und ist deshalb vollständig prüfbar.
- `globeShaders.ts` und `globeRenderer.ts` zeichnen mit WebGL 2, ohne 3D-Bibliothek. Jedes Licht gehört
  zu einem Abschnitt der Strecke, und die Abschnitte wandern. Darum gleitet es und springt nicht. Beim
  Heranzoomen wachsen neue Punkte zwischen den alten, und feinere Küsten werden erst dann geladen.
- `fineWorld.ts` lädt die Detailkarte für den Globus und die Erde in der Zeitreise einmal pro
  Seitenaufruf. Beim Produktionsbuild komprimiert Vite die Originaldaten aus `countries-50m.json`
  verlustfrei mit gzip. Der Browser entpackt die Binärdatei mit `DecompressionStream`. Wenn das
  Laden oder Entpacken scheitert, bleibt die grobe Karte verfügbar. Beim nächsten Aufruf kann
  die App es erneut versuchen.
- `globeLabels.ts` schreibt Orte und Länder auf eine zweite Ebene, soweit Platz ist.
- `globeStage.ts` verbindet beides mit Maus, Fingern, Rad und Tasten. Das Mausrad zoomt nur, wenn die
  Bewegung auf der Kugel beginnt. Wer die Seite scrollt, bleibt nicht an ihr hängen.

Ist ein Gerät zu langsam, sinkt zuerst die Auflösung. Ohne WebGL bleiben Liste, Steckbrief und Tabelle.

### Hell und dunkel wie in COVID Insights

Beide Apps teilen sich Grautöne, Schatten und den Schalter in der Kopfzeile. Verschieden sind nur die
Akzent- und Datenfarben. Ohne Wahl entscheidet das Gerät. Eine Wahl steht im Speicher des Browsers unter
`insights-color-scheme` und gilt auf demselben Host für beide Apps. Außer ihr wird nur die Breite der
Navigation gespeichert. `public/color-scheme.js` setzt sie vor dem ersten Bild, damit nichts aufblitzt. Die
Geschichte spielt immer bei Nacht.

Dunkle Karten auf heller Seite setzen `color-scheme: dark` und bekommen ihre Farben über `light-dark()`.
Der Build darf diese Funktion nicht für ältere Browser umschreiben, sonst gelten dort die hellen Farben.
Darum steht `cssTarget` in `vite.config.ts`.

### Die URL ist der Zustand

Ansicht und Auswahl stehen nur in der Adresse. Teilen, Neuladen und die Zurück-Taste funktionieren
dadurch ohne weiteren Code. Unbekannte Werte fallen auf den Standard zurück.

### Daten liegen im Projekt

Die Modelldaten erzeugt `scripts/build-data.ts` aus der CSV-Datei von Epoch AI. Die Prüfsumme der
Quelldatei steht in `models.json`. Die Länderwerte stammen aus einer PDF-Tabelle. Beim Übertragen wurde
für alle 147 Zeilen geprüft, dass die Veränderung zum Vorquartal stimmt. Fünf Werte,
die der Bericht oder eine andere Quelle auch im Text nennt, prüft ein Test.

### Alte Seiten erneuern sich selbst

Eine Veröffentlichung ersetzt alle Dateien. Verlangt eine noch offene Seite danach einen Baustein, den
es nicht mehr gibt, lädt `reloadIfOutdated.ts` sie neu, aber nur wenn wirklich eine neuere Version online
ist. Die Auswahl bleibt erhalten.

## Daten aktualisieren

```bash
npm run data:build -- pfad/zu/notable_ai_models.csv 2026-12-27
npm run data:places
node scripts/build-sea.ts
npm run language:train -- report
npm run check
```

Am 27. Dezember 2026 stimmten alle 147 Länderzeilen der App in beiden Quartalen mit der Tabelle
im Microsoft-Bericht (S. 13–16) überein. In der separaten CSV liegen die Werte für das erste
Quartal in Algerien, Gambia, der Ukraine und Kambodscha jeweils 0,1 Prozentpunkte niedriger.
Der Bericht bleibt die Referenz. Bei METR stimmen alle 18 Rekordmodelle mit den Schätzungen
und Intervallgrenzen der Reihe 1.1 auf vier signifikante Stellen überein.
