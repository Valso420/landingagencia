import { isViewportZoomed, WheelGesture } from '../lib/frame-navigation';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const mobileLayout = matchMedia('(max-width: 759px)');

document.querySelectorAll<HTMLElement>('[data-destination-deck]').forEach(deck => {
  const region = deck.closest<HTMLElement>('[data-region]');
  const list = deck.querySelector<HTMLElement>('.destination-cards');
  const items = [...deck.querySelectorAll<HTMLElement>('.destination-card-item')];
  const backgrounds = [...(region?.querySelectorAll<HTMLImageElement>('[data-destination-background]') ?? [])];
  const controls = deck.querySelector<HTMLElement>('.destination-controls');
  const choices = [...deck.querySelectorAll<HTMLButtonElement>('.destination-choice')];
  const position = deck.querySelector<HTMLElement>('.destination-position');
  const regionSlug = region?.dataset.region;
  if (!regionSlug || !list || !items.length || backgrounds.length !== items.length || choices.length !== items.length || !controls || !position) return;

  const savedSelection = () => history.state?.destinationSelections?.[regionSlug];
  const selectedSlug = savedSelection() ?? new URLSearchParams(location.search).get('seleccion');
  let index = Math.max(0, items.findIndex(item => item.dataset.destinationSlug === selectedSlug));
  let requestedIndex = index;
  let effects: Animation[] = [];
  let revision = 0;
  let touch: { x: number; y: number; axis: 'x' | 'y' | null; consumed: boolean } | undefined;
  let suppressClick = false;
  let suppressClickUntil = 0;
  const wheel = new WheelGesture();
  const available = () => mobileLayout.matches && !deck.closest('main')?.inert
    && !isViewportZoomed(window.visualViewport?.scale ?? 1);
  const rememberSelection = () => {
    const slug = items[index].dataset.destinationSlug;
    if (slug === savedSelection()) return;
    const state = history.state;
    history.replaceState({ ...state, destinationSelections: { ...state?.destinationSelections, [regionSlug]: slug } }, '');
  };

  const settle = () => {
    effects.forEach(effect => effect.cancel());
    effects = [];
    items.forEach((item, candidate) => {
      const visible = !mobileLayout.matches || candidate === index;
      item.hidden = !visible;
      item.inert = !visible;
      if (visible) item.removeAttribute('aria-hidden');
      else item.setAttribute('aria-hidden', 'true');
    });
    backgrounds.forEach((background, candidate) => {
      const visible = candidate === (mobileLayout.matches ? index : 0);
      background.hidden = !visible;
      background.toggleAttribute('data-menu-background', visible);
    });
  };

  const arrows = deck.querySelector<HTMLElement>('.destination-gallery-arrows');
  const previous = arrows?.querySelector<HTMLButtonElement>('[data-gallery-step="-1"]');
  const next = arrows?.querySelector<HTMLButtonElement>('[data-gallery-step="1"]');
  const updateArrows = () => {
    if (!previous || !next) return;
    const atStart = mobileLayout.matches ? index === 0 : list.scrollLeft <= 2;
    const atEnd = mobileLayout.matches ? index === items.length - 1 : list.scrollLeft >= list.scrollWidth - list.clientWidth - 2;
    previous.setAttribute('aria-disabled', String(atStart));
    next.setAttribute('aria-disabled', String(atEnd));
  };
  if (arrows && previous && next) {
    arrows.hidden = false;
    [previous, next].forEach((button, i) => button.addEventListener('click', () => {
      if (button.getAttribute('aria-disabled') === 'true') return;
      const direction = i === 0 ? -1 : 1;
      if (mobileLayout.matches) { void change(requestedIndex + direction); return; }
      const step = items[1].offsetLeft - items[0].offsetLeft;
      list.scrollBy({ left: direction * step, behavior: reducedMotion.matches ? 'instant' : 'smooth' });
    }));
    list.addEventListener('scroll', updateArrows, { passive: true });
    new ResizeObserver(updateArrows).observe(list);
  }

  const updateControls = () => {
    choices.forEach((choice, candidate) => choice.setAttribute('aria-pressed', String(candidate === index)));
    position.textContent = `${items[index].dataset.destinationName}, ${index + 1} de ${items.length}`;
    updateArrows();
  };

  const warmImages = () => {
    items.slice(Math.max(0, index - 1), index + 2).forEach(item => {
      item.querySelector<HTMLImageElement>('.destination-card > img')?.setAttribute('loading', 'eager');
    });
    backgrounds.slice(Math.max(0, index - 1), index + 2).forEach(background => {
      background.loading = 'eager';
    });
  };

  const change = async (candidate: number) => {
    if (!available()) return;
    const target = Math.max(0, Math.min(items.length - 1, candidate));
    if (target === requestedIndex) return;
    requestedIndex = target;
    const currentRevision = ++revision;
    settle();
    if (target === index) return;
    const scrollBeforeLoad = scrollY;
    const photos = [backgrounds[target], items[target].querySelector<HTMLImageElement>('.destination-card > img')!];
    photos.forEach(photo => { photo.loading = 'eager'; });
    // Keep the card and its background together while an uncached photo loads.
    if (photos.some(photo => !photo.complete || !photo.naturalWidth)) {
      await Promise.all(photos.map(photo => photo.decode().catch(() => {})));
    }
    if (revision !== currentRevision) return;
    if (!available()) { requestedIndex = index; return; }
    const outgoing = items[index];
    const outgoingBackground = backgrounds[index];
    // A delayed image must not pull focus back after the visitor scrolls away.
    const transferFocus = outgoing.contains(document.activeElement) && scrollY === scrollBeforeLoad;
    index = target;
    rememberSelection();
    const incoming = items[index];
    const incomingBackground = backgrounds[index];
    incomingBackground.hidden = false;
    outgoingBackground.removeAttribute('data-menu-background');
    incomingBackground.setAttribute('data-menu-background', '');
    incoming.hidden = false;
    incoming.inert = false;
    incoming.removeAttribute('aria-hidden');
    if (transferFocus) incoming.querySelector<HTMLAnchorElement>('a')?.focus({ preventScroll: true });
    outgoing.inert = true;
    outgoing.setAttribute('aria-hidden', 'true');
    updateControls();
    warmImages();
    if (reducedMotion.matches) { settle(); return; }
    const timing: KeyframeAnimationOptions = { duration: 220, easing: 'ease-out', fill: 'both' };
    effects = [
      outgoing.animate([{ opacity: 1 }, { opacity: 0 }], timing),
      incoming.animate([{ opacity: 0 }, { opacity: 1 }], timing),
      outgoingBackground.animate([{ opacity: 1 }, { opacity: 0 }], timing),
      incomingBackground.animate([{ opacity: 0 }, { opacity: 1 }], timing),
    ];
    void Promise.all(effects.map(effect => effect.finished)).catch(() => {}).finally(() => {
      if (revision === currentRevision) settle();
    });
  };

  choices.forEach((choice, candidate) => choice.addEventListener('click', () => { void change(candidate); }));
  deck.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey || !available()) return;
    const target = event.key === 'ArrowRight' ? requestedIndex + 1 : event.key === 'ArrowLeft' ? requestedIndex - 1
      : event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : undefined;
    if (target === undefined) return;
    event.preventDefault();
    if (choices.includes(document.activeElement as HTMLButtonElement)) {
      choices[Math.max(0, Math.min(items.length - 1, target))].focus({ preventScroll: true });
    }
    void change(target);
  });

  deck.addEventListener('wheel', event => {
    if (event.ctrlKey || event.metaKey || !available()) return;
    const dx = event.shiftKey && !event.deltaX ? event.deltaY : event.deltaX;
    const dy = event.shiftKey ? 0 : event.deltaY;
    const horizontal = Math.abs(dx) > Math.abs(dy);
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? list.clientWidth : 1;
    const gesture = wheel.update(dx * unit, performance.now(), false, horizontal, horizontal, true);
    if (!gesture.managed) return;
    // Keep diagonal momentum in the same horizontal gesture, including at an end card.
    if (event.cancelable) event.preventDefault();
    if (gesture.direction) void change(requestedIndex + gesture.direction);
  }, { passive: false });

  deck.addEventListener('touchstart', event => {
    suppressClick = false;
    touch = event.touches.length === 1 && available()
      ? { x: event.touches[0].clientX, y: event.touches[0].clientY, axis: null, consumed: false }
      : undefined;
  }, { passive: true });
  deck.addEventListener('touchmove', event => {
    if (!touch || event.touches.length !== 1 || !available()) { touch = undefined; return; }
    const dx = touch.x - event.touches[0].clientX;
    const dy = touch.y - event.touches[0].clientY;
    if (!touch.axis && Math.max(Math.abs(dx), Math.abs(dy)) >= 8) {
      touch.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    }
    if (touch.axis !== 'x') return;
    if (event.cancelable) event.preventDefault();
    suppressClick = true;
    suppressClickUntil = performance.now() + 400;
    if (!touch.consumed && Math.abs(dx) >= 40) {
      touch.consumed = true;
      void change(requestedIndex + Math.sign(dx));
    }
  }, { passive: false });
  const endTouch = () => { touch = undefined; };
  deck.addEventListener('touchend', endTouch, { passive: true });
  deck.addEventListener('touchcancel', endTouch, { passive: true });
  deck.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch') suppressClick = false;
  });
  deck.addEventListener('click', event => {
    if (!suppressClick || event.detail === 0 || performance.now() > suppressClickUntil) return;
    suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, { capture: true });
  reducedMotion.addEventListener('change', settle);
  window.addEventListener('pagehide', () => { revision++; requestedIndex = index; settle(); touch = undefined; suppressClick = false; });

  const updateLayout = () => {
    revision++;
    const focused = document.activeElement;
    const focusCard = !mobileLayout.matches && (focused === list || controls.contains(focused));
    const focusedIndex = items.findIndex(item => item.contains(focused));
    if (mobileLayout.matches && focusedIndex >= 0 && index !== focusedIndex) {
      index = focusedIndex;
      rememberSelection();
    }
    requestedIndex = index;
    touch = undefined;
    suppressClick = false;
    deck.classList.toggle('is-enhanced', mobileLayout.matches);
    if (mobileLayout.matches) {
      list.setAttribute('tabindex', '0');
      list.setAttribute('aria-describedby', 'destination-carousel-help');
    } else {
      list.removeAttribute('tabindex');
      list.removeAttribute('aria-describedby');
    }
    settle();
    updateControls();
    // The selector must still own focus when it hands it to the card grid.
    if (focusCard) items[index].querySelector<HTMLAnchorElement>('a')?.focus({ preventScroll: true });
    controls.hidden = !mobileLayout.matches;
  };

  const restoreSelection = () => {
    const slug = savedSelection();
    const candidate = items.findIndex(item => item.dataset.destinationSlug === slug);
    if (candidate < 0 || candidate === index) return;
    revision++;
    index = candidate;
    requestedIndex = candidate;
    settle();
    updateControls();
  };

  mobileLayout.addEventListener('change', updateLayout);
  window.addEventListener('popstate', restoreSelection);
  updateLayout();
});
