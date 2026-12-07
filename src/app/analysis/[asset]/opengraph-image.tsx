/**
 * Per-asset Open Graph image for /analysis/[asset] (1200×630): name, date, bias gauge (SVG), nearest support/resistance.
 * Font subset has no arrow glyphs — the gauge and marks are SVG shapes. Prerendered per asset id (core + coin group)
 * (generateStaticParams is re-exported by the metadata route loader); data come from the 'use cache' getter.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { ChartAnalysis, PriceZone } from "@/lib/analysis/chart/contracts";
import { fmtBand, fmtLevel, monthDay } from "@/lib/analysis/chart/engine";
import { nearestZone } from "@/lib/analysis/chart/page-content";
import { getChartAnalysis, getChartAssetIds, resolveChartAsset } from "@/lib/data/chart-analysis";
import { fmtPct } from "@/lib/format";
import { SITE } from "@/lib/site";
import { OG_CONTENT_TYPE, OG_SIZE, ogFonts } from "../../briefing/_lib/og";

export const alt = `차트 분석 — 지지선·저항선과 ICT 구조 진단 | ${SITE.name}`;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export async function generateStaticParams(): Promise<Array<{ asset: string }>> {
  return (await getChartAssetIds()).map((asset) => ({ asset }));
}

// Read once at module scope (not inside the handler) so the image stays prerenderable.
const font = await readFile(join(process.cwd(), "src/assets/fonts/Pretendard-Bold.subset.woff"));

const C = {
  bg: "#0f1b33",
  panel: "#16264a",
  line: "#2a3c66",
  ink: "#ffffff",
  sub: "#b9c3d8",
  accent: "#c9a227",
  up: "#ff6b61",
  down: "#6ea8ff",
  flat: "#b9c3d8",
};

const sideColor = (side: string) => (side === "up" ? C.up : side === "down" ? C.down : C.flat);

/** Semicircle gauge −100 (left, blue) … +100 (right, red) with a needle at `score`. */
function Gauge({ score, color }: { score: number; color: string }) {
  const W = 400;
  const H = 220;
  const cx = W / 2;
  const cy = 200;
  const R = 165;
  const pt = (s: number, r: number) => {
    const th = Math.PI / 2 - (Math.max(-100, Math.min(100, s)) / 100) * (Math.PI / 2);
    return [cx + r * Math.cos(th), cy - r * Math.sin(th)] as const;
  };
  const seg = (a: number, b: number) => {
    const [x0, y0] = pt(a, R);
    const [x1, y1] = pt(b, R);
    return `M ${x0.toFixed(1)} ${y0.toFixed(1)} A ${R} ${R} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  };
  const segs: Array<[number, number, string]> = [
    [-100, -40, "#3b6fd1"],
    [-40, -15, "#6ea8ff"],
    [-15, 15, "#56627e"],
    [15, 40, "#ff8a80"],
    [40, 100, "#e0443a"],
  ];
  const [nx, ny] = pt(score, R - 34);
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
      {segs.map(([a, b, col]) => (
        <path key={a} d={seg(a + 1, b - 1)} stroke={col} strokeWidth={30} fill="none" />
      ))}
      <line x1={cx} y1={cy} x2={nx} y2={ny} stroke={color} strokeWidth={10} strokeLinecap="round" />
      <circle cx={cx} cy={cy} r={16} fill={color} />
      <circle cx={cx} cy={cy} r={6} fill={C.bg} />
    </svg>
  );
}

function ZoneBox({ zone, a, kind }: { zone?: PriceZone; a: ChartAnalysis; kind: PriceZone["kind"] }) {
  const color = kind === "support" ? C.down : C.up;
  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, background: C.panel, border: `2px solid ${C.line}`, borderLeft: `8px solid ${color}`, borderRadius: 18, padding: "14px 22px" }}>
      <div style={{ display: "flex", fontSize: 24, color }}>{kind === "support" ? "가까운 지지" : "가까운 저항"}</div>
      <div style={{ display: "flex", fontSize: 36, marginTop: 4 }}>{zone ? fmtBand(zone.low, zone.high, a.meta) : "구간 없음"}</div>
      <div style={{ display: "flex", fontSize: 24, color: C.sub, marginTop: 2 }}>{zone ? `현재가 대비 ${fmtPct(zone.distancePct, 1)}` : "분석 기간 안에 없음"}</div>
    </div>
  );
}

export default async function Image({ params }: { params: Promise<{ asset: string }> }) {
  const { asset } = await params;
  const meta = await resolveChartAsset(asset);
  if (!meta) return new Response("Not Found", { status: 404 });
  const a = await getChartAnalysis(meta.id);
  const ok = a && !a.insufficient ? a : null;
  const color = ok ? sideColor(ok.bias.side) : C.flat;
  const score = ok ? Math.round(ok.bias.score) : 0;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: C.bg, color: C.ink, fontFamily: "Pretendard", padding: "40px 60px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            <div style={{ display: "flex", width: 14, height: 42, background: C.accent, borderRadius: 4 }} />
            <div style={{ display: "flex", marginLeft: 18, fontSize: 38 }}>{SITE.name}</div>
          </div>
          <div style={{ display: "flex", fontSize: 26, color: C.sub, border: `2px solid ${C.line}`, borderRadius: 999, padding: "6px 20px" }}>차트 분석 · 지지선 저항선 · ICT 구조</div>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", flexDirection: "column", width: 640 }}>
            <div style={{ display: "flex", fontSize: 58, color: C.accent, letterSpacing: -1 }}>{meta.name} 차트 분석</div>
            <div style={{ display: "flex", fontSize: 26, color: C.sub, marginTop: 4 }}>
              {ok ? `${monthDay(ok.asOf)} 일봉 종가 기준 · ${meta.pairLabel}` : meta.pairLabel}
            </div>
            {ok ? (
              <div style={{ display: "flex", fontSize: 64, marginTop: 10, letterSpacing: -2 }}>{fmtLevel(ok.price, ok.meta)}</div>
            ) : (
              <div style={{ display: "flex", fontSize: 44, marginTop: 24 }}>분석 데이터를 준비하고 있습니다</div>
            )}
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 420 }}>
            <Gauge score={score} color={color} />
            <div style={{ display: "flex", fontSize: 50, color, marginTop: 2 }}>{ok ? ok.bias.label : "분석 준비 중"}</div>
            {ok ? <div style={{ display: "flex", fontSize: 26, color: C.sub }}>{`구조 점수 ${score > 0 ? "+" : ""}${score} / 100`}</div> : null}
          </div>
        </div>

        {ok ? (
          <div style={{ display: "flex", gap: 20 }}>
            <ZoneBox zone={nearestZone(ok, "resistance")} a={ok} kind="resistance" />
            <ZoneBox zone={nearestZone(ok, "support")} a={ok} kind="support" />
          </div>
        ) : (
          <div style={{ display: "flex" }} />
        )}

        <div style={{ display: "flex", justifyContent: "space-between", borderTop: `2px solid ${C.line}`, paddingTop: 16, fontSize: 22, color: C.sub }}>
          <div style={{ display: "flex" }}>일봉 종가 근사 분석 · 매일 새 일봉이 확정되면 갱신</div>
          <div style={{ display: "flex" }}>구조 진단이며 투자 권유가 아닙니다</div>
        </div>
      </div>
    ),
    { ...size, fonts: ogFonts(font) },
  );
}
