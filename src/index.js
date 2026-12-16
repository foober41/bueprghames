import express from "express";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import { uvPath } from "@titaniumnetwork-dev/ultraviolet";
import { epoxyPath } from "@mercuryworkshop/epoxy-transport";
import { baremuxPath } from "@mercuryworkshop/bare-mux/node";
import { server as wisp } from "@mercuryworkshop/wisp-js/server";
import {
  isAuthed, checkPassword, loginCookie, logoutCookie,
  tooManyAttempts, recordFailure, clearFailures, makeToken, validToken,
} from "./auth.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const publicPath = join(__dirname, "..", "public");
const loginPath = join(__dirname, "..", "login");

const app = express();
app.set("trust proxy", true);
app.use(express.urlencoded({ extended: false }));

// Never let a CDN (like Bunny) cache responses: the site is behind a login.
app.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store, private");
  res.setHeader("Vary", "Cookie");
  next();
});

// Library files are open-source and public anyway; serving them without a
// login check means a CDN that drops cookies can't break them.
app.use("/uv/", express.static(join(publicPath, "uv")));
app.use("/uv/", express.static(uvPath));
app.use("/epoxy/", express.static(epoxyPath));
app.use("/baremux/", express.static(baremuxPath));
app.get("/sw.js", (req, res) => res.sendFile(join(publicPath, "sw.js")));

// ---------- Login (public) ----------
app.use("/login-assets/", express.static(loginPath));

app.get("/login", (req, res) => {
  if (isAuthed(req)) return res.redirect("/");
  res.sendFile(join(loginPath, "login.html"));
});

app.post("/login", (req, res) => {
  const ip = req.ip;
  if (tooManyAttempts(ip)) return res.redirect("/login?error=wait");
  if (checkPassword(req.body.password)) {
    clearFailures(ip);
    res.setHeader("Set-Cookie", loginCookie(req));
    return res.redirect("/");
  }
  recordFailure(ip);
  res.redirect("/login?error=wrong");
});

app.get("/logout", (req, res) => {
  res.setHeader("Set-Cookie", logoutCookie());
  res.redirect("/login");
});

// Short-lived pass for the proxy connection, in case the CDN drops cookies on WebSockets
app.get("/wisp-token", (req, res) => {
  if (!isAuthed(req)) return res.status(401).json({ error: "login required" });
  res.json({ token: makeToken() });
});

// ---------- Pages need a login ----------
app.use((req, res, next) => {
  if (isAuthed(req)) return next();
  const isPage = req.path === "/" || req.path.endsWith(".html") || !req.path.includes(".");
  if (req.method === "GET" && isPage) return res.redirect("/login");
  if (!isPage) return next(); // css/js for the home page are harmless on their own
  res.status(401).send("Login required");
});

app.use(express.static(publicPath));

app.use((req, res) => res.status(404).sendFile(join(publicPath, "404.html")));

const server = createServer(app);

// Wisp does the actual proxying, so it is locked behind the login too.
server.on("upgrade", (req, socket, head) => {
  const url = new URL(req.url, "http://x");
  if (!isAuthed(req) && !validToken(url.searchParams.get("t"))) {
    socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
    return socket.destroy();
  }
  if (url.pathname.endsWith("/wisp/")) {
    req.url = url.pathname;
    wisp.routeRequest(req, socket, head);
  } else socket.end();
});

const port = parseInt(process.env.PORT || "8080", 10);
server.listen(port, () => console.log(`Proxy running at http://localhost:${port}`));

function shutdown() {
  console.log("Shutting down...");
  server.close();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
