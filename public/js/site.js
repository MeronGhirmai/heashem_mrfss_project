// Everything here is an extra. Without it the pages still show all five jars, link to them and take orders.
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const mod = (a, n) => ((a % n) + n) % n;

/* ---- menu ---- */
const subs = $$('.nav-wide .has-sub');
const closeSubs = (except) => subs.forEach((li) => { if (li !== except) { li.classList.remove('open'); li.querySelector('button').setAttribute('aria-expanded', 'false'); } });
subs.forEach((li) => {
  const btn = li.querySelector('button');
  btn.addEventListener('click', () => { closeSubs(li); btn.setAttribute('aria-expanded', String(li.classList.toggle('open'))); });
});
document.addEventListener('click', (e) => { if (!e.target.closest('.has-sub')) closeSubs(); });
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const open = document.querySelector('.nav-wide .has-sub.open'); closeSubs(); open?.querySelector('button').focus();
  $$('.ring-item.open').forEach((x) => x.classList.remove('open'));
});

/* ---- jars that open: the lid springs up and the ingredients pop out in an arc, then hang in the air ---- */
const clamp = (v) => Math.max(-1, Math.min(1, v));
function openJar(el, on, k = 1) {
  if (!el || el.classList.contains('open') === on) return;
  el.classList.toggle('open', on);
  $$('.bit', el).forEach((b) => {
    if (!b.anim) {
      const x = b.dataset.x * k; const y = +b.dataset.y; const r = +b.dataset.r; const peak = Math.min(y, 0) - 20;
      b.anim = b.animate([
        { transform: 'translate(0, 0) rotate(0deg) scale(.15)', opacity: 0 },
        { offset: .12, opacity: 1 },
        { offset: .45, transform: `translate(${(x * .6).toFixed(1)}cqw, ${peak}cqw) rotate(${r * .6}deg) scale(.9)`, easing: 'ease-in-out' },
        { transform: `translate(${x.toFixed(1)}cqw, ${y}cqw) rotate(${r}deg) scale(1)`, opacity: 1 },
      ], { duration: calm.matches ? 1 : 950, delay: calm.matches ? 0 : b.style.getPropertyValue('--d') * 55, easing: 'cubic-bezier(.2, .7, .3, 1)', fill: 'both' });
      b.anim.pause();
    }
    b.anim.playbackRate = on ? 1 : -2;
    b.anim.play();
  });
}
// the jar leans towards the pointer and the light on the glass follows it
function tiltJar(j, nx = 0, ny = 0) {
  if (!j) return;
  j.style.setProperty('--ty', `${(nx * 9).toFixed(2)}deg`); j.style.setProperty('--tx', `${(-ny * 5).toFixed(2)}deg`);
  j.style.setProperty('--gx', `${(50 + nx * 45).toFixed(1)}%`); j.style.setProperty('--gy', `${(35 + ny * 30).toFixed(1)}%`);
  j.style.setProperty('--px', `${(-nx * 1.2).toFixed(2)}rem`); j.style.setProperty('--py', `${(-ny * .8).toFixed(2)}rem`);
}
const pointAt = (j, e) => { const b = j.getBoundingClientRect(); tiltJar(j, clamp(((e.clientX - b.left) / b.width) * 2 - 1), clamp(((e.clientY - b.top) / b.height) * 2 - 1)); };

// the big jar in each table picture: point at it (or tap it) and it opens
$$('.stage').forEach((st) => {
  const j = st.querySelector('.stage-jar'); let touch = false;
  st.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { openJar(st, true); pointAt(j, e); } });
  st.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { openJar(st, false); tiltJar(j); } });
  st.addEventListener('pointerdown', (e) => { touch = e.pointerType !== 'mouse'; });
  st.addEventListener('click', () => { if (touch) openJar(st, !st.classList.contains('open')); });
});
document.addEventListener('pointerdown', (e) => { $$('.stage.open').forEach((st) => { if (!st.contains(e.target)) openJar(st, false); }); });

/* ---- flavour showcase ---- */
const show = document.querySelector('[data-show]');
function pick(slug) {
  if (!show || !show.querySelector(`[data-panel="${slug}"]`)) return;
  $$('[data-panel]', show).forEach((p) => { p.hidden = p.dataset.panel !== slug; });
  $$('[data-pick]', show).forEach((a) => (a.dataset.pick === slug ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
  $$('.stage.open', show).forEach((st) => { openJar(st, false); tiltJar(st.querySelector('.stage-jar')); });
}
if (show) {
  const picks = $$('[data-pick]', show);
  // the small jars open as you point at them too
  picks.forEach((a) => {
    const m = a.querySelector('.mini');
    a.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') openJar(m, true); });
    a.addEventListener('pointerleave', () => openJar(m, false));
    a.addEventListener('focus', () => { if (a.matches(':focus-visible')) openJar(m, true); });
    a.addEventListener('blur', () => openJar(m, false));
  });
  picks.forEach((a, i) => {
    a.addEventListener('click', (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); pick(a.dataset.pick); });
    a.addEventListener('keydown', (e) => {
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (step) { e.preventDefault(); const n = picks[mod(i + step, picks.length)]; n.focus(); pick(n.dataset.pick); }
    });
  });
  // fetch the other scenes once this section is close, so switching is instant
  new IntersectionObserver((es, ob) => {
    if (es.some((x) => x.isIntersecting)) { ob.disconnect(); $$('.show-scene img', show).forEach((im) => { im.loading = 'eager'; }); }
  }, { rootMargin: '300px' }).observe(show);
}

/* ---- landing page: scrolling turns the ring of jars ---- */
const spin = document.querySelector('[data-spin]');
if (spin) {
  const stage = spin.querySelector('.spin-stage'); const ring = spin.querySelector('.ring');
  const items = $$('.ring-item', spin); const n = items.length;
  const wide = matchMedia('(min-width: 52rem)');
  let shown = 0; let front = -1; let raf = 0;
  const still = () => calm.matches;
  const range = () => spin.offsetHeight - stage.offsetHeight;
  const goTo = (i) => {
    if (still()) { paint(i); shown = i; return; }
    scrollTo({ top: spin.getBoundingClientRect().top + scrollY + range() * (i / (n - 1)), behavior: 'smooth' });
  };
  // each jar rests at the front for a moment before the next one comes round
  const target = () => {
    const raw = Math.min(1, Math.max(0, -spin.getBoundingClientRect().top / Math.max(1, range()))) * (n - 1);
    const t = Math.min(1, Math.max(0, (raw - Math.floor(raw) - .2) / .6));
    return Math.floor(raw) + t * t * (3 - 2 * t);
  };
  const mix = (a, b, t) => a + (b - a) * t;
  function paint(p) {
    const reach = Math.min(ring.clientWidth * .5 - items[0].offsetWidth * .28, 40 * 16);
    const lift = items[0].offsetHeight * .07;
    items.forEach((el, i) => {
      const d = mod(i - p + n / 2, n) - n / 2; const k = Math.abs(d);
      // places 0, 1 and 2 are the visible line-up; past 2 a jar slips behind the others to the far side
      const x = k <= 1 ? mix(0, .58, k) : k <= 2 ? mix(.58, 1, k - 1) : mix(1, 0, Math.min(1, (k - 2) * 2));
      const s = k <= 1 ? mix(1, .66, k) : k <= 2 ? mix(.66, .48, k - 1) : mix(.48, .38, Math.min(1, (k - 2) * 2));
      // jars further back stand further back on the table: higher up, smaller, softer and a little darker
      el.style.transform = `translate(-50%, 0) translateX(${(Math.sign(d) * x * reach).toFixed(1)}px) translateY(${(-Math.min(k, 2) * lift).toFixed(1)}px) scale(${s.toFixed(3)})`;
      el.style.filter = k < .05 ? '' : `${wide.matches ? `blur(${Math.min(k, 2.5).toFixed(2)}px) ` : ''}brightness(${(1 - Math.min(k, 2.5) * .09).toFixed(3)})`;
      el.style.zIndex = String(100 - Math.round(k * 20));
    });
    const f = mod(Math.round(p), n);
    if (f === front) return;
    front = f;
    items.forEach((el, i) => { el.classList.toggle('front', i === f); if (i !== f) setOpen(el, false); });
    const { color, ink } = items[f].dataset;
    spin.style.setProperty('--c', color); spin.classList.toggle('dark-ink', ink !== '#ffffff');
  }
  const tick = () => {
    const goal = still() ? shown : target();
    shown += (goal - shown) * .2;
    if (Math.abs(goal - shown) < .002) shown = goal;
    paint(shown);
    raf = shown === goal ? 0 : requestAnimationFrame(tick);
  };
  const wake = () => { if (!raf) raf = requestAnimationFrame(tick); };

  const setOpen = (el, on) => {
    openJar(el, on, parseFloat(getComputedStyle(ring).getPropertyValue('--k')) || 1);
    if (!on) tiltJar(el.querySelector('.ring-jar'));
  };
  const tilt = (el, nx, ny) => tiltJar(el.querySelector('.ring-jar'), nx, ny);

  spin.classList.add('on');
  shown = still() ? 0 : target(); paint(shown);
  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', () => { paint(shown); wake(); });
  const isFront = (el) => el.classList.contains('front');
  const showDetails = (el) => { pick(el.dataset.slug); document.getElementById('flavours')?.scrollIntoView({ behavior: still() ? 'auto' : 'smooth' }); };
  items.forEach((el, i) => {
    const jar = el.querySelector('.ring-jar'); let touch = false;
    // a mouse opens the front jar by pointing at it; a finger taps once to open and again for the details
    const point = (e) => {
      if (e.pointerType !== 'mouse' || !isFront(el)) return;
      setOpen(el, true);
      const b = jar.getBoundingClientRect();
      tilt(el, Math.max(-1, Math.min(1, ((e.clientX - b.left) / b.width) * 2 - 1)), Math.max(-1, Math.min(1, ((e.clientY - b.top) / b.height) * 2 - 1)));
    };
    jar.addEventListener('pointerenter', point);
    jar.addEventListener('pointermove', point);
    jar.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') setOpen(el, false); });
    jar.addEventListener('focus', () => { if (isFront(el) && jar.matches(':focus-visible')) setOpen(el, true); });
    jar.addEventListener('blur', () => setOpen(el, false));
    jar.addEventListener('pointerdown', (e) => { touch = e.pointerType !== 'mouse'; });
    jar.addEventListener('click', () => {
      if (!isFront(el)) { goTo(i); return; }
      if (touch && !el.classList.contains('open')) { setOpen(el, true); return; }
      showDetails(el);
    });
  });
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.ring-item.front')) items.forEach((el) => setOpen(el, false)); });
}
