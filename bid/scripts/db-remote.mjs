// [WS0] 원격(운영) DB 변경은 migrations 만 적용한다.
//   npm run db:remote                       세 DB 모두 wrangler d1 migrations apply --remote (wrangler 가 적용 전에 확인을 묻는다)
//   npm run db:remote -- --file=schema.sql  전체 스키마를 원격에 돌리려는 경우: 대상 DB 의 행 수가 0 일 때만 허락한다
import { DATABASES, remoteFileAllowed, wrangler } from "./lib.mjs";

const run = (args) => wrangler(args);
const fileArg = process.argv.find((a) => a.startsWith("--file="));

if (fileArg) {
  const file = fileArg.slice(7);
  const d = DATABASES.find((x) => x.schema === file.split(/[\\/]/).pop());
  if (!d) { console.error("schema.sql / schema-hist.sql / schema-hist-bidders.sql 중 하나만 받습니다"); process.exit(2); }
  let rows = null;
  try {
    const out = wrangler(["d1", "execute", d.name, "--remote", "--json", "--command", `SELECT COUNT(*) AS n FROM ${d.probe}`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    rows = JSON.parse(out)[0].results[0].n;
  } catch (e) {
    // 표가 아직 없으면(새 DB) 0 으로 본다. 그 밖의 실패는 모름(null) → 거절
    if (/no such table/i.test(String(e.stdout || ""))) rows = 0;
  }
  const v = remoteFileAllowed(file, rows);
  if (!v.ok) { console.error(`멈춤: ${v.why}`); process.exit(1); }
  run(["d1", "execute", d.name, "--remote", `--file=${file}`]);
} else {
  for (const d of DATABASES) {
    console.log(`> ${d.name}: migrations apply (${d.migrations})`);
    run(["d1", "migrations", "apply", d.name, "--remote"]);
  }
}
