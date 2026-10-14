#!/usr/bin/env node
// Zero-dependency tests for validate-config.js.
// Run: node test/validate-config.test.js
//
// - Every examples/*.json config must validate (exit 0).
// - Every examples/invalid/*.json fixture must fail (exit 1) and print the
//   message in its "$expect" key.
// - Unit checks for BOM handling, same-site matching, and exit code 2.

"use strict";

const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { validateConfigText, registrableHost, sameSite } = require("../validate-config.js");

const ROOT = path.resolve(__dirname, "..");
const VALIDATOR = path.join(ROOT, "validate-config.js");

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`PASS  ${name}`);
  } catch (e) {
    failed++;
    console.error(`FAIL  ${name}\n      ${e.message.split("\n").join("\n      ")}`);
  }
}

function runValidator(...args) {
  return spawnSync(process.execPath, [VALIDATOR, ...args], { encoding: "utf8" });
}

function jsonFiles(dir) {
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => path.join(dir, f));
}

const validExamples = jsonFiles(path.join(ROOT, "examples"));
const invalidFixtures = jsonFiles(path.join(ROOT, "examples", "invalid"));

test("there are valid examples and invalid fixtures to test", () => {
  assert.ok(validExamples.length > 0, "no examples/*.json found");
  assert.ok(invalidFixtures.length > 0, "no examples/invalid/*.json found");
});

for (const file of validExamples) {
  test(`valid: ${path.relative(ROOT, file)}`, () => {
    const r = runValidator(file);
    assert.strictEqual(r.status, 0, `expected exit 0, got ${r.status}\n${r.stdout}${r.stderr}`);
  });
}

for (const file of invalidFixtures) {
  test(`invalid: ${path.relative(ROOT, file)}`, () => {
    const expected = JSON.parse(fs.readFileSync(file, "utf8")).$expect;
    assert.ok(typeof expected === "string" && expected, `fixture has no "$expect" message`);
    const r = runValidator(file);
    assert.strictEqual(r.status, 1, `expected exit 1, got ${r.status}\n${r.stdout}${r.stderr}`);
    assert.ok(r.stderr.includes(expected), `expected stderr to contain: ${expected}\ngot:\n${r.stderr}`);
  });
}

const minimal = {
  targets: [
    {
      id: "a",
      url: "https://example.com/x",
      extract: "Return the value.",
      citation_files: ["docs/a.md"],
    },
  ],
};

test("UTF-8 BOM is stripped before parsing", () => {
  const result = validateConfigText("﻿" + JSON.stringify(minimal));
  assert.deepStrictEqual(result.errors, []);
});

test("$-prefixed keys are allowed at top level and on targets", () => {
  const config = JSON.parse(JSON.stringify(minimal));
  config.$comment = "top";
  config.targets[0].$comment = "target";
  assert.deepStrictEqual(validateConfigText(JSON.stringify(config)).errors, []);
});

test("legacy doc_slug string is a warning, not an error", () => {
  const config = JSON.parse(JSON.stringify(minimal));
  delete config.targets[0].citation_files;
  config.targets[0].doc_slug = "install-guide";
  const result = validateConfigText(JSON.stringify(config));
  assert.deepStrictEqual(result.errors, []);
  assert.strictEqual(result.warnings.length, 1);
});

test("registrableHost handles plain and country second-level suffixes", () => {
  assert.strictEqual(registrableHost("www.example.com"), "example.com");
  assert.strictEqual(registrableHost("example.com"), "example.com");
  assert.strictEqual(registrableHost("www.hikorea.go.kr"), "hikorea.go.kr");
  assert.strictEqual(registrableHost("news.bbc.co.uk"), "bbc.co.uk");
});

test("sameSite accepts same origin and sibling subdomains, rejects other sites", () => {
  const u = (s) => new URL(s);
  assert.ok(sameSite(u("https://a.example.com/x"), u("https://a.example.com/y")));
  assert.ok(sameSite(u("https://www.example.com/x"), u("https://news.example.com/y")));
  assert.ok(sameSite(u("https://www.hikorea.go.kr/a"), u("https://hikorea.go.kr/b")));
  assert.ok(!sameSite(u("https://www.hikorea.go.kr/a"), u("https://www.moj.go.kr/b")));
  assert.ok(!sameSite(u("https://example.com/a"), u("https://example.org/b")));
});

test("exit code 2 with no arguments", () => {
  assert.strictEqual(runValidator().status, 2);
});

test("exit code 2 when a file cannot be read", () => {
  const missing = path.join(os.tmpdir(), `fact-drift-missing-${process.pid}.json`);
  assert.strictEqual(runValidator(missing).status, 2);
});

test("exit code 1 for malformed JSON", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fact-drift-test-"));
  const file = path.join(dir, "bad.json");
  fs.writeFileSync(file, "{ not json");
  try {
    const r = runValidator(file);
    assert.strictEqual(r.status, 1);
    assert.ok(r.stderr.includes("not valid JSON"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
