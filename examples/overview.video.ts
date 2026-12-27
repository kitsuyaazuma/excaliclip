import {
  along,
  arrow,
  box,
  ellipse,
  lerp,
  line,
  rect,
  sequence,
  text,
  tween,
  typed,
} from "../src/index.ts";
import type { Element, Point, Rect, Video } from "../src/index.ts";

const screen: Rect = { x: 0, y: 0, width: 1920, height: 1080 };

const heading = (value: string, opacity = 100): Element =>
  text(value, 60, 74, { width: 1800, textAlign: "center", fontSize: 68, opacity });

const dot = (path: readonly Point[], p: number, color: string): Element[] => {
  const [x, y] = along(path, p).at(-1) ?? [0, 0];
  return p > 0 && p < 1
    ? [
        ellipse(
          { x: x - 11, y: y - 11, width: 22, height: 22 },
          { strokeColor: color, backgroundColor: color },
        ),
      ]
    : [];
};

const card = (
  y: number,
  label: string,
  strokeColor: string,
  backgroundColor: string,
  opacity: number,
  icon: Element[],
): Element[] => [
  rect({ x: 90, y, width: 550, height: 116 }, { strokeColor, backgroundColor, opacity }),
  ...icon,
  text(label, 202, y + 36, { width: 420, textAlign: "left", fontSize: 34, opacity }),
];

const excalidrawIcon = (y: number, opacity: number): Element[] => {
  const ox = 119;
  const oy = y + 32;
  const s = 0.5;
  const pt = (gx: number, gy: number): Point => [ox + gx * s, oy + gy * s];
  const purple = {
    strokeColor: "#6965db",
    backgroundColor: "#6965db",
    fillStyle: "solid",
    strokeWidth: 2,
    roughness: 0,
    roundness: { type: 2 },
    opacity,
  };
  return [
    rect(
      { x: 112, y: y + 24, width: 68, height: 68 },
      { strokeColor: "#6965db", backgroundColor: "#ffffff", opacity },
    ),
    line([pt(14, 13), pt(38, 18), pt(48, 28), pt(34, 47), pt(20, 35), pt(14, 13)], purple),
    line([pt(75, 57), pt(93, 76), pt(82, 88), pt(62, 72), pt(75, 57)], purple),
    line([pt(15, 75), pt(65, 18), pt(93, 12), pt(88, 39), pt(30, 89), pt(15, 75)], purple),
    ellipse(
      { x: ox + 68 * s, y: oy + 25 * s, width: 10 * s, height: 10 * s },
      { strokeColor: "#ffffff", backgroundColor: "#ffffff", roughness: 0, opacity },
    ),
  ];
};

const badgeIcon = (
  y: number,
  symbol: string,
  backgroundColor: string,
  strokeColor: string,
  opacity: number,
): Element[] => [
  rect({ x: 112, y: y + 24, width: 68, height: 68 }, { strokeColor, backgroundColor, opacity }),
  text(symbol, 112, y + 39, {
    width: 68,
    textAlign: "center",
    fontFamily: 8,
    fontSize: 30,
    strokeColor: "#ffffff",
    opacity,
  }),
];

const videoCard = (x: number, y: number, opacity: number): Element[] => [
  rect(
    { x, y, width: 410, height: 140 },
    { strokeColor: "#2f9e44", backgroundColor: "#b2f2bb", strokeWidth: 4, opacity },
  ),
  rect(
    { x: x + 28, y: y + 36, width: 68, height: 68 },
    { strokeColor: "#2b8a3e", backgroundColor: "#2f9e44", opacity },
  ),
  line(
    [
      [x + 52, y + 53],
      [x + 79, y + 70],
      [x + 52, y + 87],
      [x + 52, y + 53],
    ],
    {
      strokeColor: "#ffffff",
      backgroundColor: "#ffffff",
      fillStyle: "solid",
      strokeWidth: 2,
      roughness: 0,
      opacity,
    },
  ),
  text("MP4 video", x + 120, y + 43, { width: 270, textAlign: "left", fontSize: 42, opacity }),
];

const overview: Video = {
  duration: 5.5,
  frame(t) {
    const drawIn = tween(t, 0.45, 0.55);
    const tsIn = tween(t, 1.2, 0.55);
    const outArrow = tween(t, 2.75, 0.55);
    const mp4In = tween(t, 3.15, 0.55);
    const pDraw: Point[] = [
      [652, 478],
      [792, 555],
    ];
    const pTs: Point[] = [
      [652, 682],
      [792, 605],
    ];
    const pOut: Point[] = [
      [1150, 580],
      [1370, 580],
    ];
    return {
      camera: screen,
      elements: [
        heading("Turn Excalidraw drawings into MP4"),
        ...box({ x: 805, y: 510, width: 330, height: 140 }, "excaliclip", {
          strokeColor: "#1e1e1e",
          backgroundColor: "#f8f9fa",
          strokeWidth: 4,
          fontSize: 44,
        }),
        ...card(
          420,
          "Your .excalidraw",
          "#6965db",
          "#e5dbff",
          100 * drawIn,
          excalidrawIcon(420, 100 * drawIn),
        ),
        ...card(
          624,
          "TypeScript script",
          "#3178c6",
          "#d0ebff",
          100 * tsIn,
          badgeIcon(624, "TS", "#3178c6", "#1971c2", 100 * tsIn),
        ),
        ...arrow(pDraw, tween(t, 0.9, 0.5), { strokeColor: "#6965db" }),
        ...arrow(pTs, tween(t, 1.65, 0.5), { strokeColor: "#3178c6" }),
        ...dot(pDraw, (t - 2.05) / 0.8, "#6965db"),
        ...dot(pTs, (t - 2.35) / 0.8, "#3178c6"),
        ...arrow(pOut, outArrow, { strokeColor: "#2f9e44" }),
        ...videoCard(1385, 510, 100 * mp4In),
        ...(mp4In > 0.5
          ? [
              text("1080p H.264, no ffmpeg", 1385, 676, {
                width: 410,
                textAlign: "center",
                fontSize: 32,
                strokeColor: "#495057",
                opacity: 100 * tween(t, 3.45, 0.45),
              }),
            ]
          : []),
        ...dot(pOut, (t - 3.6) / 0.85, "#2f9e44"),
        ...dot(pOut, (t - 4.1) / 0.85, "#2f9e44"),
      ],
    };
  },
};

const capabilities: Video = {
  duration: 5.5,
  frame(t) {
    const apiIn = tween(t, 0.45, 0.65);
    const edgeIn = tween(t, 1.35, 0.7);
    const cacheIn = tween(t, 2.35, 0.65);
    const grown = tween(t, 0.5, 2.8);
    const curve = Array.from({ length: 31 }, (_, i): Point => [
      1090 + i * 18,
      lerp(810, 510, 1 / (1 + Math.exp((i - 14) * 0.45))),
    ]);
    const drawn = along(curve, grown);
    const [cx, cy] = drawn.at(-1) ?? [1090, 510];
    const edgePath: Point[] = [
      [428, 650],
      [626, 650],
    ];
    return {
      camera: screen,
      elements: [
        heading("Auto-reveal drawings or script anything"),
        rect(
          { x: 140, y: 280, width: 770, height: 660 },
          { backgroundColor: "#f8f9fa", strokeColor: "#ced4da" },
        ),
        text("Auto-reveal (.excalidraw)", 140, 322, {
          width: 770,
          textAlign: "center",
          fontSize: 48,
        }),
        text("follows bound arrows with zero config", 140, 398, {
          width: 770,
          textAlign: "center",
          fontSize: 28,
          strokeColor: "#495057",
        }),
        ...(apiIn > 0
          ? box({ x: 205, y: 590 + (1 - apiIn) * 18, width: 210, height: 120 }, "API", {
              strokeColor: "#1971c2",
              backgroundColor: "#a5d8ff",
              fontSize: 42,
              opacity: 100 * apiIn,
            })
          : []),
        ...arrow(edgePath, edgeIn),
        ...(cacheIn > 0
          ? box({ x: 640, y: 590 + (1 - cacheIn) * 18, width: 210, height: 120 }, "Cache", {
              strokeColor: "#f08c00",
              backgroundColor: "#ffec99",
              strokeWidth: 4,
              fontSize: 42,
              opacity: 100 * cacheIn,
            })
          : []),
        rect(
          { x: 1010, y: 280, width: 770, height: 660 },
          { backgroundColor: "#f8f9fa", strokeColor: "#ced4da" },
        ),
        text("TypeScript Video", 1010, 322, { width: 770, textAlign: "center", fontSize: 48 }),
        text("pure frame(t) for charts & custom scenes", 1010, 398, {
          width: 770,
          textAlign: "center",
          fontSize: 28,
          strokeColor: "#495057",
        }),
        line(
          [
            [1080, 500],
            [1080, 830],
            [1700, 830],
          ],
          { strokeWidth: 3 },
        ),
        ...(grown > 0.01
          ? [
              line(drawn, {
                strokeColor: "#1971c2",
                strokeWidth: 5,
                roundness: { type: 2 },
                roughness: 0,
              }),
              text(`${Math.round(lerp(18, 95, (810 - cy) / 300))}ms`, cx + 18, cy - 26, {
                fontSize: 42,
                strokeColor: "#1971c2",
              }),
            ]
          : []),
      ],
    };
  },
};

const cli: Video = {
  duration: 5,
  frame(t) {
    const cmd = tween(t, 0.35, 1.5);
    const out = tween(t, 2.25, 0.4);
    return {
      camera: screen,
      elements: [
        heading("One command from drawing to MP4"),
        rect(
          { x: 150, y: 365, width: 1620, height: 500 },
          { backgroundColor: "#1e1e1e", strokeColor: "#495057" },
        ),
        ...(cmd > 0
          ? [
              text(typed("$ excaliclip order.excalidraw -o order.mp4", cmd), 230, 505, {
                fontFamily: 8,
                fontSize: 52,
                strokeColor: "#f8f9fa",
              }),
            ]
          : []),
        ...(out > 0
          ? [
              text('{"path":"order.mp4","seconds":7.25}', 230, 645, {
                fontFamily: 8,
                fontSize: 48,
                strokeColor: "#8ce99a",
                opacity: 100 * out,
              }),
            ]
          : []),
      ],
    };
  },
};

export default sequence([overview, capabilities, cli]);
