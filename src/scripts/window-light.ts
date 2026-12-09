import { getSceneLighting, PHASE_LABELS } from '../lib/solar';

const scenes = document.querySelectorAll<HTMLElement>('[data-window-scene]');

if (scenes.length) {
  const label = document.querySelector<HTMLElement>('[data-phase-label]');
  const picker = import.meta.env.DEV ? document.querySelector<HTMLSelectElement>('[data-phase-picker]') : null;
  let requestedPhase = import.meta.env.DEV ? new URLSearchParams(location.search).get('fase') : null;
  let timer: number | undefined;

  function refreshLighting() {
    const light = getSceneLighting(new Date(), requestedPhase, import.meta.env.DEV);
    for (const scene of scenes) {
      scene.dataset.phase = light.phase;
      scene.style.setProperty('--night-light', String(light.night));
      scene.style.setProperty('--dawn-light', String(light.dawn));
      scene.style.setProperty('--sunset-light', String(light.sunset));
    }
    if (label) label.textContent = `${PHASE_LABELS[light.phase]} · Buenos Aires`;
  }

  function updateClock() {
    window.clearInterval(timer);
    if (document.hidden) return;
    refreshLighting();
    timer = window.setInterval(refreshLighting, 30_000);
  }

  if (picker) {
    picker.value = requestedPhase && [...picker.options].some(option => option.value === requestedPhase) ? requestedPhase : 'auto';
    picker.addEventListener('change', () => {
      requestedPhase = picker.value === 'auto' ? null : picker.value;
      const url = new URL(location.href);
      if (requestedPhase) url.searchParams.set('fase', requestedPhase);
      else url.searchParams.delete('fase');
      history.replaceState(null, '', url);
      refreshLighting();
    });
  }

  updateClock();
  document.addEventListener('visibilitychange', updateClock);
  window.addEventListener('pageshow', updateClock);
  window.addEventListener('pagehide', () => window.clearInterval(timer));
}

const video = document.querySelector<HTMLVideoElement>('[data-clouds]');
const toggle = document.querySelector<HTMLButtonElement>('.window-motion');

if (video && toggle) {
  const hero = video.closest<HTMLElement>('.hero-section')!;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const menu = document.querySelector('.menu-toggle');
  let visible = false;
  let paused = false;

  const updateMotion = () => {
    const active = visible && !document.hidden && menu?.getAttribute('aria-expanded') !== 'true';
    toggle.hidden = reducedMotion.matches || Boolean(video.error);
    toggle.classList.toggle('is-paused', paused);
    toggle.setAttribute('aria-label', paused ? 'Reproducir animación de la ventanilla' : 'Pausar animación de la ventanilla');
    if (!active || paused || toggle.hidden) {
      video.pause();
      hero.classList.remove('in-flight');
      return;
    }

    if (!video.hasAttribute('src')) video.src = video.dataset.src!;
    if (!video.paused) return;
    video.play().catch((error: DOMException) => {
      // A visibility change can cancel a pending play. A blocked autoplay needs a user gesture.
      if (error.name === 'AbortError') return;
      paused = true;
      updateMotion();
    });
  };

  video.addEventListener('playing', () => {
    video.classList.add('has-frame');
    hero.classList.add('in-flight');
  });
  video.addEventListener('error', () => {
    video.classList.remove('has-frame');
    updateMotion();
  });
  toggle.addEventListener('click', () => {
    paused = !paused;
    updateMotion();
  });
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    updateMotion();
  }).observe(hero);
  if (menu) new MutationObserver(updateMotion).observe(menu, { attributes: true, attributeFilter: ['aria-expanded'] });
  reducedMotion.addEventListener('change', updateMotion);
  document.addEventListener('visibilitychange', updateMotion);
  window.addEventListener('pageshow', updateMotion);
  window.addEventListener('pagehide', () => video.pause());
}
