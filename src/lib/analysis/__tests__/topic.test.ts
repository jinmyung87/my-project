import { describe, expect, it } from "vitest";
import { topic } from "../signal";

describe("topic particle", () => {
  it("picks 은/는 by the final sound", () => {
    expect(topic("금값")).toBe("금값은");
    expect(topic("비트코인")).toBe("비트코인은");
    expect(topic("코스피")).toBe("코스피는");
    expect(topic("원/달러 환율")).toBe("원/달러 환율은");
    expect(topic("S&P 500")).toBe("S&P 500은");
    expect(topic("Pi Network")).toBe("Pi Network는");
    expect(topic("XRP")).toBe("XRP는");
  });
});
