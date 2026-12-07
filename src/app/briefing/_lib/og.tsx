/**
 * Shared layout for the Open Graph images (/, /gold, /exchange, /bitcoin). 1200×630, rendered by next/og (satori).
 *
 * Font: src/assets/fonts/Pretendard-Bold.subset.woff (SIL OFL, licence next to it). The subset has Latin, digits,
 * common punctuation and 2,780 Hangul syllables but NO arrow glyphs (▲ ▼ ▶), so direction marks are drawn as SVG
 * triangles. Keep every string rendered here to plain Korean words, digits and . , % + - ( ) / · characters.
 */
import type { ReactElement } from "react";
import { fmtKstDateTime, fmtPct, isNum, toneOf } from "@/lib/format";
import { SITE } from "@/lib/site";
import type { Tone } from "@/lib/types";

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_CONTENT_TYPE = "image/png";

const FONT_NAME = "Pretendard";

/** Font file relative to the project root: readFile(join(process.cwd(), OG_FONT_FILE)). */
export const OG_FONT_FILE = "src/assets/fonts/Pretendard-Bold.subset.woff";

/**
 * `fonts` option for ImageResponse. Each opengraph-image.tsx reads the file ONCE at module scope
 * (top-level await), as the Next.js docs require: an async file read inside the handler would stop
 * prerendering under Cache Components.
 */
export function ogFonts(data: Buffer) {
  return [{ name: FONT_NAME, data, style: "normal" as const, weight: 700 as const }];
}

/* Colors: the site tokens (globals.css), with up/down lightened for the dark background. */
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

const toneColor = (t: Tone) => (t === "up" ? C.up : t === "down" ? C.down : C.flat);

function Arrow({ tone, size }: { tone: Tone; size: number }) {
  const color = toneColor(tone);
  if (tone === "flat") return <div style={{ display: "flex", width: size, height: size / 5, background: color, borderRadius: 2 }} />;
  return (
    <svg width={size} height={size} viewBox="0 0 20 20">
      <path d={tone === "up" ? "M10 3 L19 17 L1 17 Z" : "M10 17 L19 3 L1 3 Z"} fill={color} />
    </svg>
  );
}

/** "▲ 1.23%" with an SVG triangle; nothing when the change is unknown. */
function Change({ pct, fontSize }: { pct: number | undefined; fontSize: number }) {
  if (!isNum(pct)) return null;
  const tone = toneOf(pct);
  return (
    <div style={{ display: "flex", alignItems: "center", color: toneColor(tone), fontSize }}>
      <Arrow tone={tone} size={Math.round(fontSize * 0.62)} />
      <div style={{ display: "flex", marginLeft: Math.round(fontSize * 0.22) }}>{fmtPct(Math.abs(pct), 2, false)}</div>
    </div>
  );
}

function Frame({ asOf, children }: { asOf?: number; children: ReactElement | ReactElement[] }) {
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: C.bg, color: C.ink, fontFamily: FONT_NAME, padding: "44px 64px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center" }}>
          <div style={{ display: "flex", width: 14, height: 44, background: C.accent, borderRadius: 4 }} />
          <div style={{ display: "flex", marginLeft: 18, fontSize: 40 }}>{SITE.name}</div>
        </div>
        <div style={{ display: "flex", fontSize: 26, color: C.sub }}>{SITE.tagline}</div>
      </div>
      {children}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: `2px solid ${C.line}`, paddingTop: 22, fontSize: 24, color: C.sub }}>
        <div style={{ display: "flex" }}>{isNum(asOf) && asOf > 0 ? `${fmtKstDateTime(asOf)} 기준 (KST)` : "시세 기준 시각 확인 불가"}</div>
        <div style={{ display: "flex" }}>추세 진단이며 투자 권유가 아닙니다</div>
      </div>
    </div>
  );
}

export interface OgChip {
  label: string;
  value: string;
  /** colors the value by direction */
  pct?: number;
}

export interface OgQuoteInput {
  /** page keyword, e.g. "오늘 금시세" */
  title: string;
  /** what the big number is, e.g. "순금 1돈(3.75g) 국제시세 환산" */
  label: string;
  /** formatted number without unit, e.g. "701,250"; undefined → "데이터를 불러오지 못했습니다" */
  value?: string;
  /** unit after the number, e.g. "원" */
  unit?: string;
  changePct?: number;
  /** e.g. "전일 대비" */
  changeLabel?: string;
  chips?: OgChip[];
  asOf?: number;
}

/** Single-asset image: keyword, one large number, change, up to three supporting figures. */
export function OgQuote(p: OgQuoteInput): ReactElement {
  const chips = (p.chips ?? []).slice(0, 3);
  return (
    <Frame asOf={p.asOf}>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", fontSize: 50, color: C.accent }}>{p.title}</div>
        <div style={{ display: "flex", fontSize: 26, color: C.sub }}>{p.label}</div>
        {p.value ? (
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", alignItems: "baseline" }}>
              <div style={{ display: "flex", fontSize: 124, letterSpacing: -3, lineHeight: 1.1 }}>{p.value}</div>
              {p.unit ? <div style={{ display: "flex", fontSize: 56, marginLeft: 10 }}>{p.unit}</div> : null}
            </div>
            <div style={{ display: "flex", alignItems: "center" }}>
              {p.changeLabel && isNum(p.changePct) ? <div style={{ display: "flex", fontSize: 28, color: C.sub, marginRight: 16 }}>{p.changeLabel}</div> : null}
              <Change pct={p.changePct} fontSize={48} />
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", fontSize: 56, marginTop: 28 }}>데이터를 불러오지 못했습니다</div>
        )}
      </div>
      <div style={{ display: "flex" }}>
        {chips.map((c, i) => (
          <div key={c.label} style={{ display: "flex", flexDirection: "column", background: C.panel, border: `2px solid ${C.line}`, borderRadius: 18, padding: "14px 24px", marginLeft: i ? 18 : 0 }}>
            <div style={{ display: "flex", fontSize: 22, color: C.sub }}>{c.label}</div>
            <div style={{ display: "flex", fontSize: 34, marginTop: 2, color: isNum(c.pct) ? toneColor(toneOf(c.pct)) : C.ink }}>{c.value}</div>
          </div>
        ))}
      </div>
    </Frame>
  );
}

export interface OgBoardRow {
  label: string;
  /** formatted with unit, e.g. "1,470.50원" */
  value: string;
  changePct?: number;
}

/** Site default image: brand, headline and today's key numbers in a 2-column board. */
export function OgBoard({ title, rows, asOf }: { title: string; rows: OgBoardRow[]; asOf?: number }): ReactElement {
  const shown = rows.slice(0, 4);
  return (
    <Frame asOf={asOf}>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", fontSize: 60, color: C.accent }}>{title}</div>
        {shown.length ? (
          <div style={{ display: "flex", flexWrap: "wrap", marginTop: 22 }}>
            {shown.map((r, i) => (
              <div
                key={r.label}
                style={{ display: "flex", flexDirection: "column", width: 524, background: C.panel, border: `2px solid ${C.line}`, borderRadius: 20, padding: "16px 26px", marginLeft: i % 2 ? 24 : 0, marginTop: i > 1 ? 20 : 0 }}
              >
                <div style={{ display: "flex", fontSize: 26, color: C.sub }}>{r.label}</div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 2 }}>
                  <div style={{ display: "flex", fontSize: 46, letterSpacing: -1 }}>{r.value}</div>
                  <Change pct={r.changePct} fontSize={32} />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ display: "flex", fontSize: 44, marginTop: 36, color: C.sub }}>금시세 · 환율 · 비트코인 · 주식 시세와 추세 진단</div>
        )}
      </div>
      <div style={{ display: "flex" }} />
    </Frame>
  );
}
