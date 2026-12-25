// Bundles the Lambda and the shared contract into one file for infra/ai-assist/template.yaml.
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));

await build({
  entryPoints: [`${here}handler.ts`],
  outfile: `${here}dist/index.js`,
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  minify: true,
  // Error class names appear in the logs.
  keepNames: true,
  sourcemap: false,
  legalComments: "none",
});
