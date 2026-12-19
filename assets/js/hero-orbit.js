// Hero diagram: the brand guilloché plate, drawn once here and spun by CSS
// (.hero-orbit-plate) so the rotation runs on the compositor, not the CPU.
(function () {
  const hero = document.querySelector('header.hero');
  const orbit = hero && hero.querySelector('.hero-orbit');
  const plate = orbit && orbit.querySelector('.hero-orbit-plate');
  if (!plate || !plate.getContext) return;

  const TAU = Math.PI * 2;

  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seed) {
    let a = seed;
    return () => {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Same seed and draw order as the brand film, so it is the same diagram.
  const r = rng(hash('safegate-escrow'));
  const BANDS = [0, 1, 2, 3].map((b) => ({
    radius: 0.30 + b * 0.125,
    lobes: 16 + Math.floor(r() * 8) + b * 5,
    amp: 0.020 + r() * 0.018,
    warpLobes: 2 + Math.floor(r() * 3),
    warp: 0.16 + r() * 0.18,
    phase: r() * TAU,
    strands: 6 + Math.floor(r() * 3),
  }));
  const REACH = 0.93; // outermost spark orbit, in plate units

  function strokeBand(ctx, band, unit, c) {
    const samples = unit > 700 ? 900 : 600;
    for (let s = 0; s < band.strands; s++) {
      const off = (TAU * s) / (band.strands * band.lobes);
      ctx.beginPath();
      for (let i = 0; i <= samples; i++) {
        const th = (i / samples) * TAU + band.phase;
        const mod = 1 + band.warp * Math.sin(band.warpLobes * th + band.phase);
        const rr = (band.radius + band.amp * mod * Math.sin(band.lobes * th + off * band.lobes)) * unit;
        const x = c + rr * Math.cos(th), y = c + rr * Math.sin(th);
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
  }

  function draw(unit, size) {
    // iOS Safari limits canvas area, so the backing store is capped at 2800px.
    const dpr = Math.min(window.devicePixelRatio || 1, 2, 2800 / size);
    const px = Math.round(size * dpr);
    plate.width = px;
    plate.height = px;
    const ctx = plate.getContext('2d');
    ctx.setTransform(px / size, 0, 0, px / size, 0, 0);
    ctx.clearRect(0, 0, size, size);
    const c = size / 2;

    const ink = ctx.createLinearGradient(c - unit, c + unit, c + unit, c - unit);
    ink.addColorStop(0, 'rgba(224,168,103,0.40)');
    ink.addColorStop(0.55, 'rgba(123,113,250,0.46)');
    ink.addColorStop(1, 'rgba(155,138,255,0.34)');
    ctx.strokeStyle = ink;
    ctx.lineJoin = 'round';
    ctx.lineWidth = 1.1;
    BANDS.forEach((band) => {
      ctx.globalAlpha = 0.5 + 0.12 * Math.sin(band.phase);
      strokeBand(ctx, band, unit, c);
    });
    ctx.globalAlpha = 1;

    for (let i = 0; i < 7; i++) {
      const orbitR = (0.42 + (i % 4) * 0.16) * unit;
      const x = c + Math.cos(i * 1.7) * orbitR, y = c + Math.sin(i * 1.7) * orbitR;
      const glow = (2.1 + (i % 3) * 0.9) * 1.4 * 4;
      const g = ctx.createRadialGradient(x, y, 0, x, y, glow);
      g.addColorStop(0, i % 2 ? 'rgba(155,138,255,0.92)' : 'rgba(224,168,103,0.92)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, glow, 0, TAU);
      ctx.fill();
    }
  }

  let last = { w: 0, h: 0, unit: 0 };
  function layout() {
    const box = hero.getBoundingClientRect();
    const W = box.width, H = box.height;
    if (!W || !H) return;
    if (Math.abs(W - last.w) < 1 && Math.abs(H - last.h) / (last.h || 1) < 0.08) return;
    let cx, cy, unit;
    if (W >= 1024) {
      // Desktop keeps the framing the brand film had (plate centre 72%/44% of a cover-scaled 16:9 frame).
      const s = Math.max(W / 1920, H / 1080);
      unit = 1145 * s; cx = W / 2 + 422 * s; cy = H / 2 - 65 * s;
    } else {
      // Phones: pull the dial on-screen, top-right, so the rotation is visible.
      unit = Math.min(W * 1.4, 760); cx = W * 0.82; cy = Math.min(H * 0.24, 260);
    }
    const size = Math.ceil(REACH * unit + 18) * 2;
    hero.style.setProperty('--orbit-x', cx.toFixed(1) + 'px');
    hero.style.setProperty('--orbit-y', cy.toFixed(1) + 'px');
    hero.style.setProperty('--orbit-size', size + 'px');
    if (Math.abs(unit - last.unit) / (last.unit || 1) > 0.01) draw(unit, size);
    last = { w: W, h: H, unit };
  }

  layout();
  if (window.ResizeObserver) new ResizeObserver(layout).observe(hero);
  else window.addEventListener('resize', layout);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
  if (window.IntersectionObserver) {
    new IntersectionObserver((entries) => {
      orbit.classList.toggle('is-paused', !entries[0].isIntersecting);
    }).observe(hero);
  }
})();
