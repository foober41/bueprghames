/* ---------- Settings storage ---------- */
const defaults = {
  theme: "midnight",
  engine: "https://duckduckgo.com/?q=%s",
  clock24: false,
  showSeconds: false,
  animate: true,
  shooting: true,
};
let settings = { ...defaults };
try { Object.assign(settings, JSON.parse(localStorage.getItem("nova-settings") || "{}")); } catch {}
function save() {
  try { localStorage.setItem("nova-settings", JSON.stringify(settings)); } catch {}
}

const $ = (id) => document.getElementById(id);

/* ---------- Themes ---------- */
const themes = [
  { id: "midnight", name: "Midnight", bg: "linear-gradient(135deg,#000,#111)" },
  { id: "galaxy", name: "Galaxy", bg: "linear-gradient(135deg,#120a2e,#7c3aed 60%,#0ea5e9)" },
  { id: "nebula", name: "Nebula", bg: "linear-gradient(135deg,#2a0a2e,#ec4899 55%,#a855f7)" },
  { id: "aurora", name: "Aurora", bg: "linear-gradient(135deg,#04232a,#10b981 55%,#22d3ee)" },
  { id: "supernova", name: "Supernova", bg: "linear-gradient(135deg,#2b0d02,#f97316 55%,#facc15)" },
  { id: "deepspace", name: "Deep Space", bg: "linear-gradient(135deg,#000,#1e293b 60%,#475569)" },
];

function applyTheme(id) {
  document.body.dataset.theme = id;
  settings.theme = id;
  document.querySelectorAll(".theme-card").forEach((c) => c.classList.toggle("active", c.dataset.id === id));
  save();
}

themes.forEach((t) => {
  const card = document.createElement("button");
  card.className = "theme-card";
  card.dataset.id = t.id;
  card.style.background = t.bg;
  card.textContent = t.name;
  card.onclick = () => applyTheme(t.id);
  $("themes").appendChild(card);
});
applyTheme(settings.theme);

/* ---------- Settings panel ---------- */
const panel = $("settings");
const overlay = $("overlay");
function openSettings() { panel.classList.add("open"); overlay.hidden = false; }
function closeSettings() { panel.classList.remove("open"); overlay.hidden = true; }
$("settingsBtn").onclick = openSettings;
$("settingsBtn2").onclick = openSettings;
$("closeSettings").onclick = closeSettings;
overlay.onclick = closeSettings;
document.addEventListener("keydown", (e) => e.key === "Escape" && closeSettings());

$("engine").value = settings.engine;
$("engine").onchange = (e) => { settings.engine = e.target.value; save(); };
for (const key of ["clock24", "showSeconds", "animate", "shooting"]) {
  $(key).checked = settings[key];
  $(key).onchange = (e) => { settings[key] = e.target.checked; save(); tick(); };
}

/* ---------- Clock ---------- */
function tick() {
  const now = new Date();
  const opts = { hour: "numeric", minute: "2-digit", hour12: !settings.clock24 };
  if (settings.showSeconds) opts.second = "2-digit";
  $("time").textContent = now.toLocaleTimeString([], opts);
  $("date").textContent = now.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
  $("barTime").textContent = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: !settings.clock24 });
}
tick();
setInterval(tick, 1000);

/* ---------- Shortcuts ---------- */
const icon = (d) => `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;
const shortcuts = [
  { name: "Google", url: "https://www.google.com", color: "#4285f4", label: "G" },
  { name: "YouTube", url: "https://www.youtube.com", color: "#ff3b3b", svg: icon("M10 15.5v-7l6 3.5-6 3.5Z") },
  { name: "GitHub", url: "https://github.com", color: "#e6edf3", svg: icon("M8 9 4 12l4 3M16 9l4 3-4 3M13.5 6l-3 12") },
  { name: "Discord", url: "https://discord.com/app", color: "#7c86ff", svg: icon("M4 5h16v11H9l-5 4V5Zm5 5.5a1 1 0 1 0 0 .01Zm6 0a1 1 0 1 0 0 .01Z") },
  { name: "Reddit", url: "https://www.reddit.com", color: "#ff6a2b", label: "r/" },
  { name: "Wikipedia", url: "https://www.wikipedia.org", color: "#cbd5e1", label: "W" },
];
shortcuts.forEach((s) => {
  const b = document.createElement("button");
  b.className = "shortcut";
  b.style.setProperty("--c", s.color);
  b.innerHTML = `<span class="tile">${s.svg || s.label}</span>${s.name}`;
  b.onclick = () => go(s.url);
  $("shortcuts").appendChild(b);
});

/* ---------- Proxy ---------- */
const wispBase = (location.protocol === "https:" ? "wss" : "ws") + "://" + location.host + "/wisp/";
async function wispUrl() {
  try {
    const r = await fetch("/wisp-token", { cache: "no-store", credentials: "same-origin" });
    if (r.status === 401) { location.href = "/login"; throw new Error("Please log in again."); }
    const { token } = await r.json();
    return wispBase + "?t=" + encodeURIComponent(token);
  } catch (e) {
    if (e.message === "Please log in again.") throw e;
    return wispBase;
  }
}
const connection = typeof BareMux !== "undefined" ? new BareMux.BareMuxConnection("/baremux/worker.js") : null;
const frame = $("frame");

async function registerSW() {
  if (!("serviceWorker" in navigator)) throw new Error("Service workers aren't supported in this browser.");
  if (location.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(location.hostname)) {
    throw new Error("Service workers need HTTPS (or localhost).");
  }
  await navigator.serviceWorker.register("/sw.js", { scope: __uv$config.prefix });
}

function toUrl(input) {
  try { return new URL(input).toString(); } catch {}
  try {
    const url = new URL("https://" + input);
    if (url.hostname.includes(".") && !input.includes(" ")) return url.toString();
  } catch {}
  return settings.engine.replace("%s", encodeURIComponent(input));
}

async function go(input) {
  $("error").textContent = "";
  if (typeof __uv$config === "undefined" || typeof BareMux === "undefined") {
    $("error").textContent = "Proxy files didn't load. Press Ctrl+F5 to refresh.";
    return;
  }
  input = input.trim();
  if (!input) return;
  try {
    await registerSW();
    await connection.setTransport("/epoxy/index.mjs", [{ wisp: await wispUrl() }]);
    const url = toUrl(input);
    $("barInput").value = url;
    showLoader(url);
    frame.src = __uv$config.prefix + __uv$config.encodeUrl(url);
    $("home").hidden = true;
    $("browser").hidden = false;
  } catch (err) {
    $("error").textContent = err.message || String(err);
  }
}

$("form").addEventListener("submit", (e) => { e.preventDefault(); go($("address").value); });
$("barForm").addEventListener("submit", (e) => { e.preventDefault(); go($("barInput").value); });

let loaderTimer;
function showLoader(url) {
  const loader = $("loader");
  try { $("loadHost").textContent = new URL(url).hostname; } catch { $("loadHost").textContent = ""; }
  loader.hidden = false;
  loader.classList.remove("fade");
  $("loading").classList.add("on");
  clearTimeout(loaderTimer);
  loaderTimer = setTimeout(hideLoader, 15000); // never get stuck on the loader
}
function hideLoader() {
  clearTimeout(loaderTimer);
  $("loading").classList.remove("on");
  const loader = $("loader");
  loader.classList.add("fade");
  setTimeout(() => { if (loader.classList.contains("fade")) loader.hidden = true; }, 400);
}

frame.addEventListener("load", () => {
  if (frame.src === "about:blank" || !frame.src) return;
  hideLoader();
  try {
    frame.contentWindow.addEventListener("beforeunload", () => showLoader(""));
  } catch {}
  try {
    const path = frame.contentWindow.location.pathname + frame.contentWindow.location.search;
    if (path.startsWith(__uv$config.prefix)) {
      $("barInput").value = __uv$config.decodeUrl(path.slice(__uv$config.prefix.length));
    }
  } catch {}
});

$("homeBtn").onclick = () => {
  hideLoader();
  frame.src = "about:blank";
  $("browser").hidden = true;
  $("home").hidden = false;
  $("address").value = "";
  $("address").focus();
};
$("backBtn").onclick = () => { try { frame.contentWindow.history.back(); } catch {} };
$("fwdBtn").onclick = () => { try { frame.contentWindow.history.forward(); } catch {} };
$("reloadBtn").onclick = () => { try { showLoader($("barInput").value); frame.contentWindow.location.reload(); } catch {} };
$("fullBtn").onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else frame.requestFullscreen?.();
};

/* ---------- Starfield ---------- */
const canvas = $("stars");
const ctx = canvas.getContext("2d");
let stars = [], meteors = [], W, H, dpr;

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = canvas.width = innerWidth * dpr;
  H = canvas.height = innerHeight * dpr;
  canvas.style.width = innerWidth + "px";
  canvas.style.height = innerHeight + "px";
  const count = Math.floor((innerWidth * innerHeight) / 2500);
  stars = Array.from({ length: count }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    r: (Math.random() * 1.2 + 0.2) * dpr,
    a: Math.random(),
    s: Math.random() * 0.02 + 0.004,
    z: Math.random() * 0.25 + 0.05,
  }));
}
resize();
addEventListener("resize", resize);

let mouseX = 0, mouseY = 0;
addEventListener("mousemove", (e) => {
  mouseX = (e.clientX / innerWidth - 0.5) * 30;
  mouseY = (e.clientY / innerHeight - 0.5) * 30;
});

function draw() {
  const rgb = getComputedStyle(document.body).getPropertyValue("--star").trim() || "255,255,255";
  ctx.clearRect(0, 0, W, H);
  for (const st of stars) {
    if (settings.animate) {
      st.a += st.s;
      st.x -= st.z * dpr;
      if (st.x < 0) st.x = W;
    }
    const alpha = 0.35 + Math.abs(Math.sin(st.a)) * 0.65;
    ctx.fillStyle = `rgba(${rgb},${alpha})`;
    ctx.beginPath();
    ctx.arc(st.x + mouseX * st.z * 4, st.y + mouseY * st.z * 4, st.r, 0, Math.PI * 2);
    ctx.fill();
  }

  if (settings.shooting && settings.animate && Math.random() < 0.006) {
    meteors.push({ x: Math.random() * W, y: Math.random() * H * 0.4, vx: -(8 + Math.random() * 6) * dpr, vy: (4 + Math.random() * 3) * dpr, life: 1 });
  }
  meteors = meteors.filter((m) => m.life > 0);
  for (const m of meteors) {
    const grad = ctx.createLinearGradient(m.x, m.y, m.x - m.vx * 10, m.y - m.vy * 10);
    grad.addColorStop(0, `rgba(${rgb},${m.life})`);
    grad.addColorStop(1, `rgba(${rgb},0)`);
    ctx.strokeStyle = grad;
    ctx.lineWidth = 1.6 * dpr;
    ctx.beginPath();
    ctx.moveTo(m.x, m.y);
    ctx.lineTo(m.x - m.vx * 10, m.y - m.vy * 10);
    ctx.stroke();
    m.x += m.vx; m.y += m.vy; m.life -= 0.018;
  }

  if (!$("browser").hidden) return setTimeout(() => requestAnimationFrame(draw), 500);
  requestAnimationFrame(draw);
}
draw();
