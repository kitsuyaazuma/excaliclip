import type { Element, Point, Rect } from "./types.ts";

export const ASPECT = 16 / 9;

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
export const lerp = (a: number, b: number, p: number): number => a + (b - a) * p;
export const ease = (p: number): number => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);

const lerpPoint = (a: Point, b: Point, p: number): Point => [
  lerp(a[0], b[0], p),
  lerp(a[1], b[1], p),
];

export const lerpRect = (a: Rect, b: Rect, p: number): Rect => ({
  x: lerp(a.x, b.x, p),
  y: lerp(a.y, b.y, p),
  width: lerp(a.width, b.width, p),
  height: lerp(a.height, b.height, p),
});

export function distances(points: readonly Point[]): number[] {
  let total = 0;
  return points.map((point, i) => {
    const previous = points[i - 1] ?? point;
    total += Math.hypot(point[0] - previous[0], point[1] - previous[1]);
    return total;
  });
}

/** The first `p` (0 to 1) of a path. Its last point is where a pen would be. */
export function along(points: readonly Point[], p: number): Point[] {
  const reached = distances(points);
  const target = (reached.at(-1) ?? 0) * clamp01(p);
  const result: Point[] = [];
  for (const [i, point] of points.entries()) {
    const previous = points[i - 1];
    const end = reached[i] ?? 0;
    if (previous && end >= target) {
      const start = reached[i - 1] ?? 0;
      result.push(lerpPoint(previous, point, end === start ? 1 : (target - start) / (end - start)));
      return result;
    }
    result.push(point);
  }
  return result;
}

export function bounds(elements: readonly Element[]): Rect {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const e of elements) {
    const pts =
      e.points && e.points.length > 0
        ? e.points
        : ([
            [0, 0],
            [e.width, e.height],
          ] as const);
    for (const [dx, dy] of pts) {
      const x = e.x + dx;
      const y = e.y + dy;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (minX === Infinity) throw new Error("Cannot frame an empty drawing.");
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** The smallest camera with the given aspect ratio (default 16:9) that shows `rect` with padding. */
export function fit(rect: Rect, padding: number, aspect = ASPECT): Rect {
  if (!Number.isFinite(aspect) || !(aspect > 0)) {
    throw new Error("Aspect ratio must be a finite positive number.");
  }
  const width = Math.max(rect.width + padding * 2, (rect.height + padding * 2) * aspect);
  const height = width / aspect;
  return {
    x: rect.x + (rect.width - width) / 2,
    y: rect.y + (rect.height - height) / 2,
    width,
    height,
  };
}
