// The HTTPS door: a small secure front for BillMaster, so a phone can use its camera.
//
//   npm run https-door          (BillMaster must be running on port 3000)
//
// It only adds the secure lock. Every request is passed on, unchanged, to BillMaster on
// http://127.0.0.1:3000. Nothing else is stored or changed here. Plain Node, no packages.
const fs = require("fs");
const http = require("http");
const https = require("https");
const net = require("net");
const os = require("os");
const path = require("path");

const { makeCertificate, currentAddresses, certificateAddresses } = require("./make-local-cert");

const PORT = Number(process.env.HTTPS_DOOR_PORT) || 3443;
const TARGET_PORT = Number(process.env.TARGET_PORT) || 3000;
const TARGET_HOST = "127.0.0.1";
const dir = path.join(__dirname, "..", "local-https");

let credentials;
try {
  credentials = { key: fs.readFileSync(path.join(dir, "server.key")), cert: fs.readFileSync(path.join(dir, "server.crt")) };
} catch {
  console.error("No certificate yet. Run:  npm run local-cert");
  process.exit(1);
}

const agent = new http.Agent({ keepAlive: true });

// A redirect from BillMaster must stay on https.
function keepSecure(location, host) {
  return typeof location === "string" && host && location.startsWith(`http://${host}`) ? "https://" + location.slice("http://".length) : location;
}

function forwardedFor(req) {
  const here = req.socket.remoteAddress || "";
  return req.headers["x-forwarded-for"] ? `${req.headers["x-forwarded-for"]}, ${here}` : here;
}

const server = https.createServer(credentials, (req, res) => {
  const headers = {
    ...req.headers,
    "x-forwarded-proto": "https",
    "x-forwarded-host": req.headers.host || "",
    "x-forwarded-for": forwardedFor(req),
  };
  const upstream = http.request(
    { host: TARGET_HOST, port: TARGET_PORT, method: req.method, path: req.url, headers, agent },
    reply => {
      const out = { ...reply.headers };
      if (out.location) out.location = keepSecure(out.location, req.headers.host);
      res.writeHead(reply.statusCode || 502, reply.statusMessage, out);
      reply.pipe(res); // streams as it arrives, so live connections (the phone scanner) are not held back
    }
  );
  upstream.on("error", () => {
    if (res.headersSent) return res.destroy();
    res.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
    res.end(`BillMaster is not running on port ${TARGET_PORT}. Start it, then reload this page.`);
  });
  res.on("close", () => upstream.destroy());
  req.pipe(upstream);
});

// The development server also keeps a web socket open for live reload.
server.on("upgrade", (req, socket, head) => {
  const upstream = net.connect(TARGET_PORT, TARGET_HOST, () => {
    let raw = `${req.method} ${req.url} HTTP/${req.httpVersion}\r\n`;
    for (let i = 0; i < req.rawHeaders.length; i += 2) raw += `${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`;
    raw += "x-forwarded-proto: https\r\n\r\n";
    upstream.write(raw);
    if (head && head.length) upstream.write(head);
    socket.pipe(upstream).pipe(socket);
  });
  upstream.on("error", () => socket.destroy());
  socket.on("error", () => upstream.destroy());
});

server.on("secureConnection", socket => socket.setNoDelay(true));
server.on("tlsClientError", () => {}); // a phone that does not trust the certificate yet

// When this computer joins a new network (for example a phone hotspot) it gets a new address. The
// certificate must name that address, so a new one is made (same shop authority: phones keep trusting it).
const WATCH_MS = Number(process.env.CERT_WATCH_MS) || 15000;
function renewIfNetworkChanged() {
  try {
    const known = certificateAddresses();
    const added = currentAddresses().filter(ip => !known.includes(ip));
    if (!added.length) return;
    makeCertificate();
    server.setSecureContext({ key: fs.readFileSync(path.join(dir, "server.key")), cert: fs.readFileSync(path.join(dir, "server.crt")) });
    console.log(`New network address: ${added.map(ip => `https://${ip}:${PORT}`).join(", ")} (certificate renewed)`);
  } catch (err) {
    console.error("Could not renew the certificate for the new address:", err.message);
  }
}
setInterval(renewIfNetworkChanged, WATCH_MS).unref();

server.listen(PORT, "0.0.0.0", () => {
  renewIfNetworkChanged();
  const ips = Object.values(os.networkInterfaces())
    .flat()
    .filter(i => i && i.family === "IPv4" && !i.internal)
    .map(i => i.address);
  console.log(`HTTPS door ready. BillMaster on port ${TARGET_PORT} is now also at:`);
  console.log(`  https://localhost:${PORT}`);
  for (const ip of ips) console.log(`  https://${ip}:${PORT}`);
});
