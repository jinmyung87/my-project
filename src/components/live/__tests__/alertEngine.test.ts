import { describe, expect, it } from "vitest";
import { FIRE_COOLDOWN_MS, MAX_FIRES_PER_RUN, evaluateAlerts, normalizeAlert, type AlertCondition } from "../alertEngine";
import type { QuotesPayload } from "../types";

function payload(over: { btc?: number; btcC?: number; kimchi?: number; px?: number; bias?: string } = {}): QuotesPayload {
  return {
    v: 1,
    asOf: 1_796_665_532,
    stale: false,
    q: {
      "coin:bitcoin": { n: "비트코인", p: over.btc ?? 64_000_000, c: over.btcC ?? 1, cur: "KRW", u: 47_000, href: "/bitcoin" },
      "kimchi:btc": { n: "BTC 김프", p: over.kimchi ?? 2, cur: "%", href: "/bitcoin" },
    },
    ta: {
      bitcoin: {
        n: "비트코인",
        b: over.bias ?? "하락 우위",
        s: -50,
        side: "down",
        px: over.px ?? 47_000,
        cur: "USD",
        d: 0,
        sup: [45_000, 45_500],
        res: [58_460, 58_900],
      },
    },
  };
}

const base = { createdAt: 0, enabled: true };
const T0 = 1_000_000_000_000;

/** run a sequence of payloads through the engine, returning fire counts per step */
function run(c: AlertCondition, steps: QuotesPayload[], gapMs = FIRE_COOLDOWN_MS + 1) {
  let list: AlertCondition[] = [c];
  const fires: number[] = [];
  steps.forEach((p, i) => {
    const r = evaluateAlerts(list, p, T0 + i * gapMs);
    list = r.next;
    fires.push(r.fired.length);
  });
  return { list, fires };
}

describe("price above/below", () => {
  const above: AlertCondition = { ...base, id: "a1", kind: "above", key: "coin:bitcoin", value: 65_000_000 };

  it("does not fire on first look when already true, arms when false", () => {
    expect(run(above, [payload({ btc: 66_000_000 })]).list[0].armed).toBe(false);
    expect(run(above, [payload({ btc: 64_000_000 })]).list[0].armed).toBe(true);
  });

  it("fires once per crossing and re-arms only after moving back past the hysteresis", () => {
    const { fires } = run(above, [
      payload({ btc: 64_000_000 }), // arm
      payload({ btc: 65_100_000 }), // fire
      payload({ btc: 65_300_000 }), // still above → no fire
      payload({ btc: 64_990_000 }), // just below, within 0.1% → not re-armed
      payload({ btc: 65_200_000 }), // above again → no fire (never re-armed)
      payload({ btc: 64_800_000 }), // clearly below → re-arm
      payload({ btc: 65_050_000 }), // fire again
    ]);
    expect(fires).toEqual([0, 1, 0, 0, 0, 0, 1]);
  });

  it("writes descriptive copy without buy/sell wording and links to the page", () => {
    const r = evaluateAlerts([{ ...above, armed: true }], payload({ btc: 65_500_000 }), T0);
    expect(r.fired).toHaveLength(1);
    expect(r.fired[0].href).toBe("/bitcoin");
    expect(r.fired[0].body).toContain("65,000,000원 이상");
    expect(r.fired[0].body).not.toMatch(/매수|매도|사세요|파세요/);
  });

  it("below works symmetrically", () => {
    const below: AlertCondition = { ...base, id: "b1", kind: "below", key: "coin:bitcoin", value: 60_000_000 };
    expect(run(below, [payload({ btc: 61_000_000 }), payload({ btc: 59_000_000 }), payload({ btc: 58_000_000 })]).fires).toEqual([0, 1, 0]);
  });

  it("respects the cooldown even after re-arming", () => {
    const { fires } = run(
      above,
      [payload({ btc: 64_000_000 }), payload({ btc: 65_100_000 }), payload({ btc: 64_000_000 }), payload({ btc: 65_100_000 })],
      60_000,
    );
    expect(fires).toEqual([0, 1, 0, 0]);
  });

  it("leaves the condition untouched when the quote is missing", () => {
    const c: AlertCondition = { ...base, id: "x", kind: "above", key: "coin:nope", value: 1 };
    const r = evaluateAlerts([c], payload(), T0);
    expect(r.changed).toBe(false);
    expect(r.next[0]).toBe(c);
  });
});

describe("move / kimchi", () => {
  it("move fires on |change| ≥ pct, either direction", () => {
    const c: AlertCondition = { ...base, id: "m", kind: "move", key: "coin:bitcoin", pct: 3 };
    expect(run(c, [payload({ btcC: 1 }), payload({ btcC: -3.2 }), payload({ btcC: -2.95 }), payload({ btcC: 2.5 }), payload({ btcC: 3.1 })]).fires).toEqual([
      0, 1, 0, 0, 1,
    ]);
  });
  it("kimchi fires above Z and links to the kimchi section", () => {
    const c: AlertCondition = { ...base, id: "k", kind: "kimchi", pct: 3 };
    let list: AlertCondition[] = [c];
    list = evaluateAlerts(list, payload({ kimchi: 2 }), T0).next;
    const r = evaluateAlerts(list, payload({ kimchi: 3.4 }), T0 + 1);
    expect(r.fired[0].href).toBe("/bitcoin#kimchi");
  });
});

describe("chart-analysis events", () => {
  it("zone: fires when the price enters the nearest resistance band", () => {
    const c: AlertCondition = { ...base, id: "z", kind: "zone", asset: "bitcoin" };
    let list: AlertCondition[] = [c];
    list = evaluateAlerts(list, payload({ px: 50_000 }), T0).next;
    const r = evaluateAlerts(list, payload({ px: 58_500 }), T0 + 1);
    expect(r.fired).toHaveLength(1);
    expect(r.fired[0].body).toBe("비트코인이 저항 구간($58,460~$58,900)에 들어왔습니다 — 분석 보기");
    expect(r.fired[0].href).toBe("/analysis/bitcoin");
    // stays inside → no repeat; leaves and comes back → fires again
    const s = run(r.next[0], [payload({ px: 58_600 }), payload({ px: 57_000 }), payload({ px: 58_700 })]);
    expect(s.fires).toEqual([0, 0, 1]);
  });

  it("bias: takes a baseline first, fires on label change, then tracks the new label", () => {
    const c: AlertCondition = { ...base, id: "bi", kind: "bias", asset: "bitcoin" };
    const { fires, list } = run(c, [payload({ bias: "하락 우위" }), payload({ bias: "하락 우위" }), payload({ bias: "중립" }), payload({ bias: "중립" })]);
    expect(fires).toEqual([0, 0, 1, 0]);
    expect(list[0].kind === "bias" && list[0].label).toBe("중립");
  });
});

describe("caps & validation", () => {
  it("fires at most MAX_FIRES_PER_RUN per evaluation", () => {
    const many: AlertCondition[] = Array.from({ length: 6 }, (_, i) => ({ ...base, id: `c${i}`, kind: "above", key: "coin:bitcoin", value: 1, armed: true }));
    const r = evaluateAlerts(many, payload(), T0);
    expect(r.fired).toHaveLength(MAX_FIRES_PER_RUN);
    expect(r.next.filter((c) => c.armed)).toHaveLength(6 - MAX_FIRES_PER_RUN); // the rest stay armed for the next run
  });
  it("skips disabled conditions", () => {
    const r = evaluateAlerts([{ ...base, enabled: false, id: "d", kind: "above", key: "coin:bitcoin", value: 1, armed: true }], payload(), T0);
    expect(r.fired).toHaveLength(0);
  });
  it("normalizeAlert rejects junk and bad ids/keys", () => {
    expect(normalizeAlert({ id: "<x>", kind: "above", key: "coin:bitcoin", value: 1 })).toBeNull();
    expect(normalizeAlert({ id: "ok", kind: "above", key: "javascript:alert(1)", value: 1 })).toBeNull();
    expect(normalizeAlert({ id: "ok", kind: "above", key: "coin:bitcoin", value: -1 })).toBeNull();
    expect(normalizeAlert({ id: "ok", kind: "zone", asset: "bitcoin" })).toMatchObject({ kind: "zone", enabled: true });
  });
});
