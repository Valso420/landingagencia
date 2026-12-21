import assert from 'node:assert/strict';
import test from 'node:test';
import { canControlFrameGesture, categoryFooterStop, isViewportZoomed, nextFrameStop, requiresCategoryControl, restingFrameStop, WheelGesture, type FrameBounds } from '../src/lib/frame-navigation';

test('viewport scale rounding does not disable frame navigation at default zoom', () => {
  for (const scale of [1, 1.0000001192092896, 1.0000009536743164, 1.001]) {
    assert.equal(isViewportZoomed(scale), false);
  }
});

test('intentional zoom retains native panning', () => {
  for (const scale of [1.05, 1.25, 2, 3]) {
    assert.equal(isViewportZoomed(scale), true);
  }
});

test('a long momentum stream advances only once, including after the transition ends', () => {
  const gesture = new WheelGesture();
  const directions: number[] = [];
  for (let time = 0; time <= 2_000; time += 40) {
    const result = gesture.update(30, time, time > 0 && time < 800, true);
    assert.equal(result.managed, true);
    if (result.direction) directions.push(result.direction);
  }
  assert.deepEqual(directions, [1]);
});

test('a new gesture after a quiet interval can advance again in either direction', () => {
  const gesture = new WheelGesture();
  assert.equal(gesture.update(40, 0, false, true).direction, 1);
  assert.equal(gesture.update(40, 100, true, true).direction, 0);
  assert.equal(gesture.update(40, 1_000, false, true).direction, 1);
  assert.equal(gesture.update(-40, 2_000, false, true).direction, -1);
});

test('a gesture that starts during a transition is discarded instead of queued', () => {
  const gesture = new WheelGesture();
  for (let time = 0; time <= 1_400; time += 100) {
    assert.deepEqual(gesture.update(50, time, time < 800, true), {
      managed: true,
      direction: 0,
    });
  }
  assert.equal(gesture.update(50, 2_000, false, true).direction, 1);
});

test('wheel momentum from a locked menu is consumed after the page unlocks', () => {
  const gesture = new WheelGesture();
  for (const time of [0, 50, 100, 150]) gesture.consume(time);
  for (const time of [200, 250, 300, 350]) {
    assert.deepEqual(gesture.update(50, time, false, true), { managed: true, direction: 0 });
  }
  assert.deepEqual(gesture.update(50, 650, false, true), { managed: true, direction: 1 });
});

test('menu locking consumes an earlier native horizontal stream too', () => {
  const gesture = new WheelGesture();
  assert.deepEqual(gesture.update(20, 0, false, false), { managed: false, direction: 0 });
  gesture.consume(50);
  assert.deepEqual(gesture.update(50, 100, false, true), { managed: true, direction: 0 });
  assert.deepEqual(gesture.update(-50, 400, false, true), { managed: true, direction: -1 });
});

test('an ineligible horizontal or nested gesture remains native for its whole stream', () => {
  const gesture = new WheelGesture();
  assert.deepEqual(gesture.update(60, 0, false, false), { managed: false, direction: 0 });
  for (const time of [100, 200, 300]) {
    assert.deepEqual(gesture.update(60, time, false, true), { managed: false, direction: 0 });
  }
  assert.deepEqual(gesture.update(60, 1_000, false, true), { managed: true, direction: 1 });
});

test('small movements and a direction change do not cause accidental navigation', () => {
  const gesture = new WheelGesture();
  for (const [time, delta] of [[0, 3], [40, 3], [80, 3], [120, -3], [160, -3]] as const) {
    assert.equal(gesture.update(delta, time, false, true).direction, 0);
  }
  assert.equal(gesture.update(-40, 200, false, true).direction, -1);
});

test('switching to horizontal scrolling releases the event without allowing another frame advance', () => {
  const gesture = new WheelGesture();
  assert.equal(gesture.update(40, 0, false, true).direction, 1);
  assert.deepEqual(gesture.update(5, 100, true, false), { managed: false, direction: 0 });
  assert.deepEqual(gesture.update(40, 200, true, true), { managed: true, direction: 0 });
});

test('a diagonal wheel start in a contained frame cannot become native vertical scrolling', () => {
  const gesture = new WheelGesture();
  assert.deepEqual(gesture.update(20, 0, false, false, true, true), { managed: true, direction: 0 });
  for (const time of [30, 100, 200, 300]) {
    assert.deepEqual(gesture.update(200, time, false, true, true, true), { managed: true, direction: 0 });
  }
  assert.deepEqual(gesture.update(50, 600, false, true, true, true), { managed: true, direction: 1 });
});

test('pure horizontal wheel events in contained frames never request a frame advance', () => {
  const gesture = new WheelGesture();
  for (const time of [0, 100, 200, 500]) {
    assert.deepEqual(gesture.update(0, time, false, false, true, true), { managed: true, direction: 0 });
  }
});

test('a contained vertical gesture advances once through diagonal changes and momentum', () => {
  const gesture = new WheelGesture();
  assert.deepEqual(gesture.update(40, 0, false, true, true, true), { managed: true, direction: 1 });
  assert.deepEqual(gesture.update(20, 100, true, false, true, true), { managed: true, direction: 0 });
  for (let time = 200; time <= 1_200; time += 100) {
    assert.deepEqual(gesture.update(-50, time, time < 800, true, true, true), { managed: true, direction: 0 });
  }
  assert.deepEqual(gesture.update(-50, 1_500, false, true, true, true), { managed: true, direction: -1 });
});

test('containment does not capture a gesture that began in a native section', () => {
  const gesture = new WheelGesture();
  assert.deepEqual(gesture.update(50, 0, false, true, false, false), { managed: false, direction: 0 });
  assert.deepEqual(gesture.update(20, 100, false, false, true, true), { managed: false, direction: 0 });
  assert.deepEqual(gesture.update(200, 200, false, true, true, true), { managed: false, direction: 0 });
  assert.deepEqual(gesture.update(50, 500, false, true, true, true), { managed: true, direction: 1 });
});

test('a contained gesture begun during a transition remains consumed after it finishes', () => {
  const gesture = new WheelGesture();
  assert.deepEqual(gesture.update(20, 0, true, false, true, true), { managed: true, direction: 0 });
  for (let time = 100; time <= 1_000; time += 100) {
    assert.deepEqual(gesture.update(50, time, time < 800, true, true, true), { managed: true, direction: 0 });
  }
  assert.deepEqual(gesture.update(50, 1_300, false, true, true, true), { managed: true, direction: 1 });
});

test('containment still requires an allowed frame or an active transition', () => {
  const gesture = new WheelGesture();
  assert.deepEqual(gesture.update(20, 0, false, false, false, true), { managed: false, direction: 0 });
  assert.deepEqual(gesture.update(50, 100, false, true, false, true), { managed: false, direction: 0 });
  assert.deepEqual(gesture.update(20, 400, true, false, false, true), { managed: true, direction: 0 });
});

test('menu-consumed diagonal momentum remains contained after unlocking', () => {
  const gesture = new WheelGesture();
  assert.deepEqual(gesture.update(20, 0, false, false, false), { managed: false, direction: 0 });
  gesture.consume(50);
  assert.deepEqual(gesture.update(20, 100, false, false, true, true), { managed: true, direction: 0 });
  assert.deepEqual(gesture.update(200, 200, false, true, true, true), { managed: true, direction: 0 });
  assert.deepEqual(gesture.update(50, 500, false, true, true, true), { managed: true, direction: 1 });
});

test('native home sections keep entry and exit native while neighboring destinations are controlled', () => {
  const viewport = 800;
  const frames: FrameBounds[] = [
    { top: 0, height: viewport, nativeScroll: true },
    { top: 800, height: viewport, nativeScroll: true },
    { top: 1_600, height: viewport },
    { top: 2_400, height: viewport },
    { top: 3_200, height: viewport },
    { top: 4_000, height: viewport, nativeScroll: true },
  ];
  for (const [position, direction, controlled] of [
    [0, 1, false],
    [800, 1, false],
    [1_600, -1, false],
    [1_600, 1, true],
    [2_400, -1, true],
    [2_400, 1, true],
    [3_200, -1, true],
    [3_200, 1, false],
    [4_000, -1, false],
  ] as const) {
    assert.equal(canControlFrameGesture(frames, position, viewport, direction), controlled, `${position}, ${direction}`);
  }
});

test('resting after native entry aligns a destination that fits the viewport', () => {
  const viewport = 808;
  const frames: FrameBounds[] = [
    { top: 0, height: viewport, nativeScroll: true },
    { top: 808, height: viewport, nativeScroll: true },
    { top: 1_616, height: viewport },
    { top: 2_424, height: viewport },
  ];
  assert.deepEqual(restingFrameStop(frames, 1_755, viewport), { index: 2, offset: 0 });
  assert.deepEqual(restingFrameStop(frames, 1_616, viewport), { index: 2, offset: 0 });
  assert.deepEqual(restingFrameStop(frames, 2_600, viewport), { index: 3, offset: 0 });
});

test('resting within native home sections leaves their reading position free', () => {
  const viewport = 808;
  const frames: FrameBounds[] = [
    { top: 0, height: viewport, nativeScroll: true },
    { top: 808, height: viewport, nativeScroll: true },
    { top: 1_616, height: viewport },
  ];
  for (const position of [0, 300, 808, 1_200, 1_600]) {
    assert.equal(restingFrameStop(frames, position, viewport), undefined, `Native position ${position} must not align.`);
  }
});

test('resting in a tall destination preserves the current reading portion', () => {
  const viewport = 800;
  const frames: FrameBounds[] = [
    { top: 0, height: viewport, nativeScroll: true },
    { top: 800, height: 1_800 },
    { top: 2_600, height: viewport },
  ];
  assert.deepEqual(restingFrameStop(frames, 800, viewport), { index: 1, offset: 0 });
  assert.deepEqual(restingFrameStop(frames, 1_200, viewport), { index: 1, offset: 400 });
  assert.deepEqual(restingFrameStop(frames, 1_800, viewport), { index: 1, offset: 1_000 });
  assert.deepEqual(restingFrameStop(frames, 2_200, viewport), { index: 1, offset: 1_000 });
  assert.deepEqual(restingFrameStop(frames, 2_600, viewport), { index: 2, offset: 0 });
});

test('resting a short or single-screen destination cannot produce a negative offset', () => {
  assert.deepEqual(restingFrameStop([{ top: 0, height: 600 }], 0, 800), { index: 0, offset: 0 });
  assert.deepEqual(restingFrameStop([{ top: 0, height: 800 }], 0, 800), { index: 0, offset: 0 });
  assert.equal(restingFrameStop([], 0, 800), undefined);
});

test('partial short destination frames at native boundaries do not capture reverse scrolling', () => {
  const viewport = 750;
  const frames: FrameBounds[] = [
    { top: 0, height: viewport, nativeScroll: true },
    { top: 750, height: viewport, nativeScroll: true },
    { top: 1_500, height: viewport },
    { top: 2_250, height: viewport },
    { top: 3_000, height: viewport },
    { top: 3_750, height: viewport, nativeScroll: true },
  ];
  for (const index of [2, 4]) {
    for (const offset of [120, 200, 400]) {
      const position = frames[index].top + offset;
      assert.deepEqual(nextFrameStop(frames, position, viewport, -1), { index, offset: 0 });
      assert.equal(canControlFrameGesture(frames, position, viewport, -1), false, `${index}, ${offset}`);
    }
  }
  assert.equal(canControlFrameGesture(frames, 1_500, viewport, 1), true);
  assert.equal(canControlFrameGesture(frames, 3_000, viewport, -1), true);
  assert.equal(canControlFrameGesture(frames, 2_370, viewport, -1), true, 'An interior destination keeps its alignment behavior.');
});

test('a marked native section enables its controlled exit only at the bottom edge', () => {
  const viewport = 800;
  const frames: FrameBounds[] = [
    { top: 0, height: viewport, nativeScroll: true },
    { top: 800, height: viewport, nativeScroll: true, stopAfter: true },
    { top: 1_600, height: viewport },
  ];
  for (const position of [0, 400, 797]) {
    assert.equal(canControlFrameGesture(frames, position, viewport, 1), false);
  }
  for (const position of [798, 800]) {
    assert.equal(canControlFrameGesture(frames, position, viewport, 1), true);
    assert.deepEqual(nextFrameStop(frames, position, viewport, 1), { index: 2, offset: 0 });
  }
  assert.equal(canControlFrameGesture(frames, 800, viewport, -1), false);
  assert.equal(canControlFrameGesture(frames, 800, viewport, 0), false);
});

test('a tall marked native section remains readable before its controlled exit', () => {
  const viewport = 800;
  const frames: FrameBounds[] = [
    { top: 0, height: viewport, nativeScroll: true },
    { top: 800, height: 1_800, nativeScroll: true, stopAfter: true },
    { top: 2_600, height: viewport },
  ];
  for (const position of [800, 1_200, 1_797]) {
    assert.equal(canControlFrameGesture(frames, position, viewport, 1), false);
    assert.equal(canControlFrameGesture(frames, position, viewport, -1), false);
  }
  assert.equal(canControlFrameGesture(frames, 1_798, viewport, 1), true);
  assert.equal(canControlFrameGesture(frames, 1_800, viewport, 1), true);
  assert.deepEqual(nextFrameStop(frames, 1_800, viewport, 1), { index: 2, offset: 0 });
});

test('returning from a controlled frame to a marked native section stays controlled', () => {
  const viewport = 800;
  const frames: FrameBounds[] = [
    { top: 0, height: viewport, nativeScroll: true, stopAfter: true },
    { top: 800, height: viewport },
    { top: 1_600, height: viewport },
  ];
  assert.equal(canControlFrameGesture(frames, 800, viewport, -1), true);
  assert.deepEqual(nextFrameStop(frames, 800, viewport, -1), { index: 0, offset: 'end' });
  for (const position of [920, 1_200]) {
    assert.equal(canControlFrameGesture(frames, position, viewport, -1), true);
    assert.deepEqual(nextFrameStop(frames, position, viewport, -1), { index: 1, offset: 0 });
  }
});

test('a native stop does not enable an exit without a following controlled frame', () => {
  const viewport = 800;
  const frame: FrameBounds = { top: 0, height: viewport, nativeScroll: true, stopAfter: true };
  assert.equal(canControlFrameGesture([frame], 0, viewport, 1), false);
  assert.equal(canControlFrameGesture([frame, { top: 800, height: viewport, nativeScroll: true }], 0, viewport, 1), false);
});

test('native wheel momentum reaching a marked stop waits for a new gesture', () => {
  const viewport = 800;
  const frames: FrameBounds[] = [
    { top: 0, height: viewport, nativeScroll: true },
    { top: 800, height: viewport, nativeScroll: true, stopAfter: true },
    { top: 1_600, height: viewport },
  ];
  const gesture = new WheelGesture();
  assert.deepEqual(gesture.update(50, 0, false, true, canControlFrameGesture(frames, 600, viewport, 1)), {
    managed: false, direction: 0,
  });
  const allowExit = canControlFrameGesture(frames, 800, viewport, 1);
  assert.equal(allowExit, true);
  for (const time of [100, 200, 300]) {
    assert.deepEqual(gesture.update(50, time, false, true, allowExit), { managed: false, direction: 0 });
  }
  assert.deepEqual(gesture.update(50, 600, false, true, allowExit), { managed: true, direction: 1 });
  for (let time = 700; time <= 1_800; time += 100) {
    assert.deepEqual(gesture.update(50, time, time < 1_400, true, true), { managed: true, direction: 0 });
  }
});

test('unmarked pages retain boundary consumption and empty pages remain native', () => {
  const frames: FrameBounds[] = [{ top: 0, height: 800 }, { top: 800, height: 800 }];
  assert.equal(canControlFrameGesture(frames, 0, 800, -1), true);
  assert.equal(canControlFrameGesture(frames, 800, 800, 1), true);
  assert.equal(canControlFrameGesture([], 0, 800, 1), false);
  assert.equal(canControlFrameGesture([{ top: 0, height: 800, nativeScroll: true }], 0, 800, -1), false);
});

test('tall controlled frames preserve interior reading before a native boundary', () => {
  const viewport = 800;
  const frames: FrameBounds[] = [
    { top: 0, height: viewport, nativeScroll: true },
    { top: viewport, height: 1_800 },
    { top: 2_600, height: viewport, nativeScroll: true },
  ];
  assert.equal(canControlFrameGesture(frames, 800, viewport, 1), true);
  assert.equal(canControlFrameGesture(frames, 1_480, viewport, 1), true);
  assert.equal(canControlFrameGesture(frames, 1_800, viewport, 1), false);
  assert.equal(canControlFrameGesture(frames, 1_800, viewport, -1), true);
  assert.equal(canControlFrameGesture(frames, 800, viewport, -1), false);
  assert.equal(canControlFrameGesture(frames, 920, viewport, -1), true, 'A tall boundary frame still allows reading its first portion.');
  assert.equal(canControlFrameGesture(frames, 2_000, viewport, -1), true);
  assert.deepEqual(nextFrameStop(frames, 2_000, viewport, -1), { index: 1, offset: 520 });
  frames[1].nativeScroll = true;
  assert.equal(canControlFrameGesture(frames, 1_480, viewport, 1), false);
});

test('a wheel burst begun on a native frame stays native when it enters destinations', () => {
  const gesture = new WheelGesture();
  assert.deepEqual(gesture.update(50, 0, false, true, false), { managed: false, direction: 0 });
  for (const time of [100, 200, 300]) {
    assert.deepEqual(gesture.update(50, time, false, true, true), { managed: false, direction: 0 });
  }
  assert.deepEqual(gesture.update(50, 600, false, true, true), { managed: true, direction: 1 });
});

test('controlled wheel momentum stays consumed at the native exit until a fresh gesture', () => {
  const gesture = new WheelGesture();
  assert.deepEqual(gesture.update(50, 0, false, true, true), { managed: true, direction: 1 });
  for (let time = 100; time <= 1_200; time += 100) {
    assert.deepEqual(gesture.update(50, time, time < 800, true, false), { managed: true, direction: 0 });
  }
  assert.deepEqual(gesture.update(50, 1_500, false, true, false), { managed: false, direction: 0 });
});

test('a fresh wheel burst during a transition stays consumed at a native exit after the transition ends', () => {
  const viewport = 800;
  const frames: FrameBounds[] = [
    { top: 0, height: viewport },
    { top: viewport, height: viewport },
    { top: viewport * 2, height: viewport, nativeScroll: true },
  ];
  const gesture = new WheelGesture();
  assert.deepEqual(gesture.update(50, 0, false, true, canControlFrameGesture(frames, 0, viewport, 1)), {
    managed: true, direction: 1,
  });
  const allowExit = canControlFrameGesture(frames, viewport, viewport, 1);
  assert.equal(allowExit, false);
  for (let time = 300; time <= 1_000; time += 100) {
    assert.deepEqual(gesture.update(50, time, time < 800, true, allowExit), { managed: true, direction: 0 });
  }
  assert.deepEqual(gesture.update(50, 1_300, false, true, allowExit), { managed: false, direction: 0 });
});

test('a menu-consumed burst remains captured over a native frame until the next gesture', () => {
  const gesture = new WheelGesture();
  assert.deepEqual(gesture.update(50, 0, false, true, false), { managed: false, direction: 0 });
  gesture.consume(50);
  for (const time of [100, 200, 300]) {
    assert.deepEqual(gesture.update(50, time, false, true, false), { managed: true, direction: 0 });
  }
  assert.deepEqual(gesture.update(50, 600, false, true, false), { managed: false, direction: 0 });
});

test('normal frames move one frame at a time and stop at the first and last frame', () => {
  const viewport = 800;
  const frames: FrameBounds[] = [
    { top: 0, height: viewport },
    { top: viewport, height: viewport },
    { top: viewport * 2, height: viewport },
  ];
  assert.deepEqual(nextFrameStop(frames, 0, viewport, 1), { index: 1, offset: 0 });
  assert.deepEqual(nextFrameStop(frames, viewport, viewport, 1), { index: 2, offset: 0 });
  assert.deepEqual(nextFrameStop(frames, viewport * 2, viewport, -1), { index: 1, offset: 'end' });
  assert.deepEqual(nextFrameStop(frames, viewport, viewport, -1), { index: 0, offset: 'end' });
  assert.equal(nextFrameStop(frames, 0, viewport, -1), undefined);
  assert.equal(nextFrameStop(frames, viewport * 2, viewport, 1), undefined);
  assert.equal(nextFrameStop(frames, viewport, viewport, 0), undefined);
});

test('empty and single-screen pages have no adjacent frame to navigate to', () => {
  for (const direction of [-1, 0, 1]) {
    assert.equal(nextFrameStop([], 0, 800, direction), undefined);
    assert.equal(nextFrameStop([{ top: 0, height: 800 }], 0, 800, direction), undefined);
  }
});

test('a tall frame is read in overlapping portions before advancing to the next frame', () => {
  const viewport = 800;
  const tallHeight = 1_800;
  const end = tallHeight - viewport;
  const frames: FrameBounds[] = [
    { top: 0, height: tallHeight },
    { top: tallHeight, height: viewport },
  ];
  let position = 0;
  const offsets = [position];
  for (let step = 0; step < 10; step++) {
    const stop = nextFrameStop(frames, position, viewport, 1);
    assert.ok(stop);
    if (stop.index === 1) {
      assert.equal(position, end, 'The bottom of the current frame must be visible before leaving it.');
      assert.equal(stop.offset, 0);
      break;
    }
    assert.equal(stop.index, 0);
    assert.equal(typeof stop.offset, 'number');
    const offset = stop.offset as number;
    assert.ok(offset > position && offset - position < viewport, 'Reading portions must advance with overlap.');
    assert.ok(offset <= end, 'Reading must not overshoot the bottom of the tall frame.');
    position = offset;
    offsets.push(position);
  }
  assert.equal(offsets.at(-1), end);
  assert.ok(offsets.length >= 3, 'Tall content must not be skipped in one move.');
  assert.deepEqual(nextFrameStop(frames, tallHeight, viewport, -1), { index: 0, offset: 'end' });
});

test('moving upward reads the remaining tall content before returning to the previous frame', () => {
  const viewport = 800;
  const frames: FrameBounds[] = [
    { top: 0, height: viewport },
    { top: viewport, height: 1_800 },
  ];
  let offset = 1_000;
  for (let step = 0; step < 10 && offset > 0; step++) {
    const stop = nextFrameStop(frames, viewport + offset, viewport, -1);
    assert.ok(stop);
    assert.equal(stop.index, 1);
    assert.equal(typeof stop.offset, 'number');
    const previousOffset = stop.offset as number;
    assert.ok(previousOffset >= 0 && previousOffset < offset);
    assert.ok(offset - previousOffset < viewport, 'Upward reading must preserve overlap.');
    offset = previousOffset;
  }
  assert.equal(offset, 0);
  assert.deepEqual(nextFrameStop(frames, viewport, viewport, -1), { index: 0, offset: 'end' });
});


test('category gestures do not switch categories or enter the footer', () => {
  const frames = [{top:0,height:800,category:true},{top:800,height:800,category:true},{top:1600,height:800}];
  assert.equal(requiresCategoryControl(frames,0,800,1),true);
  assert.equal(requiresCategoryControl(frames,800,800,-1),true);
  assert.equal(requiresCategoryControl(frames,800,800,1),true);
  assert.equal(requiresCategoryControl(frames,1600,800,-1),false);
});

test('category gestures still allow tall content and the home return', () => {
  const frames = [{top:0,height:800,nativeScroll:true},{top:800,height:1000,category:true,stopAfter:true},{top:1800,height:800,category:true}];
  assert.equal(requiresCategoryControl(frames,800,800,-1),false);
  assert.equal(requiresCategoryControl(frames,800,800,1),false);
  assert.equal(requiresCategoryControl(frames,1000,800,-1),false);
  assert.equal(requiresCategoryControl(frames,1000,800,1),true);
  assert.equal(requiresCategoryControl(frames,1800,800,-1),true);
});


test('vertical scrolling jumps from any category to the footer and returns to the same category', () => {
  const frames = [{top:0,height:800,category:true},{top:800,height:1000,category:true},{top:1800,height:900}];
  assert.deepEqual(categoryFooterStop(frames,0,800,1,2),{index:2,offset:0});
  assert.equal(categoryFooterStop(frames,800,800,1,2),undefined);
  assert.deepEqual(categoryFooterStop(frames,1000,800,1,2),{index:2,offset:0});
  assert.equal(categoryFooterStop(frames,1900,800,-1,2,{index:0,offset:0}),undefined);
  assert.deepEqual(categoryFooterStop(frames,1800,800,-1,2,{index:0,offset:0}),{index:0,offset:0});
  assert.deepEqual(categoryFooterStop(frames,1800,800,-1,2,{index:1,offset:200}),{index:1,offset:200});
});
