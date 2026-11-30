import * as core from '@opendock/core/jev';
import { CATEGORIES } from './categories.mjs';

/**
 * The pipeline's view of @opendock/core/jev: the same questions and
 * thresholds as the admin panel, bound to this repo's categories and to
 * environment variables. Without OPENCODE_API_KEY nothing here runs and the
 * regex rules stay in charge.
 */

export const JEV_ENDPOINT = process.env.OPENDOCK_JEV_URL ?? core.JEV_DEFAULTS.endpoint;
export const JEV_MODEL = process.env.OPENDOCK_JEV_MODEL ?? core.JEV_DEFAULTS.model;
export const JEV_PROMPT_VERSION = core.JEV_PROMPT_VERSION;
export const JEV_THRESHOLDS = core.JEV_DEFAULTS.thresholds;

export const jevApiKey = () => process.env.OPENCODE_API_KEY || null;
export const { jevCacheKey, jevState, readmeExcerpt } = core;

export const jevQuestions = () => core.jevQuestions(CATEGORIES);
export const readJevAnswers = (res) => core.readJevAnswers(res, CATEGORIES);
export const jevCategory = (answer) => core.jevCategory(answer, JEV_THRESHOLDS);
export const pluginVerdict = (input) => core.pluginVerdict(input, JEV_THRESHOLDS);

export function askJev(pkg, { apiKey = jevApiKey(), ...options } = {}) {
  if (!apiKey) return Promise.reject(new Error('OPENCODE_API_KEY is not set'));
  return core.askJev(pkg, { apiKey, categories: CATEGORIES, endpoint: JEV_ENDPOINT, model: JEV_MODEL, ...options });
}

export function runJev(packages, cache, { ask = askJev, ...options } = {}) {
  return core.runJev(packages, cache, { ask, ...options });
}
