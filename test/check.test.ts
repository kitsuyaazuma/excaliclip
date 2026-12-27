import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, test } from "vitest";
import cacheVideo from "../examples/cache.video.ts";
import overviewVideo from "../examples/overview.video.ts";
import { checkVideo } from "../src/core/check.ts";
import { box, text, tween } from "../src/core/parts.ts";
import type { Element, Rect, Video } from "../src/core/types.ts";
import { autoVideo } from "../src/core/video.ts";

const runExecFile = promisify(execFile);

async function runCli(args: readonly string[]): Promise<{
  exitCode: number;
  stdout: string;
  stderr: string;
}> {
  try {
    const { stdout, stderr } = await runExecFile(process.execPath, ["src/cli.ts", ...args]);
    return { exitCode: 0, stdout, stderr };
  } catch (error: unknown) {
    const err = error as { code?: number; stdout?: string; stderr?: string };
    return {
      exitCode: typeof err.code === "number" ? err.code : 1,
      stdout: err.stdout ?? "",
      stderr: err.stderr ?? "",
    };
  }
}

const screen: Rect = { x: 0, y: 0, width: 1920, height: 1080 };

async function loadOrderDrawing(): Promise<Element[]> {
  const raw = JSON.parse(await readFile("examples/order.excalidraw", "utf8")) as {
    elements: (Element & { isDeleted?: boolean })[];
  };
  return raw.elements.filter((e) => !e.isDeleted);
}

describe("checkVideo planted defects", () => {
  test("catches a blank opening lasting >= 0.8s once at t = 0", () => {
    const video: Video = {
      duration: 2,
      frame: (t) => ({
        camera: screen,
        elements: t < 0.8 ? [] : box({ x: 700, y: 400, width: 300, height: 140 }, "API"),
      }),
    };
    const issues = checkVideo(video);
    expect(issues.filter((i) => i.kind === "blank-frame")).toEqual([
      expect.objectContaining({ kind: "blank-frame", time: 0 }),
    ]);
  });

  test("catches a blank ending when the drawing is outside the camera or hidden", () => {
    const video: Video = {
      duration: 2,
      frame: (t) => ({
        camera: screen,
        elements:
          t < 1.8
            ? box({ x: 700, y: 400, width: 300, height: 140 }, "API")
            : box({ x: 2500, y: 400, width: 300, height: 140 }, "API"),
      }),
    };
    const issues = checkVideo(video);
    expect(issues.some((i) => i.kind === "blank-frame" && i.time >= 1.8)).toBe(true);
  });

  test("catches an element placed outside the camera on full-view frames", () => {
    const placedOutside: Video = {
      duration: 2,
      frame: () => ({
        camera: screen,
        elements: [
          ...box({ x: 200, y: 400, width: 260, height: 130 }, "API"),
          ...box({ x: 1800, y: 400, width: 260, height: 130 }, "Offscreen"),
        ],
      }),
    };
    expect(checkVideo(placedOutside)).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: "out-of-camera", time: 0 })]),
    );
  });

  test("catches overlapping shapes and overlapping text", () => {
    const overlappingBoxes: Video = {
      duration: 2,
      frame: () => ({
        camera: screen,
        elements: [
          ...box({ x: 400, y: 300, width: 300, height: 140 }, "API"),
          ...box({ x: 520, y: 340, width: 300, height: 140 }, "DB"),
        ],
      }),
    };
    const boxIssues = checkVideo(overlappingBoxes).filter((i) => i.kind === "overlap");
    expect(boxIssues.length).toBeGreaterThanOrEqual(1);
    expect(boxIssues[0]?.time).toBe(0);

    const overlappingText: Video = {
      duration: 2,
      frame: () => ({
        camera: screen,
        elements: [
          text("Primary label", 200, 200, { fontSize: 36 }),
          text("Colliding label", 240, 210, { fontSize: 36 }),
        ],
      }),
    };
    const textIssues = checkVideo(overlappingText).filter((i) => i.kind === "overlap");
    expect(textIssues.length).toBeGreaterThanOrEqual(1);
  });

  test("catches tiny text below 16px at 1080p and respects minTextPx option", () => {
    const video: Video = {
      duration: 2,
      frame: () => ({
        camera: screen,
        elements: [
          ...box({ x: 400, y: 300, width: 300, height: 140 }, "API"),
          text("unreadable footnote", 400, 520, { fontSize: 8 }),
        ],
      }),
    };
    const issues = checkVideo(video);
    expect(issues).toEqual([expect.objectContaining({ kind: "small-text", time: 0 })]);

    const readable: Video = {
      duration: 2,
      frame: () => ({
        camera: screen,
        elements: [text("Medium note", 400, 400, { fontSize: 20 })],
      }),
    };
    expect(checkVideo(readable)).toEqual([]);
    expect(checkVideo(readable, { minTextPx: 24 })).toEqual([
      expect.objectContaining({ kind: "small-text", time: 0 }),
    ]);
    expect(checkVideo(readable, { width: 1080 })).toEqual([
      expect.objectContaining({ kind: "small-text", time: 0 }),
    ]);
  });

  test("allows opening fade-in with duration >= 0.9s without false blank-frame", () => {
    const slowFade: Video = {
      duration: 3,
      frame: (t) => ({
        camera: screen,
        elements: box({ x: 700, y: 400, width: 300, height: 140 }, "API", {
          opacity: 100 * tween(t, 0.4, 1.2),
        }),
      }),
    };
    expect(checkVideo(slowFade)).toEqual([]);
  });

  test("catches out-of-camera and overlap on dimmed elements (opacity = 25)", () => {
    const offscreen: Video = {
      duration: 2,
      frame: () => ({
        camera: screen,
        elements: [
          ...box({ x: 200, y: 400, width: 260, height: 130 }, "API"),
          ...box({ x: 1800, y: 400, width: 260, height: 130 }, "Dimmed", { opacity: 25 }),
        ],
      }),
    };
    expect(checkVideo(offscreen).map((i) => i.kind)).toContain("out-of-camera");

    const collided: Video = {
      duration: 2,
      frame: () => ({
        camera: screen,
        elements: [
          ...box({ x: 400, y: 300, width: 300, height: 140 }, "API"),
          ...box({ x: 520, y: 340, width: 300, height: 140 }, "Dimmed", { opacity: 25 }),
        ],
      }),
    };
    expect(checkVideo(collided).map((i) => i.kind)).toContain("overlap");
  });

  test("catches long overflowing text", () => {
    const longText = "W".repeat(100);
    const video: Video = {
      duration: 3,
      frame: () => ({
        camera: screen,
        elements: [
          ...box({ x: 800, y: 300, width: 200, height: 100 }, "API"),
          text(longText, 360, 940, { width: 1200, textAlign: "center", fontSize: 42 }),
        ],
      }),
    };
    expect(checkVideo(video).map((i) => i.kind)).toContain("out-of-camera");
  });

  test("rejects invalid duration, camera dimensions, and sampleInterval", () => {
    const valid: Video = {
      duration: 1,
      frame: () => ({ camera: screen, elements: [] }),
    };
    expect(() => checkVideo(valid, { sampleInterval: 0 })).toThrow();
    expect(() => checkVideo(valid, { sampleInterval: -0.1 })).toThrow();
    expect(() => checkVideo({ ...valid, duration: 0 })).toThrow();
    expect(() => checkVideo({ ...valid, duration: Number.NaN })).toThrow();
    expect(() =>
      checkVideo({
        duration: 1,
        frame: () => ({ camera: { x: 0, y: 0, width: 0, height: 1080 }, elements: [] }),
      }),
    ).toThrow("Invalid camera dimensions");
  });

  test("ignores invisible Excalidraw frame elements during check", () => {
    const onlyFrame: Video = {
      duration: 2,
      frame: () => ({
        camera: screen,
        elements: [
          { id: "f1", type: "frame", x: 0, y: 0, width: 1920, height: 1080, opacity: 100 },
        ],
      }),
    };
    expect(checkVideo(onlyFrame).map((i) => i.kind)).toContain("blank-frame");
  });
});

describe("checkVideo clean examples", () => {
  test("reports 0 issues for examples/order.excalidraw", async () => {
    const elements = await loadOrderDrawing();
    expect(checkVideo(autoVideo(elements))).toEqual([]);
  });

  test("reports 0 issues for examples/overview.video.ts", () => {
    expect(checkVideo(overviewVideo)).toEqual([]);
  });

  test("reports 0 issues for examples/cache.video.ts", () => {
    expect(checkVideo(cacheVideo)).toEqual([]);
  });
});

describe("CLI check subcommand and root options", () => {
  test("check returns ok JSON with exit 0 for clean examples", async () => {
    const results = await Promise.all(
      [
        ["check", "examples/order.excalidraw"],
        ["check", "examples/overview.video.ts"],
        ["check", "examples/cache.video.ts"],
      ].map((args) => runCli(args)),
    );
    for (const res of results) {
      expect(res.exitCode).toBe(0);
      expect(JSON.parse(res.stdout)).toEqual({ ok: true, issues: [] });
    }
  });

  test("check detects defects in a broken .ts video and exits 1", async () => {
    const dir = await mkdtemp(join(tmpdir(), "excaliclip-check-"));
    try {
      const brokenPath = join(dir, "broken.video.ts");
      await writeFile(
        brokenPath,
        `export default {
  duration: 2,
  frame: () => ({
    camera: { x: 0, y: 0, width: 1920, height: 1080 },
    elements: [
      { id: "a", type: "rectangle", x: 1800, y: 400, width: 300, height: 140, opacity: 100 },
    ],
  }),
};\n`,
      );
      const res = await runCli(["check", brokenPath]);
      expect(res.exitCode).toBe(1);
      const body = JSON.parse(res.stdout) as { ok: boolean; issues: { kind: string }[] };
      expect(body.ok).toBe(false);
      expect(body.issues.map((i) => i.kind)).toContain("out-of-camera");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("validates CLI flags (--out, --fps, --size, --background)", async () => {
    const [missingOut, missingDir, infiniteFps, oddSize, badBg, portraitCheck] = await Promise.all([
      runCli(["examples/order.excalidraw"]),
      runCli(["examples/order.excalidraw", "-o", "/tmp/excaliclip-nonexistent-dir-99999/out.mp4"]),
      runCli(["check", "examples/order.excalidraw", "--fps", "Infinity"]),
      runCli(["check", "examples/order.excalidraw", "--size", "1081x1920"]),
      runCli(["examples/order.excalidraw", "-o", "/tmp/out.mp4", "--background", "white"]),
      runCli(["check", "examples/order.excalidraw", "--size", "1080x1920"]),
    ]);

    expect(missingOut.exitCode).toBe(1);
    expect(missingOut.stderr).toContain("-o, --out <file>");
    expect(missingDir.exitCode).toBe(1);
    expect(missingDir.stderr).toContain("Output directory does not exist");
    expect(infiniteFps.exitCode).toBe(1);
    expect(infiniteFps.stderr).toContain("finite positive");
    expect(oddSize.exitCode).toBe(1);
    expect(oddSize.stderr).toContain("even positive dimensions");
    expect(badBg.exitCode).toBe(1);
    expect(badBg.stderr).toContain("hex color");
    expect(portraitCheck.exitCode).toBe(0);
    expect(JSON.parse(portraitCheck.stdout)).toEqual({ ok: true, issues: [] });
  });

  test("rejects malformed .excalidraw and .ts inputs", async () => {
    const dir = await mkdtemp(join(tmpdir(), "excaliclip-invalid-"));
    try {
      const badJson = join(dir, "bad.excalidraw");
      const badPoints = join(dir, "bad-points.excalidraw");
      const badTs = join(dir, "bad.video.ts");
      await Promise.all([
        writeFile(badJson, JSON.stringify({ elements: [{ id: "x" }] })),
        writeFile(
          badPoints,
          JSON.stringify({
            elements: [
              { id: "a", type: "arrow", x: 0, y: 0, width: 10, height: 10, points: "nope" },
            ],
          }),
        ),
        writeFile(badTs, "export default { duration: -1 };\n"),
      ]);

      const [invalid, invalidPoints, invalidTs] = await Promise.all([
        runCli(["check", badJson]),
        runCli(["check", badPoints]),
        runCli(["check", badTs]),
      ]);

      expect(invalid.exitCode).toBe(1);
      expect(invalid.stderr).toContain("elements[0]");
      expect(invalidPoints.exitCode).toBe(1);
      expect(invalidPoints.stderr).toContain("elements[0]");
      expect(invalidTs.exitCode).toBe(1);
      expect(invalidTs.stderr).toContain("positive finite duration");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
