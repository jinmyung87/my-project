// 진행 중 공고의 건수 모음. 매시 크론이 한 번 훑어 meta 에 적고, 화면은 그 한 줄만 읽는다.
// 왜: D1 무료 요금제는 하루에 읽을 수 있는 행이 500만이고 넘으면 질의가 실패한다. 진행 중 공고가 9천 건이면 COUNT 한 번에 약 1만 8천 행을
//   읽는데, 예전에는 고정 주소(/kind·/region·/m·/k)를 열 때마다 같은 표를 서너 번 다시 셌다.
//   meta 'stats'   {active,today,closing}  첫 화면 (예전과 같은 모양)
//   meta 'counts'  고정 주소마다 [진행 중, 48시간 안 마감, 최근 7일, 지역제한, 1억 미만, 1~10억, 10억 이상] (+ 구분별 건수)
//   meta 'cats'    분류 300개의 건수와, 고정 주소마다 많이 나오는 분류 8개 (3시간마다)
//   meta 'counts_state'  { cats_at, sm_day, sm_n }  분류를 센 시각과, 하루 한 번 센 sitemap 대상 공고 수
// 값은 다음 수집까지 최대 1시간(분류는 3시간) 늦을 수 있다. 목록 자체는 늘 지금 자료를 읽는다. meta 가 비어 있으면 화면이 직접 센다.
import { kstNowStr, KIND_LIST, REGIONS, AWARD_KEYS, awardWhere, regionWhere, latestOf, NOT_PRACTICE, kwCol } from "./util.js";
import { SEED_KEYWORDS } from "./pages.js";

// 목록에 보일 공고: 마감 전, 취소 아님, 연습용(가상입찰) 아님(OPEN) + 최신 차수(ACTIVE). ? = 지금 시각(KST)
export const OPEN = `(clse_dt = '' OR clse_dt >= ?) AND ntce_kind <> '취소공고' AND ${NOT_PRACTICE}`;
export const ACTIVE = `${OPEN} AND ${latestOf("bids")}`;
// 검색엔진에 알릴 공고: 취소·정정 전 차수·연습용 제외, 진행 중이거나 마감 후 30일 이내 (상세 페이지의 색인 기준과 같다). ? = 30일 전(KST)
// 마감일이 없는 공고(소수)는 따로 읽는다: 한 조건에 OR 로 묶으면 마감일 인덱스 순서를 쓰지 못해 2만 건을 다시 정렬한다
const INDEXED = `ntce_kind <> '취소공고' AND ${NOT_PRACTICE} AND ${latestOf("bids")}`;
export const SITEMAP_BIDS = `clse_dt >= ? AND ${INDEXED}`;
export const SITEMAP_NODATE = `clse_dt = '' AND ${INDEXED}`;
export const staleCut = (now = new Date()) => kstNowStr(new Date(now.getTime() - 30 * 864e5));
// 지원사업(기업마당)은 입찰공고 목록에 섞지 않는다
export const BIDS_ONLY = "src <> 'bizinfo'";

// 고정 주소 하나 = 이름표(key) + SQL 조건. 조건은 모두 코드에 있는 고정 글자라 바인딩이 필요 없다
const kwCond = (k) => `(${["name", "category", "dminstt"].map((c) => `${kwCol(c, k)} LIKE '%${k}%'`).join(" OR ")})`;
const DIMS = [
  ...REGIONS.map((r) => ["r:" + r, regionWhere(r)]),
  ...AWARD_KEYS.map((m) => ["m:" + m, awardWhere([m])]),
  ...SEED_KEYWORDS.map((k) => ["q:" + k, kwCond(k)]),
];
// 이름표별 건수를 열 40개 대신 '3,0,12,…' 글자 두 칸으로 받는다: 결과 크기가 절반 아래로 줄어 크론의 CPU(한 번에 10ms)를 아낀다.
// D1 은 함수 인자를 32개까지만 받아 둘로 나눈다. printf 의 %d 는 NULL(해당 줄이 모두 빈 값)을 0 으로 쓴다
const HALF = Math.ceil(DIMS.length / 2);
const packed = (list, as) => `printf('${list.map(() => "%d").join()}', ${list.map(([, cond]) => `SUM(${cond})`).join(", ")}) AS ${as}`;
const DIM_COLS = `${packed(DIMS.slice(0, HALF), "d0")}, ${packed(DIMS.slice(HALF), "d1")}`;
const dimsOf = (row) => `${row.d0},${row.d1}`.split(",");
const CATS_MAX = 300, TOP = 8;
const CATS_EVERY_MS = 3 * 3600e3 - 10 * 60e3; // 3시간마다 (크론이 몇 분 일찍 돌아도 건너뛰지 않게 조금 짧게)

const put = (env, k, v) => env.DB.prepare("INSERT INTO meta (k,v) VALUES (?1,?2) ON CONFLICT(k) DO UPDATE SET v=?2").bind(k, JSON.stringify(v));

/** 크론: 건수를 세어 meta 에 적는다 (D1 호출 2번. 분류까지 세는 3시간마다는 4번). opts.cats=false 면 분류는 건너뛴다 */
export async function refreshCounts(env, now = new Date(), opts = {}) {
  const nowK = kstNowStr(now), ago = (d) => kstNowStr(new Date(now.getTime() + d * 864e5));
  // 한 번 훑으면서 (구분 × 마감 임박 × 새 공고 × 지역제한 × 금액 구간)으로 묶는다. 묶음은 많아야 144줄이고, 나머지는 여기서 더하기만 한다
  const [scan, state] = await env.DB.batch([
    env.DB.prepare(`SELECT kind, (clse_dt <> '' AND clse_dt <= ?1) AS c, (ntce_dt >= ?2) + (ntce_dt >= ?3) AS w,
      (regions <> '' AND regions NOT LIKE '%전국%') AS r, (presmpt > 0) + (presmpt >= 1e8) + (presmpt >= 1e9) AS a, COUNT(*) AS n, ${DIM_COLS}
      FROM bids WHERE ${ACTIVE.replace("?", "?4")} AND ${BIDS_ONLY} GROUP BY 1, 2, 3, 4, 5`).bind(ago(2), nowK.slice(0, 10), ago(-7), nowK),
    env.DB.prepare("SELECT v FROM meta WHERE k='counts_state'"),
  ]);
  const n = {}, stats = { active: 0, today: 0, closing: 0 };
  const add = (key, g, x, ki) => {
    if (!x) return;
    const e = (n[key] ||= [0, 0, 0, 0, 0, 0, 0, ...(ki == null ? [] : [0, 0, 0])]);
    e[0] += x;
    if (g.c) e[1] += x;
    if (g.w) e[2] += x;
    if (g.r) e[3] += x;
    if (g.a) e[3 + g.a] += x;
    if (ki >= 0) e[7 + ki] += x;
  };
  for (const g of scan.results || []) {
    const ki = KIND_LIST.indexOf(g.kind);
    stats.active += g.n;
    if (g.w === 2) stats.today += g.n;
    if (g.c) stats.closing += g.n;
    if (ki >= 0) add("k:" + g.kind, g, g.n);
    dimsOf(g).forEach((x, i) => { if (x !== "0") add(DIMS[i][0], g, Number(x), ki); });
  }
  await env.DB.batch([put(env, "stats", stats), put(env, "counts", { at: now.toISOString(), n })]);

  const st = parse(state.results?.[0]?.v) || {};
  if (opts.cats !== false && !(now - Date.parse(st.cats_at || "") < CATS_EVERY_MS)) await refreshCats(env, now, st);
  return stats;
}

async function refreshCats(env, now, st) {
  const day = kstNowStr(now).slice(0, 10), daily = st.sm_day !== day;
  const kinds = packed(KIND_LIST.map((k) => [k, `kind = '${k}'`]), "k");
  const [res, sm] = await env.DB.batch([
    env.DB.prepare(`SELECT category, COUNT(*) AS n, ${kinds}, ${DIM_COLS} FROM bids WHERE ${ACTIVE} AND ${BIDS_ONLY} AND +category <> ''
      GROUP BY +category ORDER BY n DESC, category LIMIT ${CATS_MAX}`).bind(kstNowStr(now)),
    ...(daily ? [env.DB.prepare(`SELECT COUNT(*) AS n FROM bids WHERE ${SITEMAP_BIDS}`).bind(staleCut(now))] : []),
  ]);
  const rows = res.results || [], top = {};
  // 고정 주소마다 많은 순 8개만 끼워 넣기로 고른다. 300줄 × 42개를 모두 정렬하면 크론 한 번의 CPU 한도(10ms)의 절반을 쓴다
  const before = (x, i, b) => x > b[1] || (x === b[1] && rows[i].category < rows[b[0]].category);
  const keys = [...KIND_LIST.map((k) => "k:" + k), ...DIMS.map(([key]) => key)];
  for (let i = 0; i < rows.length; i++) {
    const vals = [...rows[i].k.split(","), ...dimsOf(rows[i])];
    for (let j = 0; j < vals.length; j++) {
      if (vals[j] === "0") continue;
      const x = Number(vals[j]), best = (top[keys[j]] ||= []);
      if (best.length === TOP && !before(x, i, best[TOP - 1])) continue;
      let at = best.length;
      while (at && before(x, i, best[at - 1])) at--;
      best.splice(at, 0, [i, x]);
      if (best.length > TOP) best.pop();
    }
  }
  await env.DB.batch([
    put(env, "cats", { at: now.toISOString(), list: rows.map((r) => [r.category, r.n]), top }),
    put(env, "counts_state", { cats_at: now.toISOString(), sm_day: day, sm_n: daily ? sm.results?.[0]?.n || 0 : st.sm_n || 0 }),
  ]);
}

// ---------------------------------------------------------------- 화면 쪽
export const parse = (v) => { try { const o = JSON.parse(v || "null"); return o && typeof o === "object" ? o : null; } catch { return null; } };

/** 목록 조건 → 저장된 건수의 이름표. 조건이 '구분 + 하나'보다 많거나 세어 두지 않은 값이면 null (화면이 직접 센다) */
export function countKey({ q = "", kind = "", region = "", category = "", src = "", ev = "", method = "" }) {
  if (category || src || ev) return null;
  const seed = q ? SEED_KEYWORDS.find((k) => k.toLowerCase() === q.toLowerCase()) : "";
  if (q && !seed) return null;
  const one = [region && "r:" + region, method && "m:" + method, seed && "q:" + seed].filter(Boolean);
  if (one.length > 1) return null;
  return one.length ? { key: one[0], kind } : kind ? { key: "k:" + kind, kind: "" } : null;
}
/** 저장된 총 건수. 모르면 null. 이름표가 없으면 0건이라는 뜻이다 (0건은 적지 않는다) */
export function totalOf(counts, k) {
  if (!counts?.n || !k) return null;
  const e = counts.n[k.key];
  return !e ? 0 : k.kind ? e[7 + KIND_LIST.indexOf(k.kind)] || 0 : e[0];
}
/** 고정 주소 1쪽의 현황 숫자. 없으면 null */
export function aggOf(counts, k) {
  const e = counts?.n?.[k?.key];
  return e ? { closing: e[1], week: e[2], restricted: e[3], s: e[4], m: e[5], l: e[6] } : null;
}
/** 많이 나오는 분류 [{ category, n }]. 분류를 아직 세지 않았으면 null */
export const topCatsOf = (cats, k) => (Array.isArray(cats?.list) && k ? (cats.top?.[k.key] || []).map(([i, n]) => ({ category: cats.list[i]?.[0] || "", n })).filter((c) => c.category) : null);
/** 분류 목록 [{ category, n }]. 아직 세지 않았으면 null */
export const catsOf = (cats) => (Array.isArray(cats?.list) ? cats.list.map(([category, n]) => ({ category, n })) : null);
