/**
 * Builds the documentation site into the given folder:
 *
 *   /            redirects to the latest release
 *   /vX.Y.Z/     docs for each release, built once
 *   /unstable/   docs for the current checkout, always rebuilt
 *
 * Releases that are already in the folder are kept, missing ones are built from
 * their git tag. To rebuild a release, delete its folder from `gh-pages`.
 *
 * Usage: npm run doc:site -- <folder>
 */
import { execFile } from "node:child_process";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const UNSTABLE = "unstable";
const PARALLEL_BUILDS = 4;
const ASSETS = ["index.html", "404.html", "version-selector.js"];

const assetDir = dirname(fileURLToPath(import.meta.url));
const root = resolve(assetDir, "../..");

const exec = promisify(execFile);
const run = (cwd, command, ...args) =>
  exec(command, args, { cwd, maxBuffer: 64 * 1024 * 1024 });

/** Release tags, e.g. v1.0.0 or scl-lib-v2.0.1, with the newest first */
async function getReleases() {
  const { stdout } = await run(root, "git", "tag", "--list");
  return stdout
    .split("\n")
    .map((tag) => ({
      tag,
      match: /^(?:scl-lib-)?v(\d+)\.(\d+)\.(\d+)$/.exec(tag),
    }))
    .filter(({ match }) => match)
    .map(({ tag, match }) => ({ tag, parts: match.slice(1).map(Number) }))
    .sort(
      ({ parts: a }, { parts: b }) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2],
    )
    .map(({ tag, parts }) => ({ tag, name: `v${parts.join(".")}` }));
}

/** Loads the shared version selector, so that old docs list new releases too */
async function addVersionSelector(dir) {
  const files = await readdir(dir, { recursive: true });
  await Promise.all(
    files
      .filter((file) => file.endsWith(".html"))
      .map(async (file) => {
        const path = join(dir, file);
        const toSite = relative(dirname(path), dirname(dir))
          .split(sep)
          .join("/");
        const html = await readFile(path, "utf8");
        await writeFile(
          path,
          html.replace(
            "</head>",
            () =>
              `<script defer src="${toSite}/version-selector.js"></script></head>`,
          ),
        );
      }),
  );
}

async function buildDocs(source, revision, target) {
  // Finish in a temporary folder, so a failure never leaves a partial version
  const partial = `${target}.partial`;
  await rm(partial, { recursive: true, force: true });
  await run(
    source,
    "npx",
    "--no-install",
    "typedoc",
    "--gitRevision",
    revision,
    "--out",
    partial,
    "index.ts",
  );
  await addVersionSelector(partial);
  await rm(target, { recursive: true, force: true });
  await rename(partial, target);
}

async function buildRelease({ tag, name }, site, workDir) {
  const source = join(workDir, name);
  await run(root, "git", "worktree", "add", "--detach", source, tag);
  try {
    // One install is enough: every release is documented with today's TypeDoc
    await symlink(join(root, "node_modules"), join(source, "node_modules"));
    await buildDocs(source, tag, join(site, name));
    console.log(`Built ${name}`);
  } finally {
    await run(root, "git", "worktree", "remove", "--force", source);
  }
}

if (!process.argv[2]) throw new Error("Usage: npm run doc:site -- <folder>");
const site = resolve(process.argv[2]);
await mkdir(site, { recursive: true });

const releases = await getReleases();
if (!releases.length) throw new Error("No release tags found");

// Before there were versions, the docs were at the top level of the site
for (const old of [
  "assets",
  "functions",
  "interfaces",
  "types",
  "modules.html",
])
  await rm(join(site, old), { recursive: true, force: true });

await buildDocs(root, "main", join(site, UNSTABLE));
console.log(`Built ${UNSTABLE}`);

const missing = releases.filter(({ name }) => !existsSync(join(site, name)));
const workDir = await mkdtemp(join(tmpdir(), "scl-lib-docs-"));
const failed = [];
await Promise.all(
  Array.from({ length: PARALLEL_BUILDS }, async () => {
    for (let next = missing.shift(); next; next = missing.shift())
      try {
        await buildRelease(next, site, workDir);
      } catch (error) {
        console.error(`Failed to build ${next.name}`, error);
        failed.push(next.name);
      }
  }),
);
await rm(workDir, { recursive: true, force: true });
if (failed.length) throw new Error(`Failed to build ${failed.join(", ")}`);

const versions = {
  latest: releases[0].name,
  versions: [UNSTABLE, ...releases.map(({ name }) => name)],
};
await writeFile(
  join(site, "versions.json"),
  `${JSON.stringify(versions, null, 2)}\n`,
);
await writeFile(join(site, ".nojekyll"), "");
for (const asset of ASSETS)
  await copyFile(join(assetDir, asset), join(site, asset));
