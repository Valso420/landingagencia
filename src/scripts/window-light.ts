import { getSceneVideoTime, getVideoPhase, PHASE_LABELS, SOLAR_VIDEO_CUES, type SolarPhase } from '../lib/solar';

const scenes = document.querySelectorAll<HTMLElement>('[data-window-scene]');

if (scenes.length) {
  const video = document.querySelector<HTMLVideoElement>('[data-solar-video]');
  const posters = document.querySelectorAll<HTMLImageElement>('[data-window-poster]');
  const label = document.querySelector<HTMLElement>('[data-phase-label]');
  const picker = import.meta.env.DEV ? document.querySelector<HTMLSelectElement>('[data-phase-picker]') : null;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const posterFiles: Record<SolarPhase, string> = {
    dia: 'day', atardecer: 'sunset', noche: 'night', amanecer: 'sunrise',
  };
  const frameRate = 25;
  let requestedPhase = import.meta.env.DEV ? new URLSearchParams(location.search).get('fase') : null;
  let visibleHero = false;
  let targetTime = 0;
  let timer: number | undefined;

  function syncVideo() {
    if (!video || !visibleHero || document.hidden || reducedMotion.matches || video.error) return;
    if (!video.hasAttribute('src')) {
      video.src = video.dataset.src!;
      return;
    }
    if (video.readyState < HTMLMediaElement.HAVE_METADATA || video.seeking) return;
    if (Math.abs(video.currentTime - targetTime) > 0.005) {
      // Keep the clip paused. Each frame follows solar time even after a long absence.
      video.currentTime = targetTime;
    } else if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      video.hidden = false;
    }
  }

  function refreshLighting() {
    const time = getSceneVideoTime(new Date(), requestedPhase, import.meta.env.DEV);
    const phase = getVideoPhase(time);
    const src = `/media/airplane-window-${posterFiles[phase]}.webp`;
    targetTime = Math.min(Math.round(time * frameRate), SOLAR_VIDEO_CUES.duration * frameRate - 1) / frameRate;

    for (const scene of scenes) {
      if (scene.dataset.phase === phase) continue;
      scene.dataset.phase = phase;
      if (video && scene.contains(video)) video.hidden = true;
    }
    for (const poster of posters) {
      if (poster.getAttribute('src') !== src) poster.src = src;
    }
    if (label) label.textContent = `${PHASE_LABELS[phase]} · Buenos Aires · ${targetTime.toFixed(2).replace('.', ',')} s`;
    if (video && reducedMotion.matches) video.hidden = true;
    syncVideo();
  }

  function updateVisibility() {
    window.clearInterval(timer);
    if (!document.hidden) {
      refreshLighting();
      timer = window.setInterval(refreshLighting, visibleHero && !reducedMotion.matches ? 10_000 : 60_000);
    }
  }

  if (video) {
    for (const event of ['loadedmetadata', 'loadeddata', 'seeked']) video.addEventListener(event, syncVideo);
    video.addEventListener('error', () => { video.hidden = true; });
    const hero = video.closest('.hero-section')!;
    new IntersectionObserver(([entry]) => {
      visibleHero = entry.isIntersecting;
      updateVisibility();
    }).observe(hero);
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

  updateVisibility();
  reducedMotion.addEventListener('change', updateVisibility);
  document.addEventListener('visibilitychange', updateVisibility);
  window.addEventListener('pageshow', updateVisibility);
  window.addEventListener('pagehide', () => window.clearInterval(timer));
}
