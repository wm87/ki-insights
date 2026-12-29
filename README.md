<div align="center">

<img src="public/favicon.svg" width="72" height="72" alt="" />

# KI Insights

**Wäre das Training des Perceptrons einen Millimeter lang, reichte die KI von heute bis zu den Sternen.**

[![Live-Demo](https://img.shields.io/website?url=https%3A%2F%2Fwm87.github.io%2Fki-insights%2F&label=Live-Demo&up_message=online&down_message=offline)](https://wm87.github.io/ki-insights/)
[![CI](https://github.com/wm87/ki-insights/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/wm87/ki-insights/actions/workflows/ci.yml)
[![CodeQL](https://github.com/wm87/ki-insights/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/wm87/ki-insights/actions/workflows/codeql.yml)
[![React 19](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript 7](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![WebGL 2 ohne 3D-Bibliothek](https://img.shields.io/badge/WebGL_2-ohne_3D--Bibliothek-990000?logo=webgl&logoColor=white)](docs/architecture.md)
[![WCAG 2.2 AA](https://img.shields.io/badge/WCAG_2.2_AA-automatisch_gepr%C3%BCft-2E7D32)](e2e/accessibility.spec.ts)
[![Lizenz: nur privates Testen](https://img.shields.io/badge/Lizenz-nur_privates_Testen-64748B)](#lizenz)

### [▶ Live-Demo öffnen](https://wm87.github.io/ki-insights/)

[Neuronales Netz öffnen](https://wm87.github.io/ki-insights/?view=learn&exhibit=net) · [Sprachmodelle vergleichen](https://wm87.github.io/ki-insights/?view=language) · [Milli treffen](https://wm87.github.io/ki-insights/?view=robot) · [Datenautobahn fahren](https://wm87.github.io/ki-insights/?view=network)

<a href="https://wm87.github.io/ki-insights/">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/screenshots/story-face.webp" />
    <img src="docs/screenshots/journey.webp" width="900" alt="Die Zeitreise im Zeitraffer: von einem Millimeter über Mensch, Erde und Sonnensystem bis 143 Lichtjahre weit. Am Ende bilden 1.119 Lichtpunkte, jeder ein KI-Modell, ein Gesicht im Profil." />
  </picture>
</a>

</div>

Wie funktioniert KI, wie schnell wächst sie, und wer steht dahinter? KI Insights beantwortet das zum Ansehen, Anfassen und Nachrechnen, auf Deutsch und ohne Vorwissen. In der App lernt ein neuronales Netz auf deinem eigenen Gerät, und du siehst ihm dabei ins Innere. Alles läuft im Browser: kein Server, kein Konto, kein Tracking.

**Inhalt:** [Live-Demo](#live-demo) · [Der Maßstab](#der-maßstab) · [Höhepunkte](#höhepunkte) · [Schnellstart](#schnellstart) · [Architektur](#architektur) · [Entwicklung](#entwicklung) · [Daten](#daten) · [Grenzen](#grenzen) · [Lizenz](#lizenz)

## Live-Demo

**<https://wm87.github.io/ki-insights/>**

Jede Ansicht hat ihre eigene Adresse. Such dir eine Frage aus:

| Frage                                        | Ansicht                                                                                |
| -------------------------------------------- | -------------------------------------------------------------------------------------- |
| Wie weit ist KI in 70 Jahren gekommen?       | [Zeitreise in 100 Sekunden](https://wm87.github.io/ki-insights/)                       |
| Wie lernt eine Maschine?                     | [Neuronale Netze](https://wm87.github.io/ki-insights/?view=learn)                      |
| Wie entsteht der nächste Satz?               | [Sprachmodelle von 1948 bis morgen](https://wm87.github.io/ki-insights/?view=language) |
| Was war 1990 möglich und was heute?          | [Historie](https://wm87.github.io/ki-insights/?view=history)                           |
| Wie sieht, hört und rechnet KI?              | [Milli, der Roboter](https://wm87.github.io/ki-insights/?view=robot)                   |
| Wem gehört die KI, und wem nützt sie?        | [Konzerne](https://wm87.github.io/ki-insights/?view=companies)                         |
| Welchen Weg nimmt meine Frage?               | [Datennetz](https://wm87.github.io/ki-insights/?view=network)                          |
| Welche Aufgaben schafft KI schon?            | [Können](https://wm87.github.io/ki-insights/?view=skills)                              |
| Welche Modelle gab es seit 1950?             | [Modelle](https://wm87.github.io/ki-insights/?view=models)                             |
| Wie viele Menschen nutzen KI in Deutschland? | [Welt](https://wm87.github.io/ki-insights/?view=world)                                 |
| Woher stammen die Zahlen?                    | [Quellen](https://wm87.github.io/ki-insights/?view=sources)                            |

## Der Maßstab

Der Rechenaufwand für das Training einer KI ist eine Zahl mit bis zu 27 Stellen. Niemand kann sie sich vorstellen, aber jeder kennt einen Millimeter. Deshalb setzt die App das Training des Perceptrons von 1957, geschätzt 694.895 Rechenschritte, auf **genau einen Millimeter** und misst alle späteren Modelle mit demselben Lineal:

| Jahr | Modell      | Länge im Maßstab | Zum Vergleich                                |
| ---- | ----------- | ---------------: | -------------------------------------------- |
| 1957 | Perceptron  |             1 mm | ein Strich auf dem Lineal                    |
| 1989 | Zip CNN     |          2,15 km | ein Spaziergang                              |
| 2000 | Neural LM   |         9.120 km | weiter als vom Erdmittelpunkt zur Oberfläche |
| 2016 | AlphaGo Lee |     2,73 Mrd. km | jenseits des Saturn                          |
| 2026 | GPT-6 Astra |   143 Lichtjahre | weiter als Wega und Arktur                   |

Der Maßstab zeigt, wie viel gerechnet wurde. Wie klug ein Modell ist, zeigt er nicht.

## Höhepunkte

### Ein neuronales Netz, in das du hineinsehen kannst

Dieses Netz lernt Ziffern, in wenigen Sekunden und auf deinem Gerät. Jedes runde Fenster ist ein Neuron und zeigt, worauf es achtet. Schneide die Kugel auf, und du siehst alle Lernschritte von innen nach außen: wie aus Rauschen Muster werden.

[![Aufgeschnittene Glaskugel aus leuchtenden Fenstern, in der Mitte die Ziffer Drei. Das Netz ist zu 99 Prozent sicher.](docs/screenshots/learn-net.webp)](https://wm87.github.io/ki-insights/?view=learn&exhibit=net)

### Vier Sprachmodelle, eine Frage

„Ida legt die Münze in das blaue Fass.“ Danach passiert viel anderes. Wo liegt die Münze? Vier Bauweisen aus fast 70 Jahren setzen den Text fort. Die Netze wurden eigens für diese App trainiert und rechnen live im Browser. Tausche ein Wort aus, und der Baum der Antworten wächst neu.

[![Leuchtender Baum der möglichen Antworten eines Transformers. Die Wurzeln zeigen, welche Wörter die Antwort bestimmen.](docs/screenshots/language-2017.webp)](https://wm87.github.io/ki-insights/?view=language&era=2017)

So viel Wahrscheinlichkeit geben sie im Mittel dem richtigen Ort, gemessen an 1.000 zufälligen Texten dieser Art:

| Bauweise                      | Richtiger Ort |
| ----------------------------- | ------------: |
| 1948: Wortfolgen zählen       |         0,6 % |
| 2003: kleines Netz            |         1,4 % |
| 2014: Netz mit Notiz          |        42,3 % |
| 2017: Transformer             |   über 99,9 % |
| _Zum Vergleich: reines Raten_ |         1,4 % |

### Und noch mehr

<table>
<tr>
<td width="50%" valign="top">

**Niemand hat ihr gesagt, dass die Erde rund ist**

Eine Maschine bekommt nur Entfernungen zwischen Orten, keine Karte. Heraus kommt eine Kugel. Zieh Berlin an die falsche Stelle und sieh zu, was passiert.

<a href="https://wm87.github.io/ki-insights/?view=learn"><img src="docs/screenshots/learn-earth.webp" alt="Erdkugel aus leuchtenden Punkten, gelernt aus Entfernungen, mit Berlin als markiertem Ort" /></a>

</td>
<td width="50%" valign="top">

**Fahrt über die Datenautobahn**

Von Berlin durch den Tunnel unter dem Atlantik ins Rechenzentrum und als Antwort zurück. Kilometer und Millisekunden sind berechnet. Dazu ein Globus mit Internetknoten und Seekabeln.

<a href="https://wm87.github.io/ki-insights/?view=network"><img src="docs/screenshots/network.webp" alt="Fahrt durch den leuchtenden Glastunnel unter dem Atlantik" /></a>

</td>
</tr>
<tr>
<td width="50%" valign="top">

**Milli erklärt KI**

Der Roboter folgt dem Zeiger, winkt, tanzt, malt und schläft. Berühre ihn, und er zeigt in sieben Vorführungen, wie KI denkt, sieht, hört und warum sie sich irrt.

<a href="https://wm87.github.io/ki-insights/?view=robot"><img src="docs/screenshots/robot.webp" alt="Milli, ein weißer Roboter mit leuchtenden Augen, neben der Erklärung zum Denken" /></a>

</td>
<td width="50%" valign="top">

**Konzerne: Nutzen und Schaden**

Wer an wem beteiligt ist und was das für Wirtschaft, Behörden und Bürger bedeutet. Jedes Beispiel nennt seine Quelle und wie gut es belegt ist. Eine Klage ist kein Urteil.

<a href="https://wm87.github.io/ki-insights/?view=companies"><img src="docs/screenshots/companies.webp" alt="Schaubild der Beteiligungen zwischen zehn KI-Firmen und eine Rangliste ihrer Modelle" /></a>

</td>
</tr>
<tr>
<td width="50%" valign="top">

**Wie lange Aufgaben schafft KI?**

Von 3 Sekunden im Jahr 2019 bis 17 Stunden im Jahr 2026, wenn jeder zweite Versuch gelingen soll. Schalte um auf vier von fünf.

<a href="https://wm87.github.io/ki-insights/?view=skills"><img src="docs/screenshots/skills.webp" alt="Diagramm der Aufgabendauer von GPT-2 bis zu Modellen des Jahres 2026" /></a>

</td>
<td width="50%" valign="top">

**Wer KI nutzt, wer sie baut**

147 Länder und Gebiete auf der Karte, erzählt an hundert Menschen. In Deutschland nutzten im Juni 2026 rund 32 von 100 generative KI.

<a href="https://wm87.github.io/ki-insights/?view=world"><img src="docs/screenshots/world.webp" alt="Weltkarte der KI-Nutzung, daneben hundert Figuren für Deutschland" /></a>

</td>
</tr>
</table>

**Auf dem Handy genauso**

<table>
<tr>
<td width="33%"><img src="docs/screenshots/phone-story.webp" alt="Das Gesicht aus Lichtern auf dem Handy" /></td>
<td width="33%"><img src="docs/screenshots/phone-language.webp" alt="Der Baum der Antworten auf dem Handy" /></td>
<td width="33%"><img src="docs/screenshots/phone-robot.webp" alt="Milli auf dem Handy" /></td>
</tr>
</table>

- **Zum Anfassen:** Roboter, Globus, Erde und Glaskugel lassen sich drehen, der Film mit dem Mausrad zoomen.
- **Teilbar:** Ansicht und Auswahl stehen in der Adresse. Links und die Zurück-Taste funktionieren wie erwartet. Auch einzelne Kapitel der Zeitreise, zum Beispiel [das Gesicht aus Lichtern](https://wm87.github.io/ki-insights/?chapter=10).
- **Für alle bedienbar:** Tastatur, Screenreader, hell und dunkel. Wer weniger Bewegung eingestellt hat, sieht ruhige Bilder.
- **Ohne starke Grafikkarte:** Fehlt WebGL, zeichnet die App flacher. Gerechnet wird genauso.
- **Privat:** Die App setzt keine Cookies, und ihre Content-Security-Policy verbietet Anfragen an andere Server. Gespeichert werden nur Farbwahl und Breite der Navigation, beides in deinem Browser.

## Schnellstart

Benötigt wird Node.js **22.22.2+**, **24.15+** oder **26+**. API-Schlüssel oder eine Datenbank braucht es nicht.

```bash
git clone https://github.com/wm87/ki-insights.git
cd ki-insights
npm ci
npm run dev
```

Danach läuft die App unter <http://localhost:5173>.

## Architektur

```mermaid
flowchart TB
    CSV["Epoch AI, METR, Microsoft"] -->|"prüfen und umwandeln"| JSON[("Daten im Projekt")]
    T["Sprachmodelle trainieren"] -->|"einmal, beim Entwickeln"| W[("Gewichte im Projekt")]

    JSON --> A
    W --> K

    subgraph Browser ["Im Browser"]
        A["React: elf Ansichten, Zustand in der Adresse"] <--> K["Worker: lernen und rechnen"]
        A --> G["WebGL 2 und Canvas"]
        K --> G
    end
```

Alles, was sich bewegt, ist selbst gezeichnet. Eine 3D-Bibliothek, ein KI-Framework oder Modelldateien für die Figuren gibt es nicht. Fachlogik liegt getrennt von der Oberfläche und ist ohne Browser testbar.

| Bereich          | Eingesetzt                                                                 |
| ---------------- | -------------------------------------------------------------------------- |
| Oberfläche       | React 19, TypeScript 7, eigenes CSS mit Design-Tokens                      |
| Grafik           | WebGL 2 und Canvas mit eigenen Shadern, D3 Geo und TopoJSON für Landkarten |
| Lernen           | eigene neuronale Netze in TypeScript, gerechnet in Web Workern             |
| Build            | Vite 8, Content-Security-Policy ohne `unsafe-inline`, Trusted Types        |
| Qualität         | Vitest, Playwright, axe, ESLint mit Typinformationen, Prettier, CodeQL     |
| Veröffentlichung | GitHub Actions und GitHub Pages                                            |

<details>
<summary><b>Projektstruktur</b></summary>

```text
src/
  app/        Zustand in der Adresse, Navigation, Suche
  features/   Zeitreise und die übrigen Ansichten
  stage/      gemeinsame 3D-Bühne für neuronale Netze und Sprachmodelle
  universe/   Kamera und Ebenen der Bühne
  domain/     Maßstab, Modelle, Firmen, Kabel, lernende Netze. Ohne React
  data/       geprüfte Daten und trainierte Gewichte
  ui/         wiederverwendbare Bausteine und Diagramme
  lib/        Formate, Farben, WebGL-Helfer
  styles/     Design-Tokens und Stylesheets
e2e/          Browsertests am Produktionsbuild
scripts/      Daten aufbereiten, Sprachmodelle trainieren, Bilder erzeugen
docs/         Architektur und Inhaltsprüfung
```

</details>

Warum die Kamera gleichmäßig fährt, der Kreis aber springt, und wie Milli ohne Modelldatei entsteht, erklärt die [Architektur](docs/architecture.md).

## Entwicklung

| Befehl                     | Zweck                                                     |
| -------------------------- | --------------------------------------------------------- |
| `npm run dev`              | Entwicklungsserver starten                                |
| `npm run build`            | Typen prüfen und Produktionsdateien in `dist/` erzeugen   |
| `npm run check`            | Format, Lint, Typen und Tests mit Abdeckung               |
| `npm run test:e2e`         | Browsertests am Produktionsbuild, inklusive WCAG-Prüfung  |
| `npm run data:build`       | Modelldaten aus einer neuen CSV-Datei erzeugen            |
| `npm run language:train`   | Sprachmodelle trainieren und messen, etwa eine Stunde     |
| `npm run docs:screenshots` | Bilder und Film dieser Seite neu erzeugen, nach dem Build |

Mehr als 900 Tests prüfen Rechnungen, Daten und Oberfläche. Die CI führt sie mit drei Node-Versionen aus und verlangt mindestens 90 % Zeilenabdeckung. Browsertests öffnen jede Ansicht auf Desktop und Handy, in Hell und Dunkel, und prüfen sie mit axe nach WCAG 2.2 AA. Erst wenn alles besteht, geht genau dieser Build [online](.github/workflows/ci.yml).

## Daten

| Inhalt                    | Quelle                                                                                                                                                  | Lizenz                     |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| 1.119 KI-Modelle          | [Epoch AI, Data on AI Models](https://epoch.ai/data/ai-models), abgerufen am 27. Dezember 2026                                                          | CC BY                      |
| Länge der Aufgaben        | [METR, Time Horizons 1.1](https://metr.org/time-horizons/)                                                                                              | CC BY 4.0                  |
| KI-Nutzung in 147 Ländern | [Microsoft, Global AI Diffusion Q2 2026](https://www.microsoft.com/en-us/research/wp-content/uploads/2026/09/Microsoft-AI-Diffusion-Report-2026-Q2.pdf) | im Bericht nicht angegeben |
| Umrisse der Länder        | [Natural Earth](https://www.naturalearthdata.com/)                                                                                                      | gemeinfrei                 |

Quellen zu Historie, Konzernen und Datennetz stehen in der App direkt beim jeweiligen Beispiel. Was abgeglichen und berichtigt wurde, dokumentiert die [Inhaltsprüfung](docs/inhaltspruefung.md).

## Grenzen

- **Schätzungen:** Der Rechenaufwand ist meist geschätzt, für 569 der 1.119 Modelle fehlt er ganz. Beim größten Wert, GPT-6 Astra, kann er um den Faktor 10 danebenliegen. Wie sicher eine Zahl ist, steht bei jedem Modell.
- **Auswahl:** Die Sammlung enthält bemerkenswerte Modelle, nicht alle.
- **Kleine Netze:** Die Netze in der App zeigen das Prinzip. Sie kennen nur Ziffern, Entfernungen oder eine kleine erfundene Welt.
- **Stand:** Dezember 2026. Beteiligungen, Gerichtsverfahren und Rekorde ändern sich.
- **Erfundenes:** Milli, die Fahrt und das Gesicht sind Illustrationen. Was gezeichnet und was gemessen ist, steht unter [Quellen](https://wm87.github.io/ki-insights/?view=sources).
- **Herkunft:** Die App entstand mit Hilfe von Claude, einem Modell der Firma Anthropic, die selbst unter „Konzerne“ vorkommt. Für sie gelten dort dieselben Regeln wie für alle anderen.

## Lizenz

Eigene, nicht standardisierte Lizenz: Erlaubt ist nur das **private, nicht kommerzielle Testen**. Produktivbetrieb, öffentliche Bereitstellung und Weitergabe sind ohne Zustimmung des Rechteinhabers untersagt. Maßgeblich ist der Text in [LICENSE](LICENSE).

Für Daten, Schriften und Bibliotheken Dritter gelten deren eigene Bedingungen, siehe [Daten](#daten).
