import { createHash } from "node:crypto";

export function parseBearer(header) {
  if (typeof header !== "string" || header.length === 0) return { status: "missing", token: "" };
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header);
  if (!match) return { status: "format", token: "" };
  return { status: "present", token: match[1] };
}

export function secretFingerprint(value) {
  if (typeof value !== "string" || value.length === 0) return "unavailable";
  return createHash("sha256").update(value, "utf8").digest("hex").slice(0, 8);
}
