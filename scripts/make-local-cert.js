// Makes (or renews) the private certificate the HTTPS door uses, so a phone can open the POS
// over https and use its camera. Uses OpenSSL (it comes with Git for Windows). Nothing is downloaded.
//
//   npm run local-cert
//
// First run: makes a private "BillMaster Local CA" and a certificate for this computer's
// network addresses. Later runs (for example after the computer gets a new address) only make a
// new certificate. The phone keeps trusting it, as long as the CA key in local-https/ is kept.
//
// The HTTPS door also uses this file by itself: when the computer joins a new network (for example a
// phone hotspot), the door makes a new certificate for the new address, with no command to type.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const root = path.join(__dirname, "..");
const dir = path.join(root, "local-https");
const publicDir = path.join(root, "public", "certs");
const posix = p => p.replace(/\\/g, "/");
const file = name => path.join(dir, name);
const MAX_KEPT = 12; // addresses remembered in the certificate

function findOpenssl() {
  const candidates = [
    "openssl",
    "C:/Program Files/Git/mingw64/bin/openssl.exe",
    "C:/Program Files/Git/usr/bin/openssl.exe",
    "C:/Program Files (x86)/Git/usr/bin/openssl.exe",
  ];
  for (const candidate of candidates) {
    try {
      execFileSync(candidate, ["version"], { stdio: "ignore" });
      return candidate;
    } catch {}
  }
  throw new Error("OpenSSL was not found. Install Git for Windows (it includes OpenSSL), then run this again.");
}

const VIRTUAL = /vethernet|vmware|virtualbox|hyper-v|wsl|docker|loopback|bluetooth|tailscale|zerotier/i;
const PRIVATE = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/;

/** The private network addresses of this computer right now. */
function currentAddresses() {
  const found = new Set();
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    if (VIRTUAL.test(name)) continue;
    for (const item of list ?? []) if (item.family === "IPv4" && !item.internal && PRIVATE.test(item.address)) found.add(item.address);
  }
  return [...found];
}

/** The addresses the current certificate was made for (empty when there is none). */
function certificateAddresses() {
  try {
    const list = JSON.parse(fs.readFileSync(file("server.ips.json"), "utf8"));
    return Array.isArray(list) ? list.filter(ip => /^\d+\.\d+\.\d+\.\d+$/.test(ip)) : [];
  } catch {
    return [];
  }
}

/**
 * Makes the certificate authority (once) and a certificate for this computer's addresses.
 * Addresses used before stay in the certificate, so going back to an old network keeps working.
 * Returns the addresses in the certificate.
 */
function makeCertificate(extra = []) {
  const openssl = findOpenssl();
  const run = args => execFileSync(openssl, args, { stdio: ["ignore", "pipe", "pipe"], cwd: dir });
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(publicDir, { recursive: true });

  // 1. The shop's own certificate authority (made once). It may only vouch for local addresses.
  if (!fs.existsSync(file("ca.key")) || !fs.existsSync(file("ca.crt"))) {
    fs.writeFileSync(
      file("ca.cnf"),
      `[req]
distinguished_name = dn
prompt = no
x509_extensions = v3_ca
[dn]
CN = BillMaster Local CA
O = BillMaster shop network
[v3_ca]
basicConstraints = critical, CA:true, pathlen:0
keyUsage = critical, keyCertSign, cRLSign
subjectKeyIdentifier = hash
nameConstraints = critical, permitted;IP:192.168.0.0/255.255.0.0, permitted;IP:10.0.0.0/255.0.0.0, permitted;IP:172.16.0.0/255.240.0.0, permitted;IP:127.0.0.0/255.0.0.0, permitted;DNS:localhost
`
    );
    run(["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", "ca.key", "-out", "ca.crt", "-days", "1825", "-sha256", "-config", "ca.cnf"]);
    console.log("Made the shop certificate authority (valid 5 years).");
  }

  // 2. A certificate for this computer's addresses (now, plus the ones used before).
  const now = currentAddresses();
  const ips = [...new Set([...now, ...extra.filter(ip => PRIVATE.test(ip)), ...certificateAddresses()])].slice(0, MAX_KEPT);
  const alt = ["DNS.1 = localhost", "IP.1 = 127.0.0.1", ...ips.map((ip, i) => `IP.${i + 2} = ${ip}`)].join("\n");
  fs.writeFileSync(
    file("server.cnf"),
    `[req]
distinguished_name = dn
prompt = no
[dn]
CN = BillMaster POS
`
  );
  fs.writeFileSync(
    file("server.ext"),
    `basicConstraints = critical, CA:false
keyUsage = critical, digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth
subjectAltName = @alt
[alt]
${alt}
`
  );
  run(["req", "-new", "-newkey", "rsa:2048", "-nodes", "-keyout", "server.key", "-out", "server.csr", "-config", "server.cnf"]);
  run(["x509", "-req", "-in", "server.csr", "-CA", "ca.crt", "-CAkey", "ca.key", "-CAcreateserial", "-out", "server.crt", "-days", "825", "-sha256", "-extfile", "server.ext"]);
  fs.rmSync(file("server.csr"), { force: true });
  fs.writeFileSync(file("server.ips.json"), JSON.stringify(ips));

  // 3. The CA's public certificate, for the phone to download. The keys never go in public/.
  fs.copyFileSync(file("ca.crt"), path.join(publicDir, "billmaster-local-ca.crt"));
  // The same certificate in the other common file format (.cer). Some phones accept only one of them.
  run(["x509", "-in", "ca.crt", "-outform", "der", "-out", path.join(publicDir, "billmaster-local-ca.cer")]);

  // 4. Keep the keys private to this Windows user.
  if (process.platform === "win32") {
    try {
      execFileSync("icacls", [dir, "/inheritance:r", "/grant:r", `${process.env.USERNAME}:(OI)(CI)F`, "SYSTEM:(OI)(CI)F"], { stdio: "ignore" });
    } catch {}
  }
  return ips;
}

module.exports = { makeCertificate, currentAddresses, certificateAddresses };

if (require.main === module) {
  try {
    // Extra addresses can be added by hand: node scripts/make-local-cert.js 192.168.0.50
    const extra = process.argv.slice(2).filter(a => /^\d+\.\d+\.\d+\.\d+$/.test(a));
    const ips = makeCertificate(extra);
    console.log(`Certificate ready for: localhost, 127.0.0.1${ips.map(ip => ", " + ip).join("")}`);
    console.log(`Phone downloads the shop certificate from: http://<this computer>:3000/certs/billmaster-local-ca.crt`);
    console.log(`Keys are in ${posix(dir)} (private). Do not copy ca.key anywhere.`);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
