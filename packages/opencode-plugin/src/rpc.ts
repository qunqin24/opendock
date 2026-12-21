/**
 * The contract between the server part (which reads OpenDock and changes
 * OpenCode's config, on the machine the server runs on) and the TUI or any
 * other client. Import it as `opencode-opendock/rpc`.
 */
import { Rpc } from '@opencode/plugin/rpc';

const empty = { type: 'object', additionalProperties: false } as const;
const anyObject = { type: 'object' } as const;
const scope = { type: 'string', enum: ['global', 'project'] } as const;
const failed = {
  type: 'object',
  properties: { message: { type: 'string' } },
  required: ['message'],
  additionalProperties: false,
} as const;

export const Market = Rpc.define({
  id: 'opendock',
  methods: {
    /** Every listed plugin plus the categories, in the user's language. */
    catalog: {
      input: { type: 'object', properties: { locale: { type: 'string' }, refresh: { type: 'boolean' } }, additionalProperties: false },
      output: anyObject,
      errors: { unavailable: failed },
    },
    /** One plugin in full, with how to install it. */
    plugin: {
      input: {
        type: 'object',
        properties: { name: { type: 'string' }, locale: { type: 'string' }, readme: { type: 'boolean' } },
        required: ['name'],
        additionalProperties: false,
      },
      output: anyObject,
      errors: { unavailable: failed },
    },
    /** One author and every plugin they publish. */
    author: {
      input: { type: 'object', properties: { login: { type: 'string' }, locale: { type: 'string' } }, required: ['login'], additionalProperties: false },
      output: anyObject,
      errors: { unavailable: failed },
    },
    /** Pictures for the Desktop page (avatars, README images) as data URLs: Desktop does not fetch them itself. */
    images: {
      input: {
        type: 'object',
        properties: { urls: { type: 'array', items: { type: 'string' }, maxItems: 40 } },
        required: ['urls'],
        additionalProperties: false,
      },
      output: anyObject,
    },
    /** Package plugins OpenCode has loaded, and those this project's config lists. */
    installed: {
      input: empty,
      output: {
        type: 'object',
        properties: { plugins: { type: 'array', items: anyObject } },
        required: ['plugins'],
      },
    },
    install: {
      input: {
        type: 'object',
        properties: { name: { type: 'string' }, scope },
        required: ['name', 'scope'],
        additionalProperties: false,
      },
      output: anyObject,
      errors: { failed },
    },
    remove: {
      input: {
        type: 'object',
        properties: { name: { type: 'string' }, target: { type: 'string' }, scope },
        required: ['name', 'scope'],
        additionalProperties: false,
      },
      output: anyObject,
      errors: { failed },
    },
  },
  events: {},
});
