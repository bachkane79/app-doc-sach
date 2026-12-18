import { build } from "esbuild";
import { readFile, mkdir, rm } from "node:fs/promises";
// PDFs are served by the authenticated application server, never by the public CDN.
await Promise.all(["dist/books/so-do.pdf", "dist/books/tat-den.pdf", "dist/sample_vietnamese_doc.pdf"].map(file => rm(file, { force: true })));
await mkdir("netlify/server", { recursive: true });
await build({
  entryPoints: ["server/netlifyEntry.ts"], outfile: "netlify/server/index.mjs",
  bundle: true, minifySyntax: true, platform: "node", format: "esm", target: "node24", packages: "external",
  define: { "process.env.NODE_ENV": JSON.stringify("production"), __READPLUS_INDEX_HTML__: JSON.stringify(await readFile("dist/index.html","utf8")) },
  plugins: [{ name: "netlify-environment", setup(builder) {
    builder.onResolve({ filter: /^dotenv(?:\/config)?$/ }, () => ({ path: "runtime-env", namespace: "netlify-environment" }));
    builder.onLoad({ filter: /.*/, namespace: "netlify-environment" }, () => ({ contents: "export function config(){return {parsed:{}}} export default {config};", loader: "js" }));
  } }],
  banner: { js: 'import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);' },
});
console.log("Built Netlify Server; frontend assets are isolated in dist/.");
