import {
  along,
  arrow,
  box,
  ellipse,
  lerp,
  lerpRect,
  line,
  mixColor,
  rect,
  sequence,
  text,
  tween,
  typed,
} from "../src/index.ts";
import type { Element, Point, Rect, Video } from "../src/index.ts";

const screen: Rect = { x: 0, y: 0, width: 1920, height: 1080 };

const banner = (value: string, opacity = 100): Element[] =>
  box({ x: 360, y: 940, width: 1200, height: 90 }, value, {
    backgroundColor: "#ffffff",
    strokeColor: "#ced4da",
    roughness: 0,
    fontSize: 42,
    opacity,
  });

const dot = (path: readonly Point[], p: number, color: string): Element[] => {
  const [x, y] = along(path, p).at(-1) ?? [0, 0];
  const area = { x: x - 13, y: y - 13, width: 26, height: 26 };
  return p > 0 && p < 1 ? [ellipse(area, { strokeColor: color, backgroundColor: color })] : [];
};

const architecture: Video = {
  duration: 9,
  frame(t) {
    const after = tween(t, 4.6, 1.2);
    const grown = tween(t, 5.4, 0.7);
    const api = { x: 200, y: 420, width: 260, height: 130 };
    const db = lerpRect({ ...api, x: 900 }, { ...api, x: 1420, y: 640 }, after);
    const cache = {
      x: 860 + 140 * (1 - grown),
      y: 420 + 65 * (1 - grown),
      width: 280 * grown,
      height: 130 * grown,
    };
    const direct: Point[] = [
      [470, 485],
      [db.x - 12, db.y + 65],
    ];
    const hit: Point[] = [
      [470, 485],
      [848, 485],
    ];
    const miss: Point[] = [
      [1000, 562],
      [1000, 705],
      [1408, 705],
    ];
    return {
      camera: screen,
      elements: [
        text(typed("PR: Add cache to order list", tween(t, 0.2, 1.4)), 200, 130, {
          fontSize: 56,
        }),
        ...box(api, "API", {
          strokeColor: "#1971c2",
          backgroundColor: "#a5d8ff",
          opacity: 100 * tween(t, 0.8, 0.5),
        }),
        ...box(db, "DB", {
          strokeColor: mixColor("#e03131", "#2f9e44", after),
          backgroundColor: mixColor("#ffc9c9", "#b2f2bb", after),
          opacity: 100 * tween(t, 1.1, 0.5),
        }),
        ...(after < 0.5
          ? arrow(direct, tween(t, 1.6, 0.6), { opacity: 100 * (1 - after * 2) })
          : []),
        ...(grown > 0.02
          ? box(cache, "Cache", {
              strokeColor: "#f08c00",
              backgroundColor: "#ffec99",
              strokeWidth: 4,
              fontSize: 34 * grown,
            })
          : []),
        ...arrow(hit, tween(t, 6, 0.5)),
        ...arrow(miss, tween(t, 6.4, 0.6), { strokeStyle: "dashed", roundness: { type: 2 } }),
        ...(t > 6.9 ? [text("only on miss", 1050, 655, { fontSize: 28 })] : []),
        ...[0, 1, 2, 3, 4].flatMap((i) => dot(direct, (t - 2.2 - i * 0.35) / 0.8, "#e03131")),
        ...[0, 1, 2, 3, 4].flatMap((i) => dot(hit, (t - 7 - i * 0.25) / 0.8, "#f08c00")),
        ...(t < 4.4
          ? banner("Every request reads the DB directly", 100 * tween(t, 0.3, 0.4))
          : banner("Insert a Cache between API and DB", 100 * tween(t, 4.4, 0.4))),
      ],
    };
  },
};

const diff: Video = {
  duration: 5,
  frame: (t) => ({
    camera: screen,
    elements: [
      rect(
        { x: 330, y: 130, width: 1260, height: 720 },
        { backgroundColor: "#1e1e1e", strokeColor: "#495057" },
      ),
      ...[
        ["$ git diff orders.ts", "#f8f9fa"],
        ["- const rows = await db.list(id)", "#ff8787"],
        ["+ const rows = await cache.get(id,", "#8ce99a"],
        ["+   () => db.list(id),", "#8ce99a"],
        ["+   { ttl: 60 })", "#8ce99a"],
      ].flatMap(([code = "", strokeColor], i) => {
        const p = tween(t, 0.3 + i * 0.6, 0.55);
        return p > 0
          ? [text(typed(code, p), 390, 210 + i * 100, { fontFamily: 8, fontSize: 48, strokeColor })]
          : [];
      }),
      ...banner("Only 3 lines changed"),
    ],
  }),
};

const chart: Video = {
  duration: 4,
  frame(t) {
    const grown = tween(t, 0.4, 1.8);
    const level = (i: number) => 1 / (1 + Math.exp((i - 18) * 0.5));
    const curve = Array.from({ length: 41 }, (_, i): Point => [
      430 + i * 23,
      lerp(720, 260, level(i)),
    ]);
    const drawn = along(curve, grown);
    const [x, y] = drawn.at(-1) ?? [0, 0];
    return {
      camera: screen,
      elements: [
        line(
          [
            [400, 180],
            [400, 800],
            [1400, 800],
          ],
          { strokeWidth: 4 },
        ),
        text("DB queries / min", 430, 130, { fontSize: 40 }),
        ...(grown > 0.01
          ? [
              line(drawn, {
                strokeColor: "#1971c2",
                strokeWidth: 6,
                roundness: { type: 2 },
                roughness: 0,
              }),
              text(String(Math.round(lerp(180, 1200, (720 - y) / 460))), x + 24, y - 40, {
                fontSize: 60,
                strokeColor: "#1971c2",
              }),
            ]
          : []),
        ...banner("Lower DB load (example numbers)"),
      ],
    };
  },
};

export default sequence([architecture, diff, chart]);
