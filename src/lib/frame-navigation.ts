export interface FrameBounds { top: number; height: number; nativeScroll?: boolean; stopAfter?: boolean; category?: boolean }
export interface FrameStop { index: number; offset: number | 'end' }

export function isViewportZoomed(scale: number): boolean {
  // Mobile browsers can report a scale slightly above 1 at the default zoom.
  return scale > 1.01;
}

export function restingFrameStop(frames: FrameBounds[], position: number, viewport: number): FrameStop | undefined {
  if (!frames.length) return;
  let index = 0;
  frames.forEach((frame, candidate) => { if (frame.top <= position + 2) index = candidate; });
  const frame = frames[index];
  if (frame.nativeScroll) return;
  return { index, offset: Math.max(0, Math.min(position - frame.top, frame.height - viewport)) };
}

export function nextFrameStop(frames: FrameBounds[], position: number, viewport: number, direction: number): FrameStop | undefined {
  if (!frames.length || !direction) return;
  let index = 0;
  for (let i = 0; i < frames.length; i++) {
    if (frames[i].top <= position + 2) index = i;
  }
  const frame = frames[index];
  const offset = Math.max(0, position - frame.top);
  const end = Math.max(0, frame.height - viewport);
  if (direction > 0) {
    if (offset < end - 2) return { index, offset: Math.min(end, offset + viewport * .85) };
    if (index < frames.length - 1) return { index: index + 1, offset: 0 };
  } else {
    if (offset > 2) return { index, offset: Math.max(0, offset - viewport * .85) };
    if (index > 0) return { index: index - 1, offset: 'end' };
  }
}

export function canControlFrameGesture(frames: FrameBounds[], position: number, viewport: number, direction: number): boolean {
  if (!frames.length) return false;
  let index = 0;
  for (let i = 0; i < frames.length; i++) {
    if (frames[i].top <= position + 2) index = i;
  }
  const frame = frames[index];
  if (frame.nativeScroll) {
    const end = frame.top + Math.max(0, frame.height - viewport);
    return frame.stopAfter === true && direction > 0 && position >= end - 2
      && index < frames.length - 1 && !frames[index + 1].nativeScroll;
  }
  const stop = nextFrameStop(frames, position, viewport, direction);
  // Partial screens at native boundaries should not be pulled back into alignment.
  if (stop?.index === index && frame.height <= viewport + 2 && position > frame.top + 2
    && [frames[index - 1], frames[index + 1]].some(neighbor => neighbor?.nativeScroll && !neighbor.stopAfter)) return false;
  return !stop || !frames[stop.index].nativeScroll || frames[stop.index].stopAfter === true;
}

// A gesture may read inside a tall category, but category changes require a link.
export function requiresCategoryControl(frames: FrameBounds[], position: number, viewport: number, direction: number): boolean {
  const current = restingFrameStop(frames, position, viewport);
  if (!current || !direction || !frames[current.index].category) return false;
  const next = nextFrameStop(frames, position, viewport, direction);
  if (next?.index === current.index) return false;
  // Keep the return from the first category to the home introduction native.
  if (direction < 0 && frames[current.index].stopAfter && frames[current.index - 1]?.nativeScroll) return false;
  return true;
}

// Scrolling past a category's reading edge skips the other categories.
export function categoryFooterStop(frames: FrameBounds[], position: number, viewport: number,
  direction: number, footerIndex: number, previousCategory?: FrameStop): FrameStop | undefined {
  if (!frames[footerIndex] || !direction) return;
  const current = restingFrameStop(frames, position, viewport);
  if (!current) return;
  const normal = nextFrameStop(frames, position, viewport, direction);
  if (normal?.index === current.index) return;
  if (direction > 0 && frames[current.index].category) return { index: footerIndex, offset: 0 };
  if (direction < 0 && current.index === footerIndex && previousCategory && frames[previousCategory.index]?.category) return previousCategory;
}

// Trackpad momentum belongs to the same gesture until the wheel goes quiet.
export class WheelGesture {
  private lastEvent = -Infinity;
  private amount = 0;
  private consumed = false;
  private managed = false;

  consume(time: number) {
    this.lastEvent = time;
    this.amount = 0;
    this.consumed = true;
    this.managed = true;
  }

  update(delta: number, time: number, busy: boolean, eligible: boolean, allowFrame = true, contain = false) {
    if (time - this.lastEvent > 240) {
      this.amount = 0;
      this.consumed = busy;
      this.managed = (eligible || contain) && (busy || allowFrame);
    }
    this.lastEvent = time;
    if (!eligible) this.consumed = true;
    // A horizontal start in a controlled area must not release later vertical momentum.
    const managed = this.managed && (eligible || contain);
    if (!managed || this.consumed) return { managed, direction: 0 };
    if (Math.sign(delta) !== Math.sign(this.amount)) this.amount = 0;
    this.amount += delta;
    if (Math.abs(this.amount) < 24) return { managed: true, direction: 0 };
    this.consumed = true;
    return { managed: true, direction: Math.sign(this.amount) };
  }
}
