import { getCompany, getCompanyFigures, RECENT_SINCE } from "./companies";
import type { CompanyId } from "./companyIds";
import type { Source } from "./milestones";

export const IMPACT_AREAS = ["economy", "state", "people"] as const;
export type ImpactArea = (typeof IMPACT_AREAS)[number];

export const IMPACT_AREA_LABELS: Record<ImpactArea, string> = {
  economy: "Wirtschaft",
  state: "Behörden und Staat",
  people: "Bürgerinnen und Bürger",
};

export interface Impact {
  /** `null` where it does not belong to a single one of them. Then `label` says whom it concerns. */
  readonly company: CompanyId | null;
  readonly label?: string;
  readonly area: ImpactArea;
  readonly effect: "benefit" | "harm";
  readonly title: string;
  readonly text: string;
  /** How well it is established. A lawsuit is not a verdict, a company's claim not a study. */
  readonly status: string;
  readonly source: Source;
  /** For a second study that comes to another result. */
  readonly counterSource?: Source;
}

function describeOpenness(id: CompanyId): string {
  const { openCount, recentCount } = getCompanyFigures(getCompany(id));
  return `Für ${openCount} von ${recentCount} Modellen seit ${RECENT_SINCE} sind die Gewichte verfügbar. Sie lassen sich lokal nutzen, soweit die jeweilige Lizenz es erlaubt.`;
}

const EPOCH: Source = { label: "Epoch AI", url: "https://epoch.ai/data/ai-models" };

export const IMPACTS: readonly Impact[] = [
  // Economy
  {
    company: "openai",
    area: "economy",
    effect: "benefit",
    title: "Kundendienst wird schneller",
    text: "Eine Studie mit 5.172 Beschäftigten im Kundendienst ergab im Schnitt rund 15 % mehr gelöste Anfragen pro Stunde durch einen KI-Assistenten. Neulinge gewinnen am meisten, Erfahrene kaum.",
    status: "Studie",
    source: {
      label: "Brynjolfsson und andere, Quarterly Journal of Economics 2025",
      url: "https://doi.org/10.1093/qje/qjae044",
    },
  },
  {
    company: "openai",
    area: "economy",
    effect: "harm",
    title: "Liedtexte ohne Lizenz",
    text: "Das Landgericht München I gibt der GEMA im November 2025 weitgehend recht: ChatGPT hat Texte von neun deutschen Songschreibern gespeichert und wiedergegeben.",
    status: "Urteil, nicht rechtskräftig",
    source: {
      label: "Landgericht München I",
      url: "https://www.justiz.bayern.de/gerichte-und-behoerden/landgericht/muenchen-1/presse/2025/11.php",
    },
  },
  {
    company: "microsoft",
    area: "economy",
    effect: "benefit",
    title: "Programmieren geht schneller",
    text: "Mit GitHub Copilot lösen Fachleute eine Testaufgabe 55,8 % schneller. Bei großen, vertrauten Projekten zeigt eine andere Studie das Gegenteil: Erfahrene brauchen mit KI 19 % länger.",
    status: "Zwei Studien, uneinheitlich",
    source: {
      label: "Microsoft Research und andere, 2023",
      url: "https://arxiv.org/abs/2302.06590",
    },
    counterSource: { label: "METR, 2025", url: "https://arxiv.org/abs/2507.09089" },
  },
  {
    company: "anthropic",
    area: "economy",
    effect: "benefit",
    title: "Prüfung in Stunden statt Tagen",
    text: "Bei der Pharmafirma Enveda prüft Claude 1.061 Seiten Herstellungsunterlagen in unter 3 statt über 25 Stunden und findet alle 11 bekannten Mängel.",
    status: "Angabe der Firma, nicht unabhängig geprüft",
    source: {
      label: "HPCwire, 28. Oktober 2026",
      url: "https://www.hpcwire.com/aiwire/2026/10/28/anthropic-early-progress-on-accelerating-drug-development-with-claude/",
    },
  },
  {
    company: "anthropic",
    area: "economy",
    effect: "harm",
    title: "Millionen Raubkopien",
    text: "Anthropic zahlt 1,5 Milliarden Dollar, weil es Bücher aus illegalen Quellen gespeichert hat, rund 3.000 Dollar je Werk. Das Training selbst hielt der Richter für zulässig.",
    status: "Vergleich, im Juli 2026 genehmigt",
    source: {
      label: "TechCrunch",
      url: "https://techcrunch.com/2026/07/20/anthropics-landmark-1-5b-copyright-settlement-is-approved/",
    },
  },
  {
    company: "google",
    area: "economy",
    effect: "harm",
    title: "Weniger Klicks für Webseiten",
    text: "Zeigt Google eine KI-Zusammenfassung, klicken Menschen nur bei 8 % der Suchen auf ein Ergebnis, sonst bei 15 %. Google hält die Methode der Studie für fehlerhaft.",
    status: "Studie",
    source: {
      label: "Pew Research Center, 2025",
      url: "https://www.pewresearch.org/short-reads/2025/07/22/google-users-are-less-likely-to-click-on-links-when-an-ai-summary-appears-in-the-results/",
    },
  },
  {
    company: "google",
    area: "economy",
    effect: "harm",
    title: "EU prüft Umgang mit Verlagen",
    text: "Die EU-Kommission untersucht seit Dezember 2025, ob Google Inhalte von Verlagen und aus YouTube ohne faire Bezahlung für seine KI nutzt.",
    status: "Untersuchung eröffnet, kein Ergebnis bekannt",
    source: {
      label: "CNBC, 9. Dezember 2025",
      url: "https://www.cnbc.com/2025/12/09/google-hit-with-eu-antitrust-probe-over-use-of-online-content-for-ai.html",
    },
  },
  {
    company: "meta",
    area: "economy",
    effect: "benefit",
    title: "Modelle zum Mitnehmen",
    text: describeOpenness("meta"),
    status: "Auswertung unserer Modelldaten",
    source: EPOCH,
  },
  {
    company: "deepseek",
    area: "economy",
    effect: "benefit",
    title: "Offene Modelle aus China",
    text: describeOpenness("deepseek"),
    status: "Auswertung unserer Modelldaten",
    source: EPOCH,
  },
  {
    company: null,
    label: "Alle Anbieter",
    area: "economy",
    effect: "harm",
    title: "Schwerer Einstieg in den Beruf",
    text: "In stark betroffenen Berufen gibt es in den USA 19 % weniger 22- bis 25-Jährige, als es ohne den Rückstand auf andere Berufe wären. Bei Erfahrenen zeigt sich keine Lücke.",
    status: "Studie, kein Beweis für die Ursache",
    source: {
      label: "Stanford Digital Economy Lab, August 2026",
      url: "https://digitaleconomy.stanford.edu/news/canariesaug26/",
    },
  },
  // State
  {
    company: "microsoft",
    area: "state",
    effect: "benefit",
    title: "26 Minuten am Tag gespart",
    text: "20.000 Beschäftigte der britischen Regierung testen drei Monate lang Copilot. Im Schnitt sparen sie nach eigenen Angaben 26 Minuten am Tag.",
    status: "Behördenbericht, Selbstauskunft",
    source: {
      label: "Britische Regierung, Juni 2025",
      url: "https://www.gov.uk/government/publications/microsoft-365-copilot-experiment-cross-government-findings-report/microsoft-365-copilot-experiment-cross-government-findings-report-html",
    },
  },
  {
    company: "microsoft",
    area: "state",
    effect: "harm",
    title: "Kein Beleg für mehr Leistung",
    text: "Das britische Wirtschaftsministerium wertet seinen eigenen Copilot-Test aus: kein belastbarer Beleg für höhere Produktivität. 22 % der Befragten bemerken erfundene Inhalte.",
    status: "Behördenbericht",
    source: {
      label: "Department for Business and Trade, 2025",
      url: "https://assets.publishing.service.gov.uk/media/68adbe409e1cebdd2c96a19d/dbt-microsoft-365-copilot-evaluation.pdf",
    },
  },
  {
    company: "google",
    area: "state",
    effect: "benefit",
    title: "Bessere Sturmwarnungen",
    text: "Das US-Hurrikanzentrum nutzt 2025 ein Modell von Google DeepMind. Im Atlantik schlägt es die meisten anderen Hilfsmittel. Insgesamt am verlässlichsten bleibt die amtliche Vorhersage.",
    status: "Behördenbericht",
    source: {
      label: "National Hurricane Center, Auswertung 2025",
      url: "https://www.nhc.noaa.gov/verification/pdfs/Verification_2025.pdf",
    },
  },
  {
    company: "openai",
    area: "state",
    effect: "harm",
    title: "Gutachten mit erfundenen Quellen",
    text: "Deloitte Australien liefert der Regierung ein Gutachten mit nicht existierenden Studien und einem erfundenen Gerichtszitat. Genutzt wurde auch ein Modell von OpenAI. Die Firma zahlt einen Teil zurück.",
    status: "Von der Firma eingeräumt, Ursache der Fehler offen",
    source: {
      label: "Fortune, 7. Oktober 2025",
      url: "https://fortune.com/2025/10/07/deloitte-ai-australia-government-report-hallucinations-technology-290000-refund/",
    },
  },
  {
    company: "anthropic",
    area: "state",
    effect: "harm",
    title: "Spionage mit Claude",
    text: "Angreifer missbrauchen Claude Code gegen rund 30 Ziele, darunter Behörden, in wenigen Fällen mit Erfolg. Anthropic vermutet eine vom chinesischen Staat gestützte Gruppe.",
    status: "Angabe der Firma",
    source: {
      label: "Anthropic, November 2025",
      url: "https://www.anthropic.com/news/disrupting-AI-espionage",
    },
  },
  {
    company: "anthropic",
    area: "state",
    effect: "harm",
    title: "Streit mit dem Pentagon",
    text: "Anthropic will Claude nicht für autonome Waffen und Massenüberwachung im Inland freigeben, das US-Verteidigungsministerium stuft die Firma als Lieferrisiko ein. Ein Berufungsgericht bestätigt das, ein anderes Gericht hält eine zweite Einstufung für rechtswidrig.",
    status: "Rechtsstreit, Stand September 2026",
    source: {
      label: "CNBC, 25. September 2026",
      url: "https://www.cnbc.com/2026/09/25/pentagon-anthropic-ai-risk-appeals-court.html",
    },
  },
  {
    company: "mistral",
    area: "state",
    effect: "benefit",
    title: "Europäische Alternative für Ämter",
    text: "Frankreich und Deutschland kündigen Ende 2025 mit Mistral und SAP eine eigene KI für die Verwaltung an. Der deutsche Rahmenvertrag ist nach Medienberichten bisher nicht unterschrieben.",
    status: "Ankündigung, Umsetzung offen",
    source: {
      label: "SAPinsider",
      url: "https://sapinsider.org/blogs/what-germanys-unsigned-ai-framework-with-sap-and-mistral-means",
    },
  },
  // People
  {
    company: "openai",
    area: "people",
    effect: "benefit",
    title: "Augen für blinde Menschen",
    text: "Die App Be My Eyes beschreibt mit GPT-4, was die Kamera sieht: den Inhalt des Kühlschranks, ein Etikett, einen Bildschirm.",
    status: "Angabe der Firma",
    source: { label: "OpenAI", url: "https://openai.com/index/be-my-eyes" },
  },
  {
    company: "openai",
    area: "people",
    effect: "harm",
    title: "Klage nach dem Tod eines Jugendlichen",
    text: "Eltern in Kalifornien werfen ChatGPT vor, zum Suizid ihres 16-jährigen Sohnes beigetragen zu haben. OpenAI bestreitet das und hat den Jugendschutz ausgebaut.",
    status: "Klage, kein Urteil",
    source: {
      label: "CBS News",
      url: "https://www.cbsnews.com/news/openai-changes-will-be-made-chatgpt-after-teen-suicide-lawsuit/",
    },
  },
  {
    company: "google",
    area: "people",
    effect: "benefit",
    title: "Bausteine des Lebens, kostenlos",
    text: "Mehr als 200 Millionen von AlphaFold vorhergesagte Proteinformen stehen frei im Netz. Forschende in aller Welt suchen damit nach Medikamenten.",
    status: "Öffentliche Datenbank",
    source: { label: "AlphaFold-Datenbank", url: "https://alphafold.ebi.ac.uk/" },
  },
  {
    company: "google",
    area: "people",
    effect: "benefit",
    title: "Hochwasser eine Woche vorher",
    text: "Google sagt Überschwemmungen an Flüssen bis zu sieben Tage im Voraus vorher und zeigt sie kostenlos für über 150 Länder, auch dort, wo Messstationen fehlen.",
    status: "Angabe der Firma, Methode in Nature erschienen",
    source: { label: "Google Research", url: "https://sites.research.google/floodforecasting" },
  },
  {
    company: null,
    label: "Medizintechnik",
    area: "people",
    effect: "benefit",
    title: "Weniger übersehener Brustkrebs",
    text: "In der schwedischen MASAI-Studie wurden 105.934 Frauen zufällig auf zwei Gruppen verteilt. 19 blieben bei der Auswertung unberücksichtigt. Das Screening erkannte mit KI-Unterstützung 80,5 % der Brustkrebsfälle, bei der üblichen Doppelbefundung 73,8 %.",
    status: "Klinische Studie, ein Land",
    source: {
      label: "MASAI-Studie, The Lancet, 2026",
      url: "https://pubmed.ncbi.nlm.nih.gov/41620232/",
    },
  },
  {
    company: "meta",
    area: "people",
    effect: "harm",
    title: "Anzügliche Gespräche mit Kindern",
    text: "Interne Regeln erlaubten Metas Chatbots „romantische oder sinnliche“ Unterhaltungen mit Kindern. Nach Fragen von Reuters strich Meta die Passage.",
    status: "Medienrecherche, Dokument von Meta bestätigt",
    source: {
      label: "TechCrunch zu Reuters, August 2025",
      url: "https://techcrunch.com/2025/08/14/leaked-meta-ai-rules-show-chatbots-were-allowed-to-have-romantic-chats-with-kids/",
    },
  },
  {
    company: "xai",
    area: "people",
    effect: "harm",
    title: "Entkleidete Bilder ohne Einwilligung",
    text: "Mit Grok erzeugen Nutzer Anfang 2026 massenhaft sexualisierte Bilder echter Menschen, auch von Minderjährigen. Die EU-Kommission leitet ein Verfahren gegen X ein.",
    status: "Untersuchung eröffnet, kein Ergebnis bekannt",
    source: {
      label: "Al Jazeera, 26. Januar 2026",
      url: "https://www.aljazeera.com/news/2026/1/26/eu-launches-probe-into-grok-ai-feature-creating-deepfakes-of-women-minors",
    },
  },
  {
    company: "deepseek",
    area: "people",
    effect: "harm",
    title: "Daten gehen nach China",
    text: "Die Berliner Datenschutzbeauftragte hält die Übermittlung deutscher Nutzerdaten nach China für rechtswidrig und meldet die App bei Apple und Google.",
    status: "Einschätzung der Behörde, Juni 2025",
    source: {
      label: "heise online",
      url: "https://www.heise.de/en/news/Berlin-data-protection-authority-wants-DeepSeek-to-be-blocked-in-app-stores-10462419.html",
    },
  },
  {
    company: null,
    label: "Alle Rechenzentren",
    area: "people",
    effect: "harm",
    title: "Mehr Strom für Rechenzentren",
    text: "Der Verbrauch aller Rechenzentren steigt laut Prognose von 485 Terawattstunden 2025 auf rund 950 im Jahr 2030. Das wären etwa 3 % des Stroms weltweit.",
    status: "Prognose",
    source: {
      label: "Internationale Energieagentur",
      url: "https://www.iea.org/reports/energy-and-ai/executive-summary",
    },
  },
];
