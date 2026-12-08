// [WS1] src/collect/* 는 src/collect/* 만 import 한다 (PC 에이전트가 이 폴더를 shared/ 로 복사해 그대로 쓴다).
// 예외: cron.js 는 Worker 전용 배분기라 hourly() 안에서만 바깥 모듈을 동적으로 읽는다 (PC 는 hourly 를 부르지 않는다).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { ROOT } from "./db.mjs";

const DIR = ROOT + "src/collect/";
const files = readdirSync(DIR).filter((f) => f.endsWith(".js"));
const staticImports = (src) => [...src.matchAll(/^\s*(?:import|export)\s[^;]*?\sfrom\s+["']([^"']+)["']/gm), ...src.matchAll(/^\s*import\s+["']([^"']+)["']/gm)].map((m) => m[1]);
const dynamicImports = (src) => [...src.matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/g)].map((m) => m[1]);

test("src/collect/* statically imports only ./<file>.js inside src/collect", () => {
  assert.ok(files.length >= 10);
  for (const f of files) {
    const src = readFileSync(DIR + f, "utf8");
    for (const spec of staticImports(src)) {
      assert.match(spec, /^\.\/[a-z0-9-]+\.js$/, `${f} imports ${spec}`);
      assert.ok(files.includes(spec.slice(2)), `${f} imports missing ${spec}`);
    }
  }
});

test("only cron.js loads outside modules, and only dynamically", () => {
  for (const f of files) {
    const dyn = dynamicImports(readFileSync(DIR + f, "utf8"));
    if (f === "cron.js") assert.ok(dyn.every((s) => /^\.\.\/[a-z0-9-]+\.js$/.test(s)), dyn.join());
    else assert.deepEqual(dyn, [], `${f} must not import dynamically`);
  }
});

test("no Worker-only globals in the shared modules (PC agent runs them in Node)", () => {
  for (const f of files.filter((x) => x !== "cron.js")) {
    const src = readFileSync(DIR + f, "utf8");
    assert.doesNotMatch(src, /\b(caches|HTMLRewriter|FixedLengthStream)\b/, f);
  }
});

test("every shared module loads in plain Node", async () => {
  for (const f of files) await import(new URL(`file:///${DIR.replace(/\\/g, "/")}${f}`).href);
});
