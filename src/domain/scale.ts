/**
 * The scale of the whole app: the training of the Mark I Perceptron is one millimetre. Every other
 * training is as many times longer as it took more computing steps.
 */
export const PERCEPTRON_COMPUTE = 694_895;

export const KILOMETRE = 1e3;
export const LIGHT_YEAR = 9.460_730_472_580_8e15;
export const LIGHT_DAY = LIGHT_YEAR / 365.25;
export const ASTRONOMICAL_UNIT = 1.495_978_707e11;

/** Powers of ten above one millimetre. */
export const toDecades = (compute: number) => Math.log10(compute / PERCEPTRON_COMPUTE);
export const metresToDecades = (metres: number) => Math.log10(metres * 1e3);
export const decadesToMetres = (decades: number) => 10 ** (decades - 3);
export const toMetres = (compute: number) => compute / PERCEPTRON_COMPUTE / 1e3;
export const decadesToCompute = (decades: number) => PERCEPTRON_COMPUTE * 10 ** decades;
