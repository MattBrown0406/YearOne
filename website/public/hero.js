// The home page hero: a phone that plays through the Year One daily loop, with the matching step highlighted.
(() => {
  const phone = document.querySelector('.phone');
  if (!phone) return;
  const scenes = [...phone.querySelectorAll('.scene')];
  const steps = [...document.querySelectorAll('.loop li')];
  const timer = phone.querySelector('[data-timer]');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const STEP = 4400;
  let i = 0, t = null, tick = null, held = false;
  const restart = (el) => { el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); };
  function show(n) {
    i = (n + scenes.length) % scenes.length;
    scenes.forEach((s, k) => { if (k === i) restart(s); else s.classList.remove('on'); });
    steps.forEach((s, k) => { if (k === i) restart(s); else s.classList.remove('on'); s.querySelector('button').setAttribute('aria-current', k === i ? 'step' : 'false'); });
    clearInterval(tick);
    if (timer) {
      timer.textContent = '15:00';
      if (i === 4 && !reduce) {
        let left = 900;
        tick = setInterval(() => { left -= 3; timer.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`; if (left <= 852) clearInterval(tick); }, 90);
      }
    }
  }
  function play() { clearTimeout(t); if (!reduce && !held) t = setTimeout(() => { show(i + 1); play(); }, STEP); }
  // Choosing a step stops the auto-advance, so the visitor stays in control (WCAG 2.2.2).
  steps.forEach((li, k) => li.querySelector('button').addEventListener('click', () => { held = true; li.parentNode.classList.add('held'); clearTimeout(t); show(k); }));
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearTimeout(t); else play(); });
  show(0);
  play();
})();
