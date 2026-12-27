#!/usr/bin/env node
import { readFile, stat, writeFile } from "node:fs/promises";
import { dirname, resolve as resolvePath } from "node:path";
import { pathToFileURL } from "node:url";
import { Command, InvalidArgumentError } from "commander";
import { checkVideo } from "./core/check.ts";
import type { Element, Video } from "./core/types.ts";
import { autoVideo } from "./core/video.ts";
import { fontContentType, render } from "./render.ts";
import type { CustomFont } from "./render.ts";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

const isOptionalBinding = (value: unknown): boolean =>
  value === undefined || value === null || (isRecord(value) && typeof value.elementId === "string");

const isOptionalPoints = (value: unknown): boolean =>
  value === undefined ||
  (Array.isArray(value) &&
    value.every(
      (pt) => Array.isArray(pt) && pt.length >= 2 && isFiniteNumber(pt[0]) && isFiniteNumber(pt[1]),
    ));

function parseDrawing(
  raw: unknown,
  input: string,
): { elements: Element[]; files: Record<string, unknown> } {
  if (!isRecord(raw) || !Array.isArray(raw.elements)) {
    throw new Error(`"${input}" must be a JSON object with an elements array.`);
  }
  const files = raw.files === undefined ? {} : raw.files;
  if (!isRecord(files)) {
    throw new Error(`"${input}" has an invalid files field. Expected an object.`);
  }
  const elements: Element[] = [];
  for (const [i, item] of raw.elements.entries()) {
    if (
      !isRecord(item) ||
      typeof item.id !== "string" ||
      typeof item.type !== "string" ||
      !isFiniteNumber(item.x) ||
      !isFiniteNumber(item.y) ||
      !isFiniteNumber(item.width) ||
      !isFiniteNumber(item.height) ||
      (item.opacity !== undefined && !isFiniteNumber(item.opacity)) ||
      !isOptionalPoints(item.points) ||
      (item.text !== undefined && typeof item.text !== "string") ||
      (item.fontSize !== undefined && !isFiniteNumber(item.fontSize)) ||
      (item.lineHeight !== undefined && !isFiniteNumber(item.lineHeight)) ||
      (item.textAlign !== undefined && typeof item.textAlign !== "string") ||
      (item.containerId !== undefined &&
        item.containerId !== null &&
        typeof item.containerId !== "string") ||
      !isOptionalBinding(item.startBinding) ||
      !isOptionalBinding(item.endBinding)
    ) {
      throw new Error(`"${input}" has an invalid element at elements[${i}].`);
    }
    if (item.isDeleted === true) continue;
    elements.push({ ...item, opacity: item.opacity ?? 100 } as Element);
  }
  return { elements, files };
}

function assertVideo(value: unknown, input: string): Video {
  if (
    !isRecord(value) ||
    !isFiniteNumber(value.duration) ||
    !(value.duration > 0) ||
    typeof value.frame !== "function"
  ) {
    throw new Error(
      `"${input}" must default-export a Video with a positive finite duration and frame(t).`,
    );
  }
  const frameFn = value.frame as Video["frame"];
  return { duration: value.duration, frame: (t) => frameFn.call(value, t) };
}

async function assertWritableOutput(outPath: string): Promise<void> {
  const parent = dirname(resolvePath(outPath));
  const parentInfo = await stat(parent).catch(() => null);
  if (!parentInfo?.isDirectory()) {
    throw new Error(`Output directory does not exist: "${parent}".`);
  }
  const targetInfo = await stat(outPath).catch(() => null);
  if (targetInfo?.isDirectory()) {
    throw new Error(`Output path is a directory: "${outPath}".`);
  }
}

async function load(
  input: string,
  aspect: number,
): Promise<{ video: Video; files: Record<string, unknown> }> {
  if (input.toLowerCase().endsWith(".ts")) {
    const module = (await import(pathToFileURL(resolvePath(input)).href)) as { default?: unknown };
    return { video: assertVideo(module.default, input), files: {} };
  }
  const raw: unknown = JSON.parse(await readFile(input, "utf8"));
  const { elements, files } = parseDrawing(raw, input);
  return { video: autoVideo(elements, { aspect }), files };
}

const loadFont = async (path: string): Promise<CustomFont> => ({
  contentType: fontContentType(path),
  data: await readFile(path),
});

const positive = (value: string): number => {
  const number = Number(value);
  if (!Number.isFinite(number) || !(number > 0)) {
    throw new InvalidArgumentError("Enter a finite positive number.");
  }
  return number;
};

interface Size {
  width: number;
  height: number;
}

const DEFAULT_SIZE: Size = { width: 1920, height: 1080 };

const parseSize = (value: string): Size => {
  const match = /^(\d+)x(\d+)$/i.exec(value.trim());
  const width = Number(match?.[1]);
  const height = Number(match?.[2]);
  if (!match || !(width > 0) || !(height > 0) || width % 2 !== 0 || height % 2 !== 0) {
    throw new InvalidArgumentError("Enter even positive dimensions like 1920x1080.");
  }
  return { width, height };
};

const parseBackground = (value: string): string => {
  const trimmed = value.trim();
  if (/^#[\da-f]{6}$/i.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[\da-f]{3}$/i.test(trimmed)) {
    const [, r, g, b] = trimmed.toLowerCase();
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  throw new InvalidArgumentError('Enter a hex color like "#ffffff" or "#1e1e1e".');
};

const program = new Command("excaliclip")
  .enablePositionalOptions()
  .description("Turn an Excalidraw drawing into a short video.")
  .argument("<input>", "a .excalidraw file, or a .ts file that exports a Video as default")
  .option("-o, --out <file>", "output MP4 path")
  .option("--size <WxH>", "output video dimensions (even integers)", parseSize, DEFAULT_SIZE)
  .option("--background <hex>", "canvas background color as hex", parseBackground, "#ffffff")
  .option("--fps <number>", "frames per second", positive, 30)
  .option("--font <file>", "local .ttf, .otf, .woff2, or .woff file for CJK text")
  .action(
    async (
      input: string,
      flags: { out?: string; size: Size; background: string; fps: number; font?: string },
    ) => {
      if (!flags.out) {
        throw new Error("Specify -o, --out <file>.");
      }
      const { width, height } = flags.size;
      const [{ video, files }, font] = await Promise.all([
        load(input, width / height),
        flags.font ? loadFont(flags.font) : undefined,
        assertWritableOutput(flags.out),
      ]);
      await writeFile(
        flags.out,
        await render(video, {
          width,
          height,
          fps: flags.fps,
          background: flags.background,
          files,
          ...(font && { font }),
        }),
      );
      console.log(JSON.stringify({ path: flags.out, seconds: Number(video.duration.toFixed(2)) }));
    },
  );

program
  .command("check")
  .description("Check a .excalidraw or .ts file for visual and timing defects before you render.")
  .argument("<input>", "a .excalidraw file, or a .ts file that exports a Video as default")
  .option("--size <WxH>", "target video dimensions (even integers)", parseSize, DEFAULT_SIZE)
  .option("--fps <number>", "frames per second for sampling", positive)
  .action(async (input: string, flags: { size: Size; fps?: number }) => {
    const { width, height } = flags.size;
    const { video } = await load(input, width / height);
    const issues = checkVideo(video, {
      width,
      ...(flags.fps && { sampleInterval: 1 / flags.fps }),
    });
    console.log(JSON.stringify({ ok: issues.length === 0, issues }));
    if (issues.length > 0) process.exitCode = 1;
  });

await program.parseAsync().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
