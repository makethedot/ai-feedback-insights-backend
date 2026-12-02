// A shared password on the API (MTD-1960): the portal shows customers'
// conversations, so it is no longer left open. The frontend sends the
// password as `x-portal-password`. Set PORTAL_PASSWORD; with none set the API
// stays open, as before, and says so at startup.
//
// To check with the CTO: a shared password is a stopgap; Auth0 login (as in
// the app) is the fuller answer.

import { timingSafeEqual, createHash } from "crypto";
import type { RequestHandler } from "express";

const digest = (value: string) => createHash("sha256").update(value).digest();

export function requirePortalPassword(): RequestHandler {
  const password = process.env.PORTAL_PASSWORD;
  if (!password) {
    console.warn(
      "PORTAL_PASSWORD is not set: the feedback API is open to anyone who can reach it.",
    );
    return (_req, _res, next) => next();
  }
  const expected = digest(password);
  return (req, res, next) => {
    if (req.method === "OPTIONS") return next();
    const given = req.header("x-portal-password") ?? "";
    if (timingSafeEqual(digest(given), expected)) return next();
    res.status(401).json({ error: "Password required", code: "PASSWORD" });
  };
}
