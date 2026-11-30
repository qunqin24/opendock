import test from 'node:test';
import assert from 'node:assert/strict';

import { parseAnalyticsInput } from '../../apps/web/lib/analytics-input.ts';

const SNIPPET = '<script defer src="https://umami.qunqin.org/script.js" data-website-id="a6924da9-0ce0-4394-9ed9-7739110b704b"></script>';

test('reads the URL and website ID from the pasted Umami snippet', () => {
  assert.deepEqual(parseAnalyticsInput({ snippet: SNIPPET, umamiDomains: ' www.opendock.net , opendock.net ' }), {
    umamiScriptUrl: 'https://umami.qunqin.org/script.js',
    umamiWebsiteId: 'a6924da9-0ce0-4394-9ed9-7739110b704b',
    umamiDomains: 'www.opendock.net,opendock.net',
  });
});

test('empty input turns analytics off; bad input is refused', () => {
  assert.deepEqual(parseAnalyticsInput({ umamiScriptUrl: '', umamiWebsiteId: '' }), { umamiScriptUrl: null, umamiWebsiteId: null, umamiDomains: null });
  assert.match(parseAnalyticsInput({ umamiScriptUrl: 'http://umami.example.com/script.js', umamiWebsiteId: 'a6924da9-0ce0-4394-9ed9-7739110b704b' }), /https/);
  assert.match(parseAnalyticsInput({ umamiScriptUrl: 'https://umami.example.com/script.js', umamiWebsiteId: '123' }), /UUID/);
  assert.match(parseAnalyticsInput({ snippet: SNIPPET, umamiDomains: 'https://www.opendock.net' }), /host names/);
});
