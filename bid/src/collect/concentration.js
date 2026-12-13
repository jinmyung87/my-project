// 기관-업체 수주 집중도 (순수 함수). PC 에이전트(compute_stats)가 로컬 사본의 낙찰 행으로 계산해 HIST.concentration 에 쓴다.
// 화면(src/features/concentration.js)과 시험이 같은 기준을 쓴다. 외부 모듈·DB 를 부르지 않는다.
//
// 점수 (0~100) = 단독 응찰 25 + 기관 안 점유율 20 + 연속 수주 15 + 높은 낙찰률 15 + 반복 낙찰 15 + 금액 규모 10
//   단독 응찰   참가 업체 수를 아는 낙찰 중 참가 1곳이었던 비율
//   점유율      같은 기관·같은 구분(물품/용역/공사) 낙찰 건수 중 이 업체 몫. 50% 이상이면 만점
//   연속 수주   낙찰한 해가 끊기지 않고 이어진 가장 긴 햇수 (2년 7점, 3년 12점, 4년 이상 15점)
//   높은 낙찰률 낙찰률(예정가격 대비) 99% 이상인 낙찰의 비율
//   반복 낙찰   3건에서 시작해 20건이면 만점
//   금액 규모   낙찰 금액 합계 1천만 원 0점 ~ 100억 원 10점 (로그 눈금)
// 높은 점수는 '통계적으로 드문 조합'이라는 뜻일 뿐이다. 위법이나 부정을 뜻하지 않는다 (화면 문구도 같게 둔다).

export const MIN_WINS = 3;
export const HIGH_RATE = 99;
export const WINDOW_YEARS = 3;

// 낙찰 업체가 공공기관·비영리 단체로 보이면 뺀다 (산하·출연기관, 협회·조합 위탁 같은 정상적인 반복 수주가 대부분이다)
const PUBLIC_BODY = /(공사|공단|진흥원|개발원|연구원|연구소|정보원|관리원|평가원|재단|협회|조합|학회|대학교|대학|학교|병원|의료원|센터|공제회|중앙회|연합회|위원회|사단법인|재단법인|\(사\)|（사）|\(재\)|（재）|국가|정부|광역시|특별시|특별자치|도청|시청|군청|구청|청$|부$|처$|원$)/;
// 이름 끝의 회사 표기를 떼고 비교한다: '주식회사 한빛', '(주)한빛' → '한빛'
const CORP_MARK = /(주식회사|유한회사|합자회사|합명회사|\(주\)|（주）|㈜|\(유\)|（유）)/g;
const CORP_TEST = new RegExp(CORP_MARK.source);
export const bareName = (nm) => String(nm || "").replace(CORP_MARK, "").replace(/\s+/g, "").trim();

/** 낙찰 업체 이름이 공공기관·단체로 보이면 true (회사 표기가 붙어 있으면 회사로 본다: '한국가스기술공사(주)' 같은 예외는 놓친다) */
export function isPublicBody(nm) {
  const raw = String(nm || "");
  if (!raw.trim()) return true;
  if (CORP_TEST.test(raw)) return false;
  return PUBLIC_BODY.test(bareName(raw));
}

/** 정렬된 연도 목록에서 끊기지 않은 가장 긴 햇수 */
export function longestStreak(years) {
  const ys = [...new Set(years.map(Number).filter((y) => y > 1990))].sort((a, b) => a - b);
  let best = 0, cur = 0, prev = null;
  for (const y of ys) { cur = prev != null && y === prev + 1 ? cur + 1 : 1; best = Math.max(best, cur); prev = y; }
  return best;
}

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const STREAK_PTS = [0, 0, 7, 12, 15];

/** 한 쌍의 집계 → { score, parts } (parts 는 항목별 점수, 화면 설명용) */
export function scorePair({ wins, sole, known, share, streak, hi, rated, amt }) {
  const parts = {
    sole: known ? 25 * clamp01(sole / known) : 0,
    share: 20 * clamp01(share / 0.5),
    streak: STREAK_PTS[Math.min(4, streak)] || 0,
    rate: rated ? 15 * clamp01(hi / rated) : 0,
    repeat: 15 * clamp01((wins - MIN_WINS + 1) / (20 - MIN_WINS + 1)),
    amount: amt > 1e7 ? 10 * clamp01(Math.log10(amt / 1e7) / 3) : 0,
  };
  const score = Math.round(Object.values(parts).reduce((a, b) => a + b, 0));
  return { score: Math.max(0, Math.min(100, score)), parts };
}

export const LEVELS = [[70, "매우 높음", "lv4"], [50, "높음", "lv3"], [30, "보통", "lv2"], [0, "낮음", "lv1"]];
export const levelOf = (score) => LEVELS.find(([min]) => Number(score) >= min) || LEVELS[LEVELS.length - 1];

/**
 * 낙찰 행 → concentration 행 목록.
 * awards: [{ org_cd, org, kind, winner_bizno, winner_nm, prtcpt_n, rate, amt, openg_dt, status }] (status='awarded' 만 센다)
 * opts: { since: 'YYYY-MM-DD' (이 날 이후 개찰만), run: 'YYYY-MM-DD' (계산한 날), minWins, max: 구분별 최대 행 수 }
 */
export function buildPairs(awards, { since = "", run = "", minWins = MIN_WINS, max = 5000 } = {}) {
  const orgTotal = new Map();   // org_cd|kind → 낙찰 건수 (모든 업체)
  const pairs = new Map();      // org_cd|bizno|kind → 집계
  for (const a of awards) {
    if (a.status !== "awarded" || !a.org_cd) continue;
    const dt = String(a.openg_dt || "");
    if (since && dt.slice(0, 10) < since) continue;
    const kind = a.kind || "기타";
    const ok = `${a.org_cd}|${kind}`;
    orgTotal.set(ok, (orgTotal.get(ok) || 0) + 1);
    const biz = String(a.winner_bizno || "");
    if (!/^\d{10}$/.test(biz)) continue;
    const k = `${a.org_cd}|${biz}|${kind}`;
    let p = pairs.get(k);
    if (!p) { p = { org_cd: a.org_cd, org: "", bizno: biz, nm: "", kind, wins: 0, sole: 0, known: 0, hi: 0, rated: 0, amt: 0, years: new Set(), first: dt, last: dt }; pairs.set(k, p); }
    p.wins++;
    if (a.org) p.org = a.org;
    if (a.winner_nm) p.nm = a.winner_nm;
    const n = Number(a.prtcpt_n);
    if (Number.isFinite(n) && n > 0) { p.known++; if (n === 1) p.sole++; }
    const r = Number(a.rate);
    if (a.rate != null && Number.isFinite(r) && r > 0 && r < 200) { p.rated++; if (r >= HIGH_RATE) p.hi++; }
    p.amt += Number(a.amt) > 0 ? Number(a.amt) : 0;
    const y = dt.slice(0, 4);
    if (/^\d{4}$/.test(y)) p.years.add(y);
    if (dt && (!p.first || dt < p.first)) p.first = dt;
    if (dt > p.last) p.last = dt;
  }
  const byKind = new Map();
  for (const p of pairs.values()) {
    if (p.wins < minWins || isPublicBody(p.nm)) continue;
    // 발주 기관과 낙찰 업체 이름이 같으면 (기관 자체 법인 등) 뺀다
    if (p.org && bareName(p.org) && bareName(p.nm) && (bareName(p.org).includes(bareName(p.nm)) || bareName(p.nm).includes(bareName(p.org)))) continue;
    const total = orgTotal.get(`${p.org_cd}|${p.kind}`) || p.wins;
    const share = p.wins / total;
    const streak = longestStreak([...p.years]);
    const { score } = scorePair({ wins: p.wins, sole: p.sole, known: p.known, share, streak, hi: p.hi, rated: p.rated, amt: p.amt });
    const row = {
      org_cd: p.org_cd, bizno: p.bizno, kind: p.kind, org: p.org.slice(0, 120), nm: p.nm.slice(0, 120),
      wins: p.wins, sole: p.sole, known: p.known, org_awards: total, hi: p.hi, rated: p.rated, amt: Math.round(p.amt),
      years: [...p.years].sort().join(","), streak, first_dt: p.first.slice(0, 10), last_dt: p.last.slice(0, 10), score, run,
    };
    const list = byKind.get(p.kind) || [];
    list.push(row);
    byKind.set(p.kind, list);
  }
  const out = [];
  for (const list of byKind.values()) {
    list.sort((a, b) => b.score - a.score || b.wins - a.wins || (a.org_cd + a.bizno < b.org_cd + b.bizno ? -1 : 1));
    out.push(...list.slice(0, max));
  }
  return out;
}

/** 화면에 보일 근거 문장들 (이스케이프는 부르는 쪽이 한다) */
export function reasons(r) {
  const out = [];
  if (r.known) out.push(`단독 응찰 ${Math.round((r.sole / r.known) * 100)}% (${r.sole}/${r.known}건)`);
  if (r.org_awards) out.push(`기관 낙찰 중 ${Math.round((r.wins / r.org_awards) * 100)}% (${r.wins}/${r.org_awards}건)`);
  if (r.streak >= 2) out.push(`${r.streak}년 연속 수주`);
  if (r.rated && r.hi) out.push(`낙찰률 99% 이상 ${r.hi}건`);
  return out;
}
