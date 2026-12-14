// 관리자 비밀번호 초기화 (잊었을 때). 운영 DB 에서 비밀번호를 지우고 운영자 로그인을 모두 끊는다.
// 그 뒤 /admin/login 에 아이디 admin, 비밀번호 1234 로 들어오면 새 비밀번호를 정하는 팝업이 뜬다. 초기화한 뒤에는 바로 들어가서 정할 것.
//   npm run admin:reset                          운영 DB
//   npm run admin:reset -- --local=<persist 폴더>  내 PC 시험용 DB
import { wrangler } from "./lib.mjs";

const localArg = process.argv.find((a) => a.startsWith("--local="));
const target = localArg ? ["--local", `--persist-to=${localArg.slice(8)}`] : ["--remote"];
wrangler(["d1", "execute", "bid-alert", ...target, "--command",
  "DELETE FROM settings WHERE k IN ('admin_pw','admin_setup'); DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE provider='local')"],
  { stdio: ["ignore", "inherit", "inherit"], env: { ...process.env, CI: "1" } });
console.log("관리자 비밀번호를 초기화했습니다. 지금 바로 /admin/login 에서 admin / 1234 로 들어가 새 비밀번호를 정하세요.");
