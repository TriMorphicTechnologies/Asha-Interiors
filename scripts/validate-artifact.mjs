import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const projectRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const workerPath = resolve(projectRoot, "dist/server/index.js");
const cloudPath = resolve(projectRoot, "dist/server/cloud.js");

const [source, cloud] = await Promise.all([
  readFile(workerPath, "utf8"),
  readFile(cloudPath, "utf8"),
]);
assert.ok(cloud.includes('const photos={};') && cloud.length < source.length);
assert.equal(typeof (await import(pathToFileURL(cloudPath))).default.fetch, 'function');

// A data URL forces ESM parsing even though the generated output has no package.json.
const moduleUrl = `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const workerModule = await import(moduleUrl);
assert.equal(
  typeof workerModule.default?.fetch,
  "function",
  `${pathToFileURL(workerPath)} must export default.fetch`,
);

console.log("Artifact is valid ESM and exports default.fetch");
