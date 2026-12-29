import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { defineConfig, type HtmlTagDescriptor, type Plugin } from "vite";

/**
 * Only for the production build, because the dev server injects inline scripts. Hosts should also
 * send `frame-ancestors 'none'` as a header, which a meta element cannot express.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self' data:",
  // The page itself, to notice a newer version.
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "require-trusted-types-for 'script'",
].join("; ");

function contentSecurityPolicy(): Plugin {
  return {
    name: "content-security-policy",
    apply: "build",
    transformIndexHtml: () => [
      {
        tag: "meta",
        attrs: { "http-equiv": "Content-Security-Policy", content: CONTENT_SECURITY_POLICY },
        injectTo: "head-prepend",
      },
    ],
  };
}

const LATIN_FONTS = /(dm-sans|manrope)-latin-wght-normal.*\.woff2$/;

/** Fetches the fonts alongside the scripts instead of after them. */
function preloadFonts(): Plugin {
  return {
    name: "preload-fonts",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler: (_, { bundle = {} }) =>
        Object.keys(bundle)
          .filter((file) => LATIN_FONTS.test(file))
          .map((file): HtmlTagDescriptor => ({
            tag: "link",
            attrs: { rel: "preload", as: "font", href: `./${file}`, crossorigin: true },
            injectTo: "head",
          })),
    },
  };
}

/** Keep the detailed atlas out of the JS parser, even on hosts without HTTP compression. */
function compressedAtlas(): Plugin {
  return {
    name: "compressed-atlas",
    apply: "build",
    enforce: "pre",
    load(id) {
      if (!id.endsWith("/world-atlas/countries-50m.json?url")) return;
      const source = readFileSync(id.slice(0, -4));
      const ref = this.emitFile({
        type: "asset",
        name: "countries-50m.bin",
        source: gzipSync(source, { level: 9 }),
      });
      return `export default import.meta.ROLLUP_FILE_URL_${ref};`;
    },
  };
}

export default defineConfig({
  // Relative URLs, so that the build works on any path, such as a GitHub Pages project site.
  base: "./",
  plugins: [react(), compressedAtlas(), contentSecurityPolicy(), preloadFonts()],
  build: {
    // Inlined fonts would be `data:` URLs, which the policy rejects.
    assetsInlineLimit: 0,
    // The first browsers with `light-dark()`. For older ones the build would replace it by variables
    // that are resolved once for the whole page, so dark panels would get the colours for light ones.
    cssTarget: ["chrome123", "edge123", "firefox120", "safari17.5"],
  },
});
