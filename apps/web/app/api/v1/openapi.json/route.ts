import { json } from '@/lib/api';
import { APP_VERSION } from '@/lib/version';

/** OpenAPI description of /api/v1, public so an agent can read it before it has a key. */
export function GET(req: Request) {
  const origin = new URL(req.url).origin;
  const decided = { type: 'object', properties: { id: { type: 'string' }, decision: { type: 'string' } } };
  const err = { description: 'Error', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } };
  const errors = { '400': err, '401': err, '403': err, '404': err, '409': err, '429': err };
  const list = (summary: string, extra: object[] = []) => ({
    summary,
    parameters: [
      { name: 'q', in: 'query', schema: { type: 'string' }, description: 'Filter by name or description.' },
      { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
      { name: 'pageSize', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 } },
      ...extra,
    ],
    responses: { '200': { description: 'One page of the queue, most downloaded first (oldest first for submissions and requests).' }, ...errors },
  });
  const pluginDecisions = {
    type: 'object',
    required: ['decisions'],
    properties: {
      decisions: {
        type: 'array',
        minItems: 1,
        maxItems: 500,
        items: { type: 'object', required: ['name', 'isPlugin'], properties: { name: { type: 'string', description: 'npm package name' }, isPlugin: { type: 'boolean' } } },
      },
    },
  };
  return json({
    openapi: '3.1.0',
    info: {
      title: 'OpenDock review API',
      version: APP_VERSION,
      description: [
        'Lets a script or agent work through the OpenDock review queues that Jev (the classifier) could not settle.',
        'Authenticate with `Authorization: Bearer odk_…`; an admin creates keys under Settings → API keys. 120 requests a minute per key.',
        'Decisions take effect on the public site right away and are recorded in the audit log with the key name.',
        'Queues: plugins (is this package an OpenCode plugin?), categories (which category fits?), excluded (packages Jev hid as not plugins: confirm or restore),',
        'submissions (packages maintainers submitted) and category-requests (maintainers asking for another category).',
        'Read a package before deciding: its description, README (`readme=1`), npm page and repository. Leave items you are unsure about in the queue.',
      ].join(' '),
    },
    servers: [{ url: origin }],
    security: [{ apiKey: [] }],
    components: {
      securitySchemes: { apiKey: { type: 'http', scheme: 'bearer', description: 'An OpenDock API key (odk_…).' } },
      schemas: { Error: { type: 'object', properties: { error: { type: 'string' } } } },
    },
    paths: {
      '/api/v1/review': { get: { summary: 'Pending items per queue', responses: { '200': { description: 'Counts and paths' }, ...errors } } },
      '/api/v1/categories': { get: { summary: 'Category ids for decisions', responses: { '200': { description: 'Categories' }, ...errors } } },
      '/api/v1/review/plugins': {
        get: list('Packages Jev could not classify as OpenCode plugin or not', [{ name: 'readme', in: 'query', schema: { type: 'string', enum: ['1'] }, description: 'Include the README (first 6000 characters).' }]),
        post: { summary: 'Decide whether packages are OpenCode plugins', requestBody: { required: true, content: { 'application/json': { schema: pluginDecisions } } }, responses: { '200': { description: 'Applied' }, ...errors } },
      },
      '/api/v1/review/excluded': {
        get: list('Packages Jev hid as not plugins'),
        post: { summary: 'isPlugin true restores a package, false keeps it hidden', requestBody: { required: true, content: { 'application/json': { schema: pluginDecisions } } }, responses: { '200': { description: 'Applied' }, ...errors } },
      },
      '/api/v1/review/categories': {
        get: list('Plugins whose category Jev was unsure about', [{ name: 'readme', in: 'query', schema: { type: 'string', enum: ['1'] } }]),
        post: {
          summary: 'Set each plugin’s category (keeping the current one also settles it)',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['decisions'],
                  properties: {
                    decisions: {
                      type: 'array',
                      minItems: 1,
                      maxItems: 500,
                      items: { type: 'object', required: ['name', 'category'], properties: { name: { type: 'string' }, category: { type: 'string', description: 'A category id from /api/v1/categories' } } },
                    },
                  },
                },
              },
            },
          },
          responses: { '200': { description: 'Applied' }, ...errors },
        },
      },
      '/api/v1/review/submissions': { get: list('Packages maintainers submitted, waiting for review') },
      '/api/v1/review/submissions/{id}': {
        post: {
          summary: 'Accept (list it, optionally in another category) or reject a submission',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['decision'], properties: { decision: { type: 'string', enum: ['accept', 'reject'] }, category: { type: 'string' } } } } } },
          responses: { '200': { description: 'Decided', content: { 'application/json': { schema: decided } } }, ...errors },
        },
      },
      '/api/v1/review/category-requests': { get: list('Maintainers asking to move their plugin to another category') },
      '/api/v1/review/category-requests/{id}': {
        post: {
          summary: 'Accept (move the plugin) or reject a category request',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['decision'], properties: { decision: { type: 'string', enum: ['accept', 'reject'] } } } } } },
          responses: { '200': { description: 'Decided', content: { 'application/json': { schema: decided } } }, ...errors },
        },
      },
    },
  });
}
