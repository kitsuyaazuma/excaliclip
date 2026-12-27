import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { along, ASPECT, distances, fit } from "../src/core/geometry.ts";
import { arrow, box, mixColor, typed } from "../src/core/parts.ts";
import type { Element, Point, Video } from "../src/core/types.ts";
import { autoVideo, sequence } from "../src/core/video.ts";
import { fontContentType } from "../src/render.ts";

const coordinate = fc.integer({ min: -2000, max: 2000 });
const point: fc.Arbitrary<Point> = fc.tuple(coordinate, coordinate);

const drawing = fc
  .array(point, { minLength: 2, maxLength: 7 })
  .chain((places) =>
    fc.record({
      places: fc.constant(places),
      edges: fc.uniqueArray(fc.tuple(fc.nat(places.length - 1), fc.nat(places.length - 1)), {
        minLength: 1,
        maxLength: 10,
        selector: ([a, b]) => `${a}-${b}`,
      }),
    }),
  )
  .map(({ places, edges }) => build(places, edges));

function build(places: readonly Point[], edges: readonly (readonly [number, number])[]): Element[] {
  const size = { width: 100, height: 50, opacity: 100 };
  return [
    ...places.flatMap(([x, y], i): Element[] => [
      { id: `n${i}`, type: "rectangle", x, y, ...size },
      {
        id: `t${i}`,
        type: "text",
        x,
        y,
        ...size,
        text: `N${i}`,
        containerId: `n${i}`,
      },
    ]),
    ...edges.map(([a, b]): Element => {
      const [from, to] = [places[a] ?? [0, 0], places[b] ?? [0, 0]];
      return {
        id: `a${a}-${b}`,
        type: "arrow",
        x: from[0],
        y: from[1],
        ...size,
        points: [
          [0, 0],
          [to[0] - from[0], to[1] - from[1]],
        ],
        startBinding: { elementId: `n${a}` },
        endBinding: { elementId: `n${b}` },
      };
    }),
  ];
}

const geometry = (e: Element) => ({
  id: e.id,
  x: e.x,
  y: e.y,
  opacity: e.opacity,
  points: e.points,
});

describe("along", () => {
  test("covers the requested share of the path and starts where the path starts", async () => {
    await fc.assert(
      fc.property(
        fc.array(point, { minLength: 2, maxLength: 8 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (path, p) => {
          const part = along(path, p);
          expect(part[0]).toEqual(path[0]);
          expect(distances(part).at(-1)).toBeCloseTo((distances(path).at(-1) ?? 0) * p, 5);
        },
      ),
    );
  });
});

describe("fit", () => {
  test("matches the requested aspect ratio and contains what it was asked to show", async () => {
    await fc.assert(
      fc.property(
        coordinate,
        coordinate,
        fc.nat(3000),
        fc.nat(3000),
        fc.constantFrom(ASPECT, 9 / 16, 1),
        (x, y, width, height, aspect) => {
          const camera = fit({ x, y, width, height }, 60, aspect);
          expect(camera.width / camera.height).toBeCloseTo(aspect, 6);
          expect(camera.x).toBeLessThanOrEqual(x - 59);
          expect(camera.y).toBeLessThanOrEqual(y - 59);
          expect(camera.x + camera.width).toBeGreaterThanOrEqual(x + width + 59);
          expect(camera.y + camera.height).toBeGreaterThanOrEqual(y + height + 59);
        },
      ),
    );
  });
});

describe("autoVideo", () => {
  test("starts empty and ends on the drawing exactly as its author made it", async () => {
    await fc.assert(
      fc.property(drawing, (elements) => {
        const connected = new Set(
          elements.flatMap((e) => [e.startBinding?.elementId, e.endBinding?.elementId]),
        );
        const loose = elements.filter((e) => e.type === "rectangle" && !connected.has(e.id)).length;
        const video = autoVideo(elements);
        expect(video.frame(0).elements.filter((e) => e.type !== "text")).toHaveLength(loose);
        expect(video.frame(video.duration).elements.map(geometry)).toEqual(elements.map(geometry));
      }),
    );
  });

  test("never takes away something it has shown", async () => {
    await fc.assert(
      fc.property(drawing, (elements) => {
        const video = autoVideo(elements);
        let before = new Set<string>();
        for (let t = 0; t <= video.duration; t += 0.1) {
          const now = new Set(video.frame(t).elements.map((e) => e.id));
          expect(before.isSubsetOf(now)).toBe(true);
          before = now;
        }
      }),
    );
  });

  test("shows an arrow only after the shape it leaves", async () => {
    await fc.assert(
      fc.property(drawing, (elements) => {
        const video = autoVideo(elements);
        for (let t = 0; t <= video.duration; t += 0.1) {
          const ids = new Set(video.frame(t).elements.map((e) => e.id));
          for (const e of elements)
            if (e.startBinding && ids.has(e.id)) expect(ids).toContain(e.startBinding.elementId);
        }
      }),
    );
  });

  test("shows an arrow label only after its arrow finishes drawing", () => {
    const label: Element = {
      id: "label",
      type: "text",
      x: 130,
      y: 0,
      width: 40,
      height: 20,
      opacity: 100,
      text: "enqueue",
      containerId: "a0-1",
    };
    const video = autoVideo([
      ...build(
        [
          [0, 0],
          [300, 0],
        ],
        [[0, 1]],
      ),
      label,
    ]);
    let sawDrawingArrow = false;
    let sawCompletedArrow = false;
    for (let t = 0; t <= video.duration; t += 0.05) {
      const elements = video.frame(t).elements;
      const edge = elements.find((e) => e.id === "a0-1");
      const hasLabel = elements.some((e) => e.id === "label");
      if (!edge) {
        expect(hasLabel).toBe(false);
        continue;
      }
      const endX = edge.points?.at(-1)?.[0] ?? 0;
      if (endX < 300) {
        sawDrawingArrow = true;
        expect(hasLabel).toBe(false);
      } else {
        sawCompletedArrow = true;
        expect(hasLabel).toBe(true);
      }
    }
    expect(sawDrawingArrow).toBe(true);
    expect(sawCompletedArrow).toBe(true);
  });

  test("handles duplicate arrow ids, empty ids, dangling bindings, missing points, and frame elements", () => {
    const base = build(
      [
        [0, 0],
        [300, 0],
      ],
      [[0, 1]],
    );
    const duplicateArrow: Element = {
      id: "a0-1",
      type: "arrow",
      x: 0,
      y: 20,
      width: 300,
      height: 0,
      opacity: 100,
      startBinding: { elementId: "n0" },
      endBinding: { elementId: "n1" },
    };
    const danglingArrow: Element = {
      id: "dangling",
      type: "arrow",
      x: 0,
      y: 0,
      width: 100,
      height: 0,
      opacity: 100,
      points: [
        [0, 0],
        [100, 0],
      ],
      startBinding: { elementId: "deleted-node" },
      endBinding: { elementId: "n0" },
    };
    const emptyIdNote: Element = {
      id: "",
      type: "text",
      x: 0,
      y: 80,
      width: 100,
      height: 20,
      opacity: 100,
      text: "loose note",
    };
    const hugeFrame: Element = {
      id: "slide-1",
      type: "frame",
      x: -2000,
      y: -2000,
      width: 5000,
      height: 5000,
      opacity: 100,
    };

    const video = autoVideo([...base, duplicateArrow, danglingArrow, emptyIdNote, hugeFrame]);
    expect(video.frame(0).camera.width).toBeLessThan(1000);
    expect(video.frame(video.duration).elements.some((e) => e.type === "frame")).toBe(false);
    expect(video.frame(0).elements.some((e) => e.text === "loose note")).toBe(true);
    for (let t = 0; t <= video.duration; t += 0.1) {
      expect(() => video.frame(t)).not.toThrow();
    }
  });
});

test("a drawing whose arrows are not attached is an error, not a still video", () => {
  const elements = build(
    [
      [0, 0],
      [300, 0],
    ],
    [[0, 1]],
  ).map((e) => ({ ...e, startBinding: null }));
  expect(() => autoVideo(elements)).toThrow("No arrow connects two shapes");
});

test("sequence gives every video its own clock", () => {
  const rect16x9 = { x: 0, y: 0, width: 16, height: 9 };
  const clock = (name: string, duration: number): Video => ({
    duration,
    frame: (t) => ({
      elements: [{ id: `${name}@${t}`, type: "text", opacity: 100, ...rect16x9 }],
      camera: rect16x9,
    }),
  });
  const both = sequence([clock("a", 2), clock("b", 3)]);
  expect(both.duration).toBe(5);
  expect([0, 1.5, 2, 4, 5].map((t) => both.frame(t).elements[0]?.id)).toEqual([
    "a@0",
    "a@1.5",
    "b@0",
    "b@2",
    "b@3",
  ]);
});

describe("parts helpers", () => {
  test("clamps out-of-range progress in typed and mixColor", () => {
    expect(typed("hello", -0.5)).toBe("");
    expect(typed("hello", 1.5)).toBe("hello");
    expect(mixColor("#000000", "#ffffff", -0.5)).toBe("#000000");
    expect(mixColor("#000000", "#ffffff", 1.5)).toBe("#ffffff");
  });

  test("centers multiline labels inside box and omits arrows below p = 0.01", () => {
    const [, label] = box({ x: 0, y: 100, width: 300, height: 120 }, "Line 1\nLine 2", {
      fontSize: 32,
    });
    expect(label).toBeDefined();
    expect(label!.y).toBeCloseTo(120, 5);
    expect(label!.y + label!.height).toBeCloseTo(200, 5);

    expect(
      arrow(
        [
          [0, 0],
          [100, 0],
        ],
        0.005,
      ),
    ).toEqual([]);
    expect(
      arrow(
        [
          [0, 0],
          [100, 0],
        ],
        0.5,
      ),
    ).toHaveLength(1);
  });
});

describe("fontContentType", () => {
  test("maps supported font extensions case-insensitively", () => {
    expect(fontContentType("custom.ttf")).toBe("font/ttf");
    expect(fontContentType("/tmp/CustomFont.OTF")).toBe("font/otf");
    expect(fontContentType("font.woff2")).toBe("font/woff2");
    expect(fontContentType("font.woff")).toBe("font/woff");
  });

  test("rejects unsupported font formats", () => {
    expect(() => fontContentType("notes.txt")).toThrow('Unsupported font format ".txt"');
    expect(() => fontContentType("noext")).toThrow('Unsupported font format "noext"');
  });
});
