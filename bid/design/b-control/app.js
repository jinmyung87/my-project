/* 입찰알리미 prototype, direction B "관제실". No libraries. The HTML is always the finished state; this file only replays how it got there. */
(function () {
  'use strict';
  document.documentElement.classList.add('js');
  var RM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var IO = 'IntersectionObserver' in window;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  function onView(el, fn, opts) {
    if (!el) return;
    if (!IO) { fn(true); return; }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { fn(e.isIntersecting, io); });
    }, opts || { threshold: 0.25 });
    io.observe(el);
  }
  function restart(el, cls) { el.classList.remove(cls); void el.getBoundingClientRect(); el.classList.add(cls); }

  /* ---------- counters ---------- */
  var nf = new Intl.NumberFormat('ko-KR');
  $$('[data-count]').forEach(function (el) {
    var to = +el.getAttribute('data-count');
    if (RM || !to) return;
    el.textContent = '0';
    onView(el, function (vis, io) {
      if (!vis) return;
      if (io) io.disconnect();
      var t0 = performance.now(), dur = 900;
      (function tick(now) {
        var p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3);
        el.textContent = nf.format(Math.round(to * e));
        if (p < 1) requestAnimationFrame(tick);
      })(t0);
    });
  });

  /* ---------- bid list arrival ---------- */
  var bids = $('#bids');
  if (bids && !RM && IO) {
    onView(bids, function (vis, io) { if (vis) { io.disconnect(); bids.classList.add('play'); } }, { threshold: 0.1 });
  }

  /* ---------- steps track ---------- */
  var steps = $('#steps');
  if (steps && !RM && IO) {
    steps.classList.add('armed');
    onView(steps, function (vis, io) { if (vis) { io.disconnect(); steps.classList.add('go'); } }, { threshold: 0.4 });
  }

  /* ---------- the collection board ----------
     Story, about 11 s a loop: 8 notices land on their regions one by one (ping + ticker line),
     then a radar arm turns once. Each tile is decided at the moment the arm passes over it:
     부산 lights amber, the rest dim. The two matching ticker lines turn amber and the
     "오전 7시 메일" counter steps 0 → 1 → 2. Stops on the finished state after 3 loops. */
  var board = $('#board');
  if (board && !RM) (function () {
    var N = [
      ['공사', '하수관로 정비공사', '충남'],
      ['용역', '구정 홍보영상 제작 용역', '서울'],
      ['물품', 'CCTV 카메라 및 저장장치 구매설치', '부산', 1],
      ['용역', '2027년 도로변 가로수 전정 및 병해충 방제 용역', '대구'],
      ['공사', '○○초등학교 외벽 도장공사', '경기'],
      ['물품', '사무용 노트북 구매(50대)', '전국'],
      ['용역', '홈페이지 유지관리 및 보안취약점 점검 용역', '부산', 1],
      ['용역', '2027년 청사 시설물 청소용역', '서울']
    ];
    var MATCH = '부산';
    var ticker = $('#ticker'), outn = $('#outn'), outt = $('#outt'), btn = $('#board-toggle');
    var tally = $('#tally'), prog = $('#prog'), sweep = $('.sweep', board);
    var finalTicker = ticker.innerHTML, finalOutt = outt.textContent;
    var tiles = {};
    $$('[data-r]', board).forEach(function (g) { tiles[g.getAttribute('data-r')] = g; });
    var nationText = $('.nation text', board);
    var timers = [], raf = 0, running = false, loops = 0, userStopped = false, MAXLOOPS = 3;

    function at(ms, fn) { timers.push(setTimeout(fn, ms)); }
    function clear() { timers.forEach(clearTimeout); timers = []; cancelAnimationFrame(raf); }
    function setCount(r, n) {
      if (r === '전국') { nationText.textContent = '지역 미표시 ' + n; return; }
      var g = tiles[r]; if (n > 0) $('.cnt', g).textContent = n; g.classList.toggle('has', n > 0);
    }
    function setProg(n) {
      tally.textContent = n + ' / ' + N.length;
      prog.style.transform = 'scaleX(' + (n / N.length) + ')';
    }
    function reset() {
      board.classList.remove('filtered');
      Object.keys(tiles).forEach(function (r) { tiles[r].classList.remove('match', 'ping', 'dim'); setCount(r, 0); });
      ticker.innerHTML = '';
      outn.textContent = '0';
      outt.textContent = '조건에 맞는 공고를 고르는 중';
      sweep.classList.remove('on'); sweep.style.transform = '';
      setProg(0);
    }
    function finish() {
      clear(); running = false;
      sweep.classList.remove('on');
      var c = {}; N.forEach(function (n) { c[n[2]] = (c[n[2]] || 0) + 1; });
      Object.keys(tiles).forEach(function (r) { setCount(r, c[r] || 0); tiles[r].classList.remove('ping', 'dim'); });
      tiles[MATCH].classList.add('match'); board.classList.add('filtered');
      ticker.innerHTML = finalTicker; outn.textContent = '2'; outt.textContent = finalOutt;
      setProg(N.length);
      btn.textContent = '다시 재생'; btn.setAttribute('aria-pressed', 'true');
    }
    function pick() {
      tiles[MATCH].classList.add('match');
      $$('li[data-hit="1"]', ticker).forEach(function (li) { li.classList.add('hit'); });
      [1, 2].forEach(function (k) {
        at(220 + (k - 1) * 360, function () {
          outn.textContent = String(k); restart(outn, 'bump');
          if (k === 2) outt.textContent = finalOutt;
        });
      });
    }
    function sweepOnce(done) {
      var sr = sweep.getBoundingClientRect(), cx = sr.left + sr.width / 2, cy = sr.top + sr.height / 2;
      var todo = Object.keys(tiles).map(function (r) {
        var b = tiles[r].getBoundingClientRect();
        var a = Math.atan2(b.left + b.width / 2 - cx, cy - (b.top + b.height / 2)) * 180 / Math.PI;
        return { r: r, a: (a + 360) % 360 };
      });
      var dur = 2400, t0 = performance.now();
      sweep.classList.add('on');
      (function frame(now) {
        var p = Math.min(1, (now - t0) / dur), deg = p * 360;
        sweep.style.transform = 'rotate(' + deg + 'deg)';
        todo = todo.filter(function (t) {
          if (t.a > deg) return true;
          if (t.r === MATCH) pick(); else tiles[t.r].classList.add('dim');
          return false;
        });
        if (p < 1) raf = requestAnimationFrame(frame);
        else { sweep.classList.remove('on'); board.classList.add('filtered'); done(); }
      })(t0);
    }
    function play() {
      clear(); reset(); running = true; loops++;
      btn.textContent = '멈춤'; btn.setAttribute('aria-pressed', 'false');
      var counts = {}, step = 560;
      N.forEach(function (n, i) {
        at(300 + i * step, function () {
          counts[n[2]] = (counts[n[2]] || 0) + 1;
          setCount(n[2], counts[n[2]]);
          restart(tiles[n[2]], 'ping');
          var li = document.createElement('li');
          li.className = 'in'; li.setAttribute('data-hit', n[3] ? '1' : '');
          li.innerHTML = '<span class="k"></span><span class="t"></span>';
          li.firstChild.textContent = n[0]; li.lastChild.textContent = n[1];
          ticker.insertBefore(li, ticker.firstChild);
          while (ticker.children.length > 4) ticker.removeChild(ticker.lastChild);
          setProg(i + 1);
        });
      });
      at(300 + N.length * step + 500, function () {
        sweepOnce(function () {
          at(4200, function () { if (loops < MAXLOOPS) play(); else finish(); });
        });
      });
    }

    btn.hidden = false;
    btn.addEventListener('click', function () {
      if (running) { userStopped = true; finish(); }
      else { userStopped = false; loops = 0; play(); }
    });
    onView(board, function (vis) {
      if (vis && !running && !userStopped && loops < MAXLOOPS) play();
      else if (!vis && running) finish();
    }, { threshold: 0.35 });
    document.addEventListener('visibilitychange', function () { if (document.hidden && running) finish(); });
  })();

  /* ---------- the 07:00 email ---------- */
  var inbox = $('#inbox');
  if (inbox && !RM && IO) (function () {
    var clk = $('#clk'), clock = $('#clock'), replay = $('#replay'), timers = [];
    function show(txt) { clk.innerHTML = '<span></span>'; clk.firstChild.textContent = txt; restart(clk, 'roll'); }
    function arm() {
      timers.forEach(clearTimeout); timers = [];
      inbox.classList.remove('go'); clock.classList.remove('sent');
      inbox.classList.add('arm'); clk.firstChild.textContent = '06:57';
    }
    function run() {
      arm(); void inbox.offsetWidth;
      ['06:58', '06:59', '07:00'].forEach(function (s, i) {
        timers.push(setTimeout(function () { show(s); }, 250 + i * 420));
      });
      timers.push(setTimeout(function () { clock.classList.add('sent'); inbox.classList.add('go'); }, 250 + 2 * 420 + 300));
      timers.push(setTimeout(function () { replay.hidden = false; }, 3200));
    }
    arm();
    onView(inbox, function (vis, io) { if (vis) { io.disconnect(); run(); } }, { threshold: 0.3 });
    replay.addEventListener('click', run);
  })();

  /* ---------- signup form (prototype: validates, never sends) ---------- */
  var form = $('#subform');
  if (form) {
    var msg = $('#msg');
    var setErr = function (input, text) {
      var e = document.getElementById(input.id + '-err');
      input.setAttribute('aria-invalid', text ? 'true' : 'false');
      if (e) e.textContent = text || '';
    };
    $$('#min_amt, #max_amt', form).forEach(function (i) {
      i.addEventListener('blur', function () {
        var v = i.value.replace(/[^0-9]/g, '');
        i.value = v ? nf.format(+v) : '';
      });
    });
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var kw = $('#keywords'), em = $('#email'), first = null;
      msg.className = 'notice'; msg.textContent = '';
      if (!kw.value.trim()) { setErr(kw, '키워드를 하나 이상 입력하세요. 예: 청소, 방역'); first = first || kw; } else setErr(kw, '');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em.value.trim())) { setErr(em, '받을 이메일 주소를 확인하세요. 예: you@company.com'); first = first || em; } else setErr(em, '');
      var a1 = $('#agree'), a2 = $('#agree2');
      if (!first && !(a1.checked && a2.checked)) { first = a1.checked ? a2 : a1; msg.className = 'notice bad'; msg.textContent = '이용약관과 개인정보 수집, 이용에 모두 동의해야 시작할 수 있습니다.'; }
      if (first) { first.focus(); return; }
      msg.textContent = '디자인 시안이라 실제로 저장되지는 않습니다. 실제 서비스에서는 이 단계에서 확인 메일을 보냅니다.';
    });
  }
})();
