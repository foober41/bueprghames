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
  tooManyAttempts, recordFailure, clearFailures,
} from "./auth.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const publicPath = join(__dirname, "..", "public");
const loginPath = join(__dirname, "..", "login");

const app = express();
app.set("trust proxy", true);
app.use(express.urlencoded({ extended: false }));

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

// ---------- Everything else needs a login ----------
app.use((req, res, next) => {
  if (isAuthed(req)) return next();
  if (req.method === "GET" && req.accepts("html") && !req.path.includes(".")) {
    return res.redirect("/login");
  }
  res.status(401).send("Login required");
});

app.use(express.static(publicPath));
app.use("/uv/", express.static(uvPath));
app.use("/epoxy/", express.static(epoxyPath));
app.use("/baremux/", express.static(baremuxPath));

app.use((req, res) => res.status(404).sendFile(join(publicPath, "404.html")));

const server = createServer(app);

// Wisp does the actual proxying, so it is locked behind the login too.
server.on("upgrade", (req, socket, head) => {
  if (!isAuthed(req)) {
    socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
    return socket.destroy();
  }
  if (req.url.endsWith("/wisp/")) wisp.routeRequest(req, socket, head);
  else socket.end();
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
