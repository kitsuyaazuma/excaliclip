import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { defineConfig } from "tsdown";

interface PackageMeta {
  name?: string;
  version?: string;
  license?: string;
  repository?: string | { url?: string };
  homepage?: string;
  dependencies?: Record<string, string>;
}

const EXCALIDRAW_FONTS = [
  "Excalifont: SIL Open Font License 1.1 (https://github.com/excalidraw/excalifont)",
  "Virgil: SIL Open Font License 1.1 (https://github.com/excalidraw/virgil)",
  "Xiaolai: SIL Open Font License 1.1 (https://github.com/lxgw/kose-font, derived from SetoFont)",
  "Cascadia Code: SIL Open Font License 1.1 (https://github.com/microsoft/cascadia-code)",
  "Comic Shanns: MIT (https://github.com/shannpersand/comic-shanns)",
  "Liberation Sans: SIL Open Font License 1.1 (https://github.com/liberationfonts/liberation-fonts)",
  "Lilita One: SIL Open Font License 1.1 (https://github.com/googlefonts/lilita)",
  "Nunito: SIL Open Font License 1.1 (https://github.com/googlefonts/nunito)",
];

const SIL_OFL_1_1 = `SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded,
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to endorse or promote products derived from
this Font Software without specific prior written permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed using this license, and may not be distributed under
any other license. The requirement for fonts to remain under this
license does not apply to any document created using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY,
OR CONSEQUENTIAL DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR
OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE USE OR
INABILITY TO USE THE FONT SOFTWARE OR FROM OTHER DEALINGS IN THE FONT
SOFTWARE.`;

function walkUp(startDir: string, pick: (dir: string) => string | null): string | null {
  let dir = startDir;
  for (;;) {
    const found = pick(dir);
    if (found) return found;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

const findPackageJson = (name: string, fromDir: string): string | null =>
  walkUp(fromDir, (dir) => {
    const candidate = join(dir, "node_modules", name, "package.json");
    return existsSync(candidate) ? realpathSync(candidate) : null;
  });

const nearestPackageJson = (filePath: string): string | null =>
  walkUp(dirname(filePath), (dir) => {
    const candidate = join(dir, "package.json");
    if (!existsSync(candidate)) return null;
    const pkg = JSON.parse(readFileSync(candidate, "utf8")) as PackageMeta;
    return typeof pkg.name === "string" && typeof pkg.version === "string"
      ? realpathSync(candidate)
      : null;
  });

function repoUrl(pkg: PackageMeta): string | undefined {
  const raw = typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url;
  return raw?.replace(/^git\+/, "").replace(/\.git$/, "") ?? pkg.homepage;
}

function thirdPartyNotices() {
  return {
    name: "third-party-notices",
    generateBundle(
      this: { emitFile(file: { type: "asset"; fileName: string; source: string }): void },
      _options: unknown,
      bundle: Record<string, { type: string; moduleIds?: readonly string[] }>,
    ) {
      const seen = new Map<string, { pkg: PackageMeta; licenseText: string | null }>();
      const visitPath = (pkgPath: string) => {
        const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as PackageMeta;
        if (typeof pkg.name !== "string" || typeof pkg.version !== "string") return;
        if (pkg.name.startsWith("@types/")) return;
        const key = `${pkg.name}@${pkg.version}`;
        if (seen.has(key)) return;
        const dir = dirname(pkgPath);
        const licenseEntry = readdirSync(dir, { withFileTypes: true }).find(
          (entry) => entry.isFile() && /^licen[sc]e/i.test(entry.name),
        );
        const licenseText = licenseEntry
          ? readFileSync(join(dir, licenseEntry.name), "utf8").trim()
          : null;
        seen.set(key, { pkg, licenseText });
        for (const dep of Object.keys(pkg.dependencies ?? {})) {
          if (dep.startsWith("@types/")) continue;
          const depPath = findPackageJson(dep, dir);
          if (depPath) visitPath(depPath);
        }
      };

      const root = resolve(".");
      for (const entry of Object.values(bundle)) {
        if (entry.type !== "chunk" || !entry.moduleIds) continue;
        for (const id of entry.moduleIds) {
          if (!id.includes("node_modules")) continue;
          const pkgPath = nearestPackageJson(id);
          if (pkgPath) visitPath(pkgPath);
        }
      }
      for (const direct of ["@excalidraw/utils", "mediabunny"]) {
        const pkgPath = findPackageJson(direct, root);
        if (pkgPath) visitPath(pkgPath);
      }

      const sections = [...seen.entries()]
        .toSorted(([a], [b]) => a.localeCompare(b))
        .map(([, { pkg, licenseText }]) => {
          const url = repoUrl(pkg);
          const header = [
            `${pkg.name}@${pkg.version}`,
            `License: ${pkg.license ?? "See upstream"}`,
            ...(url ? [`Source: ${url}`] : []),
          ].join("\n");
          return licenseText ? `${header}\n\n${licenseText}` : header;
        });

      const fontsSection = [
        "Bundled fonts (embedded in @excalidraw/utils)",
        ...EXCALIDRAW_FONTS.map((line) => `- ${line}`),
        "",
        SIL_OFL_1_1,
      ].join("\n");

      const source = [
        "THIRD-PARTY SOFTWARE NOTICES",
        "Generated automatically during build from bundled packages in dist/page.js.",
        "",
        fontsSection,
        "",
        "------------------------------------------------------------------------",
        "",
        sections.join(
          "\n\n------------------------------------------------------------------------\n\n",
        ),
        "",
      ].join("\n");

      this.emitFile({ type: "asset", fileName: "THIRD_PARTY_NOTICES.txt", source });
    },
  };
}

export default defineConfig([
  { entry: ["src/cli.ts", "src/index.ts"], platform: "node", dts: true, fixedExtension: false },
  {
    entry: { page: "src/browser/page.ts" },
    platform: "browser",
    format: "iife",
    dts: false,
    clean: false,
    deps: { alwaysBundle: [/.*/], onlyBundle: false },
    define: { "process.env.NODE_ENV": '"production"', "import.meta": "{}" },
    outputOptions: { entryFileNames: "page.js", codeSplitting: false },
    plugins: [thirdPartyNotices()],
  },
]);
