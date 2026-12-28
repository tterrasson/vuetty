/**
 * Tests for the debug server, over real HTTP and WebSocket connections
 */

import { afterEach, beforeEach, describe, expect, jest, mock, test } from 'bun:test';
import { DebugServer } from '../../src/debug/DebugServer.js';
import { createNodeTree, nextTick } from '../helpers/test-utils.js';

let servers = [];
let sockets = [];

function createServer(config = {}) {
  const server = new DebugServer({
    port: 0, // any free port
    captureConsole: false,
    memoryStatsIntervalMs: 0,
    ...config
  });
  servers.push(server);
  return server;
}

async function startServer(config) {
  const server = createServer(config);
  await server.start();
  return server;
}

const urlOf = (server, protocol = 'http') => `${protocol}://localhost:${server.server.port}`;

/** Connect a client; next() resolves with each message, in order */
function connect(server) {
  const socket = new WebSocket(urlOf(server, 'ws'));
  sockets.push(socket);

  const received = [];
  const waiting = [];
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (waiting.length > 0) waiting.shift()(message);
    else received.push(message);
  };

  return {
    socket,
    next: () => received.length > 0
      ? Promise.resolve(received.shift())
      : new Promise(resolve => waiting.push(resolve))
  };
}

afterEach(() => {
  sockets.forEach(socket => socket.close());
  servers.forEach(server => server.stop());
  sockets = [];
  servers = [];
});

describe('HTTP', () => {
  test('serves the interface and its assets', async () => {
    const server = await startServer();

    for (const [path, type] of [['/', 'text/html'], ['/debug.js', 'javascript'], ['/debug.css', 'text/css']]) {
      const response = await fetch(urlOf(server) + path);
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toContain(type);
      expect((await response.text()).length).toBeGreaterThan(0);
    }
  });

  test('serves nothing else', async () => {
    const server = await startServer();
    const response = await fetch(`${urlOf(server)}/DebugServer.js`);

    expect(response.status).toBe(404);
    expect(await response.text()).toContain('/DebugServer.js');
  });
});

describe('WebSocket', () => {
  test('a client gets the current state, then the events', async () => {
    const server = await startServer();
    server.setVuettyInstance({ viewport: { terminalWidth: 80 } });
    server.captureEvent('before', { a: 1 });

    const client = connect(server);
    const init = await client.next();
    expect(init.type).toBe('init');
    expect(init.data.viewport.terminalWidth).toBe(80);
    expect(init.data.buffer.map(event => event.type)).toEqual(['debug.server.started', 'before']);

    server.captureEvent('after', { b: 2 });
    expect(await client.next()).toMatchObject({ type: 'after', data: { b: 2 } });
  });

  test('a client can clear the events, invalid messages are ignored', async () => {
    const server = await startServer();
    const client = connect(server);
    await client.next();

    client.socket.send('not json');
    client.socket.send(JSON.stringify({ type: 'clear' }));

    expect(await client.next()).toEqual({ type: 'cleared', data: {} });
    expect(server.eventBuffer).toEqual([]);
  });

  test('a client failing to receive is dropped', () => {
    const server = createServer();
    const broken = { send: () => { throw new Error('closed'); } };
    const working = { send: mock(() => {}) };
    server.clients.add(broken).add(working);

    server.captureEvent('event', {});

    expect([...server.clients]).toEqual([working]);
    expect(working.send).toHaveBeenCalledTimes(1);
    server.clients.clear();
  });
});

describe('Events', () => {
  test('are copied, and never fail on circular data', () => {
    const server = createServer();
    const data = { list: [1] };
    const circular = {};
    circular.self = circular;

    server.captureEvent('copied', data);
    data.list.push(2);
    server.captureEvent('circular', circular);
    server.captureEvent('primitive', 'text');

    expect(server.eventBuffer.map(event => event.data))
      .toEqual([{ list: [1] }, { error: 'Serialization failed' }, 'text']);
  });

  test('only the latest ones are kept', () => {
    const server = createServer();
    for (let i = 0; i < 510; i++) server.captureEvent('event', i);

    expect(server.eventBuffer).toHaveLength(500);
    expect(server.eventBuffer[0].data).toBe(10);
  });

  test('a completed render sends the tree, at most once per interval', async () => {
    const server = createServer({ treeMaxDepth: 1 });
    const broadcast = mock(() => {});
    server.broadcast = broadcast;
    const rootContainer = createNodeTree('root', [createNodeTree('box', [createNodeTree('textbox')])]);

    for (let i = 0; i < 2; i++) {
      server.captureRenderComplete({ duration: 1, outputLength: 5, rootContainer });
    }
    while (!server.latestLayoutTree) await nextTick();

    expect(server.latestLayoutTree).toMatchObject({ type: 'root', children: [{ type: 'box', children: [] }] });
    expect(broadcast.mock.calls.map(([event]) => event.type))
      .toEqual(['render.complete', 'render.complete', 'layout.tree']);
  });
});

describe('Lifecycle', () => {
  test('starting twice keeps the same server', async () => {
    const server = await startServer();
    const { server: running } = server;

    await server.start();

    expect(server.server).toBe(running);
  });

  test('a port already in use is reported', async () => {
    const running = await startServer();

    await expect(createServer({ port: running.server.port }).start())
      .rejects.toThrow('Failed to start debug server');
  });

  test('stopping releases the port, the console and the buffers', async () => {
    const { log } = console;
    const server = await startServer({ captureConsole: true });
    const url = urlOf(server);
    console.log('captured');
    expect(server.eventBuffer.map(event => event.type)).toContain('console.log');

    server.stop();
    server.stop(); // no-op

    expect(console.log).toBe(log);
    expect(server.eventBuffer).toEqual([]);
    await expect(fetch(url)).rejects.toThrow();
  });
});

describe('Periodic tasks', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('memory stats are sent until stopped', () => {
    const server = createServer({ memoryStatsIntervalMs: 1000 });
    const getMemoryStats = mock(() => ({ timestamp: 1, heap: 2 }));

    server.startMemoryStats();
    server.startMemoryStats(); // no second timer
    jest.advanceTimersByTime(1000); // no instance yet
    server.setVuettyInstance({ getMemoryStats });
    jest.advanceTimersByTime(2000);
    server.stopMemoryStats();
    jest.advanceTimersByTime(5000);

    expect(getMemoryStats).toHaveBeenCalledTimes(2);
    expect(server.latestMemoryStats).toEqual({ timestamp: 1, heap: 2 });
  });

  test('the event buffer is trimmed until stopped', () => {
    const server = createServer();
    const fill = () => { for (let i = 0; i < 300; i++) server.captureEvent('event', i); };

    server.startCleanupInterval();
    fill();
    jest.advanceTimersByTime(30000);
    expect(server.eventBuffer).toHaveLength(200);
    expect(server.eventBuffer.at(-1).data).toBe(299);

    server.stopCleanupInterval();
    fill();
    jest.advanceTimersByTime(30000);
    expect(server.eventBuffer).toHaveLength(500);
  });
});
