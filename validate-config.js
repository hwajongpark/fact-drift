#!/usr/bin/env node
// Validate fact-drift target configs before a run. Dependency-free.
//
// Usage: node validate-config.js <config.json> [<config.json> ...]
//
// Checks, per file:
//   - optional UTF-8 BOM is stripped before parsing
//   - top level is an object with a non-empty "targets" array
//   - no unknown top-level keys (keys starting with "$", like "$comment", are allowed)
//
// Checks, per target:
//   - id: string matching /^[a-z0-9][a-z0-9._-]*$/ (it becomes a baseline filename),
//     unique within the file, including case-insensitively
//   - url: http(s) URL
//   - extract: non-empty natural-language instruction
//   - citation scope: citation_files or citation_globs (non-empty string arrays of
//     relative paths: no absolute paths, no ".." segments); legacy doc_slug (string)
//     is accepted with a warning
//   - name, notes (optional): strings
//   - cadence (optional): "monthly" | "quarterly" | "semiannual"
//   - manual_check (optional): boolean
//   - listing_url (optional): http(s) URL on the same site as "url"
//   - no unknown keys ("$"-prefixed keys are allowed)
//
// Exit codes: 0 every file valid, 1 any file invalid, 2 usage or file read error.

"use strict";

const fs = require("fs");

const CADENCES = new Set(["monthly", "quarterly", "semiannual"]);
const ID_PATTERN = /^[a-z0-9][a-z0-9._-]*$/;

// Known keys, as documented in skills/fact-drift/SKILL.md.
const TOP_LEVEL_KEYS = new Set(["targets"]);
const TARGET_KEYS = new Set([
  "id",
  "name",
  "url",
  "extract",
  "citation_files",
  "citation_globs",
  "doc_slug",
  "notes",
  "cadence",
  "manual_check",
  "listing_url",
]);

// Second-level labels under a two-letter country TLD that act as public suffixes
// (go.kr, co.uk, com.au, ...). A small heuristic, not the full Public Suffix List.
const COUNTRY_SECOND_LEVELS = new Set([
  "ac", "co", "com", "edu", "go", "gov", "ne", "net", "or", "org", "re", "mil",
]);

function parseHttpUrl(value) {
  if (typeof value !== "string" || value.trim() === "") return null;
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }
  return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed : null;
}

function registrableHost(hostname) {
  const labels = hostname.toLowerCase().replace(/\.$/, "").split(".");
  if (labels.length <= 2) return labels.join(".");
  const tld = labels[labels.length - 1];
  const sld = labels[labels.length - 2];
  const take = tld.length === 2 && COUNTRY_SECOND_LEVELS.has(sld) ? 3 : 2;
  return labels.slice(-take).join(".");
}

function sameSite(a, b) {
  if (a.origin === b.origin) return true;
  return registrableHost(a.hostname) === registrableHost(b.hostname);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim() !== "";
}

function isNonEmptyStringArray(value) {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((entry) => isNonEmptyString(entry))
  );
}

// Returns a reason string when the path is unsafe, or null when it is fine.
function unsafePathReason(p) {
  if (p.startsWith("/") || p.startsWith("\\") || /^[A-Za-z]:/.test(p) || p.startsWith("~")) {
    return "must be relative to the project root, not absolute";
  }
  if (p.split(/[\\/]+/).some((segment) => segment === "..")) {
    return "must not contain a \"..\" segment";
  }
  return null;
}

function unknownKeys(obj, known) {
  return Object.keys(obj).filter((key) => !key.startsWith("$") && !known.has(key));
}

function validateTarget(target, index, seenIds) {
  const errors = [];
  const warnings = [];
  const where = `targets[${index}]${target && isNonEmptyString(target.id) ? ` (${target.id})` : ""}`;

  if (!target || typeof target !== "object" || Array.isArray(target)) {
    return { errors: [`${where}: must be an object.`], warnings };
  }

  for (const key of unknownKeys(target, TARGET_KEYS)) {
    errors.push(
      `${where}: unknown key "${key}". Known keys: ${[...TARGET_KEYS].join(", ")}. Prefix a key with "$" to keep it as a comment.`
    );
  }

  if (!isNonEmptyString(target.id)) {
    errors.push(`${where}: missing or empty "id".`);
  } else {
    if (!ID_PATTERN.test(target.id)) {
      errors.push(
        `${where}: "id" must match ${ID_PATTERN} (lowercase letters, digits, ".", "_", "-"; no path separators).`
      );
    }
    const folded = target.id.toLowerCase();
    if (seenIds.has(folded)) {
      const first = seenIds.get(folded);
      errors.push(
        first === target.id
          ? `${where}: duplicate id "${target.id}".`
          : `${where}: id "${target.id}" collides case-insensitively with "${first}".`
      );
    } else {
      seenIds.set(folded, target.id);
    }
  }

  const url = parseHttpUrl(target.url);
  if (!url) {
    errors.push(`${where}: "url" must be an http(s) URL.`);
  }

  if (!isNonEmptyString(target.extract)) {
    errors.push(`${where}: missing or empty "extract" instruction.`);
  }

  for (const key of ["name", "notes"]) {
    if (target[key] !== undefined && typeof target[key] !== "string") {
      errors.push(`${where}: "${key}" must be a string.`);
    }
  }

  const hasFiles = target.citation_files !== undefined;
  const hasGlobs = target.citation_globs !== undefined;
  const hasSlug = target.doc_slug !== undefined;

  for (const key of ["citation_files", "citation_globs"]) {
    if (target[key] === undefined) continue;
    if (!isNonEmptyStringArray(target[key])) {
      errors.push(`${where}: "${key}" must be a non-empty array of strings.`);
      continue;
    }
    target[key].forEach((p, i) => {
      const reason = unsafePathReason(p);
      if (reason) errors.push(`${where}: "${key}[${i}]" ("${p}") ${reason}.`);
    });
  }

  if (hasSlug) {
    if (typeof target.doc_slug !== "string") {
      const got = target.doc_slug === null ? "null" : Array.isArray(target.doc_slug) ? "array" : typeof target.doc_slug;
      errors.push(`${where}: "doc_slug" must be a string, got ${got}.`);
    } else if (target.doc_slug.trim() === "") {
      errors.push(`${where}: "doc_slug" must not be empty.`);
    } else {
      const reason = unsafePathReason(target.doc_slug);
      if (reason) errors.push(`${where}: "doc_slug" ("${target.doc_slug}") ${reason}.`);
    }
  }

  if (!hasFiles && !hasGlobs) {
    if (hasSlug) {
      warnings.push(`${where}: "doc_slug" is a legacy hint; prefer "citation_files" or "citation_globs".`);
    } else {
      errors.push(`${where}: needs a citation scope: "citation_files" or "citation_globs".`);
    }
  }

  if (target.cadence !== undefined && !CADENCES.has(target.cadence)) {
    errors.push(`${where}: "cadence" must be one of: monthly, quarterly, semiannual.`);
  }

  if (target.manual_check !== undefined && typeof target.manual_check !== "boolean") {
    errors.push(`${where}: "manual_check" must be true or false.`);
  }

  if (target.listing_url !== undefined) {
    const listing = parseHttpUrl(target.listing_url);
    if (!listing) {
      errors.push(`${where}: "listing_url" must be an http(s) URL.`);
    } else if (url && !sameSite(url, listing)) {
      errors.push(
        `${where}: "listing_url" host "${listing.hostname}" is not on the same site as "url" host "${url.hostname}".`
      );
    }
  }

  return { errors, warnings };
}

// Validate already-read config text. Returns { errors, warnings, targetCount }.
function validateConfigText(raw) {
  const errors = [];
  const warnings = [];
  const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;

  let config;
  try {
    config = JSON.parse(text);
  } catch (e) {
    return { errors: [`not valid JSON: ${e.message}`], warnings };
  }

  if (!config || typeof config !== "object" || Array.isArray(config)) {
    return { errors: ["top level must be an object with a \"targets\" array."], warnings };
  }

  for (const key of unknownKeys(config, TOP_LEVEL_KEYS)) {
    errors.push(`unknown top-level key "${key}". Known keys: targets. Prefix a key with "$" to keep it as a comment.`);
  }

  if (!Array.isArray(config.targets) || config.targets.length === 0) {
    errors.push("\"targets\" must be a non-empty array.");
    return { errors, warnings };
  }

  const seenIds = new Map();
  config.targets.forEach((target, index) => {
    const result = validateTarget(target, index, seenIds);
    errors.push(...result.errors);
    warnings.push(...result.warnings);
  });

  return { errors, warnings, targetCount: config.targets.length };
}

function main() {
  const files = process.argv.slice(2);
  if (files.length === 0) {
    console.error("Usage: node validate-config.js <config.json> [<config.json> ...]");
    process.exit(2);
  }

  let invalid = false;
  let ioError = false;
  for (const file of files) {
    let raw;
    try {
      raw = fs.readFileSync(file, "utf8");
    } catch (e) {
      ioError = true;
      console.error(`ERROR ${file}: cannot read file: ${e.message}`);
      continue;
    }
    const { errors, warnings, targetCount } = validateConfigText(raw);
    for (const warning of warnings) console.warn(`WARN  ${file}: ${warning}`);
    if (errors.length > 0) {
      invalid = true;
      for (const error of errors) console.error(`FAIL  ${file}: ${error}`);
    } else {
      console.log(`OK    ${file}: ${targetCount} target(s) valid`);
    }
  }

  process.exit(ioError ? 2 : invalid ? 1 : 0);
}

module.exports = { validateConfigText, registrableHost, sameSite };

if (require.main === module) main();
