import type { CompanyId } from "./companyIds";
import type { Source } from "./milestones";
import { MODELS, type Model } from "./models";

export interface Company {
  readonly id: CompanyId;
  readonly name: string;
  /** What most people know it by. */
  readonly product: string;
  readonly seat: string;
  readonly owner: string;
  readonly role: string;
  /** How its organizations are called in the model data: the name itself or its first words. */
  readonly organizations: readonly string[];
}

export const COMPANIES: readonly Company[] = [
  {
    id: "openai",
    name: "OpenAI",
    product: "ChatGPT",
    seat: "San Francisco, USA",
    owner:
      "Die gemeinnützige OpenAI Foundation kontrolliert OpenAI. Microsoft bezifferte seinen Anteil im September 2026 auf rund 24 %, wenn wandelbare Anteile in Aktien umgerechnet werden.",
    role: "Machte KI mit ChatGPT Ende 2022 für alle zugänglich.",
    organizations: ["OpenAI"],
  },
  {
    id: "anthropic",
    name: "Anthropic",
    product: "Claude",
    seat: "San Francisco, USA",
    owner:
      "Der Börsenprospekt vom November 2026 nennt für die Zeit nach der Platzierung 14,6 % für Amazon und 13,4 % für Google. Beide halten Aktien ohne reguläres Stimmrecht.",
    role: "Verkauft Claude vor allem an Firmen und Entwickler.",
    organizations: ["Anthropic"],
  },
  {
    id: "google",
    name: "Google",
    product: "Gemini",
    seat: "Mountain View, USA",
    owner: "Tochter des börsennotierten Konzerns Alphabet.",
    role: "Baut Modelle, eigene Chips, Rechenzentren und Seekabel. Hier entstand die Bauweise, auf der heutige Sprachmodelle beruhen.",
    organizations: ["Google", "DeepMind"],
  },
  {
    id: "microsoft",
    name: "Microsoft",
    product: "Copilot",
    seat: "Redmond, USA",
    owner: "Börsennotiert und an OpenAI beteiligt.",
    role: "Bringt KI in Windows und Office und damit in Büros und Ämter.",
    organizations: ["Microsoft"],
  },
  {
    id: "meta",
    name: "Meta",
    product: "Llama, Meta AI",
    seat: "Menlo Park, USA",
    owner: "Börsennotiert.",
    role: "Baut KI in WhatsApp, Instagram und Facebook ein und gibt viele Modelle zum Herunterladen frei.",
    organizations: ["Meta", "Facebook"],
  },
  {
    id: "xai",
    name: "SpaceX (früher xAI)",
    product: "Grok",
    seat: "USA",
    owner: "SpaceX hat xAI im Februar 2026 übernommen. An der Spitze steht Elon Musk.",
    role: "Betreibt Grok, das eng mit dem Netzwerk X verbunden ist.",
    organizations: ["xAI", "SpaceX"],
  },
  {
    id: "amazon",
    name: "Amazon",
    product: "Alexa, Nova",
    seat: "Seattle, USA",
    owner: "Börsennotiert.",
    role: "Vermietet Rechenzentren an andere und ist großer Geldgeber von Anthropic.",
    organizations: ["Amazon"],
  },
  {
    id: "nvidia",
    name: "Nvidia",
    product: "KI-Chips",
    seat: "Santa Clara, USA",
    owner: "Börsennotiert.",
    role: "Liefert die Chips, auf denen die meisten großen Modelle trainiert werden, auch GPT-6 Astra.",
    organizations: ["Nvidia", "NVIDIA"],
  },
  {
    id: "mistral",
    name: "Mistral AI",
    product: "Mistral, Le Chat",
    seat: "Paris, Frankreich",
    owner: "Nicht börsennotiert.",
    role: "Bekanntester europäischer Anbieter großer Sprachmodelle.",
    organizations: ["Mistral AI"],
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    product: "DeepSeek",
    seat: "Hangzhou, China",
    owner: "Nicht börsennotiert.",
    role: "Gibt seine Modelle zum Herunterladen frei und setzt US-Anbieter damit unter Druck.",
    organizations: ["DeepSeek"],
  },
];

const byId = new Map(COMPANIES.map((company) => [company.id, company]));

export function getCompany(id: CompanyId): Company {
  const company = byId.get(id);
  if (!company) throw new Error(`Unknown company: ${id}`);
  return company;
}

const belongsTo = (organization: string, names: readonly string[]) =>
  names.some((name) => organization === name || organization.startsWith(`${name} `));

export function findCompanyModels({ organizations }: Company): readonly Model[] {
  return MODELS.filter(({ organization }) =>
    organization.split(", ").some((entry) => belongsTo(entry, organizations)),
  );
}

export interface CompanyFigures {
  readonly modelCount: number;
  readonly latest: Model | null;
  /** The largest training with a known estimate. */
  readonly largest: Model | null;
  readonly recentCount: number;
  /** How many of the recent ones anybody can download. */
  readonly openCount: number;
}

/** From here on models are products that people use, so openness makes a difference. */
export const RECENT_SINCE = 2023;

export function getCompanyFigures(company: Company): CompanyFigures {
  const models = findCompanyModels(company);
  const recent = models.filter(({ year }) => year >= RECENT_SINCE);
  return {
    modelCount: models.length,
    latest: models.at(-1) ?? null,
    largest: models.reduce<Model | null>(
      (largest, model) =>
        model.compute !== null && model.compute > (largest?.compute ?? 0) ? model : largest,
      null,
    ),
    recentCount: recent.length,
    openCount: recent.filter(({ isOpen }) => isOpen).length,
  };
}

export interface CompanyLink {
  readonly from: CompanyId;
  readonly to: CompanyId;
  readonly kind: "money" | "technology";
  readonly text: string;
  readonly source: Source;
}

const ANTHROPIC_PROSPECTUS: Source = {
  label: "Anthropic, Börsenprospekt 2026",
  url: "https://www.sec.gov/Archives/edgar/data/2130357/000162828026074944/anthropicpbc-424b4.htm",
};
const EPOCH: Source = { label: "Epoch AI", url: "https://epoch.ai/data/ai-models" };

export const COMPANY_LINKS: readonly CompanyLink[] = [
  {
    from: "microsoft",
    to: "openai",
    kind: "money",
    text: "beziffert den Anteil nach Umrechnung auf rund 24 % (September 2026)",
    source: {
      label: "Microsoft, Quartalsbericht",
      url: "https://www.sec.gov/Archives/edgar/data/789019/000119312526436133/msft-20260930.htm",
    },
  },
  {
    from: "amazon",
    to: "anthropic",
    kind: "money",
    text: "hält laut Börsenprospekt 14,6 % ohne reguläres Stimmrecht",
    source: ANTHROPIC_PROSPECTUS,
  },
  {
    from: "google",
    to: "anthropic",
    kind: "money",
    text: "hält laut Börsenprospekt 13,4 % ohne reguläres Stimmrecht",
    source: ANTHROPIC_PROSPECTUS,
  },
  {
    from: "nvidia",
    to: "openai",
    kind: "technology",
    text: "liefert die Chips für GPT-6 Astra",
    source: EPOCH,
  },
  {
    from: "nvidia",
    to: "mistral",
    kind: "technology",
    text: "entwickelt gemeinsame Modelle",
    source: EPOCH,
  },
];
