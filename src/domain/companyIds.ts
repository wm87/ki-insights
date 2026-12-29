/** Kept apart from the companies, so that reading an address does not need the data. */
export const COMPANY_IDS = [
  "openai",
  "anthropic",
  "google",
  "microsoft",
  "meta",
  "xai",
  "amazon",
  "nvidia",
  "mistral",
  "deepseek",
] as const;
export type CompanyId = (typeof COMPANY_IDS)[number];
