#!/usr/bin/env node
// Validate fact-drift target configs before a run. Dependency-free.
//
// Usage: node validate-config.js <config.json> [<config.json> ...]
//
// Checks, per target:
//   - id: non-empty string, unique within the file
//   - url: http(s) URL
//   - extract: non-empty natural-language instruction
//   - citation scope: citation_files or citation_globs (non-empty string arrays);
//     legacy doc_slug (string) is accepted with a warning
//   - cadence (optional): "monthly" | "quarterly" | "semiannual"
//   - manual_check (optional): boolean
//   - listing_url (optional): http(s) URL
//
// Exits 0 when every file is valid, 1 on any error, 2 on usage problems.

"use strict";

const fs = require("fs");

const CADENCES = new Set(["monthly", "quarterly", "semiannual"]);

function isHttpUrl(value) {
  if (typeof value !== "string" || value.trim() === "") return false;
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }
  return parsed.protocol === "http:" || parsed.protocol === "https:";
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

function validateTarget(target, index, seenIds) {
  const errors = [];
  const warnings = [];
  const where = `targets[${index}]${target && isNonEmptyString(target.id) ? ` (${target.id})` : ""}`;

  if (!target || typeof target !== "object" || Array.isArray(target)) {
    return { errors: [`${where}: must be an object.`], warnings };
  }

  if (!isNonEmptyString(target.id)) {
    errors.push(`${where}: missing or empty "id".`);
  } else if (seenIds.has(target.id)) {
    errors.push(`${where}: duplicate id "${target.id}".`);
  } else {
    seenIds.add(target.id);
  }

  if (!isHttpUrl(target.url)) {
    errors.push(`${where}: "url" must be an http(s) URL.`);
  }

  if (!isNonEmptyString(target.extract)) {
    errors.push(`${where}: missing or empty "extract" instruction.`);
  }

  const hasFiles = target.citation_files !== undefined;
  const hasGlobs = target.citation_globs !== undefined;
  const hasLegacySlug = isNonEmptyString(target.doc_slug);
  if (hasFiles && !isNonEmptyStringArray(target.citation_files)) {
    errors.push(`${where}: "citation_files" must be a non-empty array of strings.`);
  }
  if (hasGlobs && !isNonEmptyStringArray(target.citation_globs)) {
    errors.push(`${where}: "citation_globs" must be a non-empty array of strings.`);
  }
  if (!hasFiles && !hasGlobs) {
    if (hasLegacySlug) {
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

  if (target.listing_url !== undefined && !isHttpUrl(target.listing_url)) {
    errors.push(`${where}: "listing_url" must be an http(s) URL.`);
  }

  return { errors, warnings };
}

function validateFile(file) {
  const errors = [];
  const warnings = [];

  let raw;
  try {
    raw = fs.readFileSync(file, "utf8");
  } catch (e) {
    return { errors: [`cannot read file: ${e.message}`], warnings };
  }

  let config;
  try {
    config = JSON.parse(raw);
  } catch (e) {
    return { errors: [`not valid JSON: ${e.message}`], warnings };
  }

  if (!config || typeof config !== "object" || Array.isArray(config)) {
    return { errors: ["top level must be an object with a \"targets\" array."], warnings };
  }
  if (!Array.isArray(config.targets) || config.targets.length === 0) {
    return { errors: ["\"targets\" must be a non-empty array."], warnings };
  }

  const seenIds = new Set();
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

  let failed = false;
  for (const file of files) {
    const { errors, warnings, targetCount } = validateFile(file);
    for (const warning of warnings) console.warn(`WARN  ${file}: ${warning}`);
    if (errors.length > 0) {
      failed = true;
      for (const error of errors) console.error(`FAIL  ${file}: ${error}`);
    } else {
      console.log(`OK    ${file}: ${targetCount} target(s) valid`);
    }
  }

  process.exit(failed ? 1 : 0);
}

main();
