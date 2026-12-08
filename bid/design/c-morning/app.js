/* 입찰알리미 시안 C "아침 7시". No libraries. Loaded in <head> without defer so the
   motion class lands before first paint; everything else waits for DOMContentLoaded. */
(function () {
  'use strict';
  var d = document, html = d.documentElement;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var motion = !reduce && 'IntersectionObserver' in window && 'requestAnimationFrame' in window;
  if (motion) html.classList.add('js');

  // Run cb once when el scrolls into view; without motion the resting picture already shows.
  function onView(el, cb, threshold) {
    if (!el) return;
    if (!motion) { if (cb) cb(el); return; }
    el.classList.add('pre');
    var io = new IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) {
        if (!entries[i].isIntersecting) continue;
        io.disconnect();
        requestAnimationFrame(function () {
          el.classList.remove('pre');
          el.classList.add('in');
          if (cb) cb(el);
        });
        return;
      }
    }, { threshold: threshold || 0.3 });
    io.observe(el);
  }

  function countUp(el) {
    var to = parseInt(el.getAttribute('data-count'), 10);
    if (!motion || !(to > 0)) return;
    var t0 = 0, dur = 900;
    el.textContent = '0';
    requestAnimationFrame(function step(ts) {
      if (!t0) t0 = ts;
      var p = Math.min((ts - t0) / dur, 1);
      el.textContent = String(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p < 1) requestAnimationFrame(step);
    });
  }

  /* ---------- hero stage: 6:00 -> 7:00, notices pass the keyword gate, mail goes out ---------- */
  function stage() {
    var st = d.getElementById('stage');
    if (!st || !motion) return;
    var q = function (s) { return st.querySelector(s); };
    var hour = q('.g-hour'), min = q('.g-min'), now = d.getElementById('now');
    var sun = q('.sky-sun'), day = q('.sky-day');
    var gate = q('.funnel'), wait = d.getElementById('wait'), btn = d.getElementById('replay');
    var kws = st.querySelectorAll('.kw-row .kw');
    var slips = st.querySelectorAll('.slip');
    var rows = st.querySelectorAll('.mrow');
    // Keep in step with style.css: slip i starts at OFF + i*STEP and takes DUR; it meets the funnel mid-way.
    var OFF = 0.3, STEP = 0.55, DUR = 2.2;
    var T = 5.6; // seconds of story before 07:00
    var SUN = 64; // px the sun starts below its resting place
    var timers = [], raf = 0, running = false;

    function at(sec, fn) { timers.push(setTimeout(fn, sec * 1000)); }
    function pad(n) { return n < 10 ? '0' + n : String(n); }
    function setClock(m) { // m: minutes after 6:00, 0..60
      min.style.transform = 'rotate(' + (m * 6) + 'deg)';
      hour.style.transform = 'rotate(' + (180 + m * 0.5) + 'deg)';
      now.textContent = m >= 60 ? '오전 7:00' : '오전 6:' + pad(Math.floor(m));
    }

    function reset() {
      timers.forEach(clearTimeout); timers = [];
      cancelAnimationFrame(raf);
      st.classList.remove('play', 'sent');
      st.classList.add('pre');
      for (var i = 0; i < kws.length; i++) kws[i].classList.remove('lit');
      for (var j = 0; j < rows.length; j++) rows[j].classList.remove('got');
      gate.classList.remove('flash');
      setClock(0);
      sun.style.transform = 'translateY(' + SUN + 'px)';
      day.style.opacity = '0';
      if (btn) btn.hidden = true;
      void st.offsetWidth; // restart CSS animations
    }

    function run() {
      reset();
      running = true;
      st.classList.add('play');
      var found = 0;
      wait.textContent = '7시에 보낼 공고를 모으는 중';
      for (var i = 0; i < slips.length; i++) {
        var hit = slips[i].getAttribute('data-kw');
        if (hit === null) continue;
        (function (k, row, idx) {
          at(OFF + idx * STEP + DUR * 0.5, function () {
            kws[k].classList.add('lit');
            rows[row].classList.add('got');
            gate.classList.add('flash');
            found++;
            wait.textContent = '7시에 보낼 공고를 모으는 중, ' + found + '건';
            at(0.32, function () { gate.classList.remove('flash'); });
          });
        })(+hit, +slips[i].getAttribute('data-row'), i);
      }
      var t0 = 0;
      raf = requestAnimationFrame(function step(ts) {
        if (!t0) t0 = ts;
        var p = Math.min((ts - t0) / (T * 1000), 1);
        var e = p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        var rise = 1 - Math.pow(1 - p, 3);
        setClock(60 * e);
        sun.style.transform = 'translateY(' + (SUN * (1 - rise)).toFixed(1) + 'px)';
        day.style.opacity = rise.toFixed(3);
        if (p < 1) raf = requestAnimationFrame(step);
      });
      at(T, function () { st.classList.remove('pre'); st.classList.add('sent'); });
      at(T + 1.4, function () { running = false; if (btn) btn.hidden = false; });
    }

    if (btn) btn.addEventListener('click', function () { run(); });
    reset();
    var io = new IntersectionObserver(function (es) {
      if (es[0].isIntersecting && !running) { io.disconnect(); run(); }
    }, { threshold: 0.5 });
    io.observe(st);
  }

  /* ---------- alert form: keyword chips echo the input, honest validation ---------- */
  function form() {
    var f = d.getElementById('subform');
    if (!f) return;
    var kw = d.getElementById('keywords'), pv = d.getElementById('kw-pv');
    var em = d.getElementById('email'), a1 = d.getElementById('agree'), a2 = d.getElementById('agree2');
    var msg = d.getElementById('form-msg');
    var shown = {};

    function words() {
      var seen = {}, out = [];
      kw.value.split(/[,，]/).forEach(function (w) {
        w = w.trim().replace(/\s+/g, ' ');
        if (w && !seen[w] && out.length < 12) { seen[w] = 1; out.push(w); }
      });
      return out;
    }
    function paint() {
      var list = words(), next = {};
      pv.textContent = '';
      if (!list.length) { shown = {}; return; }
      var lead = d.createElement('span');
      lead.textContent = '이 단어가 들어간 공고를 보냅니다';
      pv.appendChild(lead);
      list.forEach(function (w) {
        var s = d.createElement('span');
        s.className = 'kw' + (shown[w] ? '' : ' new');
        s.textContent = w;
        pv.appendChild(s);
        next[w] = 1;
      });
      shown = next;
    }
    kw.addEventListener('input', paint);

    function setErr(input, id, text) {
      var el = d.getElementById(id);
      el.textContent = text;
      if (input) input.setAttribute('aria-invalid', text ? 'true' : 'false');
      return !text;
    }
    em.addEventListener('input', function () { if (em.getAttribute('aria-invalid') === 'true' && em.checkValidity()) setErr(em, 'em-err', ''); });
    kw.addEventListener('input', function () { if (words().length) setErr(kw, 'kw-err', ''); });

    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      msg.textContent = '';
      var first = null;
      if (!setErr(kw, 'kw-err', words().length ? '' : '키워드를 하나 이상 입력하세요. 예: 청소, 방역')) first = first || kw;
      var ev2 = !em.value.trim() ? '받을 이메일을 입력하세요.' : (!em.checkValidity() ? '이메일 형식을 확인하세요. 예: you@company.com' : '');
      if (!setErr(em, 'em-err', ev2)) first = first || em;
      var agreed = a1.checked && a2.checked;
      d.getElementById('ag-err').textContent = agreed ? '' : '필수 항목 두 가지에 동의해야 시작할 수 있습니다.';
      if (!agreed) first = first || (!a1.checked ? a1 : a2);
      if (first) { first.focus(); return; }
      // 시안 파일에는 서버가 없다. 실제 페이지는 data-action 주소로 보낸다.
      msg.textContent = '시안 페이지라 저장되지 않습니다. 실제 사이트에서는 ' + f.getAttribute('data-action') + ' 로 전송됩니다.';
    });
  }

  d.addEventListener('DOMContentLoaded', function () {
    stage();
    var c = d.querySelector('[data-count]');
    if (c) countUp(c);
    onView(d.getElementById('bids'), null, 0.15);
    onView(d.getElementById('ruler'), null, 0.4);
    onView(d.getElementById('inbox'), null, 0.15);
    onView(d.getElementById('trial'), null, 0.5);
    form();
  });
})();
