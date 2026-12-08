// [WS0] 내 PC DB 세 개를 schema*.sql 로 만든다. 뒤에 붙인 인자는 wrangler 에 그대로 넘긴다 (예: --persist-to C:/bidtmp)
//   npm run db:local -- --persist-to C:/bidtmp
import { DATABASES, wrangler } from "./lib.mjs";

const extra = process.argv.slice(2);
for (const d of DATABASES) {
  console.log(`> ${d.name} <- ${d.schema}`);
  wrangler(["d1", "execute", d.name, "--local", `--file=${d.schema}`, ...extra]);
}
