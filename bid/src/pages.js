// 서버 렌더링 HTML (검색엔진에 잘 잡히도록 공고·분류·지역마다 정적 URL)
import { esc, won, dday, kstNowStr, KIND_LIST, REGIONS, shortRegion, bizInfo, iga } from "./util.js";
import { bidRowHtml } from "./alerts.js";

// 색인용 키워드 페이지(/k/키워드)와 홈의 바로가기. 입찰이 잦은 업종 위주.
export const SEED_KEYWORDS = ["청소", "방역", "시설관리", "경비", "CCTV", "홈페이지", "소프트웨어", "인쇄", "급식", "조경", "도장", "전기", "소방", "통신", "폐기물", "측량"];

// 시안 A "서류와 관인": 흰 서류 위의 먹색 글자, 빨간 인주는 마감 관인과 오류에만 쓴다. 외부 글꼴 없이 시스템 명조·고딕을 쓴다.
const CSS = `
:root{color-scheme:light;--paper:#fff;--desk:#f3f4f1;--desk-2:#e7e9e4;--ink:#172033;--ink-2:#3c4558;--ink-3:#59627a;--rule:#d5d9e0;--rule-2:#a3aab7;--seal:#b3141f;--seal-wash:#fbeceb;--focus:#2450d6;--on-band:#fff;--on-band-2:#c6ccd8;--row-hover:#f6f7f9;--ink-hover:#24304a;--env:#eef0f3;--env-flap:#e4e7ec;--ok:#17603a;
  --serif:"Noto Serif KR","Nanum Myeongjo","AppleMyungjo","Batang","BatangChe",serif;
  --sans:"Pretendard","Pretendard Variable",-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",system-ui,sans-serif;
  --ease:cubic-bezier(.2,.8,.2,1);--fast:160ms;--mid:420ms;--wrap:1200px;--gut:clamp(16px,4vw,40px);--r-ctl:6px;--r-sheet:3px;--r-panel:8px;
  --shadow:0 1px 2px rgba(23,32,51,.08),0 6px 18px -8px rgba(23,32,51,.18)}
*,*::before,*::after{box-sizing:border-box}
html,body{overflow-x:clip}
html{-webkit-text-size-adjust:100%;scroll-padding-top:80px;scroll-behavior:smooth}
body{margin:0;font-family:var(--sans);font-size:17px;line-height:1.65;color:var(--ink);background:var(--paper);word-break:keep-all;overflow-wrap:anywhere;-webkit-tap-highlight-color:rgba(23,32,51,.1)}
h1,h2,h3{font-family:var(--serif);color:var(--ink);font-weight:700;line-height:1.3;margin:0 0 10px;text-wrap:balance;overflow-wrap:break-word;min-width:0}
h1{font-size:clamp(26px,3.4vw,38px);letter-spacing:-.025em}
h2{font-size:clamp(21px,2.4vw,27px);letter-spacing:-.02em;margin-bottom:14px}
h3{font-size:18px;margin-bottom:6px}
p{margin:.5em 0}
a{color:var(--ink);text-underline-offset:.2em;text-decoration-thickness:1px}
a:hover{text-decoration-thickness:2px}
button,input,select{font:inherit;color:inherit}
a,button,summary,select,label{touch-action:manipulation}
:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
.skip{position:absolute;left:12px;top:-60px;background:var(--paper);color:var(--ink);padding:8px 12px;border:1px solid var(--ink);border-radius:var(--r-ctl);z-index:20}
.skip:focus-visible{top:12px}
.sr,.bid-amt .lbl,.bid-reg .lbl{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.wrap{width:100%;max-width:var(--wrap);margin-inline:auto;padding-inline:var(--gut)}
/* 화면 폭 띠: 배치는 본문 폭 그대로 두고 배경만 양옆 끝까지 칠한다 (가로 스크롤 없음) */
.bleed{border-image:conic-gradient(var(--bleed) 0 0) fill 0//0 100vw}
/* buttons */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:12px 24px;background:var(--ink);color:var(--on-band);border:1px solid var(--ink);border-radius:var(--r-ctl);font-weight:600;font-size:17px;line-height:1.2;text-decoration:none;white-space:nowrap;cursor:pointer;font-family:inherit;transition:background-color var(--fast) var(--ease),color var(--fast) var(--ease),transform var(--fast) var(--ease)}
.btn:hover{background:var(--ink-hover);border-color:var(--ink-hover)}
.btn:active{transform:translateY(1px)}
.btn[disabled]{background:#e3e5e9;border-color:#e3e5e9;color:var(--ink-3);cursor:progress;transform:none}
.btn.ghost{background:var(--paper);color:var(--ink);border-color:var(--ink)}.btn.ghost:hover{background:var(--desk)}
.btn.danger{background:var(--paper);color:var(--seal);border-color:var(--seal)}.btn.danger:hover{background:var(--seal-wash)}
.btn.big{min-height:52px;padding:14px 28px}
.btn.sm{min-height:40px;padding:8px 16px;font-size:15px}
/* header */
header.top{position:sticky;top:0;z-index:10;background:var(--paper);border-bottom:1px solid var(--rule)}
header.top .in{max-width:var(--wrap);margin:0 auto;padding:0 var(--gut);display:flex;align-items:center;gap:16px;min-height:64px}
.logo{display:inline-flex;align-items:center;gap:8px;font-family:var(--serif);font-weight:700;font-size:20px;text-decoration:none;color:var(--ink);letter-spacing:-.01em;white-space:nowrap}
.logo .mark{display:inline-grid;place-items:center;width:28px;height:28px;border:2px solid var(--seal);color:var(--seal);border-radius:2px;font-size:15px;line-height:1;box-shadow:inset 0 0 0 2px var(--paper),inset 0 0 0 3px var(--seal);flex:none}
header.top nav{display:flex;align-items:center;gap:4px;margin-left:auto}
header.top nav a{padding:8px 12px;border-radius:var(--r-ctl);text-decoration:none;color:var(--ink-2);font-size:15px;white-space:nowrap}
header.top nav a:hover{background:var(--desk);color:var(--ink)}
header.top nav a.pill{background:var(--ink);color:var(--on-band);font-weight:600;padding:9px 16px;margin-left:8px}
header.top nav a.pill:hover{background:var(--ink-hover)}
main{max-width:var(--wrap);margin:0 auto;padding:0 var(--gut) 48px}
/* 관인: 마감 5일 이내는 빨간 인주, 그 뒤는 먹. 마감됐거나 모르면 찍지 않는다 */
.seal{--s:48px;display:inline-grid;place-content:center;justify-items:center;width:var(--s);height:var(--s);flex:none;border:2px solid var(--seal);border-radius:2px;box-shadow:inset 0 0 0 2px var(--paper),inset 0 0 0 3px var(--seal);color:var(--seal);background:var(--paper);font-family:var(--serif);line-height:1.05;text-align:center;transform:rotate(-4deg);white-space:nowrap}
.seal-l{font-family:var(--sans);font-size:11px;font-weight:600}
.seal-n{font-size:15px;font-weight:700;font-variant-numeric:tabular-nums;letter-spacing:-.02em}
.seal.far{border-color:var(--ink-3);color:var(--ink-2);box-shadow:inset 0 0 0 2px var(--paper),inset 0 0 0 3px var(--ink-3)}
.seal.end{border:1px dashed var(--rule-2);box-shadow:none;color:var(--ink-3);transform:none}
.seal.end .seal-n{font-size:13px;font-family:var(--sans);font-weight:600}
.key{display:inline-flex;align-items:center;gap:8px}
.key i{width:12px;height:12px;border:2px solid var(--seal);border-radius:1px;transform:rotate(-4deg);flex:none}
.dojang{display:inline-grid;place-items:center;width:76px;height:76px;border-radius:50%;border:2px solid var(--seal);color:var(--seal);box-shadow:inset 0 0 0 3px var(--paper),inset 0 0 0 4px var(--seal);font-family:var(--serif);font-weight:700;font-size:17px;line-height:1.1;text-align:center;font-variant-numeric:tabular-nums;transform:rotate(-8deg)}
@keyframes stamp{0%{opacity:0;transform:rotate(-14deg) scale(1.7)}60%{opacity:1;transform:rotate(-3deg) scale(.93)}100%{opacity:1;transform:rotate(-4deg) scale(1)}}
@keyframes stamp-round{0%{opacity:0;transform:rotate(-20deg) scale(1.7)}60%{opacity:1;transform:rotate(-7deg) scale(.93)}100%{opacity:1;transform:rotate(-8deg) scale(1)}}
/* D-day 표시 (공고 상세): 직사각 도장 */
.dd{display:inline-block;padding:1px 8px;border:2px solid var(--ink-3);border-radius:2px;font-family:var(--serif);font-size:14px;font-weight:700;line-height:1.5;color:var(--ink-2);background:var(--paper);font-variant-numeric:tabular-nums;box-shadow:inset 0 0 0 2px var(--paper),inset 0 0 0 3px var(--ink-3);transform:rotate(-3deg)}
.dd.hot,.dd.today{border-color:var(--seal);color:var(--seal);box-shadow:inset 0 0 0 2px var(--paper),inset 0 0 0 3px var(--seal)}
.dd.today{background:var(--seal);color:var(--on-band);box-shadow:inset 0 0 0 2px var(--seal),inset 0 0 0 3px var(--on-band)}
.dd.end{border:1px dashed var(--rule-2);box-shadow:none;color:var(--ink-3);transform:none}
.dd.lg{font-size:18px;padding:4px 14px;margin-right:8px}
/* hero */
.hero{padding:clamp(28px,5vw,64px) 0 clamp(28px,4vw,48px)}
.hero.split{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,6fr);gap:clamp(32px,4vw,64px);align-items:center}
.hero h1{font-size:clamp(30px,4.4vw,52px);line-height:1.24;max-width:16em}
.hero:not(.split) h1{font-size:clamp(28px,3.6vw,42px)}
.hero .lead{margin:18px 0 0;font-size:18px;color:var(--ink-2);max-width:36em}
.hero-alt{margin:16px 0 0;color:var(--ink-3);font-size:15px}
.hero-alt a{font-weight:600;margin-right:8px}
/* search */
.search{margin-top:28px;padding:20px;background:var(--desk);border:1px solid var(--rule);border-radius:var(--r-panel);display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px}
.search .q,.search .go{grid-column:1/-1}
.search label{margin:0 0 6px}
.search .go .btn{width:100%}
.hero:not(.split) .search{grid-template-columns:minmax(0,2fr) minmax(0,1fr) minmax(0,1fr) auto;align-items:end;max-width:960px}
.hero:not(.split) .search .q,.hero:not(.split) .search .go{grid-column:auto}
@media(min-width:1080px){.hero.split .search{grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto;align-items:end}.hero.split .search .go{grid-column:auto}}
/* form fields */
input:not([type=checkbox]):not([type=radio]),select{width:100%;min-height:48px;padding:11px 12px;background:var(--paper);color:var(--ink);border:1px solid var(--rule-2);border-radius:var(--r-ctl);font-size:17px;font-family:inherit;transition:border-color var(--fast) var(--ease)}
input:hover,select:hover{border-color:var(--ink-3)}
input:not([type=checkbox]):not([type=radio]):focus-visible,select:focus-visible{outline:none;border-color:var(--focus);box-shadow:0 0 0 3px rgba(36,80,214,.28)}
input[type=checkbox],input[type=radio]{accent-color:var(--ink)}
::placeholder{color:#6b7385}
label{display:block;font-size:14px;font-weight:600;color:var(--ink-2);margin:16px 0 6px}
.hint{display:block;font-weight:400;color:var(--ink-3);font-size:14px}
.req{color:var(--seal);font-weight:700}
fieldset.chk{border:0;padding:0;margin:16px 0 0;min-width:0}fieldset.chk legend{font-size:14px;font-weight:600;color:var(--ink-2);margin-bottom:4px;padding:0}
.ck{display:inline-flex;align-items:center;gap:8px;font-weight:400;color:var(--ink);margin:0 20px 0 0;min-height:40px;font-size:16px;cursor:pointer}
.ck input{width:20px;height:20px;margin:0;flex:none}
.two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px}
.unit{display:flex;align-items:center;border:1px solid var(--rule-2);border-radius:var(--r-ctl);background:var(--paper)}
.unit input:not([type=checkbox]){border:0;background:none;text-align:right;font-variant-numeric:tabular-nums;min-width:0;box-shadow:none}
.unit input:focus-visible{outline:0;box-shadow:none}
.unit:focus-within{border-color:var(--focus);box-shadow:0 0 0 3px rgba(36,80,214,.28)}
.unit>span{padding:0 12px 0 4px;color:var(--ink-3);white-space:nowrap;font-size:15px}
[aria-invalid=true]{border-color:var(--seal)!important;box-shadow:inset 0 0 0 1px var(--seal)}
.unit:has([aria-invalid=true]){border-color:var(--seal)}
/* today strip */
section.today{--bleed:var(--desk);border-block:1px solid var(--rule);padding:22px 0;display:grid;grid-template-columns:auto minmax(0,1fr);gap:16px 48px;align-items:center}
.statline{display:flex;flex-wrap:wrap;gap:8px 32px;margin:0;font-size:15px;color:var(--ink-2)}
.statline>*{color:inherit;text-decoration:none}
.statline em{display:block;font-style:normal;font-size:14px;color:var(--ink-3)}
.statline b{font-family:var(--serif);font-weight:700;font-size:28px;line-height:1.2;color:var(--ink);font-variant-numeric:tabular-nums;margin-right:2px}
.statline b.hot{color:var(--ink)}
.statline a:hover b{text-decoration:underline;text-decoration-thickness:2px}
.statline .src{align-self:end;padding-bottom:4px}
.chips{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:0}
.chips .lbl{flex-basis:100%;font-size:14px;color:var(--ink-3);font-weight:600}
.chip{display:inline-flex;align-items:center;min-height:40px;padding:4px 12px;border:1px solid var(--rule-2);border-radius:var(--r-ctl);background:var(--paper);font-size:15px;text-decoration:none;color:var(--ink);transition:border-color var(--fast) var(--ease),background-color var(--fast) var(--ease)}
.chip:hover{border-color:var(--ink);background:var(--row-hover)}
.chip.on{background:var(--ink);border-color:var(--ink);color:var(--on-band)}
/* sections */
.sec{padding:clamp(40px,6vw,72px) 0 0}
.card{background:var(--paper);border:1px solid var(--rule);border-radius:var(--r-sheet);padding:clamp(20px,3vw,32px);margin:0 0 20px}
.sec>.card:last-child{margin-bottom:0}
.crumb{font-size:14px;color:var(--ink-3);margin:20px 0 0}.crumb a{color:var(--ink-3)}
.muted{color:var(--ink-3);font-size:15px}.ok{color:var(--ok);font-weight:700}.warn{color:var(--seal);font-weight:700}
.links{display:flex;flex-wrap:wrap;gap:6px 18px}.links a{font-size:15px}
.sum{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));margin:18px 0 18px;border-top:1px solid var(--ink)}
.sum>div{padding:12px 16px 12px 0;border-bottom:1px solid var(--rule)}.sum span{display:block;font-size:14px;color:var(--ink-3)}.sum b{display:block;font-size:18px;font-variant-numeric:tabular-nums}
/* ledger */
.listhead{display:flex;align-items:flex-end;gap:8px 16px;flex-wrap:wrap;margin-bottom:16px}
.listhead h2{margin:0}
.listhead .muted{font-variant-numeric:tabular-nums}
.sort{display:inline-flex;margin-left:auto;border:1px solid var(--rule-2);border-radius:var(--r-ctl);overflow:hidden;font-size:15px}
.sort>*{display:inline-flex;align-items:center;min-height:40px;padding:0 16px;text-decoration:none;color:var(--ink-2);border-left:1px solid var(--rule-2);background:var(--paper)}
.sort>*:first-child{border-left:0}
.sort b{background:var(--ink);color:var(--on-band);font-weight:600}
.sort a:hover{background:var(--desk);color:var(--ink)}
.sort a:focus-visible{outline-offset:-3px}
.bid,.bid-head{display:grid;grid-template-columns:64px minmax(0,1fr) 130px 112px 168px;column-gap:20px;align-items:center}
.bid-head{padding:12px 16px;font-size:14px;color:var(--ink-3);border-top:3px double var(--ink);border-bottom:1px solid var(--ink)}
.bid-head span:nth-child(n+4){text-align:right}
.bid{position:relative;padding:16px;border-bottom:1px solid var(--rule);background:var(--paper);text-decoration:none;color:inherit;transition:background-color var(--fast) var(--ease)}
.bid:hover{background:var(--row-hover)}.bid:hover .t{text-decoration:underline}
.bid:focus-visible{outline-offset:-3px}
.bid-kind{justify-self:start;padding:2px 8px;border:1px solid var(--rule-2);border-radius:2px;font-size:14px;font-weight:600;color:var(--ink-2);line-height:1.5;white-space:nowrap}
.bid-main{min-width:0}
.bid .t{font-family:var(--serif);font-weight:700;font-size:18px;line-height:1.4;color:var(--ink);text-wrap:pretty}
.bid:visited .t{color:#4a3f66}
.meta{font-size:15px;color:var(--ink-3)}
.meta b{color:var(--ink-2);font-weight:700}
.bid-reg{font-size:15px;color:var(--ink-2)}
.bid-amt{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;font-size:17px}
.bid-due{display:flex;align-items:center;justify-content:flex-end;gap:12px}
.bid-due .time{font-size:14px;color:var(--ink-3);font-variant-numeric:tabular-nums;line-height:1.35;text-align:right}
.ledger-foot{display:flex;justify-content:space-between;align-items:center;gap:12px 16px;flex-wrap:wrap;padding-top:16px;font-size:14px;color:var(--ink-3)}
.pager{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:16px;font-size:15px}
.tag{display:inline-block;font-size:14px;font-weight:600;color:var(--ink-2);border:1px solid var(--rule-2);border-radius:2px;padding:0 8px;margin-right:8px;text-decoration:none}
/* dark band */
.cta{--bleed:var(--ink);background:var(--ink);color:var(--on-band);border:0;border-radius:var(--r-sheet);padding:clamp(28px,5vw,56px) clamp(20px,4vw,48px);margin:clamp(40px,6vw,72px) 0 0;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:20px 48px;align-items:center}
.cta.bleed{border-radius:0;padding-inline:0}
.cta h2{color:var(--on-band);margin:0 0 8px;font-size:clamp(24px,3.2vw,36px)}
.cta p{margin:0;color:var(--on-band-2);max-width:36em}
.cta .btn{background:var(--on-band);color:var(--ink);border-color:var(--on-band)}.cta .btn:hover{background:var(--desk-2)}
.cta :focus-visible{outline-color:var(--on-band)}
.cta a:not(.btn){color:var(--on-band)}
.terms-l{list-style:none;padding:0;margin:16px 0 0;display:flex;flex-wrap:wrap;gap:8px}
.terms-l li{padding:4px 12px;border:1px solid rgba(255,255,255,.32);border-radius:2px;font-size:15px;color:var(--on-band)}
/* 결재란 (이용 방법) */
.gyeoljae{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-template-rows:auto 132px auto;border:2px solid var(--ink);border-radius:2px;margin:24px 0 0;list-style:none;padding:0}
.gyeoljae li{display:grid;grid-row:span 3;grid-template-rows:subgrid;border-left:1px solid var(--ink);min-width:0}
.gyeoljae li:first-child{border-left:0}
.gj-h{padding:12px 16px;margin:0;border-bottom:1px solid var(--ink);font-family:var(--sans);font-weight:600;font-size:16px;display:flex;gap:8px;align-items:baseline}
.gj-h span{color:var(--ink-3);font-weight:500;font-variant-numeric:tabular-nums}
.gj-box{display:grid;place-items:center;border-bottom:1px solid var(--rule)}
.gj-p{padding:16px 16px 20px;margin:0;font-size:16px;color:var(--ink-2)}
.after{margin:16px 0 0;font-size:15px}
/* alerts page */
.a-hero h1{font-size:clamp(28px,3.8vw,46px)}
.a-hero .statline{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0;margin:28px 0 0;border-top:1px solid var(--ink);max-width:30em}
.a-hero .statline>span{padding:12px 16px 12px 0;border-bottom:1px solid var(--rule);font-weight:700;font-size:18px;color:var(--ink);font-variant-numeric:tabular-nums}
.actions{margin-top:28px;display:flex;gap:12px 20px;flex-wrap:wrap;align-items:center}
.actions .text{font-weight:600}
.letter-fig{margin:0;min-width:0}
.letter-desk{padding:clamp(16px,3vw,32px);background:var(--desk);border:1px solid var(--rule);border-radius:var(--r-panel)}
.clock{display:flex;align-items:baseline;gap:12px;margin:0 0 16px;color:var(--ink-3);font-size:14px}
.clock-t{font-family:var(--serif);font-weight:700;font-size:28px;color:var(--ink);font-variant-numeric:tabular-nums;letter-spacing:-.02em;line-height:1}
.letter{background:var(--paper);border:1px solid var(--rule-2);border-radius:var(--r-sheet);overflow:hidden}
.letter-meta{margin:0;padding:14px 20px;border-bottom:3px double var(--ink);display:grid;grid-template-columns:72px minmax(0,1fr);gap:4px 12px;font-size:14px}
.letter-meta dt{color:var(--ink-3)}.letter-meta dd{margin:0}.letter-meta .subj{font-weight:700;font-size:16px}
.letter .body{padding:4px 20px 12px}
.letter .body table a{color:var(--ink)!important;font-family:var(--serif)}
.letter-cap{margin:12px 0 0;font-size:14px;color:var(--ink-3)}
.signup{display:grid;grid-template-columns:minmax(0,4fr) minmax(0,6fr);gap:24px 64px;align-items:start}
.signup-copy p{color:var(--ink-2)}
#subform{background:var(--paper);border:1px solid var(--ink);border-radius:var(--r-sheet);padding:clamp(20px,3vw,28px)}
#subform>label:first-child{margin-top:0}
#subform .btn.big{width:100%}
.sec-alt{--bleed:var(--desk);padding:clamp(40px,6vw,72px) 0;margin-top:clamp(40px,6vw,72px);border-block:1px solid var(--rule)}
.sec-alt+.sec{padding-top:clamp(40px,6vw,72px)}
details.more{border-top:1px solid var(--rule);margin-top:20px;padding-top:12px}
details.more summary{cursor:pointer;font-weight:600;color:var(--ink);padding:6px 0;font-size:16px}
.gets{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));border-top:1px solid var(--ink)}
.gets li{padding:16px 20px 16px 0;border-bottom:1px solid var(--rule)}
.gets li:nth-child(even){padding-left:20px;border-left:1px solid var(--rule)}
.price-grid{display:grid;grid-template-columns:minmax(0,6fr) minmax(0,5fr);gap:32px 64px;align-items:start}
.statement{background:var(--paper);border:1px solid var(--ink);border-radius:var(--r-sheet);padding:24px 28px 28px}
.statement h3{font-size:20px;padding-bottom:12px;margin:0;border-bottom:3px double var(--ink)}
.st-rows{margin:0}
.st-rows div{display:grid;grid-template-columns:120px minmax(0,1fr);gap:16px;padding:12px 0;border-bottom:1px solid var(--rule)}
.st-rows dt{color:var(--ink-3);font-size:15px}.st-rows dd{margin:0;font-size:16px}
.st-total{display:flex;align-items:baseline;justify-content:space-between;gap:8px 16px;padding-top:20px;flex-wrap:wrap}
.st-total .lbl{font-size:15px;color:var(--ink-2)}
.st-total .amt{font-family:var(--serif);font-weight:700;font-size:clamp(40px,5vw,56px);line-height:1;font-variant-numeric:tabular-nums;letter-spacing:-.03em}
.st-total .amt small{font-family:var(--sans);font-size:18px;font-weight:500;letter-spacing:0;margin-left:4px;color:var(--ink-2)}
.st-day{width:100%;font-size:15px;color:var(--ink-3);text-align:right}
.statement .btn{width:100%;margin-top:20px}
.price-side h3{font-size:20px}.price-side p{color:var(--ink-2)}
.price{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}.price b{font-family:var(--serif);font-size:2rem;letter-spacing:-.02em}.price span{color:var(--ink-3)}
details.faq{border-bottom:1px solid var(--rule)}
.faqs{border-top:1px solid var(--ink);max-width:820px}
details.faq summary{list-style:none;cursor:pointer;display:flex;justify-content:space-between;gap:16px;align-items:center;padding:18px 0;font-weight:600;font-size:18px}
details.faq summary::-webkit-details-marker{display:none}
details.faq summary::after{content:"";flex:none;width:10px;height:10px;border-right:2px solid var(--ink-2);border-bottom:2px solid var(--ink-2);transform:rotate(45deg) translateY(-3px);transition:transform var(--fast) var(--ease)}
details.faq[open] summary::after{transform:rotate(-135deg) translateY(-2px)}
details.faq p{margin:0;padding:0 0 18px;color:var(--ink-2);max-width:44em}
/* notices, tables, legal */
.notice{padding:12px 16px;border-radius:var(--r-ctl);margin:0 0 12px;font-size:16px;border:1px solid var(--rule-2);background:var(--desk)}
.notice.ok{background:#eef6f0;border-color:#9fcfae;color:#14432a}
.notice.err{background:var(--seal-wash);border-color:#e3a5a1;color:#7d0e15}
.notice.warnbox{background:#fff7e0;border-color:#e3c46c;color:#5c4000}
.notice:empty{padding:0;border:0;margin:0;background:none}
table.kv{width:100%;border-collapse:collapse;border-top:1px solid var(--ink)}
table.kv th{width:30%;text-align:left;font-weight:600;color:var(--ink-2);background:var(--desk)}
table.kv th,table.kv td{padding:11px 12px;border-bottom:1px solid var(--rule);font-size:16px;vertical-align:top}
.legal h3{margin-top:18px}.legal p,.legal li{font-size:16px;color:var(--ink-2)}
.feat{list-style:none;padding:0;margin:10px 0 0}.feat li{padding:4px 0 4px 26px;position:relative}
.feat li::before{content:"";position:absolute;left:4px;top:12px;width:10px;height:6px;border:solid var(--ink);border-width:0 0 2px 2px;transform:rotate(-45deg)}
.msg{max-width:680px;margin:40px auto 0}
main>.card,main>.notice,main>.crumb+.card{margin-top:20px}
main>.card:has(+.card){margin-bottom:20px}
.btns{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0 0}
.due-line{display:flex;align-items:center;flex-wrap:wrap;gap:8px 12px;margin:12px 0 0}
.signup-copy .notice{margin-top:16px}
.ad-slot{margin:20px 0}
/* footer: 겹줄 아래 판권란 */
footer{max-width:var(--wrap);margin:0 auto;padding:0 var(--gut)}
footer .in{--bleed:var(--paper);border-top:3px double var(--ink);padding:36px 0 48px;font-size:15px;color:var(--ink-2);display:grid;gap:10px;margin-top:clamp(40px,6vw,72px)}
footer .logo{font-size:18px;margin-bottom:4px}
footer a{color:var(--ink-2)}footer a:hover{color:var(--ink)}
footer .note{margin-top:12px;padding-top:16px;border-top:1px solid var(--rule);color:var(--ink-3);font-size:14px;display:grid;gap:6px}
footer .biz span{display:inline-block;margin-right:12px}
/* 첫 화면 무대: 공고 더미가 펼쳐지고, 조건 밖은 왼쪽 바구니로, 맞는 공고는 관인이 찍혀 7시 봉투로 */
.stage-fig{margin:0;width:100%;min-width:0}
.stage{container-type:inline-size;position:relative;width:100%;aspect-ratio:100/86;background:var(--desk);border:1px solid var(--rule);border-radius:var(--r-panel);overflow:hidden}
.slip{position:absolute;left:4cqw;right:4cqw;top:3.5cqw;z-index:30;display:flex;align-items:center;gap:2.4cqw;flex-wrap:wrap;padding:1.6cqw 2.4cqw;background:var(--paper);border:1px solid var(--rule-2);border-radius:var(--r-sheet);font-size:max(12px,1.9cqw);line-height:1.4;color:var(--ink-2)}
.slip b{color:var(--ink);font-weight:600}
.slip-count{margin-left:auto;font-weight:700;color:var(--ink);font-variant-numeric:tabular-nums}
.sheet{--w:32cqw;--os:.6;--cs:1;--es:.8;position:absolute;left:50%;top:50%;z-index:2;width:var(--w);min-height:20cqw;margin-left:calc(var(--w)/-2);margin-top:-10cqw;padding:1.6cqw 1.9cqw;overflow:hidden;display:flex;flex-direction:column;gap:.6cqw;background:var(--paper);border:1px solid var(--rule);border-radius:var(--r-sheet);box-shadow:var(--shadow);transform-origin:50% 50%}
.sheet .k{font-size:max(11px,1.6cqw);color:var(--ink-3);font-weight:600;line-height:1.3}
.sheet .t{margin:0;font-family:var(--serif);font-weight:700;font-size:max(12px,2.15cqw);line-height:1.35;color:var(--ink);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.sheet .o{margin:auto 0 0;font-size:max(11px,1.55cqw);color:var(--ink-3);line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sheet .a{margin:0;font-size:max(11px,1.7cqw);font-weight:700;color:var(--ink);font-variant-numeric:tabular-nums;line-height:1.3}
.sheet .seal{--s:max(36px,7.4cqw);position:absolute;right:1.4cqw;top:1.2cqw}
.sheet.hit .t,.sheet.hit .k{padding-right:max(40px,8cqw)}
.sheet.hit .t{-webkit-line-clamp:3}
.sheet .seal-l{font-size:max(9px,1.35cqw)}.sheet .seal-n{font-size:max(12px,2.2cqw)}
.sheet .kw{position:relative}
.sheet .kw::after{content:"";position:absolute;left:0;right:0;bottom:-.08em;height:2px;background:var(--ink);transform-origin:left center}
.tray{position:absolute;left:4cqw;top:55cqw;width:31cqw;height:28cqw;z-index:1;padding:1.6cqw 2cqw;background:var(--desk-2);border:1px solid var(--rule);border-radius:var(--r-sheet);font-size:max(11px,1.6cqw);line-height:1.3;color:var(--ink-2)}
.tray b{color:var(--ink);font-variant-numeric:tabular-nums}
.s1{--p:-.6cqw,1.2cqw;--pr:-2deg;--f:-33cqw,-17cqw;--fr:-3deg;--o:-31cqw,28cqw;--or:-5deg;--d:0s}
.s2{--p:.4cqw,.6cqw;--pr:1.5deg;--f:0cqw,-19cqw;--fr:2deg;--o:-30cqw,29.5cqw;--or:3deg;--d:.08s}
.s3{--p:-.2cqw,.2cqw;--pr:-1deg;--f:33cqw,-16cqw;--fr:-1.5deg;--o:-29.5cqw,28.5cqw;--or:-2deg;--d:.16s}
.s4{--p:.8cqw,-.2cqw;--pr:2.5deg;--f:-34cqw,6cqw;--fr:2.5deg;--o:-31.5cqw,30cqw;--or:6deg;--d:.24s}
.s5{--p:-.8cqw,-.6cqw;--pr:-3deg;--f:33cqw,7cqw;--fr:-2deg;--o:-30cqw,29cqw;--or:-3deg;--d:.32s}
.s6{--p:.2cqw,-1cqw;--pr:.5deg;--f:-32cqw,28cqw;--fr:-2deg;--o:-30.5cqw,28cqw;--or:1.5deg;--d:.40s}
.s7{--p:-.4cqw,-1.4cqw;--pr:-1.5deg;--f:0cqw,5cqw;--fr:-1deg;--c:-6cqw,-4cqw;--e:3cqw,-5cqw;--er:-3deg;--d:.12s}
.s8{--p:.6cqw,-1.8cqw;--pr:2deg;--f:2cqw,28cqw;--fr:1.5deg;--c:28cqw,-4cqw;--e:31cqw,-4.5cqw;--er:2.5deg;--d:.2s}
.s9{--p:.6cqw,-1.8cqw;--pr:2deg;--f:16cqw,28cqw;--fr:1.5deg;--c:14cqw,-4cqw;--e:17cqw,-5cqw;--er:-2deg;--d:.2s}
.sheet.out{transform:translate(var(--o)) rotate(var(--or)) scale(var(--os));opacity:.8}
.sheet.hit{transform:translate(var(--e)) rotate(var(--er)) scale(var(--es));z-index:6}
.env{position:absolute;left:calc(50% + 17cqw);top:calc(50% - 6cqw);width:56cqw;margin-left:-28cqw;height:0;z-index:3}
.env-back{position:absolute;left:0;right:0;top:-2cqw;height:34cqw;background:var(--env);border:1px solid var(--rule-2);border-radius:var(--r-sheet)}
.env-flap{position:absolute;left:0;width:100%;top:-17.5cqw;height:16cqw}
.env-flap polygon{fill:var(--env-flap);stroke:var(--rule-2);stroke-width:1;vector-effect:non-scaling-stroke}
.env-front{position:absolute;left:0;right:0;top:6cqw;height:26cqw}
.env-front svg{position:absolute;inset:0;width:100%;height:100%}
.env-front .pocket{fill:var(--paper);stroke:var(--rule-2);stroke-width:1;vector-effect:non-scaling-stroke}
.env-label{position:absolute;left:4cqw;bottom:3cqw;display:grid;gap:.4cqw}
.env-time{font-family:var(--serif);font-weight:700;font-size:max(18px,4.6cqw);line-height:1.1;color:var(--ink);font-variant-numeric:tabular-nums;letter-spacing:-.02em}
.env-sub{font-size:max(11px,1.7cqw);color:var(--ink-3)}
.env-post{position:absolute;right:4cqw;bottom:3cqw;font-size:max(11px,1.6cqw);color:var(--ink-3);text-align:right;line-height:1.4}
.env-wrap{position:absolute;inset:0;z-index:3;pointer-events:none}
.env-wrap.front{z-index:12}
.stage-cap{display:flex;align-items:baseline;justify-content:space-between;gap:16px;margin-top:12px;font-size:14px;color:var(--ink-3)}
.replay{flex:none;min-height:44px;background:none;border:0;padding:8px 0;color:var(--ink);font-size:14px;font-weight:600;text-decoration:underline;text-underline-offset:.2em;cursor:pointer}
.replay[hidden]{display:none}
@keyframes sh-out{0%,4%{transform:translate(var(--p)) rotate(var(--pr)) scale(1);opacity:1}18%,23%{transform:translate(var(--f)) rotate(var(--fr)) scale(1);opacity:1}28%,31%{transform:translate(var(--f)) rotate(var(--fr)) scale(1);opacity:.5}42%,100%{transform:translate(var(--o)) rotate(var(--or)) scale(var(--os));opacity:.8}}
@keyframes sh-hit{0%,4%{transform:translate(var(--p)) rotate(var(--pr)) scale(1)}18%,50%{transform:translate(var(--f)) rotate(var(--fr)) scale(1)}60%,84%{transform:translate(var(--c)) rotate(0deg) scale(var(--cs))}97%,100%{transform:translate(var(--e)) rotate(var(--er)) scale(var(--es))}}
@keyframes kw{0%,24%{transform:scaleX(0)}29%,100%{transform:scaleX(1)}}
@keyframes slip{0%,19%{opacity:0;transform:translateY(-4cqw)}25%,100%{opacity:1;transform:none}}
@keyframes tray{0%,26%{opacity:0}31%,100%{opacity:1}}
@keyframes env{0%,70%{opacity:0;transform:translateY(50cqw)}84%,100%{opacity:1;transform:none}}
@keyframes sealhit{0%,63%{opacity:0;transform:rotate(-14deg) scale(1.7)}66%{opacity:1;transform:rotate(-3deg) scale(.93)}68%,100%{opacity:1;transform:rotate(-4deg) scale(1)}}
.motion .stage{--T:4.4s}
.motion .stage .sheet.out{animation:sh-out var(--T) var(--ease) var(--d) both paused}
.motion .stage .sheet.hit{animation:sh-hit var(--T) var(--ease) var(--d) both paused}
.motion .stage .sheet.hit .seal{animation:sealhit var(--T) linear calc(var(--d)*2) both paused}
.motion .stage .slip{animation:slip var(--T) var(--ease) both paused}
.motion .stage .env-wrap{animation:env var(--T) var(--ease) both paused}
.motion .stage .tray{animation:tray var(--T) linear both paused}
.motion .stage .kw::after{animation:kw var(--T) var(--ease) var(--d) both paused}
.motion .stage.play .sheet,.motion .stage.play .sheet .seal,.motion .stage.play .slip,.motion .stage.play .env-wrap,.motion .stage.play .tray,.motion .stage.play .kw::after{animation-play-state:running}
.motion .stage.rewind *,.motion .stage.rewind *::before,.motion .stage.rewind *::after{animation:none!important}
/* 줄 나타나기와 관인 찍기: /app.js 가 rv·stamp 를 붙인 요소에만 (스크립트가 없으면 처음부터 다 보인다) */
@media screen{.motion .bid.rv{opacity:0;transform:translateY(10px)}}
.motion .bid.rv.in{opacity:1;transform:none;transition:opacity var(--mid) var(--ease) calc(var(--i,0)*70ms),transform var(--mid) var(--ease) calc(var(--i,0)*70ms),background-color var(--fast) var(--ease)}
.motion .bid.rv.in .seal,.motion .bid.stamp .seal{animation:stamp 380ms var(--ease) calc(var(--i,0)*70ms + 260ms) both}
.motion .dd.lg.stamp{animation:stamp 380ms var(--ease) 200ms both}
@media screen{.motion .gyeoljae.rv .dojang{opacity:0}}
.motion .gyeoljae.rv.in .dojang{animation:stamp-round 420ms var(--ease) both}
.motion .gyeoljae.rv.in li:nth-child(2) .dojang{animation-delay:380ms}
.motion .gyeoljae.rv.in li:nth-child(3) .dojang{animation-delay:760ms}
@keyframes letter-in{0%{opacity:0;transform:translateY(28px)}100%{opacity:1;transform:none}}
@media screen{.motion .letter-fig.rv .letter{opacity:0}}
.motion .letter-fig.rv.in .letter{animation:letter-in 520ms var(--ease) 700ms both}
@media(max-width:959px){
  .hero.split,.price-grid,.signup{grid-template-columns:minmax(0,1fr)}
  .stage-fig{max-width:640px}
  section.today{grid-template-columns:minmax(0,1fr)}
  .hero:not(.split) .search{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
  .hero:not(.split) .search .q,.hero:not(.split) .search .go{grid-column:1/-1}
}
@media(max-width:860px){
  .bid-head{display:none}
  .bid{grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"k d" "m m" "r a";row-gap:6px;padding:16px 2px}
  .bid-kind{grid-area:k;align-self:start}.bid-main{grid-area:m}.bid-reg{grid-area:r;font-size:14px}.bid-amt{grid-area:a;align-self:end}.bid-due{grid-area:d;gap:10px}
  .bid-due .seal{--s:44px}
  .bid-amt .lbl,.bid-reg .lbl{position:static;width:auto;height:auto;clip-path:none;font-size:13px;color:var(--ink-3)}
  .bid-amt .lbl{display:block;text-align:right}
  .bid-reg .lbl{display:block}
  .listhead{margin-bottom:12px}
  .bid-head+.bid,.listhead+.bid{border-top:3px double var(--ink)}
  .cta{grid-template-columns:minmax(0,1fr)}.cta .btn{justify-self:start}
}
@media(max-width:760px){
  .gyeoljae{grid-template-columns:minmax(0,1fr);grid-template-rows:none}
  .gyeoljae li{grid-row:auto;border-left:0;border-top:1px solid var(--ink);grid-template-columns:104px minmax(0,1fr);grid-template-rows:auto auto}
  .gyeoljae li:first-child{border-top:0}
  .gj-h{grid-column:1/-1}.gj-box{border-bottom:0;border-right:1px solid var(--rule);padding-block:16px}
  .dojang{width:64px;height:64px;font-size:15px}
  .gets{grid-template-columns:minmax(0,1fr)}.gets li:nth-child(even){padding-left:0;border-left:0}
  .sort{margin-left:0;width:100%}.sort>*{flex:1;justify-content:center;min-height:44px;padding:0 8px}
  table.kv th{width:36%}
  .card{padding:20px 16px}
}
@media(max-width:640px){header.top nav a.opt{display:none}}
@media(max-width:560px){
  body{font-size:16px}
  .hero .lead{font-size:17px}
  .search{padding:16px}
  .statline{gap:8px 24px}.statline b{font-size:24px}.statline .src{flex-basis:100%;padding:0}
  .two{grid-template-columns:minmax(0,1fr)}
  .st-rows div{grid-template-columns:minmax(0,1fr);gap:2px}
  .statement{padding:20px}
  .btns .btn{white-space:normal;text-align:center}
  .links a,footer .in>div:not(.note) a{display:inline-flex;align-items:center;min-height:40px}
  .letter-meta{grid-template-columns:60px minmax(0,1fr);padding:12px 14px}.letter .body{padding:4px 14px 10px}
  .stage{aspect-ratio:100/136}
  .slip{font-size:12px;gap:4px 12px;padding:8px 12px}
  .sheet{--w:45cqw;--os:.5;--cs:.96;--es:.85;min-height:28cqw;margin-top:-15cqw;padding:2.4cqw 2.8cqw;gap:1cqw}
  .sheet .seal{--s:40px}
  .tray{left:4cqw;top:104cqw;width:92cqw;height:28cqw;display:flex;align-items:center;padding:0 5cqw;font-size:13px}
  .s1{--f:-24cqw,-32cqw;--o:16cqw,49cqw}.s2{--f:24cqw,-31cqw;--o:17cqw,50.5cqw}.s3{--f:-24cqw,-4cqw;--o:15.5cqw,49.5cqw}
  .s4{--f:24cqw,-3cqw;--o:16.5cqw,51cqw}.s5{--f:-24cqw,24cqw;--o:15cqw,50cqw}.s6{--f:24cqw,25cqw;--o:16cqw,49.5cqw}
  .s7{--f:-24cqw,52cqw;--fr:1deg;--c:-23cqw,-22cqw;--e:-21cqw,-16cqw;--er:-2deg}
  .s8{--f:24cqw,51cqw;--fr:-1.5deg;--c:23cqw,-22cqw;--e:21cqw,-16.5cqw;--er:2deg}
  .s9{--f:0cqw,52cqw;--c:0cqw,-22cqw;--e:0cqw,-16cqw;--er:-2deg}
  .env{left:50%;top:calc(50% - 14cqw);width:88cqw;margin-left:-44cqw}
  .env-back{top:-6cqw;height:50cqw}.env-flap{top:-27.5cqw;height:22cqw}.env-front{top:8cqw;height:36cqw}
  .env-label{left:5cqw;bottom:5cqw}.env-post{right:5cqw;bottom:5cqw}
}
@media(max-width:400px){.logo{font-size:18px}header.top .in{gap:8px}header.top nav a{padding:8px}header.top nav a.pill{margin-left:4px;padding:9px 12px}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}*,*::before,*::after{animation:none!important;transition:none!important}}`;

// 파비콘: /favicon.svg 로 제공한다 (검색 결과에 표시되려면 가져갈 수 있는 주소여야 한다)
export const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#16324f"/><path d="M9 21V14a7 7 0 0114 0v7z" fill="#ffc93c"/><rect x="7" y="21" width="18" height="2.6" rx="1.3" fill="#ffc93c"/><circle cx="16" cy="25.6" r="1.9" fill="#fff"/></svg>`;
// 머리 글자 관인 (시안 A)
const LOGO = `<span class="mark" aria-hidden="true">입</span>`;

const ldJson = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, "\\u003c")}</script>`;

export function layout(env, { title, desc = "", body, canonical = "", noindex = false, ads = true, jsonld = null }) {
  const b = bizInfo(env), origin = env.ORIGIN || "";
  const adsTag = ads && env.ADSENSE_CLIENT
    ? `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${esc(env.ADSENSE_CLIENT)}" crossorigin="anonymous"></script>` : "";
  const url = canonical ? origin + canonical : "";
  const bizHtml = b.placeholder
    ? `<span>사업자 정보 등록 준비 중입니다. 등록 전에는 결제를 받지 않습니다.</span>`
    : [["상호", b.name], ["대표", b.owner], ["사업자등록번호", b.regno], ["통신판매업신고", b.mailorder], ["주소", b.addr]]
        .filter(([, v]) => v).map(([k, v]) => `<span>${k} ${esc(v)}</span>`).join("")
      + (b.email ? `<span>문의 <a href="mailto:${esc(b.email)}">${esc(b.email)}</a></span>` : "") + (b.tel ? `<span>전화 ${esc(b.tel)}</span>` : "");
  // 화면 스크립트(/app.js)는 모든 페이지에 한 번만 싣는다 (defer: 본문을 다 읽은 뒤 실행, 없어도 내용은 다 보인다)
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
${url ? `<link rel="canonical" href="${esc(url)}"><meta property="og:url" content="${esc(url)}">` : ""}${noindex ? '<meta name="robots" content="noindex,follow">' : ""}
<meta property="og:type" content="website"><meta property="og:site_name" content="입찰알리미"><meta property="og:locale" content="ko_KR">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">${origin ? `<meta property="og:image" content="${esc(origin)}/og.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">` : ""}
<meta name="theme-color" content="#ffffff"><meta name="color-scheme" content="light"><link rel="icon" href="/favicon.svg" type="image/svg+xml">
${env.NAVER_VERIFY ? `<meta name="naver-site-verification" content="${esc(env.NAVER_VERIFY)}">` : ""}${env.GOOGLE_VERIFY ? `<meta name="google-site-verification" content="${esc(env.GOOGLE_VERIFY)}">` : ""}
<style>${CSS}</style><script src="/app.js" defer></script>${adsTag}${jsonld ? ldJson(jsonld) : ""}</head><body>
<a class="skip" href="#main">본문으로 건너뛰기</a>
<header class="top"><div class="in"><a class="logo" href="/" translate="no">${LOGO}입찰알리미</a>
<nav aria-label="주 메뉴"><a href="/">공고 검색</a><a class="opt" href="/alerts#how">이용 방법</a><a class="opt" href="/alerts#price">요금</a><a class="pill" href="/alerts">무료로 시작</a></nav></div></header>
<main id="main">${body}</main>
<footer><div class="in bleed">
<a class="logo" href="/" translate="no">${LOGO}입찰알리미</a>
<div>${KIND_LIST.map((k) => `<a href="/kind/${encodeURIComponent(k)}">${k}</a>`).join(" · ")} · <a href="/c">분류별</a> · <a href="/alerts">맞춤 알림</a></div>
<div><a href="/terms">이용약관</a> · <a href="/terms#refund">환불정책</a> · <a href="/terms#privacy">개인정보처리방침</a></div>
<div class="note"><div>공공데이터포털의 조달청 나라장터 입찰공고정보를 이용합니다. 입찰 참가 전 반드시 나라장터 원문 공고를 확인하세요.</div>
<div class="biz">${bizHtml}</div></div></div></footer>
</body></html>`;
}

const adSlot = (env) => env.ADSENSE_CLIENT
  ? `<div class="ad-slot"><ins class="adsbygoogle" style="display:block" data-ad-client="${esc(env.ADSENSE_CLIENT)}" data-ad-slot="${esc(env.ADSENSE_SLOT || "")}" data-ad-format="auto" data-full-width-responsive="true"></ins><script>(adsbygoogle=window.adsbygoogle||[]).push({});</script></div>` : "";

// 마감까지 남은 날 (KST 날짜 기준, dday() 와 같은 계산). 마감·모름은 null
export function daysLeft(clse, now = new Date()) {
  const d = dday(clse, now);
  if (!d || d === "마감") return null;
  return d === "오늘 마감" ? 0 : Number(d.slice(2));
}
const HOT_DAYS = 5; // 이 날수 이내면 빨간 관인

function ddBadge(clse, big = false) {
  const d = dday(clse);
  if (!d) return "";
  const left = daysLeft(clse);
  const cls = d === "마감" ? "end" : d === "오늘 마감" ? "today" : left <= HOT_DAYS ? "hot" : "";
  return `<span class="dd${cls ? " " + cls : ""}${big ? " lg" : ""}">${d}</span>`;
}

// 관인: 마감 5일 이내 빨강, 그 뒤는 먹색, 마감된 공고는 점선 칸, 마감일을 모르면 찍지 않는다
export function sealHtml(clse) {
  const d = dday(clse);
  if (!d) return "";
  if (d === "마감") return `<span class="seal end"><span class="seal-n">마감</span></span>`;
  const left = daysLeft(clse);
  return `<span class="seal${left <= HOT_DAYS ? "" : " far"}"><span class="seal-l">마감</span><span class="seal-n">${left === 0 ? "오늘" : d}</span></span>`;
}

// 목록(장부) 머리줄: 금액·마감 열을 고정해 세로로 비교할 수 있게 한다 (좁은 화면에서는 숨김)
const BID_HEAD = `<div class="bid-head" aria-hidden="true"><span>구분</span><span>공고명과 공고기관</span><span>참가 지역</span><span>추정가격</span><span>마감</span></div>`;
const bidList = (rows) => (rows.length ? BID_HEAD + rows.map(bidListItem).join("") : "");
const SEAL_KEY = `<span class="key"><i aria-hidden="true"></i>빨간 관인은 마감 ${HOT_DAYS}일 이내, 먹 관인은 그 이후</span>`;

export function bidListItem(b) {
  return `<a class="bid" href="/bid/${encodeURIComponent(b.id)}">
    <span class="bid-kind">${esc(b.kind)}</span>
    <div class="bid-main">
      <div class="t">${esc(b.name)}</div>
      <div class="meta">${esc(b.dminstt || b.org)}${b.contract_method ? ` · ${esc(b.contract_method)}` : ""}${b.ntce_kind && b.ntce_kind !== "등록공고" ? ` · <b>${esc(b.ntce_kind)}</b>` : ""}${b.category ? ` · ${esc(b.category)}` : ""}</div>
    </div>
    <div class="bid-reg"><span class="lbl">참가 지역 </span>${b.regions ? esc(b.regions) : "제한 없음"}</div>
    <div class="bid-amt"><span class="lbl">추정가격 </span><b>${won(b.presmpt)}</b></div>
    <div class="bid-due">${sealHtml(b.clse_dt)}<span class="time">${b.clse_dt ? `${esc(b.clse_dt.slice(5, 16))} 마감` : "마감일 원문 확인"}</span></div>
  </a>`;
}

const SORTS = { new: "최신순", clse: "마감 임박순", amt: "금액 큰순" };
const n = (v) => Number(v || 0).toLocaleString("ko-KR");
const priceLine = (price, payDays = 30, trial = 7) => `${trial}일 무료 · 카드 등록 없음 · 이후 ${payDays}일 ${n(price)}원 · 자동결제 없음`;

// 요금 조건을 띠 안의 작은 칸으로 (문구는 priceLine 과 같다)
const termsList = (price, payDays = 30, trial = 7) => `<ul class="terms-l" aria-label="요금 조건">${priceLine(price, payDays, trial).split(" · ").map((t) => `<li>${t}</li>`).join("")}</ul>`;

// 이용 방법: 결재란 모양. [제목, 도장 글자, 설명]
const howSteps = (steps) => `<ol class="gyeoljae">${steps.map(([h, mark, p], i) => `<li><h3 class="gj-h"><span>${i + 1}</span>${h}</h3><div class="gj-box"><span class="dojang" aria-hidden="true">${mark}</span></div><p class="gj-p">${p}</p></li>`).join("")}</ol>`;

// 첫 화면 무대에 올릴 공고 고르기 (순수 함수): 목록의 최근 공고 가운데, 자주 찾는 업종 키워드 하나로 갈리는 묶음을 찾는다.
// 맞는 공고(hits)는 공고명에 키워드가 있는 것, 조건 밖(outs)은 공고명·분류·기관명 어디에도 키워드가 없는 것만 쓴다 (알림 기준과 어긋나지 않게).
export function pickStage(rows) {
  const pool = rows.slice(0, 16);
  const has = (b, k) => [b.name, b.category, b.dminstt, b.org].some((v) => String(v || "").includes(k));
  let pick = null;
  for (const k of SEED_KEYWORDS) {
    const hits = pool.filter((b) => String(b.name || "").includes(k)).slice(0, 2);
    if (!hits.length) continue;
    const outs = pool.filter((b) => !has(b, k)).slice(0, 6);
    if (outs.length < 3) continue;
    if (!pick || hits.length > pick.hits.length || (hits.length === pick.hits.length && outs.length > pick.outs.length)) pick = { kws: [k], hits, outs };
    if (pick.hits.length === 2 && pick.outs.length === 6) break;
  }
  return pick;
}

// 공고가 모자랄 때 쓰는 예시 (화면에 '예시 화면'으로 밝힌다)
function sampleStage() {
  const at = (d) => kstNowStr(new Date(Date.now() + d * 864e5)).slice(0, 10) + " 10:00:00";
  const s = (kind, name, org, presmpt, d = 9) => ({ kind, name, dminstt: org, presmpt, clse_dt: at(d) });
  return { sample: true, kws: ["청소", "홈페이지"],
    hits: [s("용역", "홈페이지 유지관리 및 보안취약점 점검 용역", "○○시", 48000000, 7), s("용역", "청사 시설물 청소용역", "○○구", 130000000, 4)],
    outs: [s("공사", "하수관로 정비공사", "○○군", 1250000000), s("용역", "홍보영상 제작 용역", "○○구", 27000000), s("물품", "CCTV 카메라 구매설치", "○○시", 154000000),
      s("용역", "가로수 전정 및 병해충 방제 용역", "○○구", 85000000), s("공사", "○○초등학교 외벽 도장공사", "○○교육청", 310000000), s("물품", "사무용 노트북 구매", "○○공사", 72500000)] };
}

function heroStage(rows) {
  const st = pickStage(rows) || sampleStage();
  const { kws, hits, outs } = st;
  const total = hits.length + outs.length;
  const mark = (name) => {
    const k = kws.find((x) => name.includes(x));
    if (!k) return esc(name);
    const i = name.indexOf(k);
    return `${esc(name.slice(0, i))}<span class="kw">${esc(k)}</span>${esc(name.slice(i + k.length))}`;
  };
  const sheet = (b, cls, hit) => `<div class="sheet ${hit ? "hit" : "out"} ${cls}"><span class="k">${esc(b.kind || "")}</span><p class="t">${hit ? mark(b.name || "") : esc(b.name || "")}</p><p class="o">${esc(b.dminstt || b.org || "")}</p>${b.presmpt ? `<p class="a">${won(b.presmpt)}</p>` : ""}${hit ? sealHtml(b.clse_dt) : ""}</div>`;
  const hitCls = hits.length === 1 ? ["s9"] : ["s7", "s8"];
  const kwText = kws.map(esc).join(", ");
  const cap = st.sample
    ? `예시 화면입니다(실제 공고 아님). 키워드 조건을 저장하면 맞는 공고만 아침 7시 메일로 갑니다.`
    : `예시: 최근 공고 가운데 ${total}건을 골라 키워드 '${kwText}'를 걸면, 맞는 ${hits.length}건만 아침 7시 메일에 담깁니다. 실제 메일에는 새로 올라온 공고가 갑니다.`;
  return `<figure class="stage-fig">
      <div class="stage" id="stage" aria-hidden="true" data-total="${total}" data-hits="${hits.length}">
        <div class="slip"><span>키워드 <b>${kwText}</b></span><span class="slip-count">남은 공고 <span id="stage-count">${hits.length}</span>건</span></div>
        <div class="tray"><span>조건 밖 <b id="stage-out">${outs.length}</b>건</span></div>
        <div class="env-wrap"><div class="env"><svg class="env-flap" viewBox="0 0 62 16" preserveAspectRatio="none"><polygon points="0,16 31,0 62,16"/></svg><div class="env-back"></div></div></div>
        ${outs.map((b, i) => sheet(b, "s" + (i + 1), false)).join("")}
        ${hits.map((b, i) => sheet(b, hitCls[i], true)).join("")}
        <div class="env-wrap front"><div class="env"><div class="env-front">
          <svg viewBox="0 0 62 26" preserveAspectRatio="none"><polygon class="pocket" points="0,0 31,5 62,0 62,26 0,26"/></svg>
          <div class="env-label"><span class="env-time">오전 7:00</span><span class="env-sub">맞는 공고 ${hits.length}건</span></div>
          <div class="env-post">받는 곳<br>우리 회사 메일함</div>
        </div></div></div>
      </div>
      <figcaption class="stage-cap"><span>${cap}</span><button class="replay" type="button" id="replay" hidden>다시 보기</button></figcaption>
    </figure>`;
}

export function homePage(env, { q, kind, region, category, sort, page, rows, total, lastSync, stats, price, perPage, maxPage, landing, ltype = "", agg = null, topCats = [] }) {
  const filtered = !!(q || kind || region || category);
  const subject = [region, category || q, kind].filter(Boolean).join(" ");
  // 지역 고정 주소는 '그 지역 업체가 참가할 수 있는 공고'(지역 제한 없는 공고 포함)이므로 제목도 그렇게 쓴다
  const isRegion = ltype === "region";
  const h1 = isRegion ? `${esc(region)} 업체가 참가할 수 있는 입찰공고` : filtered ? `${esc(subject)} 입찰공고` : "나라장터 입찰공고, 우리 회사 것만 골라 보세요";
  const lead = isRegion
    ? `${esc(region)} 소재 업체가 참가할 수 있는 진행 중 나라장터 공고 ${n(total)}건입니다. 조건을 저장하면 새 공고를 매일 아침 메일로 받아볼 수 있습니다.`
    : filtered
    ? `진행 중인 ${esc(subject)} 관련 나라장터 공고 ${n(total)}건입니다. 조건을 저장하면 새 공고를 매일 아침 메일로 받아볼 수 있습니다.`
    : "물품·용역·공사 공고를 매시간 모읍니다. 키워드·지역·금액만 정해 두면, 조건에 맞는 새 공고만 매일 아침 7시 메일로 보내드립니다.";
  // 고정 주소의 현재 위치: 화면 표시와 구조화 데이터(BreadcrumbList)가 같은 단계를 쓴다
  const here = ltype === "kind" ? kind : isRegion ? region : ltype === "k" ? q : category;
  const trail = !ltype ? [] : [["공고 검색", "/"], ...(ltype === "c" ? [["분류별", "/c"]] : []), [here, ""]];
  const crumb = trail.length ? `<nav class="crumb" aria-label="현재 위치">${trail.map(([t, href]) => href ? `<a href="${href}">${esc(t)}</a>` : `<span>${esc(t)}</span>`).join(" › ")}</nav>` : "";
  // 고정 주소 1쪽에만 보이는 현황: 이 사이트가 직접 집계한 수치
  const A = agg ? { closing: agg.closing || 0, week: agg.week || 0, restricted: agg.restricted || 0, s: agg.s || 0, m: agg.m || 0, l: agg.l || 0 } : null;
  const amtLine = A ? `추정가격 1억 원 미만이 ${n(A.s)}건, 1억~10억 원이 ${n(A.m)}건, 10억 원 이상이 ${n(A.l)}건입니다.` : "";
  const statText = !A ? "" : ltype === "kind"
    ? `나라장터에서 진행 중인 ${esc(kind)} 입찰공고는 ${n(total)}건입니다. 이 가운데 ${n(A.closing)}건이 48시간 안에 마감되고, 최근 7일 동안 ${n(A.week)}건이 새로 올라왔습니다. ${amtLine}`
    : isRegion
    ? `${esc(region)}에 있는 업체가 참가할 수 있는 진행 중 공고는 ${n(total)}건입니다. ${A.restricted > 0
        ? `이 가운데 ${n(A.restricted)}건은 참가 지역에 ${esc(region)}${iga(region)} 들어 있는 지역제한 공고이고, 나머지는 지역 제한이 없는 공고입니다.`
        : "모두 지역 제한이 없는 공고입니다."} ${amtLine}`
    : ltype === "k"
    ? `공고명·분류·수요기관에 '${esc(q)}' 단어가 들어간 진행 중 공고는 ${n(total)}건입니다. ${amtLine}`
    : `조달 분류가 '${esc(category)}'인 진행 중 공고는 ${n(total)}건입니다. ${amtLine}`;
  const statBlock = A && landing && page === 1 && total > 0 ? `<section class="card" id="status">
    <h2>${esc(here)} 공고 현황${lastSync ? ` <span class="muted">${esc(lastSync)} 기준</span>` : ""}</h2>
    <div class="sum"><div><span>진행 중</span><b>${n(total)}건</b></div><div><span>48시간 안 마감</span><b>${n(A.closing)}건</b></div><div><span>최근 7일 신규</span><b>${n(A.week)}건</b></div><div><span>1억 원 미만</span><b>${n(A.s)}건</b></div></div>
    <p style="margin:0">${statText}</p>
    ${topCats.length ? `<p class="links" style="margin:10px 0 0"><span class="muted">많이 나오는 분류</span> ${topCats.map((c) => `<a href="/c/${encodeURIComponent(c.category)}">${esc(c.category)} <span class="muted">${n(c.n)}건</span></a>`).join("")}</p>` : ""}
  </section>` : "";
  // 페이지 주소: 고정 주소(landing)는 그 주소를, 아니면 "/" 에 조건을 붙인다
  const qs = (over = {}) => {
    const v = { q: landing ? "" : q, kind: landing ? "" : kind, region: landing ? "" : region, sort: sort === "new" ? "" : sort, page: "", ...over };
    const s = Object.entries(v).filter(([, x]) => x).map(([k, x]) => `${k}=${encodeURIComponent(x)}`).join("&");
    return `${landing || "/"}${s ? `?${s}` : ""}`;
  };
  // 검색 조건(키워드·지역·구분)을 알림 신청 폼으로 그대로 넘긴다
  const aq = new URLSearchParams();
  if (q || category) aq.set("q", q || category);
  if (region) aq.set("region", region);
  if (kind) aq.set("kind", kind);
  const alertsHref = `/alerts${aq.toString() ? `?${aq}` : ""}`;
  const from = (page - 1) * perPage + 1, to = Math.min(page * perPage, total);
  const hasNext = page * perPage < total && page < maxPage;
  const pager = total > perPage ? `<nav class="pager" aria-label="페이지">
      ${page > 1 ? `<a class="btn ghost" href="${esc(qs({ page: page > 2 ? String(page - 1) : "" }))}">← 이전</a>` : "<span></span>"}
      <span class="muted">${n(page)} / ${n(Math.min(maxPage, Math.ceil(total / perPage)))} 쪽</span>
      ${hasNext ? `<a class="btn ghost" href="${esc(qs({ page: String(page + 1) }))}">다음 →</a>` : "<span></span>"}
    </nav>${page >= maxPage && page * perPage < total ? '<p class="muted">더 보려면 키워드나 지역으로 조건을 좁혀 주세요.</p>' : ""}` : "";
  // 정렬: 폼 밖 목록 머리에서 바로 바꾼다 (현재 조건·고정 주소 유지)
  const sortNav = `<span class="sort" role="group" aria-label="정렬">${Object.entries(SORTS).map(([k, v]) => k === sort ? `<b aria-current="true">${v}</b>` : `<a href="${esc(qs({ sort: k === "new" ? "" : k }))}" rel="nofollow">${v}</a>`).join("")}</span>`;
  // 첫 수집 전에는 '0건' 대신 준비 중 안내를 보여 준다
  const empty = !lastSync && !filtered
    ? `<div class="notice">공고 수집을 준비하고 있습니다. 수집이 시작되면 진행 중인 공고가 이 자리에 표시됩니다.</div>`
    : `<div class="notice">조건에 맞는 진행 중 공고가 지금은 없습니다. ${filtered ? `<a href="/">조건 초기화</a> · ` : ""}<a href="${esc(alertsHref)}" rel="nofollow">새 공고가 올라오면 메일로 받기</a></div>`;
  const trial = Number(env.TRIAL_DAYS || 7);
  // 첫 화면 무대: 조건 없는 첫 쪽(최신순)에서만. 목록과 같은 실제 공고로 만들고, 그럴 수 없으면 '예시 화면'으로 표시한다
  const stage = !filtered && !landing && page === 1 && sort === "new" ? heroStage(rows) : "";
  const body = `
  ${crumb}
  <section class="hero${stage ? " split" : ""}">
    <div>
    <h1>${h1}</h1>
    <p class="lead">${lead}</p>
    <form class="search" method="get" action="/" role="search">
      <div class="q"><label for="q">키워드</label><input id="q" name="q" value="${esc(q || category)}" placeholder="예: 청소, CCTV, 홈페이지, 도장공사" autocomplete="off"></div>
      <div><label for="kind">구분</label><select id="kind" name="kind">${["", ...KIND_LIST].map((k) => `<option value="${k}" ${k === kind ? "selected" : ""}>${k || "전체"}</option>`).join("")}</select></div>
      <div><label for="region">참가 가능 지역</label><select id="region" name="region">${["", ...REGIONS].map((r) => `<option value="${r}" ${r === region ? "selected" : ""}>${r || "전국"}</option>`).join("")}</select></div>
      ${sort !== "new" ? `<input type="hidden" name="sort" value="${esc(sort)}">` : ""}
      <div class="go"><button type="submit" class="btn">검색</button></div>
    </form>
    <p class="hero-alt"><a href="${esc(alertsHref)}" rel="nofollow">매일 아침 메일로 받기</a>${trial}일 무료, 카드 등록 없음</p>
    </div>
    ${stage}
  </section>
  <section class="today bleed" aria-label="수집 현황과 많이 찾는 업종">
    <p class="statline">${lastSync
      ? `<span><em>오늘 새 공고</em> <b>${n(stats.today)}</b>건</span><a href="/?sort=clse" rel="nofollow"><em>48시간 안에 마감</em> <b class="hot">${n(stats.closing)}</b>건</a><span class="src">조달청 나라장터 데이터 · ${esc(lastSync.slice(5))} 수집</span>`
      : `<span>나라장터 공고 수집을 준비하고 있습니다. 곧 진행 중인 공고가 여기에 표시됩니다.</span>`}</p>
    <div class="chips"><span class="lbl">많이 찾는 업종</span>${SEED_KEYWORDS.map((k) => `<a class="chip${k === q ? " on" : ""}" href="/k/${encodeURIComponent(k)}">${esc(k)}</a>`).join("")}</div>
  </section>
  ${statBlock ? `<div class="sec">${statBlock}</div>` : ""}
  ${adSlot(env)}
  <section class="sec" id="list">
    <div class="listhead"><h2>${isRegion ? `${esc(region)} 업체 참가 가능 공고` : filtered ? `${esc(subject)} 진행 중 공고` : "진행 중인 공고"}</h2>
      <span class="muted">${total ? `${n(total)}건 중 ${n(from)}–${n(to)}` : "0건"}${filtered ? ` · <a href="/">조건 초기화</a>` : ""}</span>${total ? sortNav : ""}</div>
    ${rows.length ? bidList(rows) : empty}
    ${rows.length ? `<div class="ledger-foot">${SEAL_KEY}</div>` : ""}
    ${pager}
  </section>
  <section class="cta bleed">
    <div><h2>찾는 공고, 매일 아침 메일로 받으세요</h2>
      <p>지역제한 때문에 참가 못 하는 공고는 빼고, 마감 48시간 전에 한 번 더 알려드립니다.</p>
      ${termsList(price, Number(env.PAY_DAYS || 30), trial)}</div>
    <a class="btn big" href="${esc(alertsHref)}" rel="nofollow">${filtered ? "이 조건으로 알림 받기" : `${trial}일 무료로 시작하기`}</a>
  </section>
  <section class="sec" id="how">
    <h2>이용 방법</h2>
    ${howSteps([["조건 저장", "1분", "키워드, 우리 회사 소재지, 금액 범위를 1분 안에 입력합니다."], ["매일 아침 7시 메일", "07:00", "조건에 맞는 새 공고만 골라 보냅니다. 없는 날은 보내지 않습니다."], ["마감 48시간 전 재알림", "D-2", "놓치기 쉬운 마감을 한 번 더 알려드립니다."]])}
    <p class="after"><a href="/alerts#how">자세히 보기</a> · <a href="/alerts#faq">자주 묻는 질문</a></p>
  </section>
  <section class="sec">
    <div class="card">
    <h2>구분·지역별 공고</h2>
    <div class="links">${KIND_LIST.map((k) => `<a href="/kind/${encodeURIComponent(k)}">${k} 입찰공고</a>`).join("")}</div>
    <div class="links" style="margin-top:8px">${REGIONS.map((r) => `<a href="/region/${encodeURIComponent(r)}">${r} 입찰공고</a>`).join("")}</div>
    <p style="margin:12px 0 0"><a href="/c">분류별 공고 전체 보기</a></p>
    </div>
  </section>`;
  const pg = page > 1 ? ` (${page}쪽)` : "";
  const title = isRegion ? `${region} 업체 참가 가능 입찰공고 - 나라장터 지역제한 공고 포함${pg} | 입찰알리미`
    : ltype === "k" ? `${q} 입찰공고 - 나라장터 진행 중 공고 모음${pg} | 입찰알리미`
    : ltype === "kind" ? `${kind} 입찰공고 - 나라장터 진행 중 ${kind} 공고${pg} | 입찰알리미`
    : ltype === "c" ? `${category} 입찰공고 - 나라장터 조달 분류별 공고${pg} | 입찰알리미`
    : filtered ? `${subject} 입찰공고 - 나라장터 진행 중 공고${pg} | 입찰알리미` : "나라장터 입찰공고 검색·맞춤 이메일 알림 | 입찰알리미";
  const desc = isRegion
    ? `${region} 소재 업체가 참가할 수 있는 나라장터 입찰공고 ${n(total)}건${A ? `(지역제한 ${n(A.restricted)}건 포함)` : ""}. 추정가격·마감일을 한눈에 보고 새 공고를 매일 아침 메일로 받아보세요.`
    : filtered
    ? `${subject} 관련 나라장터 입찰공고 ${n(total)}건. 추정가격·마감일·참가 가능 지역을 한눈에 보고, 새 공고를 매일 아침 이메일로 받아보세요.`
    : "조달청 나라장터 물품·용역·공사 입찰공고를 키워드·지역·금액으로 검색하고, 우리 회사 조건에 맞는 새 공고만 매일 아침 이메일로 받아보세요. 7일 무료.";
  // 색인 대상: 홈과 고정 주소만. 검색·조합·2쪽 이후·결과 0건, 공고가 3건 미만인 분류 페이지는 색인 제외
  const simple = sort === "new" && page === 1;
  const canonical = landing ? landing : !filtered ? "/" : "";
  const noindex = !simple || !canonical || (filtered && total === 0) || (ltype === "c" && total < 3);
  const o = env.ORIGIN, biz = bizInfo(env);
  const jsonld = !o ? null : !filtered
    ? { "@context": "https://schema.org", "@graph": [
        { "@type": "Organization", "@id": o + "/#org", name: "입찰알리미", url: o + "/", logo: o + "/favicon.svg", ...(biz.placeholder ? {} : { legalName: biz.name, ...(biz.email ? { email: biz.email } : {}) }) },
        { "@type": "WebSite", "@id": o + "/#site", name: "입찰알리미", alternateName: "나라장터 입찰공고 알림", url: o + "/", inLanguage: "ko", publisher: { "@id": o + "/#org" } } ] }
    : trail.length
    ? { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: trail.map(([t, href], i) => ({ "@type": "ListItem", position: i + 1, name: t, ...(href ? { item: o + href } : {}) })) }
    : null;
  return layout(env, { title, desc, body, canonical: noindex ? "" : canonical, noindex, jsonld });
}

// 분류 허브(/c): 진행 중 공고가 있는 조달 분류 목록 (분류별 고정 주소로 가는 길)
export function hubPage(env, cats) {
  const o = env.ORIGIN;
  const body = `
  <nav class="crumb" aria-label="현재 위치"><a href="/">공고 검색</a> › <span>분류별</span></nav>
  <section class="card">
    <h1>분류별 입찰공고</h1>
    <p class="muted">나라장터에서 진행 중인 공고를 조달 분류로 나눈 목록입니다. 공고가 많은 분류부터 ${n(cats.length)}개를 보여 줍니다.</p>
    ${cats.length
      ? `<div class="links">${cats.map((c) => `<a href="/c/${encodeURIComponent(c.category)}">${esc(c.category)} <span class="muted">${n(c.n)}건</span></a>`).join("")}</div>`
      : `<div class="notice">지금은 분류가 있는 진행 중 공고가 없습니다. <a href="/">공고 검색으로</a></div>`}
  </section>
  <section class="card">
    <h2>구분·지역별 공고</h2>
    <div class="links">${KIND_LIST.map((k) => `<a href="/kind/${encodeURIComponent(k)}">${k} 입찰공고</a>`).join("")}</div>
    <div class="links">${REGIONS.map((r) => `<a href="/region/${encodeURIComponent(r)}">${r} 입찰공고</a>`).join("")}</div>
  </section>`;
  return layout(env, {
    title: "분류별 나라장터 입찰공고 | 입찰알리미",
    desc: "나라장터에서 진행 중인 입찰공고를 조달 분류별로 모았습니다. 분류를 고르면 해당 공고의 추정가격·마감일·참가 가능 지역을 볼 수 있습니다.",
    body, canonical: cats.length ? "/c" : "", noindex: !cats.length,
    jsonld: o && cats.length ? { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "공고 검색", item: o + "/" }, { "@type": "ListItem", position: 2, name: "분류별" } ] } : null,
  });
}

export function bidPage(env, b, related, { state, latestId, relatedOrg = [] }) {
  let raw = {};
  try { raw = JSON.parse(b.raw || "{}"); } catch {}
  const row = (k, v) => (v ? `<tr><th scope="row">${k}</th><td>${v}</td></tr>` : "");
  const lowBid = b.presmpt && b.lwlt_rate ? Math.ceil((b.presmpt * b.lwlt_rate) / 100) : null;
  const open = state === "open";
  const regionLinks = b.regions
    ? b.regions.split(",").map((r) => { const s = shortRegion(r); return REGIONS.includes(s) ? `<a href="/region/${encodeURIComponent(s)}">${esc(r.trim())}</a>` : esc(r.trim()); }).join(", ")
    : "제한 없음(원문 확인)";
  const alertsHref = b.category ? `/alerts?q=${encodeURIComponent(b.category)}` : "/alerts";
  const banner = {
    canceled: `<div class="notice err"><b>취소된 공고입니다.</b>${related.length || relatedOrg.length ? " 아래에서 비슷한 진행 중 공고를 확인하세요." : ""}</div>`,
    superseded: `<div class="notice warnbox"><b>정정된 공고입니다.</b> <a href="/bid/${encodeURIComponent(latestId)}">최신 차수 공고 보기</a></div>`,
    closed: `<div class="notice"><b>마감된 공고입니다.</b> ${esc(b.clse_dt.slice(0, 16))}에 입찰이 마감되었습니다. ${related.length || relatedOrg.length ? "아래에서 비슷한 진행 중 공고를 확인하거나, " : ""}새 공고가 올라오면 메일로 받아보세요. <a href="${esc(alertsHref)}" rel="nofollow">무료 알림 받기</a></div>`,
    open: "",
  }[state];
  const sum = [["추정가격", b.presmpt ? won(b.presmpt) : ""], ["입찰마감", b.clse_dt ? esc(b.clse_dt.slice(0, 16)) : ""], ["참가 지역", b.regions ? esc(b.regions) : "제한 없음"], ["계약방법", esc(b.contract_method)]]
    .filter(([, v]) => v).map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join("");
  const org = b.dminstt || b.org;
  const relatedHtml = (related.length ? `<section class="card"><h2>비슷한 진행 중 공고</h2>${bidList(related)}</section>` : "")
    + (relatedOrg.length ? `<section class="card"><h2>${esc(org)}의 다른 진행 중 공고</h2>${bidList(relatedOrg)}</section>` : "");
  // 마감 후 30일이 지나면 원문 일부가 정리되어 내용이 얇아지므로 색인에서 뺀다 (sitemap 기준과 같다)
  const stale = state === "closed" && b.clse_dt < kstNowStr(new Date(Date.now() - 30 * 864e5));
  const cta = `<section class="card cta">
    <div><h2>${b.category ? "이런 공고를 놓치지 않으려면" : "이런 공고를 매일 아침 메일로 받으세요"}</h2>
      <p>${b.category ? `"${esc(b.category)}" 같은 조건을 저장하면 새 공고를 매일 아침 메일로 보내드립니다.` : "키워드·지역·금액 조건을 저장하면 맞는 공고만 골라 보내드립니다."}</p>
      ${termsList(Number(env.PRICE || 9900), Number(env.PAY_DAYS || 30), Number(env.TRIAL_DAYS || 7))}</div>
    <a class="btn big" href="${esc(alertsHref)}" rel="nofollow">무료 알림 받기</a>
  </section>`;
  const body = `
  <nav class="crumb" aria-label="현재 위치"><a href="/">공고 검색</a> › <a href="/kind/${encodeURIComponent(b.kind)}">${esc(b.kind)}</a>${b.category ? ` › <a href="/c/${encodeURIComponent(b.category)}">${esc(b.category)}</a>` : ""} › <span>${esc(b.name.slice(0, 30))}</span></nav>
  ${banner}
  <section class="card">
    <div class="meta"><a class="tag" href="/kind/${encodeURIComponent(b.kind)}">${esc(b.kind)}</a>${esc(b.ntce_kind)} · 공고번호 ${esc(b.no)}-${esc(b.ord)}</div>
    <h1>${esc(b.name)}</h1>
    <p class="due-line">${ddBadge(b.clse_dt, true)} <span class="muted">${esc(b.dminstt || b.org)}</span></p>
    <div class="sum">${sum}</div>
    <p class="btns">${/^https?:\/\//i.test(b.url || "")
      ? `<a class="btn navy" href="${esc(b.url)}" target="_blank" rel="noopener nofollow">나라장터 원문 공고 보기<span class="sr"> (새 창)</span> <span aria-hidden="true">↗</span></a>`
      : `<a class="btn navy" href="https://www.g2b.go.kr" target="_blank" rel="noopener nofollow">나라장터에서 공고번호 ${esc(b.no)} 검색<span class="sr"> (새 창)</span> <span aria-hidden="true">↗</span></a>`}${open ? ` <a class="btn ghost" href="${esc(alertsHref)}" rel="nofollow">비슷한 공고 알림 받기</a>` : ""} <button type="button" class="btn ghost" id="share" data-done="주소를 복사했습니다">공유</button></p>
  </section>
  ${open ? "" : relatedHtml}
  <section class="card">
    <h2>공고 상세</h2>
    <table class="kv">
      ${row("공고기관", esc(b.org))}
      ${row("수요기관", esc(b.dminstt))}
      ${row("추정가격", b.presmpt ? `${n(b.presmpt)}원 (${won(b.presmpt)})` : "")}
      ${row("배정예산", b.budget ? `${n(b.budget)}원` : "")}
      ${row("계약방법", esc(b.contract_method))}
      ${row("낙찰방법", esc(b.award_method))}
      ${row("낙찰하한율", b.lwlt_rate ? `${b.lwlt_rate}%` : "")}
      ${row("참가가능지역", regionLinks)}
      ${row("업종(면허) 제한", esc(b.licenses))}
      ${row("분류", b.category ? `<a href="/c/${encodeURIComponent(b.category)}">${esc(b.category)}</a>` : "")}
      ${row("공고일시", esc(b.ntce_dt))}
      ${row("입찰참가자격 등록마감", esc(raw.bidQlfctRgstDt))}
      ${row("입찰개시", esc(raw.bidBeginDt))}
      ${row("입찰마감", esc(b.clse_dt))}
      ${row("개찰일시", esc(b.openg_dt))}
      ${row("담당자", raw.ntceInsttOfclNm ? `${esc(raw.ntceInsttOfclNm)} ${esc(raw.ntceInsttOfclTelNo)}` : "")}
    </table>
    ${lowBid ? `<p class="muted">참고: 추정가격 × 낙찰하한율 = 약 <b>${n(lowBid)}원</b>. 실제 하한은 개찰 때 정해지는 예정가격 기준이므로 원문을 확인하세요.</p>` : ""}
  </section>
  ${adSlot(env)}
  ${cta}
  ${open ? relatedHtml : ""}`;
  // 구조화 데이터의 단계는 화면의 현재 위치 표시와 같게 둔다
  const steps = [["공고 검색", "/"], [b.kind, `/kind/${encodeURIComponent(b.kind)}`], ...(b.category ? [[b.category, `/c/${encodeURIComponent(b.category)}`]] : []), [b.name, ""]];
  const crumbs = env.ORIGIN ? { "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: steps.map(([t, href], i) => ({ "@type": "ListItem", position: i + 1, name: t, ...(href ? { item: env.ORIGIN + href } : {}) })) } : null;
  return layout(env, {
    title: `${b.name} - ${org} ${b.kind} 입찰공고 | 입찰알리미`,
    desc: [`${org} ${b.kind} 입찰공고`, b.presmpt ? `추정가격 ${won(b.presmpt)}` : "", b.clse_dt ? `입찰마감 ${b.clse_dt.slice(0, 16)}` : "", b.contract_method, b.regions ? `참가 지역 ${b.regions}` : ""].filter(Boolean).join(" · "),
    body, jsonld: crumbs,
    // 정정 전 차수는 최신 차수를 대표 주소로, 취소 공고와 마감 후 30일이 지난 공고는 색인 제외
    canonical: state === "canceled" || stale ? "" : `/bid/${encodeURIComponent(latestId)}`, noindex: state === "canceled" || stale,
  });
}

// 화면에서 실행되는 스크립트는 이 파일 하나(/app.js)뿐이다. 페이지 안에는 실행 스크립트를 넣지 않는다 (CSP script-src 'self').
// 서버 값은 data-* 속성으로 넘긴다: #subform[data-action][data-new], #pay[data-sub], [data-recheck], [data-clean-url]
export const APP_JS = String.raw`(() => {
  const $ = (id) => document.getElementById(id);
  const num = (v) => Number(String(v || "").split(".")[0].replace(/[^0-9]/g, "")) || 0;
  const eok = (m) => !m ? "" : m >= 1e4 ? "= " + (m / 1e4).toLocaleString("ko-KR", { maximumFractionDigits: 2 }) + "억원" : "= " + m.toLocaleString("ko-KR") + "만원";
  // 움직임 (시안 A): 움직임 줄이기 설정이면 아무것도 하지 않는다 (CSS 의 최종 모습이 그대로 보인다).
  // 숨겨 두는 상태는 html.motion 과 이 스크립트가 붙이는 rv 클래스가 함께 있을 때만 걸리므로, 스크립트가 없거나 실패해도 내용은 다 보인다.
  try {
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const motion = !reduce && "IntersectionObserver" in window;
    if (motion) {
      document.documentElement.classList.add("motion");
      const onView = (el, fn, threshold) => {
        const io = new IntersectionObserver((es) => { es.forEach((e) => { if (e.isIntersecting) { io.unobserve(e.target); fn(e.target); } }); }, { threshold: threshold || 0.2, rootMargin: "0px 0px -6% 0px" });
        io.observe(el);
      };
      const inView = (el) => { const r = el.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; };

      // 첫 화면 무대: 공고 더미가 펼쳐지고 → 조건 쪽지 → 조건 밖은 바구니로 → 맞는 공고에 관인 → 오전 7:00 봉투
      const stage = $("stage");
      if (stage) {
        const T = 4.4, outs = stage.querySelectorAll(".sheet.out").length, total = +stage.dataset.total || 0;
        const cnt = $("stage-count"), out = $("stage-out"), replay = $("replay");
        let timers = [];
        const run = () => {
          timers.forEach(clearTimeout); timers = [];
          stage.classList.remove("play"); stage.classList.add("rewind"); void stage.offsetWidth; stage.classList.remove("rewind"); stage.classList.add("play");
          if (cnt) cnt.textContent = String(total);
          if (out) out.textContent = "0";
          for (let i = 0; i < outs; i++) timers.push(setTimeout(() => { if (cnt) cnt.textContent = String(total - i - 1); if (out) out.textContent = String(i + 1); }, (T * 0.36 + i * 0.08) * 1000));
          if (replay) { replay.hidden = true; timers.push(setTimeout(() => { replay.hidden = false; }, T * 1000 + 300)); }
        };
        if (cnt) cnt.textContent = String(total);
        if (out) out.textContent = "0";
        onView(stage, run, 0.35);
        if (replay) replay.addEventListener("click", run);
      }

      // 장부 줄: 화면 아래 줄은 스크롤해 들어올 때 나타나며 관인이 찍히고, 처음부터 보이는 줄은 관인만 찍힌다
      let batch = 0, frame = 0;
      document.querySelectorAll("a.bid").forEach((row, i) => {
        if (inView(row)) { row.style.setProperty("--i", String(Math.min(i, 10))); row.classList.add("stamp"); return; }
        row.classList.add("rv");
        onView(row, (t) => {
          if (!frame) frame = requestAnimationFrame(() => { batch = 0; frame = 0; });
          t.style.setProperty("--i", String(batch++));
          t.classList.add("in");
        }, 0.15);
      });

      // 공고 상세의 D-day 도장, 이용 방법의 결재 도장
      const dd = document.querySelector(".dd.lg");
      if (dd) dd.classList.add("stamp");
      document.querySelectorAll(".gyeoljae").forEach((g) => { g.classList.add("rv"); onView(g, (t) => t.classList.add("in"), 0.3); });

      // 아침 메일 예시: 시계가 06:58 → 07:00 으로 가면 편지가 올라온다
      const fig = document.querySelector(".letter-fig"), clock = $("clock");
      if (fig) {
        fig.classList.add("rv");
        if (clock) clock.textContent = "06:58";
        onView(fig, (t) => {
          t.classList.add("in");
          if (clock) { setTimeout(() => { clock.textContent = "06:59"; }, 250); setTimeout(() => { clock.textContent = "07:00"; }, 550); }
        }, 0.2);
      }
    }
  } catch (e) { document.documentElement.classList.remove("motion"); }

  for (const id of ["min_amt", "max_amt"]) { const el = $(id), h = $(id + "_h"); if (!el || !h) continue; const up = () => { h.textContent = eok(num(el.value)); }; el.addEventListener("input", up); up(); }

  // 알림 신청(data-new="1") · 조건 저장(data-new="0")
  const form = $("subform");
  if (form) {
    const isNew = form.dataset.new === "1";
    // 신청 폼에 처음 손을 댄 순간 한 번만 알린다 (어느 단계에서 그만두는지 보기 위한 집계, 입력 내용은 보내지 않는다)
    if (isNew && navigator.sendBeacon) form.addEventListener("focusin", () => { navigator.sendBeacon("/api/e", JSON.stringify({ n: "form_started" })); }, { once: true });
    form.onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(form), msg = $("msg"), btn = $("submit"), label = btn.textContent;
      const say = (cls, html) => { msg.className = "notice " + cls; msg.innerHTML = html; };
      const bad = (el, text) => { say("err", text); const box = el.closest("details"); if (box) box.open = true; el.setAttribute("aria-invalid", "true"); const d = el.getAttribute("aria-describedby") || ""; if (!d.includes("msg")) el.setAttribute("aria-describedby", (d + " msg").trim()); el.focus(); el.addEventListener("input", () => el.removeAttribute("aria-invalid"), { once: true }); };
      if (!String(f.get("keywords") || "").trim()) return bad(form.keywords, "키워드를 하나 이상 입력해 주세요.");
      const min = num(f.get("min_amt")), max = num(f.get("max_amt"));
      if (min && max && min > max) return bad(form.min_amt, "최소 추정가격이 최대 추정가격보다 큽니다.");
      if (isNew) {
        if (!form.email.checkValidity()) return bad(form.email, "이메일 주소를 확인해 주세요.");
        const a = ["agree", "agree2"].map((i) => $(i)).find((x) => !x.checked);
        if (a) { say("err", "이용약관과 개인정보 수집·이용에 동의해 주세요."); a.focus(); return; }
      }
      const data = { email: f.get("email"), keywords: f.get("keywords"), excludes: f.get("excludes"), kinds: f.getAll("kinds").join(","),
        region: f.get("region"), min_amt: min * 1e4, max_amt: max * 1e4 };
      btn.disabled = true; btn.textContent = "처리 중…";
      const r = await fetch(form.dataset.action, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) }).then((r) => r.json()).catch(() => ({}));
      let out = r.message || r.error || "연결에 문제가 있습니다. 잠시 후 다시 시도해 주세요.";
      if (r.ok && r.preview != null) out += "<br>지금 조건에 맞는 진행 중 공고: <b>" + Number(r.preview) + "건</b>" + (r.preview === 0 ? " (키워드를 넓히면 더 많은 공고를 받을 수 있습니다)" : "");
      say(r.ok ? (isNew ? "warnbox" : "ok") : "err", out);
      btn.textContent = label;
      if (r.ok && isNew) { btn.className = "btn ghost"; btn.textContent = "메일이 안 왔나요? 다시 보내기"; setTimeout(() => { btn.disabled = false; }, 30000); } else btn.disabled = false;
    };
    if (isNew && form.email) {
      const TYPO = {"gmial.com":"gmail.com","gmai.com":"gmail.com","gmail.con":"gmail.com","gmail.co":"gmail.com","naver.con":"naver.com","naver.co":"naver.com","naber.com":"naver.com","hanmail.com":"hanmail.net","daum.com":"daum.net","nate.net":"nate.com"};
      const M = $("msg");
      form.email.addEventListener("blur", () => { const [l, d] = form.email.value.trim().toLowerCase().split("@"); if (l && TYPO[d]) { M.className = "notice warnbox"; M.textContent = "혹시 " + l + "@" + TYPO[d] + " 아닌가요? 맞다면 주소를 고쳐 주세요."; } });
    }
  }

  // 결제 버튼 (관리 페이지). 테스트 결제창의 id="pay" 버튼에는 data-sub 가 없어 걸리지 않는다
  const pay = $("pay");
  if (pay && pay.dataset.sub) pay.onclick = async () => {
    const m = $("paymsg"), label = pay.textContent;
    const phone = $("phone").value.replace(/\D/g, "");
    if (!/^01\d{8,9}$/.test(phone)) { m.className = "notice err"; m.textContent = "휴대폰 번호를 확인해 주세요. (예: 01012345678)"; $("phone").focus(); return; }
    pay.disabled = true; pay.textContent = "결제창을 여는 중…"; m.className = "notice"; m.textContent = "";
    const r = await fetch("/api/order", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sub: pay.dataset.sub, phone }) }).then((r) => r.json()).catch(() => ({}));
    if (r.payurl) { location.href = r.payurl; return; }
    m.className = "notice err"; m.textContent = r.error || "연결에 문제가 있습니다. 잠시 후 다시 시도해 주세요."; pay.disabled = false; pay.textContent = label;
  };

  // 공유 버튼 (공고 상세): 휴대폰은 기본 공유 창, 그 밖에는 주소 복사. 공유 주소에는 출처 표시(src=share)를 붙인다
  const share = $("share");
  if (share) share.onclick = async () => {
    const u = location.origin + location.pathname + "?src=share";
    if (navigator.share) { try { await navigator.share({ title: document.title, url: u }); } catch (e) {} return; }
    try { await navigator.clipboard.writeText(u); share.textContent = share.dataset.done; }
    catch (e) { window.prompt("아래 주소를 복사해 주세요", u); }
  };

  // 결제 확인 중: 4초 간격으로 5번까지 다시 확인
  if (document.querySelector("[data-recheck]")) { const u = new URL(location), r = +u.searchParams.get("r") || 0; if (r < 5) setTimeout(() => { u.searchParams.set("r", r + 1); location.replace(u); }, 4000); }
  // 이메일 확인 직후: 주소의 ?welcome=1 을 지워 즐겨찾기에 남지 않게 한다
  if (document.querySelector("[data-clean-url]")) history.replaceState(null, "", location.pathname);
})();
`;

export function subForm(s = {}, action = "subscribe", trial = 7) {
  const kinds = (s.kinds || "물품,용역,공사").split(",");
  const sub = action === "subscribe";
  // 신청 폼에서는 선택 항목(제외 키워드·구분·금액)을 접어 두고, 값이 미리 채워져 있으면 펼쳐서 보여 준다
  const narrowed = !!(s.excludes || s.min_amt || s.max_amt || (s.kinds && s.kinds !== "물품,용역,공사"));
  const extra = `    <label for="excludes">제외 키워드 <span class="hint">이 단어가 들어간 공고는 빼고 보냅니다 (선택)</span></label>
    <input id="excludes" name="excludes" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(s.excludes || "")}" placeholder="예: 학교, 교육청">
    <fieldset class="chk"><legend>구분</legend>${KIND_LIST.map((k) => `<label class="ck"><input type="checkbox" name="kinds" value="${k}" ${kinds.includes(k) ? "checked" : ""}> ${k}</label>`).join("")}</fieldset>
    <div class="two">
      <div><label for="min_amt">최소 추정가격 <span class="hint">선택</span></label>
        <span class="unit"><input id="min_amt" name="min_amt" type="text" inputmode="numeric" pattern="[0-9,]*" autocomplete="off" placeholder="1,000" value="${s.min_amt ? Math.round(s.min_amt / 1e4).toLocaleString("ko-KR") : ""}" aria-describedby="min_amt_h"><span aria-hidden="true">만원</span></span>
        <span class="hint" id="min_amt_h"></span></div>
      <div><label for="max_amt">최대 추정가격 <span class="hint">선택</span></label>
        <span class="unit"><input id="max_amt" name="max_amt" type="text" inputmode="numeric" pattern="[0-9,]*" autocomplete="off" placeholder="50,000" value="${s.max_amt ? Math.round(s.max_amt / 1e4).toLocaleString("ko-KR") : ""}" aria-describedby="max_amt_h"><span aria-hidden="true">만원</span></span>
        <span class="hint" id="max_amt_h"></span></div>
    </div>
`;
  return `<form id="subform" novalidate data-action="${sub ? "/api/subscribe" : "/api/sub/" + esc(s.id || "")}" data-new="${sub ? 1 : 0}">
    <label for="keywords">키워드 <span class="req" aria-hidden="true">*</span><span class="hint">쉼표로 여러 개. 공고명·분류·기관명에 하나라도 들어 있으면 알림. 한 항목 안에서 띄어 쓴 단어는 모두 들어 있어야 합니다</span></label>
    <input id="keywords" name="keywords" required autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(s.keywords || "")}" placeholder="예: 청소, 방역, 시설관리">
    ${sub ? "" : extra}
    <label for="region">우리 회사 소재지 <span class="hint">다른 지역 업체만 참가할 수 있는 공고를 빼고 보냅니다</span></label>
    <select id="region" name="region">${["", ...REGIONS].map((r) => `<option value="${r}" ${r === (s.region || "") ? "selected" : ""}>${r || "선택 안 함 (전체 공고 받기)"}</option>`).join("")}</select>
    ${sub ? `<label for="email">받을 이메일 <span class="req" aria-hidden="true">*</span></label><input id="email" name="email" type="email" required autocomplete="email" inputmode="email" spellcheck="false" autocapitalize="off" placeholder="you@company.com">` : ""}
    ${sub ? `<details class="more"${narrowed ? " open" : ""}><summary>더 좁히기: 제외 키워드 · 구분 · 금액 (선택)</summary>${extra}</details>` : ""}
    ${sub ? `<p style="margin:12px 0 0"><label class="ck"><input type="checkbox" id="agree" required> <span><a href="/terms" target="_blank" rel="noopener">이용약관</a>에 동의합니다 (필수)</span></label><br>
    <label class="ck"><input type="checkbox" id="agree2" required> <span><a href="/terms#privacy" target="_blank" rel="noopener">개인정보 수집·이용</a>에 동의합니다 (필수)</span></label></p>
    <p class="muted" style="margin:0 0 4px">수집 항목: 이메일 주소 · 목적: 맞춤 공고 알림 발송 · 보유: 수신 중단 시 즉시 삭제</p>` : ""}
    <p class="notice" id="msg" role="status" aria-live="polite"></p>
    <p><button type="submit" class="btn navy${sub ? " big" : ""}" id="submit">${sub ? `${trial}일 무료 체험 시작` : "조건 저장"}</button></p>
    ${sub ? `<p class="muted">카드 등록 없이 이메일만으로 시작합니다. 체험이 끝나면 알림만 멈추고 요금은 청구되지 않습니다.</p>` : ""}
  </form>`;
}

export function alertsPage(env, pre, { price, payDays, trialDays, sample, kw = "", kwCount = 0 }) {
  // 키워드를 달고 들어온 경우(/alerts?q=청소): 그 키워드의 진행 중 공고가 있을 때만 제목·안내·예시를 키워드에 맞춘다
  const byKw = !!(kw && kwCount > 0);
  const carried = [pre.region, pre.kinds, pre.keywords].filter(Boolean);
  const perDay = Math.round(price / payDays);
  const sampleRows = sample.length ? sample : [];
  const subj = `[입찰알리미] ${sampleRows[0] ? esc(sampleRows[0].name.slice(0, 22)) : "청사 시설물 청소용역"}${sampleRows.length > 1 ? ` 외 ${sampleRows.length - 1}건` : ""}`;
  // 아침 메일 예시: 실제 메일과 같은 공고 줄(bidRowHtml)을 편지지 위에 놓는다
  const mail = `<figure class="letter-fig" id="sample" aria-labelledby="sample-cap">
      <div class="letter-desk">
        <p class="clock" aria-hidden="true"><span class="clock-t" id="clock">07:00</span><span>매일 아침 도착</span></p>
        <article class="letter" aria-label="알림 메일 예시">
          <dl class="letter-meta"><dt>보낸 사람</dt><dd translate="no">입찰알리미</dd><dt>받은 시각</dt><dd>오전 7:00</dd>${byKw ? `<dt>내 조건</dt><dd>키워드 ${esc(kw)}</dd>` : ""}<dt>제목</dt><dd class="subj">${subj}</dd></dl>
          <div class="body">${sampleRows.length
            ? `<table style="width:100%;border-collapse:collapse">${sampleRows.map((b) => bidRowHtml(b, "")).join("")}</table>`
            : `<p class="muted">조건에 맞는 공고가 공고명·추정가격·마감일·참가 지역과 함께 이렇게 정리되어 도착합니다.</p>`}</div>
        </article>
      </div>
      <figcaption class="letter-cap" id="sample-cap">${byKw ? `지금 진행 중인 ${esc(kw)} 공고로 만든 예시입니다. 실제 메일에는 내 지역·금액 조건까지 반영됩니다. <a href="/?q=${encodeURIComponent(kw)}" rel="nofollow">${esc(kw)} 공고 ${n(kwCount)}건 모두 보기</a>`
          : sampleRows.length ? "지금 진행 중인 실제 공고로 만든 예시입니다. 실제 메일에는 내 조건에 맞는 공고만 담깁니다." : "알림 메일 예시입니다."}</figcaption>
    </figure>`;
  const faq = [
    ["무료 체험이 끝나면 자동으로 결제되나요?", `아니요. 카드 정보를 받지 않으므로 자동결제가 없습니다. ${trialDays}일 뒤 직접 결제하지 않으면 알림만 멈추고 요금은 청구되지 않습니다.`],
    ["어떤 공고가 오나요?", "나라장터에 올라오는 물품·용역·공사 입찰공고 가운데, 입력한 키워드가 공고명·분류·수요기관명에 들어 있고 금액·지역 조건에 맞는 공고만 보냅니다."],
    ["지역 조건은 어떻게 쓰이나요?", "우리 회사 소재지를 고르면, 다른 지역 업체만 참가할 수 있는 지역제한 공고를 빼고 보냅니다. 지역 제한이 없는 공고는 그대로 받습니다."],
    ["메일은 언제 오나요?", "조건에 맞는 새 공고나 마감이 가까운 공고가 있는 날 아침 7시에 한 번 옵니다. 둘 다 없는 날은 보내지 않습니다. 이미 보내드린 공고는 마감 48시간 안에 들어온 날 아침에 한 번 더 알려드립니다."],
    ["조건을 바꾸거나 그만 받으려면요?", "메일 하단의 관리 페이지 링크에서 언제든 조건을 바꾸거나 [알림 수신 중단]을 누르면 됩니다. 로그인·비밀번호가 없습니다."],
    ["환불이 되나요?", `결제 후 7일 이내에 요청하시면 남은 기간을 일할 계산해 환불합니다. 자세한 내용은 환불정책을 확인하세요.`],
    ["나라장터에서 직접 보면 되지 않나요?", "매일 직접 검색하면 됩니다. 입찰알리미는 그 반복 작업을 대신해, 저장한 조건(키워드·소재지·금액)에 맞는 공고만 추려서 아침마다 보내드리는 서비스입니다. 업종(면허)·실적 같은 참가 자격은 걸러 주지 않으므로 공고 원문에서 확인해야 하고, 입찰 참가 자체는 나라장터에서 하셔야 합니다."],
  ];
  const body = `
  <section class="hero split a-hero">
    <div>
    <h1>${kw ? `${esc(kw)} 입찰공고, 매일 아침 7시 메일로 받으세요` : "매일 아침 7시, 우리 회사 조건에 맞는 새 공고만"}</h1>
    <p class="lead">${byKw ? `지금 진행 중인 ${esc(kw)} 관련 나라장터 공고가 ${n(kwCount)}건 있습니다. ` : ""}키워드·소재지·금액을 한 번 저장해 두면, 새로 올라온 나라장터 공고 가운데 조건에 맞는 것만 추려 보내드립니다. 마감 48시간 전에는 한 번 더 알려드립니다.</p>
    <p class="statline"><span><em>처음 ${trialDays}일</em>무료</span><span><em>카드 등록</em>없음</span><span><em>자동결제</em>없음</span><span><em>이후 요금</em>${payDays}일 ${n(price)}원</span></p>
    <div class="actions"><a class="btn" href="#start">알림 조건 저장하기</a><a class="text" href="#sample">어떤 메일이 오나요</a></div>
    </div>
    ${mail}
  </section>
  <section class="sec-alt bleed" id="start">
    <div class="signup">
      <div class="signup-copy">
        <h2>알림 조건 저장하기</h2>
        <p>필수는 키워드와 이메일 두 가지입니다. 나머지는 나중에 바꿀 수 있습니다.</p>
        ${carried.length ? `<p class="notice ok">검색하신 조건(${carried.map(esc).join(" · ")})을 미리 채워 두었습니다. 이메일만 넣으면 됩니다.</p>` : ""}
      </div>
      <div>${subForm(pre, "subscribe", trialDays)}</div>
    </div>
  </section>
  <section class="sec">
    <h2>받는 것</h2>
    <ul class="gets">
      <li>물품·용역·공사 나라장터 공고를 <b>매시간 수집</b></li>
      <li>키워드·제외어·금액·지역제한으로 걸러 <b>우리 회사 것만</b></li>
      <li><b>마감 48시간 전</b> 한 번 더 알림</li>
      <li>로그인 없이 메일 링크로 조건 변경·수신 중단</li>
    </ul>
  </section>
  <section class="sec" id="how">
    <h2>이용 방법</h2>
    ${howSteps([["조건 입력 (1분)", "1분", "키워드, 회사 소재지, 금액 범위를 입력하고 이메일을 확인합니다."], ["아침 7시에 메일 도착", "07:00", "조건에 맞는 새 공고가 있는 날만 보냅니다. 공고명·금액·마감일·참가 지역이 한눈에 보입니다."], ["원문 확인 후 입찰", "원문<br>확인", "메일에서 공고를 누르면 상세 내용과 나라장터 원문 링크로 바로 이동합니다."]])}
  </section>
  <section class="sec" id="price">
    <h2>요금</h2>
    <div class="price-grid">
      <div class="statement">
        <h3>맞춤 알림 이용권</h3>
        <dl class="st-rows">
          <div><dt>처음 ${trialDays}일</dt><dd><b>무료</b>, 카드 등록 없음</dd></div>
          <div><dt>결제 방식</dt><dd><b>자동결제 없음</b>: 필요할 때만 ${payDays}일씩 결제</dd></div>
          <div><dt>기간 연장</dt><dd>남은 기간이 있을 때 결제하면 그 뒤에 ${payDays}일이 더해짐</dd></div>
          <div><dt>환불</dt><dd>결제 후 7일 이내 요청 시 남은 기간 일할 환불</dd></div>
        </dl>
        <div class="st-total"><span class="lbl">${payDays}일 이용료</span><span class="amt">${n(price)}<small>원</small></span><span class="st-day">하루 약 ${n(perDay)}원</span></div>
        <a class="btn navy" href="#start">${trialDays}일 무료로 시작하기</a>
      </div>
      <div class="price-side">
        <h3>공고 검색은 계속 무료입니다</h3>
        <p>알림 없이도 <a href="/">공고 검색</a>과 공고 상세 페이지는 누구나 무료로 이용할 수 있습니다. 유료 이용권은 매일 아침 맞춤 메일과 마감 임박 알림에 대한 요금입니다.</p>
      </div>
    </div>
  </section>
  <section class="sec" id="faq">
    <h2>자주 묻는 질문</h2>
    <div class="faqs">${faq.map(([a, b]) => `<details class="faq"><summary>${a}</summary><p>${b}</p></details>`).join("")}</div>
  </section>`;
  return layout(env, {
    title: "나라장터 입찰공고 맞춤 알림 - 매일 아침 이메일 | 입찰알리미",
    desc: `키워드·지역·금액 조건에 맞는 나라장터 입찰공고만 매일 아침 7시 이메일로 받아보세요. ${trialDays}일 무료, 카드 등록·자동결제 없음. 이후 ${payDays}일 ${n(price)}원.`,
    // 주소에 붙은 키워드가 제목에 그대로 들어가는 화면은 색인하지 않는다 (대표 주소는 키워드 없는 /alerts 하나)
    body, canonical: kw ? "" : "/alerts", noindex: !!kw,
    jsonld: { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map(([a, b]) => ({ "@type": "Question", name: a, acceptedAnswer: { "@type": "Answer", text: b } })) },
  });
}

export function managePage(env, s, matched, { price, payDays, paid, welcome, lastOrder, hasPaid }) {
  const nowMs = Date.now();
  const active = !!(s.paid_until && Date.parse(s.paid_until) > nowMs);
  const daysLeft = active ? Math.ceil((Date.parse(s.paid_until) - nowMs) / 864e5) : 0;
  const until = s.paid_until ? kstNowStr(new Date(s.paid_until)).slice(0, 10) : "";
  const soonStr = kstNowStr(new Date(nowMs + 2 * 864e5));
  const closing = matched.filter((b) => b.clse_dt && b.clse_dt <= soonStr).length;
  const urgent = !active || daysLeft <= 3; // 결제 카드를 맨 위로 올릴지
  const status = !s.confirmed
    ? `<p class="notice warnbox"><b>이메일 확인 전입니다.</b> ${esc(s.email)} 메일함(스팸함 포함)에서 확인 버튼을 눌러야 알림이 시작됩니다.</p>`
    : active
      ? `<p class="notice ${daysLeft <= 3 ? "warnbox" : "ok"}"><b>${hasPaid ? "이용 중" : "무료 체험 중"} · ${daysLeft}일 남음</b> (${esc(until)}까지) · 자동결제 없음${s.sent_bids > 0 ? ` · 지금까지 메일로 보낸 공고 ${n(s.sent_bids)}건` : ""}${daysLeft <= 3 ? "<br>지금 연장해도 남은 기간 뒤에 " + payDays + "일이 더해집니다." : ""}<br>${s.last_sent ? `마지막 메일 ${esc(kstNowStr(new Date(s.last_sent)).slice(5, 10))}` : "아직 보낸 메일 없음"} · 조건에 맞는 새 공고가 올라오면 그다음 아침 7시에 보내드립니다</p>`
      : s.paid_until
        ? `<p class="notice err"><b>이용 기간이 끝나 알림이 멈췄습니다.</b> 지금 조건에 맞는 진행 중 공고가 ${matched.length}건${closing ? `, 그중 ${closing}건은 48시간 안에 마감` : ""}입니다. 연장하면 다음 아침부터 다시 보내드립니다.</p>`
        : `<p class="notice warnbox"><b>이 이메일은 무료 체험을 이미 사용했습니다.</b> 결제하면 알림이 시작됩니다.</p>`;
  const paidBanner = !paid ? "" : lastOrder === "paid"
    ? '<p class="notice ok"><b>결제가 확인되었습니다. 감사합니다.</b> 이용 기간이 연장되었습니다.</p>'
    : `<p class="notice" data-recheck="1">결제를 확인하고 있습니다. 20초쯤 자동으로 다시 확인합니다. 그 뒤에도 바뀌지 않으면 1~2분 뒤 새로고침해 주세요. 결제를 취소했다면 이 안내는 무시하셔도 됩니다.</p>`;
  // 방금 이메일 확인을 마친 사람에게만 보이는 안내. 주소의 ?welcome=1 은 바로 지워 즐겨찾기에 남지 않게 한다
  const welcomeBanner = welcome && active && !hasPaid ? `<div class="notice ok" data-clean-url="1"><b>알림이 시작되었습니다.</b> 조건에 맞는 새 공고가 있으면 다음 아침 7시에 첫 메일이 갑니다. 없는 날은 보내지 않습니다.<br>${matched.length
    ? `지금 조건에 맞는 진행 중 공고가 <b>${matched.length}건</b> 있습니다. <a href="#now">바로 보기 ↓</a>`
    : "지금은 조건에 맞는 진행 중 공고가 없습니다. 아래에서 키워드를 하나 더 넣어 두면 받을 공고가 늘어납니다."}<br>방금 보낸 "알림 시작 · 내 관리 링크 (보관용)" 메일에 이 페이지 주소가 들어 있습니다. 지우지 말고 보관해 주세요.</div>` : "";
  // 잠시 멈춤: 아침 메일만 쉬고 이용 기간은 그대로 지나간다
  const paused = active && !!(s.paused_until && Date.parse(s.paused_until) > nowMs);
  const pauseEnd = paused ? kstNowStr(new Date(Math.min(Date.parse(s.paused_until), Date.parse(s.paid_until)))).slice(0, 10) : "";
  const pausedBanner = paused ? `<div class="notice warnbox"><b>아침 메일을 잠시 멈춘 상태입니다</b> (${esc(pauseEnd)}까지). 멈춘 동안에도 이용 기간은 그대로 지나가며 늘어나지 않습니다.
    <form method="post" action="/resume/${esc(s.id)}" style="margin:8px 0 0"><button class="btn ghost" id="resume">지금 다시 받기</button></form></div>` : "";
  const formCard = `<section class="card"><h2>알림 조건</h2>${subForm(s, "update")}</section>`;
  const listCard = `<section class="card" id="now"><h2>지금 조건에 맞는 진행 중 공고 <span class="muted">${matched.length}건${matched.length > 30 ? " 중 마감 임박 30건" : ""}</span></h2>
    ${bidList(matched.slice(0, 30)) || '<p class="muted">지금은 조건에 맞는 진행 중 공고가 없습니다. 키워드를 넓히거나 제외 키워드를 줄여 보세요.</p>'}</section>`;
  const listFirst = !!welcomeBanner && matched.length > 0;
  const payCard = `<section class="card" id="pay-card">
    <h2>${s.paid_until ? "이용 기간 연장" : "알림 시작하기"}</h2>
    <div class="price"><b style="font-size:1.5rem">${n(price)}원</b><span>/ ${payDays}일 · 1회 결제 · 자동결제 없음</span></div>
    <label for="phone">휴대폰 번호 <span class="hint">결제 요청·확인·환불에만 쓰며 결제대행사 PayApp에 전달됩니다. 광고 문자는 보내지 않습니다.</span></label>
    <input id="phone" name="phone" type="tel" inputmode="numeric" autocomplete="tel" placeholder="01012345678" style="max-width:320px">
    <p class="notice" id="paymsg" role="status" aria-live="polite"></p>
    <p><button type="button" class="btn" id="pay" data-sub="${esc(s.id)}">${s.paid_until ? `${payDays}일 연장 · ${n(price)}원 결제` : `${payDays}일 이용권 결제 · ${n(price)}원`}</button></p>
    <p class="muted">${active ? `남은 ${daysLeft}일 뒤에 ${payDays}일이 더해집니다. ` : ""}결제 후 7일 이내 요청 시 남은 기간을 일할 환불합니다. <a href="/terms#refund" target="_blank" rel="noopener">환불정책</a></p>
  </section>`;
  const body = `
  <section class="card">
    <h1>내 입찰 알림</h1>
    <p class="muted" style="margin:0 0 12px">${esc(s.email)}</p>
    ${paidBanner}${welcomeBanner}${pausedBanner}${status}
    <p class="muted">이 페이지 주소가 로그인 대신입니다. 즐겨찾기에 추가하거나, 받은 메일의 관리 링크를 보관해 두세요. 주소를 다른 사람에게 공유하지 마세요.</p>
  </section>
  ${urgent ? payCard : ""}
  ${listFirst ? listCard + formCard : formCard + listCard}
  ${urgent ? "" : payCard}
  <section class="card"><details><summary class="muted" style="cursor:pointer">알림 수신 중단</summary>
    <p class="muted">중단하면 저장한 조건과 이메일 주소${active ? `, 남은 이용 기간 ${daysLeft}일이` : "가"} 삭제되며 되돌릴 수 없습니다.</p>
    ${active && s.confirmed && !paused ? `<p class="muted">지우지 않고 쉬어 갈 수도 있습니다. 조건과 이메일은 그대로 두고 아침 메일만 30일 쉽니다. 멈춘 동안에도 이용 기간은 그대로 지나가며 늘어나지 않습니다.</p>
    <form method="post" action="/pause/${esc(s.id)}" style="margin:0 0 12px"><button class="btn ghost">30일 동안만 멈추기</button></form>` : ""}
    <p><a class="btn danger" href="/unsubscribe/${esc(s.id)}">수신 중단 절차로 이동</a></p></details></section>`;
  return layout(env, { title: "내 입찰 알림 | 입찰알리미", body, noindex: true, ads: false });
}

export function messagePage(env, title, html) {
  return layout(env, { title: `${title} | 입찰알리미`, body: `<section class="card msg"><h1>${esc(title)}</h1>${html}</section>`, noindex: true, ads: false });
}

export function termsPage(env, price) {
  const b = bizInfo(env), payDays = Number(env.PAY_DAYS || 30), trial = Number(env.TRIAL_DAYS || 7);
  const contact = b.placeholder ? "(운영자 연락처 입력 예정)" : `${esc(b.email)}${b.tel ? ` / ${esc(b.tel)}` : ""}`;
  const seller = b.placeholder ? "(사업자 정보 입력 예정)" : `${esc(b.name)} (대표 ${esc(b.owner)}, 사업자등록번호 ${esc(b.regno)}${b.mailorder ? `, 통신판매업신고 ${esc(b.mailorder)}` : ""})`;
  return layout(env, { title: "이용약관·환불정책·개인정보처리방침 | 입찰알리미", desc: "입찰알리미 이용약관, 환불정책, 개인정보처리방침", canonical: "/terms", body: `
  <section class="card legal"><h1>이용약관·환불정책·개인정보처리방침</h1>
    <p class="muted">운영자: ${seller} · 문의: ${contact}</p>
    ${b.placeholder ? `<p class="muted">운영자 정보 등록을 마치기 전에는 알림 신청과 결제를 받지 않습니다.</p>` : ""}
    <p class="links"><a href="#terms">이용약관</a><a href="#refund">환불정책</a><a href="#privacy">개인정보처리방침</a></p></section>
  <section class="card legal" id="terms"><h2>이용약관</h2>
    <h3>1. 서비스 내용</h3>
    <p>입찰알리미(이하 "서비스")는 공공데이터포털이 제공하는 조달청 나라장터 입찰공고정보를 모아 공고 검색과 맞춤 이메일 알림을 제공합니다. 서비스는 조달청·나라장터와 제휴하거나 그 기관을 대리하지 않으며, 입찰 참가는 나라장터에서 직접 하셔야 합니다.</p>
    <h3>2. 무료 체험과 이용권</h3>
    <p>이메일 주소를 확인하면 ${trial}일 동안 무료로 알림을 받을 수 있습니다. 무료 체험은 이메일 주소 하나에 한 번 제공됩니다. 유료 이용권은 ${payDays}일 ${price.toLocaleString("ko-KR")}원(부가세 포함)이며 결제가 확인되는 즉시 적용됩니다. 남은 이용 기간이 있으면 그 뒤에 ${payDays}일이 더해집니다. 정기 자동결제는 없습니다.</p>
    <h3>3. 알림 발송</h3>
    <p>알림 메일은 조건에 맞는 새 공고 또는 마감이 임박한 공고가 있는 날 아침에 발송합니다. 해당 공고가 없는 날은 발송하지 않습니다. 조건 변경과 수신 중단은 메일에 포함된 관리 페이지에서 언제든 할 수 있습니다.</p>
    <h3>4. 정보의 정확성과 책임</h3>
    <p>공고 정보는 원천 데이터의 지연·누락·변경(정정·취소 공고 포함)이 있을 수 있습니다. 입찰 참가 전 반드시 나라장터 원문 공고를 확인해야 합니다. 서비스는 고의 또는 중대한 과실이 없는 한 정보의 지연·누락·오류나 메일 미수신으로 생긴 입찰상 손해에 대해 책임지지 않습니다.</p>
    <h3>5. 이용 제한</h3>
    <p>자동화된 수단으로 서비스를 과도하게 수집·이용하거나, 타인의 이메일 주소로 신청하는 등 정상적인 운영을 방해하는 경우 이용을 제한할 수 있습니다.</p>
    <h3>6. 약관의 변경</h3>
    <p>약관을 바꿀 때에는 시행 7일 전(이용자에게 불리한 변경은 30일 전)부터 이 페이지에 알립니다.</p></section>
  <section class="card legal" id="refund"><h2>환불정책</h2>
    <p>결제 후 7일 이내에 요청하시면 남은 기간을 일할 계산해 환불합니다. 서비스 장애로 알림을 받지 못한 기간은 이용 기간 연장 또는 환불로 보상합니다. 환불은 결제한 수단으로 처리되며, 처리 기간은 결제대행사·카드사 사정에 따라 영업일 기준 3~7일이 걸릴 수 있습니다.</p>
    <p>환불·결제 문의: ${contact}</p></section>
  <section class="card legal" id="privacy"><h2>개인정보처리방침</h2>
    <h3>1. 수집하는 항목과 목적</h3>
    <ul><li>이메일 주소: 맞춤 공고 알림과 서비스 안내 메일 발송</li><li>휴대폰 번호(결제할 때만): 결제 요청·확인, 환불 처리</li><li>알림 조건(키워드·지역·금액): 맞춤 공고 선별</li>
      <li>방문 통계: 쿠키를 쓰지 않습니다. 접속 IP와 브라우저 정보를 매일 바뀌는 값과 섞어 되돌릴 수 없게 바꾼 뒤 하루 단위 방문 수를 세는 데만 쓰며, IP 주소 자체는 저장하지 않습니다. 이 통계는 90일 뒤 삭제합니다.</li>
      <li>유입 경로(검색·링크 출처)와 선택 문항 응답(알게 된 경로): 서비스 개선을 위한 통계. 알림 신청 기록과 함께 보관하고 수신 중단 시 함께 삭제합니다. 수신 중단 사유는 이메일 주소 없이 사유 항목만 남깁니다.</li></ul>
    <h3>2. 보유 기간과 파기</h3>
    <ul><li>이메일 주소·알림 조건: 수신 중단 시 즉시 삭제합니다. 확인되지 않은 신청은 7일 뒤 삭제합니다.</li>
      <li>메일 발송 기록(수신 주소·제목·결과): 30일 뒤 삭제합니다.</li>
      <li>결제 기록(휴대폰 번호 포함): 전자상거래법에 따라 5년간 보관합니다. 결제가 완료되지 않은 주문의 휴대폰 번호는 30일 뒤 삭제합니다.</li>
      <li>무료 체험 중복 방지를 위해, 이메일 주소를 복원할 수 없도록 변환한 식별값을 1년간 보관합니다.</li>
      <li>파기 방법: 데이터베이스에서 해당 기록을 복구할 수 없게 삭제합니다.</li></ul>
    <h3>3. 처리 위탁과 국외 이전</h3>
    <ul><li>결제: 페이앱(PayApp) · 휴대폰 번호, 결제 금액</li>
      <li>메일 발송: Resend (미국) · 이메일 주소, 메일 내용</li>
      <li>서버·데이터베이스: Cloudflare (미국 등 해외 서버) · 위 수집 항목 전체</li></ul>
    <p>위 해외 사업자에게는 서비스를 이용하는 동안 통신망을 통해 정보가 전송·보관되며, 이용 종료 또는 위 보유 기간이 지나면 삭제합니다.</p>
    ${env.ADSENSE_CLIENT ? "<h3>4. 광고와 쿠키</h3><p>공고 검색·상세 페이지에는 Google 애드센스 광고가 표시되며, Google은 광고 제공을 위해 쿠키를 사용할 수 있습니다. 브라우저 설정이나 Google 광고 설정에서 맞춤 광고를 끌 수 있습니다. 알림 관리 페이지에는 광고를 표시하지 않습니다.</p>" : ""}
    <h3>${env.ADSENSE_CLIENT ? 5 : 4}. 이용자의 권리와 문의</h3>
    <p>이용자는 언제든 자신의 정보 열람·정정·삭제를 요청할 수 있으며, 관리 페이지에서 직접 수신을 중단(삭제)할 수 있습니다. 개인정보 보호책임자: ${b.placeholder ? "(입력 예정)" : esc(b.owner)} · 문의: ${contact}</p>
    <p class="muted">시행일: 2026년 12월 7일</p></section>` });
}
