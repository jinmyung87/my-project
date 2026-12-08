/* 입찰알리미 시안 A: no libraries, CSP script-src 'self' */
(function () {
  'use strict';
  var d = document, root = d.documentElement;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var motion = !reduce && 'IntersectionObserver' in window;
  if (motion) root.classList.add('js');

  function ready(fn) { if (d.readyState !== 'loading') fn(); else d.addEventListener('DOMContentLoaded', fn); }
  function $(s, c) { return (c || d).querySelector(s); }
  function $$(s, c) { return Array.prototype.slice.call((c || d).querySelectorAll(s)); }

  function onView(el, fn, threshold) {
    if (!motion) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); fn(e.target); } });
    }, { threshold: threshold || 0.2, rootMargin: '0px 0px -6% 0px' });
    io.observe(el);
  }

  /* numbers that count up to their printed value */
  function countUp(el, to, ms) {
    var start = null;
    function tick(t) {
      if (start === null) start = t;
      var k = Math.min(1, (t - start) / ms), e = 1 - Math.pow(1 - k, 3);
      el.textContent = String(Math.round(to * e));
      if (k < 1) requestAnimationFrame(tick);
    }
    el.textContent = '0';
    requestAnimationFrame(tick);
  }

  ready(function () {
    /* hero stage: 8 notices, filtered to 2, into the 7:00 envelope */
    var stage = $('#stage'), replay = $('#replay'), count = $('#stage-count'), out = $('#stage-out');
    var timers = [];
    function runStage() {
      timers.forEach(clearTimeout); timers = [];
      stage.classList.remove('play');
      stage.classList.add('rewind');
      void stage.offsetWidth;
      stage.classList.remove('rewind');
      stage.classList.add('play');
      count.textContent = '8';
      if (out) out.textContent = '0';
      /* both counters follow the sheets landing in the tray (see --d and sh-out / sh-region timing in CSS) */
      [2.45, 2.55, 2.7, 2.8, 2.9, 3.5].forEach(function (s, i) {
        timers.push(setTimeout(function () {
          count.textContent = String(7 - i);
          if (out) out.textContent = String(i + 1);
        }, s * 1000));
      });
      if (replay) {
        replay.hidden = true;
        timers.push(setTimeout(function () { replay.hidden = false; }, 6600));
      }
    }
    if (stage && motion) {
      onView(stage, runStage, 0.35);
      if (replay) replay.addEventListener('click', function () { runStage(); });
    }

    /* reveals: ledger rows, approval boxes, the morning letter */
    $$('.rv').forEach(function (el) {
      if (!motion) { el.classList.add('in'); return; }
      onView(el, function (t) { t.classList.add('in'); if (t._in) t._in(); }, 0.15);
    });

    $$('[data-count]').forEach(function (el) {
      var to = parseInt(el.getAttribute('data-count'), 10);
      if (motion && to > 0) onView(el, function () { countUp(el, to, 900); }, 0.6);
    });

    /* the letter: the clock ticks to 07:00 before it slides in */
    var clock = $('#clock'), fig = $('.letter-fig');
    if (clock && fig && motion) {
      clock.textContent = '06:58';
      fig._in = function () {
        setTimeout(function () { clock.textContent = '06:59'; }, 250);
        setTimeout(function () { clock.textContent = '07:00'; }, 550);
      };
    }

    /* ledger sorting, rows glide to their new place */
    var ledger = $('#ledger'), status = $('#sort-status');
    var labels = { 'new': '최신순', due: '마감 임박순', amt: '금액 큰순' };
    $$('[data-sort]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-sort');
        $$('[data-sort]').forEach(function (b) { b.setAttribute('aria-pressed', String(b === btn)); });
        var rows = $$('.row', ledger);
        rows.forEach(function (r) { r.classList.add('in'); r.style.setProperty('--i', '0'); });
        var first = rows.map(function (r) { return r.getBoundingClientRect().top; });
        var sorted = rows.slice().sort(function (a, b) {
          var A = +a.getAttribute('data-' + key), B = +b.getAttribute('data-' + key);
          if (key === 'due') return A - B || (+b.getAttribute('data-new')) - (+a.getAttribute('data-new'));
          return B - A;
        });
        sorted.forEach(function (r) { ledger.appendChild(r); });
        if (status) status.textContent = labels[key] + '으로 정렬했습니다.';
        if (!motion) return;
        rows.forEach(function (r, i) {
          var dy = first[i] - r.getBoundingClientRect().top;
          if (!dy) return;
          r.classList.remove('flip');
          r.classList.add('flip-pre');
          r.style.transform = 'translateY(' + dy + 'px)';
        });
        void ledger.offsetWidth;
        rows.forEach(function (r) {
          if (!r.style.transform) return;
          r.classList.remove('flip-pre');
          r.classList.add('flip');
          r.style.transform = '';
          r.addEventListener('transitionend', function done() { r.classList.remove('flip'); r.removeEventListener('transitionend', done); });
        });
      });
    });

    /* signup form: inline errors, focus the first one */
    var form = $('#subform');
    if (form) {
      var kw = $('#f-kw'), em = $('#f-email'), t1 = $('#f-terms'), t2 = $('#f-privacy'), out = $('#form-status');
      function setErr(input, id, msg) {
        var el = $('#' + id);
        el.textContent = msg;
        if (input) input.setAttribute('aria-invalid', msg ? 'true' : 'false');
        return !msg;
      }
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        out.textContent = '';
        var ok = [];
        ok.push(setErr(kw, 'f-kw-e', kw.value.trim() ? '' : '키워드를 하나 이상 입력하세요. 예: 청소, CCTV'));
        var v = em.value.trim();
        ok.push(setErr(em, 'f-email-e', !v ? '알림을 받을 이메일을 입력하세요.' : (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? '' : '이메일 형식을 확인하세요. 예: name@company.co.kr')));
        var agreed = t1.checked && t2.checked;
        ok.push(setErr(null, 'f-agree-e', agreed ? '' : '이용약관과 개인정보 수집·이용에 모두 동의해야 시작할 수 있습니다.'));
        t1.setAttribute('aria-invalid', String(!t1.checked)); t2.setAttribute('aria-invalid', String(!t2.checked));
        var firstBad = [kw, em, !t1.checked ? t1 : t2][ok.indexOf(false)];
        if (firstBad) { firstBad.focus(); return; }
        out.textContent = '시안 화면이라 실제로 저장되지 않았습니다. 운영 화면에서는 확인 메일이 발송됩니다.';
      });
    }
  });
})();
