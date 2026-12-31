import { readFileSync, statSync } from "node:fs";
import { createServer, type Server } from "node:http";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../..");
const TYPES: Record<string, string> = { ".js": "text/javascript", ".css": "text/css", ".webm": "video/webm" };

/** Serves the repo's files, and an empty page at `/`. Safari only plays video from a server that sends ranges */
export async function serveRepo(): Promise<{ url: string; server: Server }> {
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://localhost");
    if (pathname === "/") {
      response.setHeader("content-type", "text/html");
      response.end(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><body></body>`);
      return;
    }
    const file = path.join(ROOT, pathname);
    if (!file.startsWith(ROOT) || !statSync(file, { throwIfNoEntry: false })?.isFile()) {
      response.writeHead(404).end();
      return;
    }
    const body = readFileSync(file);
    response.setHeader("content-type", TYPES[path.extname(file)] ?? "application/octet-stream");
    response.setHeader("accept-ranges", "bytes");
    const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? "");
    if (!range) return void response.end(body);
    const from = Number(range[1]);
    const to = Math.min(range[2] ? Number(range[2]) : Infinity, body.length - 1);
    response.writeHead(206, { "content-range": `bytes ${from}-${to}/${body.length}` });
    response.end(body.subarray(from, to + 1));
  });
  await new Promise<void>((resolve) => server.listen(0, "localhost", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("The test server has no port");
  return { url: `http://localhost:${address.port}`, server };
}
