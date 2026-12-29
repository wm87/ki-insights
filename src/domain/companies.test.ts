import { describe, expect, it } from "vitest";
import {
  COMPANIES,
  COMPANY_LINKS,
  findCompanyModels,
  getCompany,
  getCompanyFigures,
} from "./companies";
import { IMPACT_AREAS, IMPACTS } from "./impacts";

describe("the companies", () => {
  it("all have models in the collection", () => {
    for (const company of COMPANIES) {
      const { modelCount, openCount, recentCount } = getCompanyFigures(company);
      expect(modelCount, company.name).toBeGreaterThan(0);
      expect(openCount).toBeLessThanOrEqual(recentCount);
    }
    expect(getCompanyFigures(getCompany("openai")).largest?.name).toBe("GPT-6 Astra");
  });

  it("do not take the models of others with a similar name", () => {
    const names = findCompanyModels(getCompany("meta")).flatMap(({ organization }) =>
      organization.split(", ").filter((name) => name.startsWith("Meta")),
    );
    expect(new Set(names).size).toBeLessThan(4);
  });

  it("are linked with a source", () => {
    for (const { source, from, to } of COMPANY_LINKS) {
      expect(source.url).toMatch(/^https:\/\//);
      expect(from).not.toBe(to);
    }
  });
});

describe("the effects", () => {
  it("name benefit and harm in every area, each with source and status", () => {
    for (const area of IMPACT_AREAS) {
      for (const effect of ["benefit", "harm"]) {
        const found = IMPACTS.filter((impact) => impact.area === area && impact.effect === effect);
        expect(found.length, `${area} ${effect}`).toBeGreaterThan(1);
      }
    }
    for (const { source, status, company, label } of IMPACTS) {
      expect(source.url).toMatch(/^https:\/\//);
      expect(status).not.toBe("");
      expect(company !== null || label !== undefined).toBe(true);
    }
    expect(new Set(IMPACTS.map(({ title }) => title)).size).toBe(IMPACTS.length);
  });
});
