import { LATEST_RECORD } from "./records";

/** The brain takes in 17 to 20 watts, says the source below. */
export const BRAIN_WATTS = 20;
export const BRAIN_SOURCE = {
  label: "Balasubramanian, PNAS 2021",
  url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC8364152/",
};

export const toBrains = (watts: number) => watts / BRAIN_WATTS;

const { model } = LATEST_RECORD;
if (model.power === null) throw new Error(`${model.name} has no estimate of its power.`);
export const LATEST_POWER = model.power;
