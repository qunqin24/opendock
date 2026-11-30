/**
 * The running build, inlined at build time by next.config.ts. `version` is
 * the last release (root package.json); builds from main between releases
 * carry the same number and a newer commit.
 */
export const APP_VERSION = process.env.OPENDOCK_VERSION || '0.0.0';
export const APP_COMMIT = process.env.OPENDOCK_COMMIT || null;
export const APP_BUILT_AT = process.env.OPENDOCK_BUILT_AT || null;
