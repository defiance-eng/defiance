import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import openapiTS, { astToString } from "openapi-typescript";

const specDir = process.argv[2] ?? fileURLToPath(new URL("../../../defiance-api-doc/api-reference/", import.meta.url));
const output = new URL("../src/generated/", import.meta.url);
const banner = "// Generated from the public Defiance API specifications by scripts/generate.mjs.\n";
const methods = new Set(["get", "post", "put", "patch", "delete", "head", "options"]);
const routes = {};

for (const [surface, filename] of [["core", "openapi.json"], ["studio", "studio.json"]]) {
  const source = JSON.parse(await readFile(resolve(specDir, filename), "utf8"));
  // The server applies defaults when a caller omits an optional request property.
  const types = await openapiTS(source, { alphabetize: true, defaultNonNullable: false });
  await writeFile(new URL(surface + ".ts", output), banner + astToString(types));
  const operations = {};
  for (const [path, item] of Object.entries(source.paths)) {
    for (const [method, operation] of Object.entries(item)) {
      if (!methods.has(method)) continue;
      const security = operation.security ?? source.security ?? [];
      const schemes = new Set(security.flatMap(entry => Object.keys(entry)));
      const credential = schemes.has("privyAccessToken") ? "privyAccessToken"
        : schemes.has("privyIdentity") ? "privyIdentity"
        : schemes.has("walletSession") || schemes.has("browserHandle") ? "walletSession" : null;
      const parameters = [...(item.parameters ?? []), ...(operation.parameters ?? [])];
      const origin = parameters.some(p => p.in === "header" && p.name.toLowerCase() === "origin");
      operations[method.toUpperCase() + " " + path] = { credential, origin };
    }
  }
  routes[surface] = operations;
}

await writeFile(new URL("routes.ts", output), banner + "export const routes = " + JSON.stringify(routes, null, 2) + " as const;\n");
