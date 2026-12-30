# PPTX chart path compatibility

`@aiden0z/pptx-renderer@1.3.0` categorizes chart XML, chart relationships,
styles and color styles only when they are directly under `ppt/charts/`.
Valid presentations can reference these parts under `ppt/slides/charts/`
or another nested `charts` directory. The original parser omits them and
the renderer displays `Chart not found` even though the ZIP part exists.

The patch accepts nested chart directories while retaining complete part
paths as map keys, so charts with identical basenames remain distinct.
It covers the ESM and browser ESM entry points used by Moss, including
eager and lazy-media parsing. The unused CommonJS build is unchanged.
Bun applies the patch from `patchedDependencies` during normal/frozen installs;
the fixed parser is then bundled into the production renderer by Vite.

Regression: `bun test tests/pptx-chart-paths.test.ts`.
Real application: `node scripts/test-pptx-charts-cdp.mjs [path-to-pptx]`.
Remove this patch when a tested upstream version supports these paths.

# Screenshot editor integration

`react-screenshots@0.6.2` references CSS files missing from its published ESM
directory. Use the stylesheet and embedded fonts in the same release's
`dist/static/css` instead. Only the separate capture renderer imports it.

The patch exposes the existing context, history and drawing operations so the
desktop toolbar and keyboard commands can edit the same selection and export at
source resolution. It also prevents the canvas from stealing focus from new text
boxes and keeps annotated content attached to its original selection.

On upgrade, verify the stylesheet, operation names and public exports. Run
`node --test tests/screen-capture.test.mjs` and `bun run test:screen-capture`
from `ui/` with the desktop runtime built. The optional `--native` CDP test
uses real screen recording permission with temporary full-screen test windows.
