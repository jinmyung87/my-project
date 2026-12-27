// [아침 나눠 보내기] 한국 07:00~07:55 (22:00~22:55 UTC) 에 5분마다 도는 실행들이 아침 일을 나눠 맡는다.
// Cloudflare 무료 요금제는 실행 1회에 D1 질의 50번(batch 하나 = 1번)·외부 호출 50번까지다. 수집·메일·운영 보고·정리를 한 실행에 다 넣으면
// 구독이 열 몇 명만 되어도 한도를 넘어, 뒤쪽 구독은 메일을 못 받고 보고·정리도 돌지 않는다. 그래서:
//   첫 실행   수집·건수 → 남은 몫으로 아침 메일
//   다음 실행 앞 실행이 멈춘 구독 다음부터 이어서 메일 → 다 보냈으면 운영 보고 · 정리 · 면허 이름 목록
//   LATE_MIN  이 분(分)이 지났는데 메일이 남아 있으면 보고·정리를 먼저 한다 (메일이 아무리 밀려도 보고·정리는 그날 돈다)
//   55분까지도 못 보낸 구독은 다음 날 아침에 가장 먼저 보낸다 (새 공고는 last_sent 뒤의 것을 모두 싣는다. 최대 3일)
// 상태는 meta 의 'morning' 한 줄(JSON)에 적는다. 메일 한 통의 발송 기록·구독 갱신과 같은 batch 에 들어가므로, 실행이 도중에 끊겨도 적힌 메일은 또 보내지 않는다
// (보낸 직후 batch 를 적기 전에 끊기면 그 한 통만 다시 갈 수 있다).
import { kstNowStr } from "./util.js";
import { sendDigests } from "./alerts.js";
import { dailyReport, logEvent } from "./monitor.js";
import { meterEnv } from "./features/common.js";

/** wrangler.toml 의 crons 와 글자까지 같아야 한다 */
export const MORNING_CRON = "*/5 22 * * *";
/** 손으로 부를 때 쓰는 예전 식 (배포 목록에는 없다). 오늘 일을 이미 마쳤어도 처음부터 다시 돈다 */
export const MORNING_AGAIN = "0 22 * * *";
// 한 실행에서 쓰는 몫. 한도 50 에서 조금 남긴다. KEEP = 마지막 상태 저장과 오류 기록 몫
export const MORNING_D1 = 47, MORNING_EXT = 46;
const KEEP = 2;
const SYNC_EXT = 20;          // 수집 한 번이 쓸 수 있는 외부 호출 (공고 받기 18 + IndexNow 2)
const PREP = 18;              // 메일 준비(구독·공고·사건·서류함·장부·구역 읽기)에 드는 D1 질의의 넉넉한 값. 이만큼 없으면 시작하지 않는다
const LATE_MIN = 40, TRIES = 3;
const LOCK_MS = 4 * 60e3;     // 이 시간 동안 소식이 없으면 앞 실행이 끊긴 것으로 본다 (메일을 보낼 때마다 늘린다)

const parse = (v) => { try { const x = JSON.parse(v || "null"); return x && typeof x === "object" && x.mail ? x : null; } catch { return null; } };
const over = (v) => v === "ok" || Number(v) >= TRIES; // 마쳤거나, 세 번 시도해도 안 된 일
const finished = (st) => !!st.mail.end && over(st.report) && over(st.clean) && over(st.top);

/** 이번 아침에 아직 살펴보지 않은 구독. from(어제 멈춘 자리) 다음부터 id 순으로 한 바퀴 돌고, at 은 이번 아침에 마지막으로 살펴본 구독 */
export function restOf(subs, { from = "", at = "" } = {}) {
  const lap = (id) => (id > from ? 0 : 1);
  const after = (id) => !at || lap(id) > lap(at) || (lap(id) === lap(at) && id > at);
  return subs.filter((s) => after(s.id)).sort((a, b) => lap(a.id) - lap(b.id) || (a.id < b.id ? -1 : 1));
}

/** 아침 실행 하나. o = { origin, now, minute: 예정 시각의 분, again, sync(), clean(), top() } → "busy" | "idle" | "more" | "done" */
export async function morning(env, o) {
  const now = o.now || new Date(), today = kstNowStr(now).slice(0, 10), m = meterEnv(env);
  env.METER = { ext: 0 };
  const left = () => MORNING_D1 - KEEP - m.calls();
  const room = (d1, ext = 2) => left() >= d1 && env.METER.ext + ext <= MORNING_EXT; // ext 2 = 메일 한 통 (일시 오류로 한 번 더 시도할 때까지)

  const kv = Object.fromEntries((await env.DB.prepare("SELECT k, v FROM meta WHERE k IN ('morning','last_expiry_notice')").all()).results.map((r) => [r.k, r.v]));
  const prev = parse(kv.morning), same = prev && prev.day === today ? prev : null;
  if (same && Number(same.lock) > Date.now()) return "busy";
  if (same && finished(same) && !o.again) return "idle";
  const carry = !same && prev && !prev.mail.done; // 어제 아침에 다 보내지 못했다
  const st = same && !finished(same) ? same : { day: today, lock: 0, sync: 0, report: 0, clean: 0, top: 0, carry: carry ? 1 : 0,
    mail: { from: carry ? String(prev.mail.at || prev.mail.from || "") : "", at: "", done: 0, end: 0, once: null, sent: 0, fail: 0 } };
  const first = !st.sync;
  st.sync = 1; st.lock = Date.now() + LOCK_MS;
  // 자리 맡기: 읽은 뒤에 다른 실행이 고쳤으면 물러난다
  const got = await env.DB.prepare("INSERT INTO meta (k,v) VALUES ('morning',?1) ON CONFLICT(k) DO UPDATE SET v=?1 WHERE v=?2").bind(JSON.stringify(st), kv.morning ?? "").run();
  if (!got?.meta?.changes) return "busy";

  const stmt = () => { st.lock = Date.now() + LOCK_MS; return env.DB.prepare("INSERT INTO meta (k,v) VALUES ('morning',?1) ON CONFLICT(k) DO UPDATE SET v=?1").bind(JSON.stringify(st)); };
  const step = async (area, fn) => { try { await fn(); return true; } catch (e) { await logEvent(env, "error", area, e); return false; } };
  // 하루 한 번 하는 일. 시작할 때 횟수를 적어 두므로, 그 일 때문에 실행이 끊겨도 TRIES 번까지만 다시 한다
  const task = async (key, area, d1, ext, fn) => {
    if (over(st[key]) || !room(d1 + 1, ext)) return;
    st[key] = (Number(st[key]) || 0) + 1;
    await stmt().run();
    if (await step(area, fn)) st[key] = "ok";
  };
  const chores = async () => {
    await task("report", "report", 5, 2, () => dailyReport(env, o.origin, now, { notes: [
      st.carry ? "어제 아침 메일을 07시 55분까지 다 보내지 못해 오늘 아침에 이어서 보냄" : "",
      st.mail.end ? "" : `아침 메일을 아직 다 보내지 못함 (지금까지 ${st.mail.sent || 0}통). 계속되면 유료 요금제가 필요함`].filter(Boolean) }));
    await task("clean", "cleanup", 3, 0, o.clean);
    // 면허 이름 목록(입력 도우미)은 급하지 않으므로 맨 뒤에 둔다 (실패하면 어제 목록이 남는다)
    await task("top", "toplic", 2, 0, o.top);
  };

  try {
    if (first) { await o.sync(); env.METER.ext += SYNC_EXT; }
    const late = Number(o.minute) >= LATE_MIN;
    if (late) await chores();
    if (!st.mail.end) {
      if (!o.origin && env.EMAIL_MOCK !== "1") {
        // 사이트 주소가 없으면 메일 속 링크가 모두 깨지므로 보내지 않는다 (내 PC 테스트는 예외)
        await logEvent(env, "error", "config", "SITE_URL 이 비어 있어 아침 메일을 보내지 않았습니다. wrangler.toml 의 SITE_URL 을 채우고 다시 배포하세요.");
        st.mail.done = st.mail.end = 1;
      } else if (room(PREP)) {
        const run = { st: st.mail, notice: kv.last_expiry_notice !== today, room, left, stmt, rest: (subs) => restOf(subs, st.mail) };
        if (await step("digest", () => sendDigests(env, o.origin, now, { run }))) st.mail.end = st.mail.done && !st.mail.once && !run.notice ? 1 : 0;
      }
    }
    if (st.mail.end) await chores();
  } finally {
    st.lock = 0;
    await env.DB.prepare("UPDATE meta SET v=? WHERE k='morning'").bind(JSON.stringify(st)).run().catch(() => {}); // 못 적으면 LOCK_MS 뒤의 실행이 이어받는다
  }
  return finished(st) ? "done" : "more";
}
