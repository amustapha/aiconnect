// Publishes the bookshop's MCP Server Card and AI Catalog so apps that open the page can discover `/api/mcp`
// without site-specific configuration. The documents follow SEP-2127 and the MCP Server Card schema.

export const MCP_PATH = '/api/mcp';
export const SERVER_CARD_PATH = '/mcp/server-card';
export const AI_CATALOG_PATH = '/.well-known/ai-catalog.json';
export const SERVER_CARD_TYPE = 'application/mcp-server-card+json';
export const AI_CATALOG_TYPE = 'application/ai-catalog+json';

const SERVER_CARD_SCHEMA = 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json';

function forwardedProto(request) {
  const header = request.headers?.['x-forwarded-proto'];
  if (typeof header !== 'string') {
    return null;
  }
  const first = header.split(',')[0].trim().toLowerCase();
  return first === 'https' || first === 'http' ? first : null;
}

// The origin used to build the card's full Streamable HTTP endpoint URL. A malformed or missing Host header
// falls back to localhost on the example's port so the card always holds a valid URL.
export function requestOrigin(request, fallbackPort = 7107) {
  const scheme = request.socket?.encrypted || forwardedProto(request) === 'https' ? 'https' : 'http';
  const host = typeof request.headers?.host === 'string' ? request.headers.host.trim() : '';
  if (host) {
    try {
      return new URL(`${scheme}://${host}`).origin;
    } catch {
      // Fall through to the local fallback below.
    }
  }
  return `http://localhost:${fallbackPort}`;
}

export function serverCard(origin) {
  return {
    $schema: SERVER_CARD_SCHEMA,
    name: 'bookshop',
    title: 'Bookshop',
    version: '0.1.0',
    description: "Search the bookshop's catalog by mood and page length.",
    remotes: [{ type: 'streamable-http', url: new URL(MCP_PATH, origin).href }],
  };
}

export function aiCatalog() {
  return {
    specVersion: '1.0',
    entries: [
      {
        identifier: 'urn:air:bookshop:mcp:catalog',
        type: SERVER_CARD_TYPE,
        url: SERVER_CARD_PATH,
      },
    ],
  };
}

// Answers GET and HEAD for the Server Card and AI Catalog, and 405 for other methods on those paths.
// Returns true when this handler has answered the request.
export function serveDiscovery(request, response, pathname, fallbackPort = 7107) {
  let contentType;
  let document;
  if (pathname === SERVER_CARD_PATH) {
    contentType = SERVER_CARD_TYPE;
    document = serverCard(requestOrigin(request, fallbackPort));
  } else if (pathname === AI_CATALOG_PATH) {
    contentType = AI_CATALOG_TYPE;
    document = aiCatalog();
  } else {
    return false;
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return true;
  }

  const body = `${JSON.stringify(document, null, 2)}\n`;
  response.writeHead(200, { 'content-type': `${contentType}; charset=utf-8` });
  if (request.method === 'HEAD') {
    response.end();
  } else {
    response.end(body);
  }
  return true;
}
