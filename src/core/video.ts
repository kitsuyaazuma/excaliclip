import { along, bounds, clamp01, ease, fit } from "./geometry.ts";
import type { Element, Point, Video } from "./types.ts";

const LEAD_IN = 0.4;
const LEAD_OUT = 1;
const STEP_DURATION = 0.55;
const STEP_HOLD = 0.1;

function autoLevels(elements: readonly Element[], byId: ReadonlyMap<string, Element>): string[][] {
  const arrows = elements.flatMap((e, index) => {
    if (e.type !== "arrow" || !e.startBinding || !e.endBinding) return [];
    const from = e.startBinding.elementId;
    const to = e.endBinding.elementId;
    if (!e.id || !byId.has(from) || !byId.has(to)) return [];
    return [{ index, id: e.id, from, to }];
  });
  if (arrows.length === 0) {
    throw new Error(
      "No arrow connects two shapes, so the order is unknown. Attach the arrows to shapes, or write a .ts Video.",
    );
  }
  const seen = new Set<string>();
  const drawn = new Set<number>();
  const levels: string[][] = [];
  const nodes = [...new Set(arrows.flatMap((a) => [a.from, a.to]))];
  const roots = nodes.filter((n) => !arrows.some((a) => a.to === n));

  let level = roots;
  while (seen.size < nodes.length || drawn.size < arrows.length) {
    if (level.length === 0) level = nodes.filter((n) => !seen.has(n)).slice(0, 1);
    if (level.length > 0) levels.push(level);
    for (const node of level) seen.add(node);
    const next = arrows.filter((a) => seen.has(a.from) && !drawn.has(a.index));
    if (next.length > 0) levels.push([...new Set(next.map((a) => a.id))]);
    for (const arrow of next) drawn.add(arrow.index);
    if (level.length === 0 && next.length === 0) break;
    level = [...new Set(next.map((a) => a.to))].filter((n) => !seen.has(n));
  }
  return levels;
}

export interface AutoVideoOptions {
  aspect?: number;
}

/** Builds a reveal video from an Excalidraw drawing by following bound arrows layer by layer. */
export function autoVideo(drawing: readonly Element[], options?: AutoVideoOptions): Video {
  const elements = drawing.filter((e) => e.type !== "frame");
  const byId = new Map<string, Element>();
  for (const e of elements) {
    if (e.id) byId.set(e.id, e);
  }
  const camera = fit(bounds(elements), 60, options?.aspect);
  const levels = autoLevels(elements, byId);

  const appearAt = new Map<string, number>();
  let time = LEAD_IN;
  for (const level of levels) {
    for (const id of level) {
      if (!appearAt.has(id)) appearAt.set(id, time);
    }
    time += STEP_DURATION + STEP_HOLD;
  }

  return {
    duration: time + LEAD_OUT,
    frame(t) {
      const shown = (id: string): number => {
        const start = appearAt.get(id);
        return start === undefined ? 1 : ease(clamp01((t - start) / STEP_DURATION));
      };
      const visible = elements.flatMap((element): Element[] => {
        if (element.type === "arrow") {
          const v = shown(element.id);
          if (v === 0) return [];
          return [v < 1 ? cutArrow(element, v) : element];
        }
        const container = element.containerId ? byId.get(element.containerId) : undefined;
        if (container?.type === "arrow") {
          return shown(container.id) < 1 ? [] : [element];
        }
        const v = shown(container?.id ?? element.id);
        if (v === 0) return [];
        if (v === 1) return [element];
        return [{ ...element, y: element.y + (1 - v) * 14, opacity: element.opacity * v }];
      });
      return { elements: visible, camera };
    },
  };
}

function cutArrow(arrow: Element, progress: number): Element {
  const rawPoints = arrow.points;
  if (!rawPoints || rawPoints.length === 0) {
    return { ...arrow, startBinding: null, endBinding: null, fixedSegments: null };
  }
  const points: readonly Point[] = along(rawPoints, progress);
  const { width, height } = bounds([{ ...arrow, points }]);
  return {
    ...arrow,
    points,
    width,
    height,
    startBinding: null,
    endBinding: null,
    fixedSegments: null,
  };
}

/** Plays videos one after another. Each one keeps its own clock, so editing one moves the rest. */
export function sequence(videos: readonly Video[]): Video {
  const last = videos.at(-1);
  if (!last) throw new Error("sequence() needs at least one video.");
  return {
    duration: videos.reduce((sum, v) => sum + v.duration, 0),
    frame(t) {
      let start = 0;
      for (const video of videos) {
        if (t < start + video.duration) return video.frame(t - start);
        start += video.duration;
      }
      return last.frame(last.duration);
    },
  };
}
