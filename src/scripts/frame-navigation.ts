import { canControlFrameGesture, categoryFooterStop, isViewportZoomed, nextFrameStop, requiresCategoryControl, restingFrameStop, WheelGesture, type FrameStop } from '../lib/frame-navigation';

const frames = [...document.querySelectorAll<HTMLElement>('.screen-frame')];
const main = document.querySelector('main');

if (frames.length > 1 && main) {
  const root = document.documentElement;
  const browserNavigation = (window as Window & { navigation?: EventTarget }).navigation;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const wheel = new WheelGesture();
  const readViewportHeight = () => {
    const height = parseFloat(getComputedStyle(main, '::before').height);
    return Number.isFinite(height) && height > 0 ? height : innerHeight;
  };
  let viewportHeight = readViewportHeight();
  let viewportWidth = innerWidth;
  // Full-screen backdrops extend beyond the content used for reading and navigation.
  const frameContents = frames.map(frame => frame.querySelector<HTMLElement>(':scope > [data-frame-content]') ?? frame);
  const boundaryIndex = frames.findIndex(frame => frame.hasAttribute('data-frame-stop'));
  const nativeBoundary = frames[boundaryIndex];
  const footerIndex = frames.findIndex(frame => frame.matches('footer#contacto'));
  let previousCategory: FrameStop | undefined;
  let footerScrollSource: number | undefined;
  let boundaryEnabled = false;
  let animation = 0;
  let destination: FrameStop | undefined;
  let revision = 0;
  let effects: Animation[] = [];
  let selected: FrameStop | undefined;
  let nativeNavigation = false;
  let historyFrame = 0;
  let resizeFrame = 0;
  let boundaryTimer = 0;
  const supportsScrollEnd = 'onscrollend' in document;
  let scrollPending = false;
  let scrollInProgress = false;
  let activeTouches = 0;
  let lastWheelTime = -Infinity;
  let touch: { x: number; y: number; position: number; axis: 'x' | 'y' | null; consumed: boolean; native: boolean; contained: boolean; horizontal: boolean; footerY?: number } | undefined;

  frames.filter(frame => frame.dataset.frameScroll !== 'native').forEach(frame => frame.classList.add('frame-managed'));

  const zoomed = () => isViewportZoomed(window.visualViewport?.scale ?? 1);
  const available = () => !main.inert && !zoomed();
  const excluded = (target: EventTarget | null) => target instanceof Element && Boolean(target.closest('input, textarea, select, [contenteditable], .main-menu, .phase-tools'));
  const frameBounds = () => frames.map((frame, index) => {
    const rect = frameContents[index].getBoundingClientRect();
    return { top: rect.top + scrollY, height: rect.height, nativeScroll: frame.dataset.frameScroll === 'native', stopAfter: frame.hasAttribute('data-frame-stop'), category: frame.hasAttribute('data-region') };
  });
  const footerJump = (bounds: ReturnType<typeof frameBounds>, position: number, direction: number) =>
    categoryFooterStop(bounds, position, viewportHeight, direction, footerIndex, previousCategory);
  const blocksCategoryChange = (bounds: ReturnType<typeof frameBounds>, position: number, direction: number) =>
    !footerJump(bounds, position, direction) && requiresCategoryControl(bounds, position, viewportHeight, direction);
  const controlsGesture = (bounds: ReturnType<typeof frameBounds>, position: number, direction: number) =>
    Boolean(footerJump(bounds, position, direction)) || canControlFrameGesture(bounds, position, viewportHeight, direction);

  const updateTouchAction = () => {
    if (footerScrollSource !== undefined) {
      root.style.setProperty('--frame-touch-action', 'pan-x pinch-zoom');
      return;
    }
    const bounds = frameBounds();
    // Touch permissions must be set before a gesture starts, including at native boundaries.
    const up = !blocksCategoryChange(bounds, scrollY, -1) && !controlsGesture(bounds, scrollY, -1);
    const down = !blocksCategoryChange(bounds, scrollY, 1) && !controlsGesture(bounds, scrollY, 1);
    const vertical = up && down ? 'pan-y' : up ? 'pan-up' : down ? 'pan-down' : '';
    root.style.setProperty('--frame-touch-action', `pan-x ${vertical} pinch-zoom`);
  };
  const select = (stop?: FrameStop) => {
    if (stop) nativeNavigation = false;
    selected = stop && frames[stop.index].dataset.frameScroll !== 'native' ? stop : undefined;
    if (selected && frames[selected.index].hasAttribute('data-region')) previousCategory = selected;
    root.classList.toggle('is-frame-controlled', Boolean(selected));
    updateTouchAction();
  };
  const rememberPosition = () => {
    if (destination || main.inert || zoomed() || nativeNavigation) return;
    select(restingFrameStop(frameBounds(), scrollY, viewportHeight));
  };
  const releaseBoundary = () => {
    boundaryEnabled = false;
    main.classList.remove('native-scroll-bounded');
    main.style.removeProperty('--native-scroll-end');
  };
  const boundNativeScroll = () => {
    if (!nativeBoundary || destination || footerScrollSource !== undefined || zoomed()) return;
    const { top, bottom, height } = frameContents[boundaryIndex].getBoundingClientRect();
    // Compact desktop sections can share a viewport with their neighbor.
    // Clipping at their bottom would prevent the first category from reaching the top.
    if (height < viewportHeight - 2) { releaseBoundary(); return; }
    if (!boundaryEnabled && Math.max(top, bottom - viewportHeight) < -2) return;
    // Clip overflow without creating a nested scroller: native touch inertia stops here.
    main.style.setProperty('--native-scroll-end', `${bottom - main.getBoundingClientRect().top}px`);
    main.classList.add('native-scroll-bounded');
    boundaryEnabled = true;
  };
  const clearFooterScroll = () => {
    if (footerScrollSource === undefined) return;
    const source = footerScrollSource;
    footerScrollSource = undefined;
    const footer = frames[footerIndex];
    const oldTop = footer.getBoundingClientRect().top;
    frames.slice(source + 1, footerIndex).forEach(frame => frame.removeAttribute('data-footer-scroll-skipped'));
    if (oldTop <= 1) window.scrollTo({ top: scrollY + footer.getBoundingClientRect().top - oldTop, behavior: 'instant' });
    root.classList.remove('is-footer-scrolling');
    updateTouchAction();
  };
  const scrollFooterBy = (delta: number) => {
    if (!delta || destination || !available()) return false;
    const direction = Math.sign(delta);
    if (footerScrollSource === undefined) {
      const bounds = frameBounds();
      const current = restingFrameStop(bounds, scrollY, viewportHeight);
      const jump = footerJump(bounds, scrollY, direction);
      if (!current || !jump) return false;
      const fromFooter = current.index === footerIndex;
      const source = fromFooter ? jump.index : current.index;
      const footer = frames[footerIndex];
      const oldTop = footer.getBoundingClientRect().top;
      footerScrollSource = source;
      root.classList.add('is-footer-scrolling');
      releaseBoundary();
      frames.slice(source + 1, footerIndex).forEach(frame => frame.setAttribute('data-footer-scroll-skipped', ''));
      if (fromFooter) window.scrollTo({ top: scrollY + footer.getBoundingClientRect().top - oldTop, behavior: 'instant' });
      updateTouchAction();
    }
    const start = frameContents[footerScrollSource].getBoundingClientRect().top + scrollY;
    window.scrollTo({ top: Math.max(start, scrollY + delta), behavior: 'instant' });
    return true;
  };
  const beyondBoundary = (target: Element | null) => Boolean(nativeBoundary && target
    && target.getBoundingClientRect().top >= nativeBoundary.getBoundingClientRect().bottom - 2);
  const fragmentTarget = () => {
    const region = new URLSearchParams(location.search).get('region');
    return document.getElementById(location.hash.slice(1) || (region ? `region-${region}` : 'inicio'));
  };
  const canScrollInside = (target: EventTarget | null, direction: number) => {
    let element = target instanceof Element ? target : null;
    while (element && element !== main && element !== root) {
      if (element.scrollHeight > element.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(element).overflowY)) {
        if (direction < 0 ? element.scrollTop > 0 : element.scrollTop + element.clientHeight < element.scrollHeight - 1) return true;
      }
      element = element.parentElement;
    }
    return false;
  };
  const horizontalScroller = (target: EventTarget | null) => target instanceof Element
    ? target.closest('.destination-deck')?.querySelector<HTMLElement>('.destination-cards') : null;
  const targetPosition = (stop: FrameStop) => {
    const bounds = frameContents[stop.index].getBoundingClientRect();
    const end = Math.max(0, bounds.height - viewportHeight);
    const offset = stop.offset === 'end' ? end : Math.min(stop.offset, end);
    return Math.max(0, Math.min(bounds.top + scrollY + offset, root.scrollHeight - innerHeight));
  };
  const cancel = () => {
    clearTimeout(boundaryTimer);
    scrollPending = false;
    revision++;
    cancelAnimationFrame(animation);
    animation = 0;
    destination = undefined;
    effects.forEach(effect => effect.cancel());
    effects = [];
    frames.forEach(frame => frame.classList.remove('frame-outgoing', 'frame-incoming'));
    root.classList.remove('is-frame-transitioning', 'is-frame-blurring');
    updateTouchAction();
    window.dispatchEvent(new Event('framechange'));
  };
  const interrupt = (event: Event) => {
    clearTimeout(boundaryTimer);
    // An interruption must not leave an eased transition between two frames.
    const stop = destination;
    cancel();
    if (stop) reveal(stop);
    boundNativeScroll();
    // Native anchor navigation must see the full document before its default scroll.
    if (event.type === 'click' && event.target instanceof Element) {
      const link = event.target.closest<HTMLAnchorElement>('a[href]');
      if (link) {
        releaseBoundary();
        const url = new URL(link.href);
        if (event instanceof MouseEvent && !event.button && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey
          && !link.hasAttribute('download') && (!link.target || link.target === '_self')
          && url.origin === location.origin && url.pathname === location.pathname && url.search === location.search) {
          select();
          nativeNavigation = true;
        }
      }
    }
  };
  const reveal = (stop: FrameStop) => {
    select(stop);
    window.scrollTo({ top: targetPosition(stop), behavior: 'instant' });
    window.dispatchEvent(new Event('framechange'));
  };
  const settleScroll = () => {
    clearTimeout(boundaryTimer);
    if (!scrollPending || activeTouches || (supportsScrollEnd && scrollInProgress)
      || destination || resizeFrame || !available()) return;
    // Wheel momentum belongs to one gesture until the existing 240 ms threshold passes.
    const wheelWait = 260 - (performance.now() - lastWheelTime);
    if (wheelWait > 0) { boundaryTimer = window.setTimeout(settleScroll, wheelWait); return; }
    scrollPending = false;
    scrollInProgress = false;
    const explicitNavigation = nativeNavigation;
    nativeNavigation = false;
    if (!selected) rememberPosition();
    // A native gesture can enter a region without ever revealing its recorded stop.
    if (!explicitNavigation && selected && Math.abs(scrollY - targetPosition(selected)) > 1) reveal(selected);
    boundNativeScroll();
  };
  const scheduleScrollSettlement = () => {
    clearTimeout(boundaryTimer);
    if (scrollPending) boundaryTimer = window.setTimeout(settleScroll, 160);
  };
  const frameDuration = 800;
  const blurTo = async (source: HTMLElement, stop: FrameStop, onComplete?: () => void, duration = frameDuration) => {
    const currentRevision = revision;
    const target = frames[stop.index];
    const active = () => currentRevision === revision && available();
    root.classList.add('is-frame-blurring');
    try {
      // Give incoming photos a short head start without delaying navigation indefinitely.
      let timeout = 0;
      await Promise.race([
        Promise.all([...target.querySelectorAll('img')].filter(image => !image.closest('[hidden]')).map(async image => {
          image.loading = 'eager';
          try { await image.decode(); } catch { /* A missing image must not block navigation. */ }
        })),
        new Promise(resolve => { timeout = window.setTimeout(resolve, 300); }),
      ]);
      clearTimeout(timeout);
      if (!active()) return;
      // Keep the outgoing frame visually still while the document moves to its target.
      const shift = targetPosition(stop) - scrollY;
      const outgoing = frames.filter(frame => {
        if (frame === target) return false;
        const bounds = frame.getBoundingClientRect();
        return frame === source || (bounds.bottom > 0 && bounds.top < innerHeight);
      });
      outgoing.forEach(frame => frame.classList.add('frame-outgoing'));
      target.classList.add('frame-incoming');
      const timing: KeyframeAnimationOptions = { duration, easing: 'ease-in-out', fill: 'both' };
      effects.push(...outgoing.map(frame => frame.animate([
        { opacity: 1, filter: 'blur(0px)', transform: `translateY(${shift}px)` },
        { opacity: 0, filter: 'blur(12px)', transform: `translateY(${shift}px)` },
      ], timing)));
      effects.push(target.animate([
        { opacity: 0, filter: 'blur(12px)' },
        { opacity: 1, filter: 'blur(0px)' },
      ], timing));
      reveal(stop);
      await Promise.all(effects.map(effect => effect.finished));
    } catch {
      if (active()) reveal(stop);
    } finally {
      if (currentRevision === revision) {
        const completed = active();
        cancel();
        boundNativeScroll();
        if (completed) onComplete?.();
      }
    }
  };
  const advance = (direction: number) => {
    if (destination || !available()) return;
    const bounds = frameBounds();
    if (blocksCategoryChange(bounds, scrollY, direction) || !controlsGesture(bounds, scrollY, direction)) return;
    const footerStop = footerJump(bounds, scrollY, direction);
    const stop = footerStop ?? nextFrameStop(bounds, scrollY, viewportHeight, direction);
    if (!stop) return;
    releaseBoundary();
    const origin = scrollY;
    const start = performance.now();
    destination = stop;
    root.classList.add('is-frame-transitioning');
    window.scrollTo({ top: origin, behavior: 'instant' });
    let sourceIndex = 0;
    bounds.forEach((frame, index) => { if (frame.top <= origin + 2) sourceIndex = index; });
    const source = frames[sourceIndex];
    if (footerStop?.index === footerIndex && source.hasAttribute('data-region')) {
      previousCategory = { index: sourceIndex, offset: Math.max(0, origin - bounds[sourceIndex].top) };
    }
    const sourceBounds = source.getBoundingClientRect();
    const coversViewport = sourceBounds.top <= 2 && sourceBounds.bottom >= innerHeight - 2;
    // A partial outgoing frame cannot cover the viewport during a crossfade.
    if (coversViewport && source !== frames[stop.index] && !source.matches('.hero-section') && !frames[stop.index].matches('.hero-section') && !reducedMotion.matches) {
      void blurTo(source, stop);
      return;
    }
    const tick = (time: number) => {
      if (!available()) { cancel(); return; }
      const progress = reducedMotion.matches ? 1 : Math.min(1, (time - start) / frameDuration);
      const eased = progress < .5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
      window.scrollTo({ top: origin + (targetPosition(stop) - origin) * eased, behavior: 'instant' });
      if (progress < 1) animation = requestAnimationFrame(tick);
      else { select(stop); cancel(); boundNativeScroll(); }
    };
    animation = requestAnimationFrame(tick);
  };

  document.addEventListener('wheel', event => {
    lastWheelTime = performance.now();
    clearTimeout(boundaryTimer);
    if (!supportsScrollEnd || !scrollInProgress) scheduleScrollSettlement();
    if (event.ctrlKey || event.metaKey || zoomed()) { cancel(); select(); releaseBoundary(); return; }
    if (main.inert) { wheel.consume(performance.now()); return; }
    if (event.defaultPrevented) { wheel.consume(performance.now()); return; }
    if (excluded(event.target)) return;
    if (nativeNavigation || !selected) { nativeNavigation = false; rememberPosition(); }
    if (!boundaryEnabled) boundNativeScroll();
    const dx = event.shiftKey && !event.deltaX ? event.deltaY : event.deltaX;
    const dy = event.shiftKey ? 0 : event.deltaY;
    const vertical = Math.abs(dy) > Math.abs(dx);
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1;
    const direction = Math.sign(dy);
    const nested = canScrollInside(event.target, direction);
    const eligible = vertical && !nested;
    if (eligible && scrollFooterBy(dy * unit)) {
      if (event.cancelable) event.preventDefault();
      return;
    }
    if (footerScrollSource !== undefined) {
      // Preserve the native horizontal gallery while the alternate scroll path is open.
      return;
    }
    const bounds = frameBounds();
    if (eligible && blocksCategoryChange(bounds, scrollY, direction)) {
      wheel.consume(performance.now());
      if (event.cancelable) event.preventDefault();
      return;
    }
    const allowFrame = controlsGesture(bounds, scrollY, direction);
    const contain = !nested && Boolean(selected || destination);
    const gesture = wheel.update(dy * unit, performance.now(), Boolean(destination), eligible, allowFrame, contain);
    if (!gesture.managed) {
      if (eligible) select();
      return;
    }
    if (!vertical) {
      // Keep native fallback lists usable without moving an enhanced card slot.
      if (dy && event.cancelable) {
        event.preventDefault();
        const scroller = horizontalScroller(event.target);
        if (scroller && !scroller.closest('.destination-deck.is-enhanced')) scroller.scrollLeft += dx * unit;
      }
      return;
    }
    if (event.cancelable) event.preventDefault();
    if (gesture.direction) advance(gesture.direction);
  }, { passive: false });

  document.addEventListener('touchstart', event => {
    clearTimeout(boundaryTimer);
    activeTouches = event.touches.length;
    touch = undefined;
    if (event.touches.length !== 1) { cancel(); select(); releaseBoundary(); return; }
    if (zoomed() || excluded(event.target)) return;
    if (!main.inert && (nativeNavigation || !selected)) { nativeNavigation = false; rememberPosition(); }
    if (!boundaryEnabled) boundNativeScroll();
    const point = event.touches[0];
    // A background gesture begun while the menu closes must stay consumed after unlock.
    touch = { x: point.clientX, y: point.clientY, position: scrollY, axis: null, consumed: Boolean(destination) || main.inert, native: false, contained: Boolean(selected || destination), horizontal: Boolean(horizontalScroller(event.target)) };
  }, { passive: true });
  document.addEventListener('touchmove', event => {
    activeTouches = event.touches.length;
    if (!touch || zoomed()) return;
    if (event.touches.length !== 1) { touch = undefined; cancel(); select(); releaseBoundary(); return; }
    if (main.inert) touch.consumed = true;
    const dx = touch.x - event.touches[0].clientX;
    const dy = touch.y - event.touches[0].clientY;
    if (!touch.axis && Math.max(Math.abs(dx), Math.abs(dy)) >= 8) {
      if (touch.contained) {
        if (touch.horizontal && Math.abs(dx) > Math.abs(dy)) touch.axis = 'x';
        else if (Math.abs(dy) >= 8) touch.axis = 'y';
      } else touch.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (touch.axis) {
        const bounds = frameBounds();
        const direction = Math.sign(dy);
        touch.native = canScrollInside(event.target, direction) || (!touch.consumed
          && !blocksCategoryChange(bounds, touch.position, direction)
          && !controlsGesture(bounds, touch.position, direction));
      }
    }
    if (touch.axis !== 'y') return;
    const y = event.touches[0].clientY;
    if (!touch.consumed && !canScrollInside(event.target, Math.sign(dy)) && scrollFooterBy((touch.footerY ?? touch.y) - y)) {
      touch.footerY = y;
      if (event.cancelable) event.preventDefault();
      return;
    }
    if (touch.native) { select(); return; }
    // CSS can already prevent native panning, making the event non-cancelable.
    if (event.cancelable) event.preventDefault();
    if (!touch.consumed && Math.abs(dy) >= 40) {
      touch.consumed = true;
      advance(Math.sign(dy));
    }
  }, { passive: false });
  const endTouch = (event: TouchEvent) => {
    activeTouches = event.touches.length;
    touch = undefined;
    if (!activeTouches) {
      boundNativeScroll();
      if (!supportsScrollEnd || !scrollInProgress) scheduleScrollSettlement();
    }
  };
  document.addEventListener('touchend', endTouch, { passive: true });
  document.addEventListener('touchcancel', endTouch, { passive: true });

  // Explicit frame links reuse the crossfade without scrolling through intervening screens.
  document.addEventListener('click', event => {
    interrupt(event);
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !available()) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[data-frame-link]') : null;
    if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
    const url = new URL(link.href);
    if (url.origin !== location.origin || url.pathname !== location.pathname || url.search !== location.search) return;
    const index = frames.findIndex(frame => `#${frame.id}` === url.hash);
    if (index >= 0) clearFooterScroll();
    const source = link.closest<HTMLElement>('.screen-frame');
    if (index < 0 || !source || source === frames[index]) return;
    event.preventDefault();
    if (url.href !== location.href) {
      const state = { ...history.state };
      delete state.frameLinkOrigin;
      // The origin entry can have a fragment for a different frame.
      const frameLinkOrigin = { id: source.id, offset: -source.getBoundingClientRect().top };
      history.replaceState({ ...state, frameLinkOrigin }, '');
      history.pushState(state, '', url);
    }
    if (index === footerIndex && source.hasAttribute('data-region')) {
      const from = frames.indexOf(source);
      previousCategory = { index: from, offset: Math.max(0, -frameContents[from].getBoundingClientRect().top) };
    }
    const stop: FrameStop = { index, offset: 0 };
    destination = stop;
    root.classList.add('is-frame-transitioning');
    wheel.consume(performance.now());
    const target = frames[index];
    const betweenCategories = source.hasAttribute('data-region') && target.hasAttribute('data-region');
    const heading = target.querySelector<HTMLElement>('[data-frame-heading]');
    const focusContent = () => (heading ?? main).focus({ preventScroll: true });
    if (reducedMotion.matches || event.detail === 0) {
      reveal(stop);
      cancel();
      boundNativeScroll();
      focusContent();
    } else void blurTo(source, stop, focusContent, betweenCategories || !heading ? frameDuration : 240);
  }, { capture: true });
  // Focus navigation and history always take priority over a gesture or frame link.
  document.addEventListener('keydown', event => {
    if (main.inert || event.defaultPrevented || excluded(event.target)) return;
    const direction = event.key === 'ArrowDown' || event.key === 'PageDown' ? 1
      : event.key === 'ArrowUp' || event.key === 'PageUp' ? -1
      : event.key === ' ' && !(event.target instanceof Element && event.target.closest('button')) ? event.shiftKey ? -1 : 1 : 0;
    if (direction && available() && !event.ctrlKey && !event.metaKey && !event.altKey
      && !canScrollInside(event.target, direction)
      && scrollFooterBy(direction * (event.key.startsWith('Arrow') ? 64 : viewportHeight * .85))) {
      event.preventDefault();
      return;
    }
    if (direction && available() && !event.ctrlKey && !event.metaKey && !event.altKey
      && !canScrollInside(event.target, direction) && blocksCategoryChange(frameBounds(), scrollY, direction)) {
      event.preventDefault();
      return;
    }
    if ((nativeBoundary || (selected && (frames[selected.index].hasAttribute('data-region') || selected.index === footerIndex))) && direction && available() && !excluded(event.target) && !event.ctrlKey && !event.metaKey && !event.altKey
      && (destination || controlsGesture(frameBounds(), scrollY, direction))) {
      event.preventDefault();
      if (!event.repeat) advance(direction);
      return;
    }
    interrupt(event);
    if (direction || event.key === 'Tab' || event.key === 'Home' || event.key === 'End') {
      select();
      nativeNavigation = true;
      releaseBoundary();
    }
  });
  document.addEventListener('focusin', event => {
    clearTimeout(boundaryTimer);
    scrollPending = false;
    if (!(event.target instanceof Element)) return;
    const frame = event.target.closest<HTMLElement>('.screen-frame');
    if (footerScrollSource !== undefined) {
      if (frame === frames[footerScrollSource] || frame === frames[footerIndex]) return;
      clearFooterScroll();
    }
    if (frame && frame.dataset.frameScroll !== 'native') {
      releaseBoundary();
      // Scrolling a link between pointerdown and click can cancel its activation.
      if (event.target.matches('a:not(:focus-visible)')) return;
      const index = frames.indexOf(frame);
      const footer = event.target.closest('footer');
      const target = footer && footer.offsetHeight <= innerHeight ? footer : event.target;
      const bottom = target.getBoundingClientRect().bottom - frame.getBoundingClientRect().top;
      reveal({ index, offset: Math.max(0, bottom - innerHeight + 24) });
    } else {
      if (frame) select();
      boundNativeScroll();
    }
  });
  document.addEventListener('pointerdown', event => { if (event.pointerType === 'mouse') interrupt(event); });
  const restoreNavigation = () => {
    clearFooterScroll();
    clearTimeout(boundaryTimer);
    cancel();
    select();
    nativeNavigation = true;
    releaseBoundary();
    cancelAnimationFrame(historyFrame);
    historyFrame = requestAnimationFrame(() => {
      historyFrame = 0;
      const origin = history.state?.frameLinkOrigin;
      if (origin) {
        const frame = frames.find(frame => frame.id === origin.id);
        if (frame && Number.isFinite(origin.offset)) {
          window.scrollTo({ top: scrollY + frame.getBoundingClientRect().top + origin.offset, behavior: 'instant' });
        }
        // Subsequent traversals can use the browser's saved position again.
        const state = { ...history.state };
        delete state.frameLinkOrigin;
        history.replaceState(state, '');
      }
      nativeNavigation = false;
      rememberPosition();
      boundNativeScroll();
    });
  };
  browserNavigation?.addEventListener('navigate', event => {
    const { destination, hashChange, navigationType } = event as Event & {
      destination: { sameDocument: boolean };
      hashChange: boolean;
      navigationType: string;
    };
    // Remove the clip before the browser computes the restored scroll position.
    if (destination.sameDocument && (hashChange || navigationType === 'traverse')) releaseBoundary();
  });
  window.addEventListener('hashchange', restoreNavigation);
  window.addEventListener('popstate', restoreNavigation);
  window.addEventListener('pagehide', () => { clearFooterScroll(); activeTouches = 0; scrollInProgress = false; cancel(); select(); releaseBoundary(); });
  window.addEventListener('pageshow', event => requestAnimationFrame(() => {
    if (event.persisted || restoringHistory || !beyondBoundary(fragmentTarget())) boundNativeScroll();
    rememberPosition();
  }));
  window.addEventListener('scroll', () => {
    if (footerScrollSource !== undefined) return;
    clearTimeout(boundaryTimer);
    scrollPending = true;
    scrollInProgress = true;
    updateTouchAction();
    if (!supportsScrollEnd) scheduleScrollSettlement();
  }, { passive: true });
  document.addEventListener('scrollend', event => {
    if (event.target !== document) return;
    if (footerScrollSource !== undefined) {
      if (frameContents[footerScrollSource].getBoundingClientRect().top >= -1) {
        clearFooterScroll();
        rememberPosition();
      }
      return;
    }
    scrollInProgress = false;
    settleScroll();
  });
  const resize = (force = false) => {
    if (zoomed()) return;
    if (footerScrollSource !== undefined) { viewportHeight = readViewportHeight(); viewportWidth = innerWidth; return; }
    const height = readViewportHeight();
    // Browser controls change the visible viewport, not the stable page dimensions.
    if (!force && innerWidth === viewportWidth && Math.abs(height - viewportHeight) < 1) return;
    viewportWidth = innerWidth;
    viewportHeight = height;
    clearTimeout(boundaryTimer);
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = 0;
      if (zoomed()) return;
      const stop = destination ?? (!activeTouches && !scrollInProgress ? selected : undefined);
      if (destination) cancel();
      if (stop) reveal(stop);
      if (boundaryEnabled || stop) boundNativeScroll();
      updateTouchAction();
      if (!supportsScrollEnd || !scrollInProgress) scheduleScrollSettlement();
    });
  };
  window.addEventListener('resize', () => resize());
  let wasZoomed = zoomed();
  root.classList.toggle('is-frame-zoomed', wasZoomed);
  window.visualViewport?.addEventListener('resize', () => {
    const isZoomed = zoomed();
    root.classList.toggle('is-frame-zoomed', isZoomed);
    if (isZoomed) { cancel(); select(); releaseBoundary(); }
    // Initial viewport sizing must not cap a pending direct fragment visit.
    else {
      resize(wasZoomed);
      if (wasZoomed) { rememberPosition(); boundNativeScroll(); }
    }
    wasZoomed = isZoomed;
  });
  reducedMotion.addEventListener('change', () => {
    const stop = destination;
    const pending = scrollPending;
    cancel();
    if (stop) reveal(stop);
    else { scrollPending = pending; if (!supportsScrollEnd || !scrollInProgress) scheduleScrollSettlement(); }
    boundNativeScroll();
  });
  const restoringHistory = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'back_forward';
  if (!restoringHistory && !beyondBoundary(fragmentTarget())) boundNativeScroll();
  updateTouchAction();
  const layoutObserver = new ResizeObserver(() => {
    if (boundaryEnabled || selected || destination) resize(true);
  });
  frames.forEach(frame => layoutObserver.observe(frame));
  document.fonts.ready.then(() => { if (boundaryEnabled) boundNativeScroll(); rememberPosition(); });
}
