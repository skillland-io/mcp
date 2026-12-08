import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createSkillServer } from "./server.js";
import type { SkillServerOptions } from "./types.js";

/**
 * Request handlers for a hosted endpoint on Web standard Request/Response (Next.js route handlers,
 * Cloudflare Workers, Deno, Bun, Hono). This is what serves https://skillland.io/mcp.
 *
 * Streamable HTTP, stateless, no sign-in: each POST gets a new server and transport, and the answer
 * comes back as plain JSON, so nothing is kept between requests. There is no server-to-client
 * stream, so GET and DELETE return 405. CORS is open so browser-based clients can call it.
 */
export interface HttpHandlerOptions {
  /** Server options, or a function of the request (for per-request counting). */
  server: SkillServerOptions | ((req: Request) => SkillServerOptions);
  /** Where a browser that opens the endpoint URL is sent. Default `<siteUrl>/tools/mcp`. */
  docsUrl?: string;
  /** Largest request body in bytes. Default 1 MB. */
  maxRequestBodySize?: number;
}

export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, Mcp-Protocol-Version",
};

function withCors(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS_HEADERS)) headers.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

const notAllowed = () =>
  withCors(
    Response.json(
      { jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed. This MCP server is stateless: send JSON-RPC requests with POST." }, id: null },
      { status: 405, headers: { Allow: "POST, OPTIONS" } },
    ),
  );

export function createHttpHandlers(options: HttpHandlerOptions) {
  const serverOptions = (req: Request) => (typeof options.server === "function" ? options.server(req) : options.server);

  async function POST(req: Request): Promise<Response> {
    const server = createSkillServer(serverOptions(req));
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
      maxRequestBodySize: options.maxRequestBodySize ?? 1024 * 1024,
    });
    await server.connect(transport);
    try {
      return withCors(await transport.handleRequest(req));
    } finally {
      // JSON responses are complete once handleRequest returns.
      void server.close();
    }
  }

  /** A browser opening the URL gets the docs page; an MCP client asking for a stream gets 405. */
  function GET(req: Request): Response {
    if ((req.headers.get("accept") ?? "").includes("text/html")) {
      const site = (typeof options.server === "function" ? undefined : options.server.siteUrl) ?? "https://skillland.io";
      return Response.redirect(new URL(options.docsUrl ?? `${site.replace(/\/+$/, "")}/tools/mcp`, req.url).toString(), 307);
    }
    return notAllowed();
  }

  const DELETE = (): Response => notAllowed();
  const OPTIONS = (): Response => new Response(null, { status: 204, headers: CORS_HEADERS });

  return { POST, GET, DELETE, OPTIONS };
}
