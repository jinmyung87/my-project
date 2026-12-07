/**
 * Server-render smoke test: the initial HTML is the FINAL state, with the result as real text
 * (crawlers / no-JS users), the required notes and labels, and no trading words.
 */
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChartAnalysisShow } from "../ChartAnalysisShow";
import { INSUFFICIENT_ANALYSIS, SAMPLE_ANALYSIS } from "../__fixtures__/sample-analysis";

const BANNED = /매수|매도|진입|손절|목표가/;

describe("ChartAnalysisShow SSR", () => {
  it("renders the final drawn state with the result as text", () => {
    const html = renderToString(createElement(ChartAnalysisShow, { analysis: SAMPLE_ANALYSIS }));
    expect(html).toContain('role="img"');
    expect(html).toContain("자동 분석 시연");
    expect(html).toContain("약한 상승 우위");
    expect(html).toContain("분석 완료");
    expect(html).toContain('aria-live="polite"');
    for (const line of SAMPLE_ANALYSIS.summary) expect(html).toContain(line.replace(/'/g, "&#x27;"));
    expect(html).toContain("일봉 종가 기준 근사 분석(고가·저가 미사용)");
    expect(html).toContain("과거 가격 패턴의 구조 진단이며 매매 권유가 아닙니다.");
    expect(html).toContain("$104,000~$104,500");
    expect(html).toContain("OTE 62~79%");
    expect(html).toContain("BOS ↑");
    // no cursors in the static state
    expect(html).not.toContain("M0,0 L0,16.5");
    expect(html.replace("매매 권유가 아닙니다", "")).not.toMatch(BANNED);
  });

  it("compact mode renders the footer slot and drops the scenarios", () => {
    const html = renderToString(
      createElement(ChartAnalysisShow, {
        analysis: SAMPLE_ANALYSIS,
        compact: true,
        footer: createElement("a", { href: "/analysis/bitcoin" }, "전체 분석 보기"),
      }),
    );
    expect(html).toContain("전체 분석 보기");
    expect(html).not.toContain("위로 올라선다면");
  });

  it("shows the friendly fallback for insufficient data", () => {
    const html = renderToString(createElement(ChartAnalysisShow, { analysis: INSUFFICIENT_ANALYSIS }));
    expect(html).toContain("준비하고 있어요");
    expect(html).not.toContain('role="img"');
  });
});
