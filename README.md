# excaliclip

Turn Excalidraw drawings into short MP4 videos from your terminal.

This tool is unofficial and is not affiliated with Excalidraw.

## Demo

https://github.com/user-attachments/assets/394a7aa6-e3ef-482a-83b3-95a4a99d4db5

Render the 16-second self-overview from [examples/overview.video.ts](examples/overview.video.ts).

```bash
excaliclip examples/overview.video.ts -o overview.mp4
```

## Requirements

- Node.js 24 or later
- Google Chrome installed locally (ffmpeg is not required)

## Quick start

Render a `.excalidraw` file by following its bound arrows.

```bash
excaliclip examples/order.excalidraw -o order.mp4
```

Run a `.ts` file that exports a `Video` as default for custom animation, charts, or overlays.

```bash
excaliclip examples/cache.video.ts -o cache.mp4
```

Check a `.excalidraw` or `.ts` file for blank frames, out-of-camera elements, overlaps, and small text before you render.

```bash
excaliclip check examples/order.excalidraw
```

A successful render prints one JSON line to stdout, such as `{"path":"order.mp4","seconds":7.25}`. By default, the output is a 1920x1080 silent H.264 MP4 at 30 fps on a white background.

## CLI reference

```text
excaliclip <input> -o <file> [--size <WxH>] [--background <hex>] [--fps <number>] [--font <file>]
excaliclip check <input> [--size <WxH>] [--fps <number>]
```

| Option               | Description                                                                      |
| -------------------- | -------------------------------------------------------------------------------- |
| `<input>`            | `.excalidraw` file, or a `.ts` file that exports a `Video` as default            |
| `-o, --out <file>`   | Output MP4 path. Required when you render.                                       |
| `--size <WxH>`       | Output video dimensions as even integers (default: `1920x1080`)                  |
| `--background <hex>` | Canvas background color as `#rgb` or `#rrggbb` (default: `#ffffff`)              |
| `--fps <number>`     | Frames per second (default: `30` for render, `10` for `check`)                   |
| `--font <file>`      | Local `.ttf`, `.otf`, `.woff2`, or `.woff` file for CJK text in hand-drawn fonts |

## Custom CJK fonts

By default, `excaliclip` uses Excalidraw's built-in fonts (Excalifont and Xiaolai). Pass `--font <file>` to use a local `.ttf`, `.otf`, `.woff2`, or `.woff` file for CJK text. Install fonts outside the CLI.

## TypeScript API

For custom animation, charts, terminals, or overlays, export a pure `Video` object as default. `frame(t)` must return the same frame for the same `t`, with no randomness or clock reads. Install `@kitsuyaazuma/excaliclip` locally in your project when a `.ts` file imports helpers from it.

```ts
import { box, text, tween } from "@kitsuyaazuma/excaliclip";
import type { Video } from "@kitsuyaazuma/excaliclip";

const camera = { x: 0, y: 0, width: 1920, height: 1080 };

export default {
  duration: 3,
  frame: (t) => ({
    camera,
    elements: [
      text("API starts up", 160, 90, { width: 1600, textAlign: "center", fontSize: 56 }),
      ...box({ x: 800, y: 420, width: 320, height: 140 }, "API", {
        backgroundColor: "#a5d8ff",
        opacity: 100 * tween(t, 0.2, 0.5),
      }),
    ],
  }),
} satisfies Video;
```

Warning: `excaliclip` executes `.ts` files directly in Node.js. Only run `.ts` files you trust.

## Out of scope

- Drawing generation and auto-layout (use `@excalidraw/cli` or the Excalidraw editor)
- Click-to-advance slide decks and live reload
- Audio and narration
- Video editing GUI

## License

MIT. See [LICENSE](LICENSE).
