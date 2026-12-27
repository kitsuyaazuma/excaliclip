import * as excalidraw from "@excalidraw/utils";
import { BufferTarget, CanvasSource, Mp4OutputFormat, Output } from "mediabunny";
import type { Element, Frame } from "../core/types.ts";

export interface Options {
  width: number;
  height: number;
  fps: number;
  background: string;
  files: Record<string, unknown>;
  fontUrl?: string;
}

interface PageApi {
  start(options: Options): Promise<void>;
  draw(frames: Frame[]): Promise<{ lastFrameBlank: boolean }>;
  finish(): Promise<string>;
}

interface ExportScene {
  type: "canvas";
  data: { elements: Element[]; files: Record<string, unknown>; appState: Record<string, unknown> };
  config: {
    exportingFrame: typeof cameraFrame & { x: number; y: number; width: number; height: number };
    canvasBackgroundColor: string;
    padding: number;
    getDimensions(): { width: number; height: number; scale: number };
  };
}

interface Session {
  options: Options;
  backgroundRgb: readonly [number, number, number];
  context: CanvasRenderingContext2D;
  output: Output<Mp4OutputFormat, BufferTarget>;
  source: CanvasSource;
  count: number;
}

declare global {
  var excaliclip: PageApi;
}

const { exportScene } = excalidraw as unknown as {
  exportScene(scene: ExportScene): Promise<HTMLCanvasElement>;
};

let session: Session | null = null;

// Covers CJK punctuation, Kana, Han ideographs, Hangul, and fullwidth forms
// without overlapping Excalifont's Latin/Greek/Cyrillic ranges.
const CJK_UNICODE_RANGE =
  "U+1100-11FF, U+3000-30FF, U+3130-318F, U+31F0-31FF, U+3400-4DBF, U+4E00-9FFF, U+AC00-D7AF, U+F900-FAFF, U+FF00-FFEF";
const HAND_DRAWN_FAMILIES = ["Excalifont", "Virgil"] as const;

async function loadCjkFont(fontUrl?: string): Promise<void> {
  if (!fontUrl) return;
  for (const family of HAND_DRAWN_FAMILIES) {
    const face = new FontFace(family, `url("${fontUrl}")`, { unicodeRange: CJK_UNICODE_RANGE });
    try {
      await face.load();
    } catch {
      throw new Error(
        "The browser could not load the font file. Supply a valid .ttf, .otf, .woff2, or .woff file.",
      );
    }
    document.fonts.add(face);
  }
}

function requireSession(): Session {
  if (!session) throw new Error("Renderer session has not started.");
  return session;
}

function toBase64(bytes: Uint8Array): string {
  const native = bytes as Uint8Array & { toBase64?: () => string };
  if (typeof native.toBase64 === "function") return native.toBase64();
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function parseHexRgb(hex: string): readonly [number, number, number] {
  const full = hex.length === 4 ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}` : hex;
  return [
    parseInt(full.slice(1, 3), 16),
    parseInt(full.slice(3, 5), 16),
    parseInt(full.slice(5, 7), 16),
  ];
}

globalThis.excaliclip = {
  async start(options) {
    await loadCjkFont(options.fontUrl);
    const { width, height } = options;
    const canvas = Object.assign(document.createElement("canvas"), { width, height });
    const context = canvas.getContext("2d", { willReadFrequently: false });
    if (!context) throw new Error("The browser has no 2D canvas.");
    const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
    const source = new CanvasSource(canvas, { codec: "avc", bitrate: 8_000_000 });
    output.addVideoTrack(source, { frameRate: options.fps });
    await output.start();
    session = {
      options,
      backgroundRgb: parseHexRgb(options.background),
      context,
      output,
      source,
      count: 0,
    };
  },

  async draw(frames) {
    const active = requireSession();
    const { options, context, source } = active;
    let lastFrameBlank = false;
    for (let i = 0; i < frames.length; i++) {
      const frame = frames[i];
      if (!frame) continue;
      const image = await picture(active, frame);
      context.fillStyle = options.background;
      context.fillRect(0, 0, options.width, options.height);
      context.drawImage(image, 0, 0, options.width, options.height);
      if (i === frames.length - 1) lastFrameBlank = isBlank(active);
      await source.add(active.count / options.fps, 1 / options.fps);
      active.count += 1;
    }
    return { lastFrameBlank };
  },

  async finish() {
    const active = requireSession();
    session = null;
    await active.output.finalize();
    const { buffer } = active.output.target;
    if (!buffer) throw new Error("The encoder produced no video.");
    return toBase64(new Uint8Array(buffer));
  },
};

function picture({ options }: Session, { elements, camera }: Frame): Promise<HTMLCanvasElement> {
  if (
    !Number.isFinite(camera.width) ||
    !(camera.width > 0) ||
    !Number.isFinite(camera.height) ||
    !(camera.height > 0)
  ) {
    throw new Error(`Invalid camera dimensions (${camera.width}x${camera.height}).`);
  }
  const scale = options.width / camera.width;
  // The camera is a frame of its own, and Excalidraw hides elements that belong to another frame.
  const prepared = elements.map((e, i) => ({ ...e, id: e.id || `part-${i}`, frameId: null }));
  const exportingFrame = { ...cameraFrame, ...camera };
  return exportScene({
    type: "canvas",
    data: { elements: prepared, files: options.files, appState: {} },
    config: {
      exportingFrame,
      canvasBackgroundColor: options.background,
      padding: 0,
      getDimensions: () => ({ width: camera.width, height: camera.height, scale }),
    },
  });
}

const cameraFrame = {
  id: "camera",
  type: "frame",
  name: null,
  angle: 0,
  opacity: 100,
  seed: 1,
  version: 1,
  versionNonce: 1,
  strokeColor: "#000000",
  backgroundColor: "transparent",
  fillStyle: "solid",
  strokeWidth: 1,
  strokeStyle: "solid",
  roughness: 0,
  roundness: null,
  groupIds: [],
  frameId: null,
  boundElements: null,
  isDeleted: false,
  updated: 1,
  link: null,
  locked: false,
  index: null,
};

function isBlank({ options, context, backgroundRgb }: Session): boolean {
  const { data } = context.getImageData(0, 0, options.width, options.height);
  const [r, g, b] = backgroundRgb;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] !== r || data[i + 1] !== g || data[i + 2] !== b || data[i + 3] !== 255) {
      return false;
    }
  }
  return true;
}
