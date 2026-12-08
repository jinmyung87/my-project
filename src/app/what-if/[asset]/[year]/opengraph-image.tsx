/**
 * Share card for /what-if/<asset>/<year> (1200×630): "2018년 비트코인 100만원 → 지금 얼마" + same-year comparison bars.
 * The Pretendard subset has no arrow glyphs, so only plain Korean words, digits and . , % + - ( ) / · are rendered.
 * Prerendered per (asset, year) via generateStaticParams; data come from the 'use cache' loaders.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { historyAsset } from "@/lib/analysis/history/assets";
import { fmtDateKo, peerRows, simulateYear } from "@/lib/analysis/history/content";
import { getAllHistorySeries, getWhatIfParams } from "@/lib/data/history";
import { fmtKrwUnit, fmtPct, isNum } from "@/lib/format";
import { SITE } from "@/lib/site";
import { OG_CONTENT_TYPE, OG_SIZE, ogFonts } from "../../../briefing/_lib/og";

export const alt = `그때 투자했더라면? 투자 수익률 시뮬레이션 | ${SITE.name}`;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export async function generateStaticParams(): Promise<Array<{ asset: string; year: string }>> {
  return getWhatIfParams();
}

// Read once at module scope so the image stays prerenderable.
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

const toneColor = (pct: number) => (pct > 0.05 ? C.up : pct < -0.05 ? C.down : C.flat);

export default async function Image({ params }: { params: Promise<{ asset: string; year: string }> }) {
  const { asset, year: yearStr } = await params;
  const def = historyAsset(asset);
  const year = Number(yearStr);
  const all = def && /^\d{4}$/.test(yearStr) ? await getAllHistorySeries() : [];
  const s = all.find((x) => x.id === def?.id);
  const sim = s && s.whatIfYears.includes(year) ? simulateYear(s.krw, year) : null;
  const peers = sim ? peerRows(all.filter((x) => x.whatIfYears.includes(year)), year).sort((a, b) => b.sim.finalValue - a.sim.finalValue) : [];
  const shown = peers.slice(0, 5);
  if (def && sim && !shown.some((p) => p.id === def.id)) {
    const me = peers.find((p) => p.id === def.id);
    if (me) shown[shown.length - 1] = me;
  }
  const max = Math.max(...shown.map((p) => p.sim.finalValue), 1);

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: C.bg, color: C.ink, fontFamily: "Pretendard", padding: "40px 60px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            <div style={{ display: "flex", width: 14, height: 42, background: C.accent, borderRadius: 4 }} />
            <div style={{ display: "flex", marginLeft: 18, fontSize: 38 }}>{SITE.name}</div>
          </div>
          <div style={{ display: "flex", fontSize: 26, color: C.sub, border: `2px solid ${C.line}`, borderRadius: 999, padding: "6px 20px" }}>그때 투자했더라면?</div>
        </div>

        {def && sim ? (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ display: "flex", flexDirection: "column", width: 560 }}>
              <div style={{ display: "flex", fontSize: 44, color: C.accent }}>{`${year}년 ${def.name} 100만원`}</div>
              <div style={{ display: "flex", fontSize: 30, color: C.sub, marginTop: 8 }}>지금 평가액</div>
              <div style={{ display: "flex", fontSize: 76, letterSpacing: -2 }}>{fmtKrwUnit(sim.finalValue)}</div>
              <div style={{ display: "flex", fontSize: 48, color: toneColor(sim.returnPct) }}>{`수익률 ${fmtPct(sim.returnPct, 1)}`}</div>
              <div style={{ display: "flex", fontSize: 24, color: C.sub, marginTop: 10 }}>
                {`연평균 ${isNum(sim.cagrPct) ? fmtPct(sim.cagrPct, 1) : "-"} · 최대 낙폭 ${fmtPct(sim.mdd.pct, 1)}`}
              </div>
              <div style={{ display: "flex", fontSize: 22, color: C.sub, marginTop: 4 }}>{`${fmtDateKo(sim.start.t)} - ${fmtDateKo(sim.end.t)} 종가 기준`}</div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", width: 500, background: C.panel, border: `2px solid ${C.line}`, borderRadius: 20, padding: "18px 22px" }}>
              <div style={{ display: "flex", fontSize: 24, color: C.sub, marginBottom: 8 }}>{`같은 해 100만원 비교`}</div>
              {shown.map((p) => {
                const me = p.id === def.id;
                const w = Math.max(4, Math.round((p.sim.finalValue / max) * 100));
                return (
                  <div key={p.id} style={{ display: "flex", flexDirection: "column", marginTop: 8 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 22, color: me ? C.accent : C.ink }}>
                      <div style={{ display: "flex" }}>{p.name}</div>
                      <div style={{ display: "flex" }}>{`${fmtKrwUnit(p.sim.finalValue)} (${fmtPct(p.sim.returnPct, 0)})`}</div>
                    </div>
                    <div style={{ display: "flex", height: 12, background: C.line, borderRadius: 6, marginTop: 4 }}>
                      <div style={{ display: "flex", width: `${w}%`, height: 12, borderRadius: 6, background: me ? C.accent : toneColor(p.sim.returnPct) }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", fontSize: 52 }}>투자 수익률 시뮬레이터</div>
        )}

        <div style={{ display: "flex", justifyContent: "space-between", borderTop: `2px solid ${C.line}`, paddingTop: 16, fontSize: 22, color: C.sub }}>
          <div style={{ display: "flex" }}>원화 환산 · 배당·수수료·세금 제외</div>
          <div style={{ display: "flex" }}>과거 수익률은 미래 수익을 보장하지 않습니다</div>
        </div>
      </div>
    ),
    { ...size, fonts: ogFonts(font) },
  );
}
