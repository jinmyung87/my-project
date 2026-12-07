import { describe, expect, it } from "vitest";
import { declutterTags, type Mark } from "../choreography";

const plot = { left: 0, right: 400, top: 0, bottom: 200 } as Parameters<typeof declutterTags>[1];
const tag = (text: string, x: number, y: number): Mark => ({ kind: "tag", t0: 0, x, y, text, color: "#fff", anchor: "middle", size: 10 }) as Mark;

describe("declutterTags", () => {
  it("places structure tags before swing labels and drops colliding swing labels", () => {
    const marks = [tag("HH", 100, 100), tag("CHoCH ↓", 100, 100)];
    const out = declutterTags(marks, plot);
    expect(out.some((m) => m.kind === "tag" && m.text === "CHoCH ↓" && m.y === 100)).toBe(true);
    expect(out.some((m) => m.kind === "tag" && m.text === "HH")).toBe(false);
  });

  it("nudges a tag off a marker dot", () => {
    const dot = { kind: "dot", t0: 0, x: 100, y: 96, r: 4, color: "#fff" } as Mark;
    const out = declutterTags([dot, tag("BOS ↓", 100, 100)], plot);
    const t = out.find((m) => m.kind === "tag");
    expect(t && t.kind === "tag" ? t.y : 100).not.toBe(100);
  });

  it("keeps non-overlapping labels in place and in order", () => {
    const marks = [tag("HH", 20, 100), tag("LL", 200, 150)];
    expect(declutterTags(marks, plot)).toEqual(marks);
  });
});
