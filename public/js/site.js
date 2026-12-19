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

/* ---- flavour showcase ---- */
const show = document.querySelector('[data-show]');
function pick(slug) {
  if (!show || !show.querySelector(`[data-panel="${slug}"]`)) return;
  $$('[data-panel]', show).forEach((p) => { p.hidden = p.dataset.panel !== slug; });
  $$('[data-pick]', show).forEach((a) => (a.dataset.pick === slug ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
}
if (show) {
  const picks = $$('[data-pick]', show);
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
  const items = $$('.ring-item', spin); const dots = $$('[data-to]', spin); const n = items.length;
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
    const w = ring.clientWidth;
    const reach = Math.min(w * .5 - items[0].offsetWidth * .3, 34 * 16);
    items.forEach((el, i) => {
      const d = mod(i - p + n / 2, n) - n / 2; const k = Math.abs(d);
      // places 0, 1 and 2 are the visible line-up; past 2 a jar slips behind the others to the far side
      const x = k <= 1 ? mix(0, .56, k) : k <= 2 ? mix(.56, 1, k - 1) : mix(1, 0, Math.min(1, (k - 2) * 2));
      const s = k <= 1 ? mix(1, .72, k) : k <= 2 ? mix(.72, .54, k - 1) : mix(.54, .42, Math.min(1, (k - 2) * 2));
      el.style.transform = `translate(-50%, 0) translateX(${(Math.sign(d) * x * reach).toFixed(1)}px) scale(${s.toFixed(3)}) rotate(${(Math.max(-2, Math.min(2, d)) * 1.6).toFixed(2)}deg)`;
      el.style.zIndex = String(100 - Math.round(k * 20));
    });
    const f = mod(Math.round(p), n);
    if (f === front) return;
    front = f;
    items.forEach((el, i) => { el.classList.toggle('front', i === f); el.classList.remove('open'); });
    dots.forEach((b, i) => (i === f ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')));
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
  spin.classList.add('on');
  shown = still() ? 0 : target(); paint(shown);
  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', () => { paint(shown); wake(); });
  // a mouse opens the front jar by pointing at it, a finger by tapping it
  const isFront = (el) => el.classList.contains('front');
  items.forEach((el, i) => {
    const jar = el.querySelector('.ring-jar'); let touch = false;
    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && isFront(el)) el.classList.add('open'); });
    el.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && isFront(el)) el.classList.add('open'); });
    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') el.classList.remove('open'); });
    jar.addEventListener('pointerdown', (e) => { touch = e.pointerType !== 'mouse'; });
    jar.addEventListener('click', () => { if (!isFront(el)) goTo(i); else if (touch) el.classList.toggle('open'); });
  });
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.ring-item.front')) items.forEach((el) => el.classList.remove('open')); });
  dots.forEach((b, i) => b.addEventListener('click', () => goTo(i)));
  $$('[data-go]', spin).forEach((a) => a.addEventListener('click', () => pick(a.dataset.go)));
}
