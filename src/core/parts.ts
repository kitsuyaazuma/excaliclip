import { along, clamp01, ease, lerp } from "./geometry.ts";
import type { Element, Point, Rect } from "./types.ts";

type Style = Partial<Element>;

/** Progress from 0 to 1, starting at `start` seconds and lasting `duration`. */
export const tween = (t: number, start: number, duration: number): number =>
  ease(clamp01((t - start) / duration));

export const typed = (text: string, p: number): string => {
  const characters = [...text];
  return characters.slice(0, Math.round(characters.length * clamp01(p))).join("");
};

export const mixColor = (a: string, b: string, p: number): string => {
  const k = clamp01(p);
  return `#${[1, 3, 5]
    .map((i) =>
      Math.round(lerp(parseInt(a.slice(i, i + 2), 16), parseInt(b.slice(i, i + 2), 16), k)),
    )
    .map((channel) => channel.toString(16).padStart(2, "0"))
    .join("")}`;
};

const base = (type: string, rect: Rect, style: Style): Element => ({
  id: "",
  type,
  ...rect,
  angle: 0,
  strokeColor: "#1e1e1e",
  backgroundColor: "transparent",
  fillStyle: "solid",
  strokeWidth: 2,
  strokeStyle: "solid",
  roughness: 1,
  opacity: 100,
  seed: 1,
  version: 1,
  versionNonce: 1,
  isDeleted: false,
  groupIds: [],
  frameId: null,
  roundness: null,
  boundElements: null,
  updated: 1,
  link: null,
  locked: false,
  index: null,
  ...style,
});

export const rect = (area: Rect, style: Style = {}): Element =>
  base("rectangle", area, { roundness: { type: 3 }, ...style });

export const ellipse = (area: Rect, style: Style = {}): Element => base("ellipse", area, style);

/** Fonts: 5 is Excalifont (hand-drawn), 8 is Comic Shanns (code). */
export function text(value: string, x: number, y: number, style: Style = {}): Element {
  const { fontSize = 32, lineHeight = 1.25 } = style;
  const height = fontSize * lineHeight * value.split("\n").length;
  return base(
    "text",
    { x, y, width: 1600, height },
    {
      text: value,
      originalText: value,
      fontSize,
      fontFamily: 5,
      textAlign: "left",
      verticalAlign: "top",
      containerId: null,
      lineHeight,
      autoResize: false,
      ...style,
    },
  );
}

/** A shape with a centered label. Centering uses the width of the shape, so nothing is measured. */
export function box(area: Rect, label: string, style: Style = {}): Element[] {
  const { fontSize = 34, lineHeight = 1.25, ...shape } = style;
  const lines = label.split("\n").length;
  const y = area.y + (area.height - fontSize * lineHeight * lines) / 2;
  const { opacity = 100 } = shape;
  return [
    rect(area, shape),
    text(label, area.x, y, {
      width: area.width,
      textAlign: "center",
      fontSize,
      lineHeight,
      opacity,
    }),
  ];
}

export function line(points: readonly Point[], style: Style = {}): Element {
  const [x, y] = points[0] ?? [0, 0];
  return base(
    "line",
    { x, y, width: 1, height: 1 },
    {
      points: points.map(([px, py]): Point => [px - x, py - y]),
      startBinding: null,
      endBinding: null,
      startArrowhead: null,
      endArrowhead: null,
      lastCommittedPoint: null,
      ...style,
    },
  );
}

/** An arrow drawn up to `p` (0 to 1). Returns an empty array when `p < 0.01`. */
export const arrow = (points: readonly Point[], p = 1, style: Style = {}): Element[] =>
  p < 0.01
    ? []
    : [
        line(along(points, p), {
          type: "arrow",
          endArrowhead: "triangle",
          strokeWidth: 4,
          elbowed: false,
          ...style,
        }),
      ];
