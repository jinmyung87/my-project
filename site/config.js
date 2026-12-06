// 사이트 공통 설정. 배포 전에 이 파일만 채우면 된다.
window.SITE = {
  name: "사장님 인건비 계산기",
  proPrice: 9900,                 // 화면 표시용. 실제 결제 금액은 worker/wrangler.toml 의 PRICE
  proPeriodDays: 365,
  // 결제대행(PG) 심사와 전자상거래법상 필수 표시 항목
  business: {
    company: "(상호 입력)",
    owner: "(대표자명)",
    bizNo: "000-00-00000",
    mailOrderNo: "제0000-서울00-0000호",
    address: "(사업장 주소)",
    email: "contact@example.com",
    phone: "010-0000-0000",
  },
  // 구글 애드센스 승인 후 입력 (예: "ca-pub-1234567890123456"). 비워 두면 광고를 표시하지 않음
  adsenseClient: "",
  adsenseSlot: "",
};

// 하단 사업자 정보와 광고를 모든 페이지에 붙인다.
document.addEventListener("DOMContentLoaded", () => {
  const b = window.SITE.business;
  const f = document.getElementById("biz-footer");
  if (f) {
    f.innerHTML =
      `${b.company} · 대표 ${b.owner} · 사업자등록번호 ${b.bizNo} · 통신판매업 ${b.mailOrderNo}<br>` +
      `${b.address} · ${b.email} · ${b.phone}<br>` +
      `<a href="/terms.html">이용약관·환불정책·개인정보처리방침</a>`;
  }
  const c = window.SITE.adsenseClient;
  if (c) {
    const s = document.createElement("script");
    s.async = true;
    s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${c}`;
    s.crossOrigin = "anonymous";
    document.head.appendChild(s);
    document.querySelectorAll(".ad-slot").forEach((el) => {
      el.innerHTML = `<ins class="adsbygoogle" style="display:block" data-ad-client="${c}" data-ad-slot="${window.SITE.adsenseSlot}" data-ad-format="auto" data-full-width-responsive="true"></ins>`;
      el.style.border = "none";
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    });
  } else {
    document.querySelectorAll(".ad-slot").forEach((el) => el.remove());
  }
});
