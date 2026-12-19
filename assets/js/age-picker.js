(function () {
  var root = document.getElementById('agePicker');
  var input = document.getElementById('regAge');
  if (!root || !input) return;
  var MIN = 18, MAX = 70, STEP = 14;
  var ruler = root.querySelector('.ap-ruler');
  var track = root.querySelector('.ap-track');
  var num = root.querySelector('.ap-num');
  var unit = root.querySelector('.ap-unit');
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  var ticks = [];
  for (var a = MIN; a <= MAX; a++) {
    var t = document.createElement('div');
    t.className = 'ap-tick' + (a % 5 === 0 ? ' major' : '');
    t.style.left = (a - MIN) * STEP + 'px';
    if (a % 10 === 0) { var l = document.createElement('i'); l.textContent = a; t.appendChild(l); }
    track.appendChild(t);
    ticks.push(t);
  }

  var v = 25, vel = 0, shown = null, raf = 0, dragging = false, lastX = 0, lastT = 0, blurT = 0;
  var W = 300;
  function measure() { W = ruler.clientWidth || 300; }

  function draw() {
    var center = W / 2 - (v - MIN) * STEP;
    track.style.transform = 'translate3d(' + center + 'px,0,0)';
    for (var i = 0; i < ticks.length; i++) {
      var d = (MIN + i - v) * STEP;
      var ad = Math.abs(d);
      if (ad > W / 2 + 20) { ticks[i].style.visibility = 'hidden'; continue; }
      ticks[i].style.visibility = 'visible';
      var r = d / (W / 2);
      ticks[i].style.transform = 'translateY(' + (r * r * 16).toFixed(1) + 'px) rotate(' + (r * 24).toFixed(1) + 'deg)';
    }
    var age = Math.round(v);
    if (age !== shown) {
      shown = age;
      num.textContent = age;
      input.value = String(age);
      root.setAttribute('aria-valuenow', age);
      root.setAttribute('aria-valuetext', age + ' years old');
      if (!reduce) {
        num.classList.add('blur');
        clearTimeout(blurT);
        blurT = setTimeout(function () { num.classList.remove('blur'); }, 110);
      }
      if (navigator.vibrate && touched) navigator.vibrate(4);
    }
  }

  function loop() {
    raf = 0;
    if (!dragging) {
      if (Math.abs(vel) > 0.004) {
        v += vel; vel *= reduce ? 0.7 : 0.94;
      } else {
        vel = 0;
        v += (Math.round(v) - v) * 0.22;
      }
      v = Math.max(MIN, Math.min(MAX, v));
      if (v === MIN || v === MAX) vel = 0;
    }
    draw();
    if (dragging || vel !== 0 || Math.abs(Math.round(v) - v) > 0.002) raf = requestAnimationFrame(loop);
    else { v = Math.round(v); draw(); }
  }
  function kick() { if (!raf) raf = requestAnimationFrame(loop); }

  var touched = false;
  function touch() {
    if (touched) return;
    touched = true;
    input.value = String(Math.round(v));
    root.classList.remove('untouched');
    if (unit) unit.textContent = 'years old';
    var err = document.getElementById('regAgeErr');
    if (err) err.classList.remove('visible');
    input.classList.remove('error');
  }
  function reset() {
    touched = false; input.value = ''; shown = null;
    root.classList.add('untouched');
    if (unit) unit.textContent = 'hover to set';
  }

  root.addEventListener('pointerdown', function () { try { root.focus({ preventScroll: true }); } catch (x) {} });
  ruler.addEventListener('pointerdown', function (e) {
    dragging = true; touch(); vel = 0;
    lastX = e.clientX; lastT = performance.now();
    ruler.classList.add('drag');
    try { ruler.setPointerCapture(e.pointerId); } catch (x) {}
    kick();
  });
  ruler.addEventListener('pointermove', function (e) {
    if (!dragging) return;
    var now = performance.now(), dx = e.clientX - lastX, dt = Math.max(1, now - lastT);
    v = Math.max(MIN, Math.min(MAX, v - dx / STEP));
    vel = (-dx / STEP) * (16 / dt);
    lastX = e.clientX; lastT = now;
  });
  function up() { if (!dragging) return; dragging = false; ruler.classList.remove('drag'); if (performance.now() - lastT > 90) vel = 0; kick(); }
  ruler.addEventListener('pointerup', up);
  ruler.addEventListener('pointercancel', up);
  root.addEventListener('keydown', function (e) {
    var d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
    if (!d) return;
    e.preventDefault(); touch();
    v = Math.max(MIN, Math.min(MAX, Math.round(v) + d)); vel = 0; kick();
  });
  ruler.addEventListener('wheel', function (e) {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    e.preventDefault(); touch(); vel += e.deltaX / 400; kick();
  }, { passive: false });

  window.addEventListener('resize', function () { measure(); draw(); });
  measure(); reset(); draw(); input.value = '';
  var form = document.getElementById('registerForm');
  if (form) form.addEventListener('reset', function () { v = 25; vel = 0; reset(); kick(); });
})();
