// Checks that the Web Components example publishes its MCP server for discovery through both a `<link rel="mcp">`
// Server Card and `/.well-known/ai-catalog.json`, and that both documents point at `/api/mcp`.

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  AI_CATALOG_PATH,
  AI_CATALOG_TYPE,
  MCP_PATH,
  SERVER_CARD_PATH,
  SERVER_CARD_TYPE,
  serveDiscovery,
} from './discovery.mjs';

function requestOf(method, headers = {}, socket = {}) {
  return { method, headers: { host: 'localhost:7107', ...headers }, socket };
}

function responseOf() {
  return {
    status: 0,
    headers: {},
    body: '',
    ended: false,
    writeHead(status, headers = {}) {
      this.status = status;
      Object.assign(this.headers, headers);
      return this;
    },
    end(chunk = '') {
      this.body += chunk;
      this.ended = true;
    },
  };
}

test('index.html links to the Server Card and the card points at /api/mcp', async () => {
  const html = await readFile(new URL('./index.html', import.meta.url), 'utf8');
  const match = html.match(/<link\s+rel="mcp"\s+href="([^"]+)"\s*\/?>/);
  assert.ok(match, 'index.html should contain <link rel="mcp" href="...">');
  assert.equal(match[1], SERVER_CARD_PATH);

  const response = responseOf();
  const handled = serveDiscovery(requestOf('GET'), response, match[1]);
  assert.equal(handled, true);
  assert.equal(response.status, 200);
  assert.equal(response.headers['content-type'], `${SERVER_CARD_TYPE}; charset=utf-8`);

  const card = JSON.parse(response.body);
  assert.equal(card.name, 'bookshop');
  assert.equal(typeof card.description, 'string');
  assert.ok(card.description.length > 0);
  assert.deepEqual(card.remotes, [{ type: 'streamable-http', url: `http://localhost:7107${MCP_PATH}` }]);
});

test('the AI Catalog links to the Server Card, which resolves to /api/mcp', () => {
  const catalogResponse = responseOf();
  assert.equal(serveDiscovery(requestOf('GET'), catalogResponse, AI_CATALOG_PATH), true);
  assert.equal(catalogResponse.status, 200);
  assert.equal(catalogResponse.headers['content-type'], `${AI_CATALOG_TYPE}; charset=utf-8`);

  const catalog = JSON.parse(catalogResponse.body);
  const entry = catalog.entries.find((item) => item.type === SERVER_CARD_TYPE);
  assert.ok(entry, 'AI Catalog should list an MCP Server Card entry');
  assert.equal(entry.url, SERVER_CARD_PATH);

  const cardResponse = responseOf();
  const cardPath = new URL(entry.url, 'https://shop.example').pathname;
  assert.equal(
    serveDiscovery(
      requestOf('GET', { host: 'shop.example', 'x-forwarded-proto': 'https' }),
      cardResponse,
      cardPath,
    ),
    true,
  );
  const card = JSON.parse(cardResponse.body);
  assert.deepEqual(card.remotes, [{ type: 'streamable-http', url: `https://shop.example${MCP_PATH}` }]);
});

test('discovery endpoints answer HEAD without a body, refuse POST with 405, and leave other paths alone', () => {
  const head = responseOf();
  assert.equal(serveDiscovery(requestOf('HEAD'), head, SERVER_CARD_PATH), true);
  assert.equal(head.status, 200);
  assert.equal(head.body, '');

  const post = responseOf();
  assert.equal(serveDiscovery(requestOf('POST'), post, AI_CATALOG_PATH), true);
  assert.equal(post.status, 405);
  assert.equal(post.headers.Allow, 'GET, HEAD');

  const other = responseOf();
  assert.equal(serveDiscovery(requestOf('GET'), other, MCP_PATH), false);
  assert.equal(other.ended, false);
});
