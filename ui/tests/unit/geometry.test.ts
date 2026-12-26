import { describe, expect, test } from 'vitest';
import {
  align,
  around,
  contains,
  keepInside,
  limitMove,
  linesOf,
  resize,
  resizeLocked,
  round,
  setSize,
  smallestSide,
  snapMove,
  turn,
  turnLabel,
  type Handle,
  type Side,
} from '$lib/geometry';
import { emptyLabel, newObject, type Box, type Label, type ObjectType } from '$lib/label';

const box = (x_mm: number, y_mm: number, width_mm: number, height_mm: number): Box => ({
  x_mm,
  y_mm,
  width_mm,
  height_mm,
});
const sides = ({ x_mm, y_mm, width_mm, height_mm }: Box) => [x_mm, y_mm, width_mm, height_mm];

/** A 100 x 60 mm label with these objects. */
function labelWith(...objects: [ObjectType, Box][]): Label {
  const label = emptyLabel();
  label.objects = objects.map(([type, area]) => ({ ...newObject(type, label), ...area }));
  return label;
}

const TYPES: ObjectType[] = [
  'text',
  'code128',
  'qr',
  'ean13',
  'rectangle',
  'ellipse',
  'line',
  'image',
];

describe('limitMove', () => {
  const label = emptyLabel();

  test('a move that stays inside is not changed', () => {
    expect(limitMove([box(10, 10, 20, 10)], 5, -5, label)).toEqual([5, -5]);
    expect(limitMove([box(10, 10, 20, 10)], 0, 0, label)).toEqual([0, 0]);
  });

  test('stops at each edge', () => {
    const one = [box(10, 10, 20, 10)];
    expect(limitMove(one, -500, -500, label)).toEqual([-10, -10]);
    expect(limitMove(one, 500, 500, label)).toEqual([70, 40]);
  });

  test('several boxes move together and stop when the first one reaches an edge', () => {
    const two = [box(10, 30, 20, 10), box(60, 5, 30, 10)];
    expect(limitMove(two, 500, -500, label)).toEqual([10, -5]);
  });
});

test('around is the smallest box around the boxes', () => {
  expect(around([box(10, 30, 20, 10), box(60, 5, 30, 10)])).toEqual(box(10, 5, 80, 35));
});

test('contains: completely inside, edges included', () => {
  const outer = box(10, 10, 20, 20);
  expect(contains(outer, box(10, 10, 20, 20))).toBe(true);
  expect(contains(outer, box(9.9, 10, 5, 5))).toBe(false);
  expect(contains(outer, box(26, 10, 5, 5))).toBe(false);
  expect(contains(outer, box(10, 26, 5, 5))).toBe(false);
});

test('linesOf gives edges and centre lines of the label and of the boxes', () => {
  expect(linesOf([box(10, 20, 4, 6)], emptyLabel())).toEqual({
    x: [0, 50, 100, 10, 12, 14],
    y: [0, 30, 60, 20, 23, 26],
  });
});

describe('snapMove', () => {
  const label = emptyLabel();
  const none = { x: [], y: [] };

  test('without a line in reach, the box lands on whole tenths', () => {
    const moved = snapMove(box(10, 10, 20, 10), 5.04, 5.06, { lines: none, reach: 1 }, label);
    expect(moved.dx).toBeCloseTo(5);
    expect(moved.dy).toBeCloseTo(5.1);
    expect(moved.guides).toEqual(none);
  });

  test('the nearest line in reach wins, for any edge or the centre', () => {
    // The centre is at 20.4 after the move; the right edge at 30.4.
    const moved = snapMove(box(10, 10, 20, 10), 0.4, 0, { lines: { x: [21, 30], y: [] }, reach: 1 }, label);
    expect(moved.dx).toBeCloseTo(0);
    expect(moved.guides.x).toEqual([30]);
  });

  test('a line out of reach does nothing', () => {
    const moved = snapMove(box(10, 10, 20, 10), 1.2, 0, { lines: { x: [10], y: [] }, reach: 1 }, label);
    expect(moved.dx).toBeCloseTo(1.2);
    expect(moved.guides.x).toEqual([]);
  });

  test('a line that would pull the box out of the label is not followed', () => {
    const moved = snapMove(box(10, 10, 20, 10), -10, 0, { lines: { x: [-0.5], y: [] }, reach: 1 }, label);
    expect(moved.dx).toBe(-10);
  });
});

describe('resize', () => {
  const label = emptyLabel();
  const none = { x: [], y: [] };
  const by = (handle: Handle, dx: number, dy: number, lines = none) =>
    sides(resize(box(30, 20, 40, 20), handle, dx, dy, { lines, reach: 1 }, 1, label).box);

  test.each([
    [{ x: -1, y: -1 }, [25, 16, 45, 24]],
    [{ x: 0, y: -1 }, [30, 16, 40, 24]],
    [{ x: 1, y: 0 }, [30, 20, 35, 20]],
    [{ x: 0, y: 1 }, [30, 20, 40, 16]],
    [{ x: -1, y: 1 }, [25, 20, 45, 16]],
  ] as [Handle, number[]][])('the handle %o moves only its sides', (handle, wanted) => {
    expect(by(handle, -5, -4)).toEqual(wanted);
  });

  test('a side cannot pass the other one or leave the label', () => {
    expect(by({ x: -1, y: -1 }, 500, 500)).toEqual([69, 39, 1, 1]);
    expect(by({ x: 1, y: 1 }, -500, -500)).toEqual([30, 20, 1, 1]);
    expect(by({ x: -1, y: -1 }, -500, -500)).toEqual([0, 0, 70, 40]);
    expect(by({ x: 1, y: 1 }, 500, 500)).toEqual([30, 20, 70, 40]);
  });

  test('only the moved side snaps, and gets a guide', () => {
    const lines = { x: [80], y: [45] };
    const resized = resize(box(30, 20, 40, 20), { x: 1, y: 0 }, 9.5, 5, { lines, reach: 1 }, 1, label);
    expect(sides(resized.box)).toEqual([30, 20, 50, 20]);
    expect(resized.guides).toEqual({ x: [80], y: [] });
  });
});

describe('resizing a locked box', () => {
  const label = emptyLabel();
  const none = { x: [], y: [] };
  /** The box is 40 x 20, so twice as wide as high. */
  const by = (handle: Handle, dx: number, dy: number, start = box(30, 20, 40, 20)) =>
    sides(resizeLocked(start, handle, dx, dy, { lines: none, reach: 1 }, 1, label).box);
  const close = (got: number[], wanted: number[]) =>
    got.forEach((value, i) => expect(value, `${got}`).toBeCloseTo(wanted[i], 6));

  test.each([
    [{ x: 1, y: 1 }, 10, 5, [30, 20, 50, 25]],
    [{ x: -1, y: -1 }, -10, -5, [20, 15, 50, 25]],
    [{ x: 1, y: -1 }, -10, 5, [30, 25, 30, 15]],
    [{ x: -1, y: 1 }, 10, -5, [40, 20, 30, 15]],
    // From the middle of a side, the other direction changes at both ends.
    [{ x: 1, y: 0 }, 10, 99, [30, 17.5, 50, 25]],
    [{ x: -1, y: 0 }, -10, 0, [20, 17.5, 50, 25]],
    [{ x: 0, y: 1 }, 99, 5, [25, 20, 50, 25]],
    [{ x: 0, y: -1 }, 0, -5, [25, 15, 50, 25]],
  ] as [Handle, number, number, number[]][])('the handle %o by %d, %d', (handle, dx, dy, wanted) => {
    close(by(handle, dx, dy), wanted);
  });

  test('a pointer beside the diagonal keeps the shape too', () => {
    for (const [dx, dy] of [[10, 0], [0, 10], [-7, 3], [13, -20]]) {
      const [x, y, width, height] = by({ x: 1, y: 1 }, dx, dy);
      expect([x, y]).toEqual([30, 20]);
      expect(width / height).toBeCloseTo(2, 6);
    }
  });

  test('it stops in its shape at the first edge of the label and at the smallest side', () => {
    close(by({ x: 1, y: 1 }, 500, 500), [30, 20, 70, 35]);
    close(by({ x: -1, y: -1 }, -500, -500), [0, 5, 70, 35]);
    close(by({ x: 0, y: 1 }, 0, 500), [10, 20, 80, 40]);
    close(by({ x: 1, y: 1 }, -500, -500), [30, 20, 2, 1]);
  });

  test('at the edge of the label, a side handle moves the box in instead of stopping', () => {
    close(by({ x: 1, y: 0 }, 20, 0, box(0, 0, 40, 20)), [0, 0, 60, 30]);
    close(by({ x: 1, y: 0 }, 20, 0, box(0, 40, 40, 20)), [0, 30, 60, 30]);
  });

  test('either edge of a corner snaps, and only what lies on a line gets a guide', () => {
    const at = (lines: { x: number[]; y: number[] }, dx: number, dy: number) =>
      resizeLocked(box(30, 20, 40, 20), { x: 1, y: 1 }, dx, dy, { lines, reach: 1 }, 1, label);
    const wide = at({ x: [80], y: [] }, 9.5, 4.75);
    close(sides(wide.box), [30, 20, 50, 25]);
    expect(wide.guides).toEqual({ x: [80], y: [] });
    const high = at({ x: [], y: [45] }, 9.5, 4.75);
    close(sides(high.box), [30, 20, 50, 25]);
    expect(high.guides).toEqual({ x: [], y: [45] });
    // 0.9 mm up or down would be 1.8 mm to the side: that is out of reach.
    const far = at({ x: [], y: [45.9] }, 10, 5);
    close(sides(far.box), [30, 20, 50, 25]);
    expect(far.guides).toEqual(none);
  });
});

describe('setSize', () => {
  const sized = (lock_aspect: boolean, side: 'width_mm' | 'height_mm', mm: number) => {
    const label = labelWith(['rectangle', box(30, 20, 40, 20)]);
    Object.assign(label.objects[0], { lock_aspect });
    setSize(label.objects[0], side, mm, label);
    keepInside(label);
    return sides(label.objects[0]);
  };

  test('without the lock, only one side changes', () => {
    expect(sized(false, 'width_mm', 50)).toEqual([30, 20, 50, 20]);
    expect(sized(false, 'height_mm', 10)).toEqual([30, 20, 40, 10]);
  });

  test('with the lock, the other side follows', () => {
    expect(sized(true, 'width_mm', 50)).toEqual([30, 20, 50, 25]);
    expect(sized(true, 'height_mm', 10)).toEqual([30, 20, 20, 10]);
  });

  test('a wrong number keeps the shape too', () => {
    expect(sized(true, 'width_mm', 5000)).toEqual([0, 10, 100, 50]);
    expect(sized(true, 'height_mm', 5000)).toEqual([0, 10, 100, 50]);
    for (const mm of [0, -5]) expect(sized(true, 'width_mm', mm)).toEqual([30, 20, 2, 1]);
  });
});

test('only a line may be thinner than 1 mm', () => {
  const label = emptyLabel();
  for (const type of TYPES) {
    expect(smallestSide(newObject(type, label)), type).toBe(type === 'line' ? 0.1 : 1);
  }
});

describe('keepInside', () => {
  test('moves an object in and makes a too big one smaller', () => {
    const label = labelWith(
      ['qr', box(95, -3, 20, 20)],
      ['rectangle', box(50, 50, 300, 300)],
      ['text', box(10, 10, 20, 5)],
    );
    keepInside(label);
    expect(label.objects.map(sides)).toEqual([
      [80, 0, 20, 20],
      [0, 0, 100, 60],
      [10, 10, 20, 5],
    ]);
  });

  test('a locked object that is too big gets smaller in its shape', () => {
    const label = labelWith(['image', box(20, 10, 60, 40)], ['image', box(20, 10, 60, 40)]);
    label.objects[0].lock_aspect = true;
    label.width_mm = 30;
    keepInside(label);
    expect(label.objects.map(sides)).toEqual([
      [0, 10, 30, 20],
      [0, 10, 30, 40],
    ]);
  });

  test('a side is at least 1 mm, but a line can be 0.1 mm thick', () => {
    const label = labelWith(['qr', box(0, 0, 0, -4)], ['line', box(0, 0, 20, 0)]);
    keepInside(label);
    expect(label.objects.map(sides)).toEqual([
      [0, 0, 1, 1],
      [0, 0, 20, 0.1],
    ]);
  });

  test('the label stays printable', () => {
    const label = labelWith(['rectangle', box(0, 0, 100, 60)]);
    Object.assign(label, { width_mm: 500, height_mm: 5000, gap_mm: -2 });
    keepInside(label);
    expect([label.width_mm, label.height_mm, label.gap_mm]).toEqual([108, 2286, 0]);
    Object.assign(label, { width_mm: 0, height_mm: -1 });
    keepInside(label);
    expect([label.width_mm, label.height_mm]).toEqual([1, 1]);
    expect(label.objects.map(sides)).toEqual([[0, 0, 1, 1]]);
  });
});

describe('align', () => {
  const places = (boxes: Box[]) => boxes.map((b) => [b.x_mm, b.y_mm]);

  test.each([
    ['start', [0, 20]],
    ['centre', [40, 20]],
    ['end', [80, 20]],
    ['top', [10, 0]],
    ['middle', [10, 25]],
    ['bottom', [10, 50]],
  ] as const)('one box goes to the %s of the label', (side, place) => {
    const boxes = [box(10, 20, 20, 10)];
    align(boxes, side, emptyLabel());
    expect(places(boxes)).toEqual([place]);
  });

  test.each([
    ['start', [10, 5], [10, 30]],
    ['centre', [30, 5], [25, 30]],
    ['end', [50, 5], [40, 30]],
    ['top', [10, 5], [40, 5]],
    ['middle', [10, 20], [40, 17.5]],
    ['bottom', [10, 35], [40, 30]],
  ] as [Side, number[], number[]][])(
    'several boxes go to the %s of the box around them',
    (side, first, second) => {
      const boxes = [box(10, 5, 20, 10), box(40, 30, 30, 15)];
      align(boxes, side, emptyLabel());
      expect(places(boxes)).toEqual([first, second]);
    },
  );
});

test('turn swaps width and height around the centre, and four turns change nothing', () => {
  const turned = box(10, 20, 30, 10);
  turn(turned);
  expect(sides(turned)).toEqual([20, 10, 10, 30]);
  for (let i = 0; i < 3; i++) turn(turned);
  expect(sides(turned)).toEqual([10, 20, 30, 10]);
});

test('round gives steps of 0.1 mm', () => {
  expect([round(1.04), round(1.05), round(33.349999), round(-0.02) + 0]).toEqual([1, 1.1, 33.3, 0]);
});

test('every new object is inside the label, also inside a tiny one', () => {
  for (const [width_mm, height_mm] of [
    [100, 60],
    [8, 5],
    [1, 1],
  ]) {
    const label = { ...emptyLabel(), width_mm, height_mm };
    for (const type of TYPES) {
      const made = newObject(type, label);
      const before = sides(made);
      keepInside({ ...label, objects: [made] });
      if (width_mm > 1) expect(sides(made), `${type} on ${width_mm}x${height_mm}`).toEqual(before);
      expect(made.x_mm + made.width_mm).toBeLessThanOrEqual(width_mm);
      expect(made.y_mm + made.height_mm).toBeLessThanOrEqual(height_mm);
      expect(Math.min(made.x_mm, made.y_mm)).toBeGreaterThanOrEqual(0);
    }
  }
});

describe('turning the whole label', () => {
  const turnedOnce = () => {
    const label = labelWith(['rectangle', box(10, 5, 30, 10)]);
    turnLabel(label);
    return label;
  };

  test('a quarter clockwise, like a sheet of paper', () => {
    const label = turnedOnce();
    expect([label.width_mm, label.height_mm, label.rotation]).toEqual([60, 100, 270]);
    expect(sides(label.objects[0])).toEqual([45, 10, 10, 30]);
    expect(label.objects[0].rotation).toBe(90);
  });

  test('four times gives the same label, and 0 is left out', () => {
    const label = labelWith(['rectangle', box(10, 5, 30, 10)], ['text', box(0, 0, 40, 10)]);
    const before = structuredClone(label);
    for (let turn = 0; turn < 4; turn++) turnLabel(label);
    expect(label).toEqual(before);
    expect('rotation' in label).toBe(false);
    expect('rotation' in label.objects[0]).toBe(false);
  });

  test('on its side, the label may be long across the screen but not high', () => {
    const label = turnedOnce();
    Object.assign(label, { width_mm: 5000, height_mm: 5000 });
    keepInside(label);
    expect([label.width_mm, label.height_mm]).toEqual([2286, 108]);
  });
});
