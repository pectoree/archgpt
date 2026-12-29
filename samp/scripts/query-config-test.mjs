import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SAMP_QUERY_HOST,
  DEFAULT_SAMP_QUERY_PORT,
  resolveSampEndpoint,
} from '../dist/query-config.js';

test('uses the live deployment endpoint when the source mirror has no server.cfg', () => {
  assert.deepEqual(resolveSampEndpoint(), {
    host: DEFAULT_SAMP_QUERY_HOST,
    port: DEFAULT_SAMP_QUERY_PORT,
  });
});

test('environment settings override detected server.cfg settings', () => {
  assert.deepEqual(resolveSampEndpoint({
    detectedHost: '127.0.0.1',
    detectedPort: 7777,
    envHost: 'node.viancloud.my.id',
    envPort: '7801',
  }), { host: 'node.viancloud.my.id', port: 7801 });
});

test('explicit host:port query addresses override deployment defaults', () => {
  assert.deepEqual(resolveSampEndpoint({
    address: '127.0.0.1:7777',
    envHost: 'node.viancloud.my.id',
    envPort: '7801',
  }), { host: '127.0.0.1', port: 7777 });
});

test('rejects invalid query ports and malformed host strings', () => {
  assert.throws(() => resolveSampEndpoint({ envPort: '0' }), /between 1 and 65535/);
  assert.throws(() => resolveSampEndpoint({ address: 'host:notaport' }), /between 1 and 65535/);
  assert.throws(() => resolveSampEndpoint({ address: 'host:7777:extra' }), /host:port format/);
});
