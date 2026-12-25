import { createServer } from "node:https";
import { request } from "node:http";
import { readFileSync } from "node:fs";

const server = createServer({
  key: readFileSync("/tmp/remsy-local.key"),
  cert: readFileSync("/tmp/remsy-local.crt")
}, (incoming, outgoing) => {
  const upstream = request({
    hostname: "127.0.0.1",
    port: 3000,
    path: incoming.url,
    method: incoming.method,
    headers: { ...incoming.headers, host: "127.0.0.1:3000" }
  }, (response) => {
    outgoing.writeHead(response.statusCode || 502, response.headers);
    response.pipe(outgoing);
  });
  upstream.on("error", () => {
    if (!outgoing.headersSent) outgoing.writeHead(502);
    outgoing.end("Local application proxy error.");
  });
  incoming.pipe(upstream);
});
server.listen(3443, "127.0.0.1");
