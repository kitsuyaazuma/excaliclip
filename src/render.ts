import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { chromium } from "playwright-core";
import type { Options } from "./browser/page.ts";
import type { Video } from "./core/types.ts";

const CHUNK = 30;
const FONT_MIME: Record<string, string> = {
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
};

export interface CustomFont {
  data: Buffer;
  contentType: string;
}

interface RenderOptions extends Omit<Options, "fontUrl"> {
  font?: CustomFont;
}

export function fontContentType(path: string): string {
  const ext = extname(path).toLowerCase();
  const mime = FONT_MIME[ext];
  if (!mime) {
    throw new Error(`Unsupported font format "${ext || path}". Use .ttf, .otf, .woff2, or .woff.`);
  }
  return mime;
}

export async function render(video: Video, options: RenderOptions): Promise<Buffer> {
  const { font, ...pageOptions } = options;
  const startOptions: Options = font ? { ...pageOptions, fontUrl: "/font" } : pageOptions;
  const script = await readFile(new URL("./page.js", import.meta.url), "utf8");
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage();
    // WebCodecs needs a secure origin. localhost is one, and no server has to run.
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.hostname !== "localhost") return route.abort();
      if (url.pathname === "/page.js")
        return route.fulfill({ contentType: "text/javascript", body: script });
      if (url.pathname === "/font" && font)
        return route.fulfill({ contentType: font.contentType, body: font.data });
      return route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><meta charset=utf-8>",
      });
    });
    await page.goto("http://localhost/");
    await page.addScriptTag({ url: "/page.js" });
    await page.evaluate((o) => excaliclip.start(o), startOptions);

    const total = Math.max(1, Math.round(video.duration * options.fps));
    let lastFrameBlank = false;
    for (let first = 0; first < total; first += CHUNK) {
      const size = Math.min(CHUNK, total - first);
      const frames = Array.from({ length: size }, (_, i) => video.frame((first + i) / options.fps));
      ({ lastFrameBlank } = await page.evaluate((f) => excaliclip.draw(f), frames));
    }
    if (lastFrameBlank)
      throw new Error("The video ends on a blank picture. The drawing is outside the camera.");
    return Buffer.from(await page.evaluate(() => excaliclip.finish()), "base64");
  } finally {
    await browser.close();
  }
}
