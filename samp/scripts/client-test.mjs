import test from 'node:test';
import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import { once } from 'node:events';
import { SampClient } from '../dist/client.js';

function makeInfoResponse() {
  const hostname = Buffer.from('Archantum Test');
  const gamemode = Buffer.from('Test Mode');
  const mapname = Buffer.from('San Andreas');
  const payload = Buffer.alloc(1 + 2 + 2 + 4 + hostname.length + 4 + gamemode.length + 4 + mapname.length);
  let offset = 0;
  payload.writeUInt8(0, offset++);
  payload.writeUInt16LE(1, offset); offset += 2;
  payload.writeUInt16LE(20, offset); offset += 2;
  payload.writeUInt32LE(hostname.length, offset); offset += 4;
  hostname.copy(payload, offset); offset += hostname.length;
  payload.writeUInt32LE(gamemode.length, offset); offset += 4;
  gamemode.copy(payload, offset); offset += gamemode.length;
  payload.writeUInt32LE(mapname.length, offset); offset += 4;
  mapname.copy(payload, offset);
  return Buffer.concat([Buffer.alloc(11), payload]);
}

test('SampClient resolves hostnames to IPv4 and cleans up timed-out query listeners', async () => {
  const server = dgram.createSocket('udp4');
  server.bind(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.equal(typeof address, 'object');

  let respond = false;
  let observedHeaderIp = '';
  server.on('message', (packet, remote) => {
    observedHeaderIp = Array.from(packet.subarray(4, 8)).join('.');
    if (respond && packet[10] === 'i'.charCodeAt(0)) {
      server.send(makeInfoResponse(), remote.port, remote.address);
    }
  });

  const client = new SampClient('localhost', address.port);
  try {
    await assert.rejects(client.getPlayers(), /SAMP Query Timeout/);
    assert.equal(client.socket.listenerCount('message'), 0);

    respond = true;
    const info = await client.getInfo();
    assert.equal(info.hostname, 'Archantum Test');
    assert.equal(info.gamemode, 'Test Mode');
    assert.equal(info.mapname, 'San Andreas');
    assert.equal(observedHeaderIp, '127.0.0.1');
  } finally {
    client.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
