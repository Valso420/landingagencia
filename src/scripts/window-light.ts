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
      scene.style.setProperty('--deep-night', String(light.deepNight));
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

if (video) {
  const hero = video.closest<HTMLElement>('.hero-section')!;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const showStill = () => hero.classList.remove('in-flight');

  const updateMotion = () => {
    if (reducedMotion.matches) {
      video.pause();
      showStill();
      return;
    }

    if (video.error || !video.paused) return;
    if (!video.hasAttribute('src')) video.src = video.dataset.src!;
    video.play().catch((error: DOMException) => {
      if (error.name !== 'AbortError') showStill();
    });
  };

  video.addEventListener('playing', () => hero.classList.add('in-flight'));
  video.addEventListener('pause', showStill);
  video.addEventListener('error', showStill);
  reducedMotion.addEventListener('change', updateMotion);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) updateMotion(); });
  window.addEventListener('pageshow', updateMotion);
  updateMotion();
}
