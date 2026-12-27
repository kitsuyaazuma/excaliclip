import { bounds } from "./geometry.ts";
import type { Element, Frame, Rect, Video } from "./types.ts";

export type IssueKind = "blank-frame" | "out-of-camera" | "overlap" | "small-text";

export interface Issue {
  kind: IssueKind;
  time: number;
  message: string;
}

export interface CheckOptions {
  sampleInterval?: number;
  minTextPx?: number;
  width?: number;
}

const EPS = 1e-6;
const DEFAULT_WIDTH = 1920;
const roundTime = (t: number): number => Number(t.toFixed(2));
const hasContainer = (e: Element): boolean => e.containerId != null && e.containerId !== "";
const isEmptyText = (e: Element): boolean =>
  e.type === "text" && (e.text ?? "").trim().length === 0;
const isConnector = (e: Element): boolean => e.type === "arrow" || e.type === "line";
const isFlowDot = (e: Element): boolean =>
  e.type === "ellipse" && Math.abs(e.width) <= 32 && Math.abs(e.height) <= 32;
const labelOf = (e: Element): string =>
  e.type === "text" ? `"${(e.text ?? "").trim()}"` : e.id ? `${e.type}(${e.id})` : e.type;

function visualBounds(e: Element): Rect {
  if (e.type === "text") {
    const fontSize = e.fontSize ?? 32;
    const lineHeight = e.lineHeight ?? 1.25;
    const lines = (e.text ?? "").split("\n");
    const estW = Math.max(
      0,
      ...lines.map((line) =>
        [...line].reduce(
          (sum, ch) => sum + ((ch.codePointAt(0) ?? 0) > 0x7f ? fontSize : fontSize * 0.6),
          0,
        ),
      ),
    );
    const estH = lines.length * fontSize * lineHeight;
    if (hasContainer(e)) {
      const w = Math.min(e.width, estW);
      const h = Math.min(e.height, estH);
      return { x: e.x + (e.width - w) / 2, y: e.y + (e.height - h) / 2, width: w, height: h };
    }
    const x =
      e.textAlign === "center"
        ? e.x + (e.width - estW) / 2
        : e.textAlign === "right"
          ? e.x + (e.width - estW)
          : e.x;
    return { x, y: e.y, width: estW, height: estH };
  }
  if (e.points && e.points.length > 0) return bounds([e]);
  return {
    x: e.width < 0 ? e.x + e.width : e.x,
    y: e.height < 0 ? e.y + e.height : e.y,
    width: Math.abs(e.width),
    height: Math.abs(e.height),
  };
}

const touches = (a: Rect, b: Rect): boolean =>
  a.x <= b.x + b.width && a.x + a.width >= b.x && a.y <= b.y + b.height && a.y + a.height >= b.y;

function pairsOverlap(a: Element, ba: Rect, b: Element, bb: Rect): boolean {
  if ((hasContainer(a) && a.containerId === b.id) || (hasContainer(b) && b.containerId === a.id)) {
    return false;
  }
  const iw = Math.min(ba.x + ba.width, bb.x + bb.width) - Math.max(ba.x, bb.x);
  const ih = Math.min(ba.y + ba.height, bb.y + bb.height) - Math.max(ba.y, bb.y);
  if (iw <= 0 || ih <= 0) return false;
  const interArea = iw * ih;
  const areaA = ba.width * ba.height;
  const areaB = bb.width * bb.height;
  const aText = a.type === "text";
  const bText = b.type === "text";
  if (aText !== bText) {
    const textArea = aText ? areaA : areaB;
    if (textArea > 0 && interArea / textArea >= 0.8) return false;
  } else if (!aText) {
    const minArea = Math.min(areaA, areaB);
    const maxArea = Math.max(areaA, areaB);
    if (minArea > 0 && maxArea > minArea && interArea / minArea >= 0.9) return false;
  }
  if (aText && bText) return iw > 2 && ih > 2;
  const minArea = Math.min(areaA, areaB);
  return iw > 4 && ih > 4 && minArea > 0 && interArea / minArea >= 0.1;
}

function createTracker(kind: IssueKind, minDuration: number, issues: Issue[]) {
  const active = new Map<string, number>();
  const reported = new Set<string>();
  return (t: number, isFinal: boolean, current: ReadonlyMap<string, string>) => {
    for (const key of active.keys()) {
      if (!current.has(key)) active.delete(key);
    }
    for (const [key, message] of current) {
      if (reported.has(key)) continue;
      const first = active.get(key) ?? t;
      active.set(key, first);
      if (isFinal || t - first >= minDuration - EPS) {
        reported.add(key);
        issues.push({ kind, time: roundTime(first), message });
      }
    }
  };
}

function createBlankTracker(issues: Issue[]) {
  let blankStart: number | null = null;
  let blankReported = false;
  return (t: number, isFinal: boolean, hasVisible: boolean) => {
    if (hasVisible) {
      [blankStart, blankReported] = [null, false];
      return;
    }
    if (blankStart === null) [blankStart, blankReported] = [t, false];
    const longBlank = t - blankStart >= 0.6 - EPS;
    if (!blankReported && (longBlank || isFinal)) {
      blankReported = true;
      issues.push({
        kind: "blank-frame",
        time: roundTime(longBlank ? blankStart : t),
        message: longBlank
          ? "The video is blank for at least 0.6s."
          : "The video ends on a blank frame.",
      });
    }
  };
}

type KeyedItem = { element: Element; key: string; box: Rect };

function keyElements(elements: readonly Element[]): KeyedItem[] {
  const counts = new Map<string, number>();
  return elements
    .filter((element) => element.type !== "frame")
    .map((element) => {
      const base =
        element.id ||
        (element.type === "text" ? `text:${(element.text ?? "").trim()}` : element.type);
      const seen = counts.get(base) ?? 0;
      counts.set(base, seen + 1);
      const key = seen === 0 && element.id !== "" ? base : `${base}#${seen}`;
      return { element, key, box: visualBounds(element) };
    });
}

function sampleVideo(video: Video, dt: number): { t: number; frame: Frame }[] {
  const times = Array.from({ length: Math.floor(video.duration / dt) + 1 }, (_, i) =>
    Math.min(video.duration, i * dt),
  );
  if (video.duration - (times.at(-1) ?? 0) > EPS) times.push(video.duration);
  return times.map((t) => {
    const frame = video.frame(t);
    const { width, height } = frame.camera;
    if (!Number.isFinite(width) || !(width > 0) || !Number.isFinite(height) || !(height > 0)) {
      throw new Error(`Invalid camera dimensions (${width}x${height}) at t=${roundTime(t)}s.`);
    }
    return { t, frame };
  });
}

function findOverlaps(keyed: readonly KeyedItem[]): Map<string, string> {
  const items = keyed.filter(
    ({ element }) =>
      element.opacity >= 20 &&
      !isConnector(element) &&
      !isFlowDot(element) &&
      !isEmptyText(element),
  );
  const current = new Map<string, string>();
  for (let i = 0; i < items.length; i++) {
    const a = items[i];
    if (!a) continue;
    for (let j = i + 1; j < items.length; j++) {
      const b = items[j];
      if (!b || !pairsOverlap(a.element, a.box, b.element, b.box)) continue;
      const pairKey = a.key < b.key ? `${a.key}\0${b.key}` : `${b.key}\0${a.key}`;
      current.set(pairKey, `${labelOf(a.element)} overlaps ${labelOf(b.element)}.`);
    }
  }
  return current;
}

/** Checks a Video for blank frames, out-of-camera elements, overlaps, and tiny text. */
export function checkVideo(video: Video, options?: CheckOptions): Issue[] {
  if (!Number.isFinite(video.duration) || !(video.duration > 0)) {
    throw new Error("Video duration must be a finite positive number.");
  }
  const dt = options?.sampleInterval ?? 0.1;
  const minTextPx = options?.minTextPx ?? 16;
  const targetWidth = options?.width ?? DEFAULT_WIDTH;
  if (!Number.isFinite(dt) || !(dt > 0)) {
    throw new Error("sampleInterval must be a finite positive number.");
  }
  if (!Number.isFinite(targetWidth) || !(targetWidth > 0)) {
    throw new Error("width must be a finite positive number.");
  }

  const samples = sampleVideo(video, dt);
  const maxCameraWidth = Math.max(...samples.map((s) => s.frame.camera.width));
  const issues: Issue[] = [];
  const blankFrames = createBlankTracker(issues);
  const outOfCamera = createTracker("out-of-camera", 0.2, issues);
  const overlaps = createTracker("overlap", 0.25, issues);
  const smallText = createTracker("small-text", 0.3, issues);

  for (const [index, { t, frame }] of samples.entries()) {
    const isFinal = index === samples.length - 1;
    const { camera } = frame;
    const keyed = keyElements(frame.elements);

    const hasVisible = keyed.some(
      ({ element, box }) => element.opacity > 0 && !isEmptyText(element) && touches(box, camera),
    );
    blankFrames(t, isFinal, hasVisible);

    const outCurrent = new Map<string, string>();
    const smallCurrent = new Map<string, string>();
    const fullView = camera.width >= maxCameraWidth * 0.99;

    for (const { element, key, box } of keyed) {
      if (element.opacity < 20 || isEmptyText(element)) continue;
      if (fullView && !isConnector(element)) {
        const outside =
          box.x < camera.x - 2 ||
          box.y < camera.y - 2 ||
          box.x + box.width > camera.x + camera.width + 2 ||
          box.y + box.height > camera.y + camera.height + 2;
        if (outside) outCurrent.set(key, `${labelOf(element)} extends outside the camera.`);
      }
      if (element.type === "text") {
        const renderedPx = (element.fontSize ?? 32) * (targetWidth / camera.width);
        if (renderedPx < minTextPx) {
          smallCurrent.set(
            key,
            `${labelOf(element)} renders at ${renderedPx.toFixed(1)}px. Minimum is ${minTextPx}px.`,
          );
        }
      }
    }
    outOfCamera(t, isFinal, outCurrent);
    smallText(t, isFinal, smallCurrent);
    overlaps(t, isFinal, findOverlaps(keyed));
  }

  return issues.toSorted((a, b) => a.time - b.time);
}
