import { createHash, createHmac, timingSafeEqual } from "node:crypto";

// SHA-256 of the site password. To change the password, set the PASSWORD
// environment variable instead of editing this.
const DEFAULT_PASSWORD_HASH = "057def06ba30d83b924c6451e052eeed7d21a30a68e9d93f45ac7ad1784f93f7";

const sha256 = (s) => createHash("sha256").update(s).digest();
const passwordHash = process.env.PASSWORD
  ? sha256(process.env.PASSWORD)
  : Buffer.from(DEFAULT_PASSWORD_HASH, "hex");

// Secret used to sign login cookies. Set SESSION_SECRET to something random in production.
const secret = process.env.SESSION_SECRET || "bupert-" + passwordHash.toString("hex");

const COOKIE = "bupert_session";
const MAX_AGE = 30 * 24 * 60 * 60; // 30 days

function sign(value) {
  return createHmac("sha256", secret).update(value).digest("base64url");
}

export function makeToken() {
  const expires = String(Date.now() + MAX_AGE * 1000);
  return expires + "." + sign(expires);
}

export function validToken(token) {
  if (!token) return false;
  const [expires, sig] = token.split(".");
  if (!expires || !sig || Number(expires) < Date.now()) return false;
  const expected = Buffer.from(sign(expires));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

function getCookie(req, name) {
  const header = req.headers.cookie || "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

export function isAuthed(req) {
  return validToken(getCookie(req, COOKIE));
}

export function checkPassword(input) {
  const a = sha256(String(input || ""));
  return timingSafeEqual(a, passwordHash);
}

// Simple brute-force protection: 5 wrong tries per IP per 10 minutes.
const attempts = new Map();
export function tooManyAttempts(ip) {
  const now = Date.now();
  const rec = attempts.get(ip);
  if (!rec || now - rec.start > 10 * 60 * 1000) return false;
  return rec.count >= 5;
}
export function recordFailure(ip) {
  const now = Date.now();
  const rec = attempts.get(ip);
  if (!rec || now - rec.start > 10 * 60 * 1000) attempts.set(ip, { start: now, count: 1 });
  else rec.count++;
}
export function clearFailures(ip) {
  attempts.delete(ip);
}

export function loginCookie(req) {
  const secure = req.secure || req.headers["x-forwarded-proto"] === "https";
  return `${COOKIE}=${makeToken()}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

export function logoutCookie() {
  return `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`;
}
