// 인건비 계산 로직 (무료 계산기·PRO 페이지·테스트가 함께 사용)
(function (root) {
  const RATES = {
    year: 2027,
    minWage: 10700,
    prevMinWage: 10320,
    weeks: 365 / 7 / 12,     // 월 환산 주수
    pension: 0.10,           // 국민연금 합계 (2027)
    pensionLo: 400000,
    pensionHi: 6370000,
    health: 0.0719,          // 건강보험 합계 (2027 동결)
    care: 0.009448,          // 장기요양 소득 대비 합계 (2026 값)
    empWorker: 0.009,        // 고용보험 근로자
    empEmployer: 0.0115,     // 고용보험 사업주 (150인 미만)
    sanjae: 0.008,           // 산재 (예시, 업종별 상이)
    tax33: 0.03,
  };
  const down10 = (x) => Math.floor(x / 10) * 10;
  const n = (v) => Math.max(0, parseFloat(v) || 0);

  /**
   * @param {object} e  {wage, hours, night, over, holi, ins:'4'|'33'|'0', severance:boolean}
   * @param {object} opt {five:boolean}
   */
  function calc(e, opt = {}, R = RATES) {
    const w = n(e.wage), h = n(e.hours), night = n(e.night), over = n(e.over), holi = n(e.holi);
    const base = Math.round(w * h * R.weeks);
    const juhu = h >= 15 ? Math.round((w * Math.min(h, 40) / 40) * 8 * R.weeks) : 0;
    const extra = Math.round(w * (over + holi));
    const prem = opt.five ? Math.round(w * 0.5 * (night + over + holi)) : 0;
    const gross = base + juhu + extra + prem;
    const d = { pension: 0, health: 0, care: 0, employ: 0, incomeTax: 0, localTax: 0 };
    let employer = 0;
    if (e.ins === "4" && h >= 15) {
      d.pension = down10((Math.min(Math.max(gross, R.pensionLo), R.pensionHi) * R.pension) / 2);
      d.health = down10((gross * R.health) / 2);
      d.care = down10((gross * R.care) / 2);
      d.employ = down10(gross * R.empWorker);
      employer = d.pension + d.health + d.care + down10(gross * R.empEmployer) + down10(gross * R.sanjae);
    } else if (e.ins === "33") {
      d.incomeTax = down10(gross * R.tax33);
      d.localTax = down10(d.incomeTax * 0.1);
    }
    const deduct = d.pension + d.health + d.care + d.employ + d.incomeTax + d.localTax;
    const severance = e.severance && h >= 15 ? Math.round(gross / 12) : 0;
    const total = gross + employer + severance;
    return {
      base, juhu, extra, prem, gross, deductions: d, deduct, net: gross - deduct,
      employer, severance, total,
      monthHours: Math.round(h * R.weeks * 10) / 10,
      belowMin: w > 0 && w < R.minWage,
    };
  }
  const won = (x) => Math.round(x).toLocaleString("ko-KR") + "원";
  const api = { RATES, calc, won };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PayrollCalc = api;
})(this);
