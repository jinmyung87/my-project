// [WS0] 모든 HTML 페이지의 틀 (머리말·꼬리말·CSS). pages.js 에서 옮겨 왔다. 새 페이지는 layout() 을 쓰고 extraCss·scripts 로 확장한다.
import { esc, KIND_LIST, bizInfo } from "./util.js";
import { loginProviders } from "./http.js";
import { hasOf } from "./has.js";

// 시안 A "서류와 관인": 흰 서류 위의 먹색 글자, 빨간 인주는 마감 관인과 오류에만 쓴다. 외부 글꼴 없이 시스템 명조·고딕을 쓴다.
export const CSS = `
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
/* 좁은 화면에서 로그인 링크까지 있으면 '공고 검색'은 숨긴다 (로고가 같은 곳으로 간다) */
@media(max-width:420px){header.top nav a.home-l{display:none}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}*,*::before,*::after{animation:none!important;transition:none!important}}`;

// 같은 출처 스크립트만 싣는다 ("/x.js" 꼴, "//" 로 시작하는 다른 사이트 주소는 버린다)
const scriptTags = (list) => (Array.isArray(list) ? list : []).filter((s) => /^\/[A-Za-z0-9_\/.-]+\.js$/.test(s) && !s.startsWith("//") && s !== "/app.js")
  .map((s) => `<script src="${esc(s)}" defer></script>`).join("");

// 머리말 오른쪽: 손님은 (로그인) + 무료로 시작, 로그인한 사람은 (관리) + 내 정보
function navUser(env, user) {
  if (!user) return `${loginProviders(env).length ? '<a href="/login" rel="nofollow">로그인</a>' : ""}<a class="pill" href="/alerts">무료로 시작</a>`;
  return `${user.isAdmin ? '<a href="/admin" rel="nofollow">관리</a>' : ""}<a class="pill" href="/me" rel="nofollow">내 정보</a>`;
}

// 바닥글의 분석 화면 링크: 그 화면에 보여 줄 자료가 한 건이라도 있을 때만 (src/has.js. 없으면 '모으는 중' 화면으로 보내지 않는다)
function footExtra(env) {
  const h = hasOf(env);
  return `${h.agencies ? ' · <a href="/agencies">발주기관</a>' : ""}${h.concentration ? ' · <a href="/concentration">수주 집중도</a>' : ""}`;
}

// 머리 글자 관인 (시안 A)
const LOGO = `<span class="mark" aria-hidden="true">입</span>`;

const ldJson = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, "\\u003c")}</script>`;

// 옵션
//   extraCss  이 페이지에만 붙일 CSS (시안 A 의 변수 --ink, --seal 등을 그대로 쓴다)
//   scripts   같은 출처 스크립트 경로 목록 (예: ["/me.js"]). "/" 로 시작하는 경로만 받는다. 인라인 스크립트는 쓰지 않는다 (CSP script-src 'self')
// 로그인한 사람(env.USER)이 있으면: 광고 없음, 머리말에 내 정보·관리 링크, <body data-csrf> 에 CSRF 토큰
export function layout(env, { title, desc = "", body, canonical = "", noindex = false, ads = true, jsonld = null, extraCss = "", scripts = [], manifest = "/manifest.webmanifest" }) {
  const user = env.USER || null;
  if (user) ads = false;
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
<meta name="theme-color" content="#ffffff"><meta name="color-scheme" content="light"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/icon-192.png"><link rel="manifest" href="${esc(manifest)}">
${env.NAVER_VERIFY ? `<meta name="naver-site-verification" content="${esc(env.NAVER_VERIFY)}">` : ""}${env.GOOGLE_VERIFY ? `<meta name="google-site-verification" content="${esc(env.GOOGLE_VERIFY)}">` : ""}
<style>${CSS}${extraCss}</style><script src="/app.js" defer></script>${scriptTags(scripts)}${adsTag}${jsonld ? ldJson(jsonld) : ""}</head><body${user?.csrf ? ` data-csrf="${esc(user.csrf)}"` : ""}>
<a class="skip" href="#main">본문으로 건너뛰기</a>
<header class="top"><div class="in"><a class="logo" href="/" translate="no">${LOGO}입찰알리미</a>
<nav aria-label="주 메뉴"><a class="home-l" href="/">공고 검색</a><a class="opt" href="/alerts#how">이용 방법</a><a class="opt" href="/alerts#price">요금</a>${navUser(env, user)}</nav></div></header>
<main id="main">${body}</main>
<footer><div class="in bleed">
<a class="logo" href="/" translate="no">${LOGO}입찰알리미</a>
<div>${KIND_LIST.map((k) => `<a href="/kind/${encodeURIComponent(k)}">${k}</a>`).join(" · ")} · <a href="/c">분류별</a>${footExtra(env)} · <a href="/tools/bid-calc">하한가 계산기</a> · <a href="/alerts">맞춤 알림</a></div>
<div><a href="/terms">이용약관</a> · <a href="/terms#refund">환불정책</a> · <a href="/terms#privacy">개인정보처리방침</a></div>
<div class="note"><div>공공데이터포털의 조달청 나라장터 입찰공고정보를 이용합니다. 입찰 참가 전 반드시 나라장터 원문 공고를 확인하세요.</div>
<div class="biz">${bizHtml}</div></div></div></footer>
</body></html>`;
}
