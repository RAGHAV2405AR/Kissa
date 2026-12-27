# Third-party notices

## AI Comic Factory

Upstream project: https://github.com/jbilcke-hf/ai-comic-factory

License: Apache License 2.0. The upstream project identifies its license in
https://github.com/jbilcke-hf/ai-comic-factory/blob/main/LICENCE.md.

Kissa adapts the upstream getSystemPrompt and predictNextPanels workflow, SDXL rendering parameters, modern-color comic art preset and staggered Layout1 panel
composition into its own React page rendering and Worker image pipeline.
Kissa changes panel grouping to honor caption lengths and adapts image dimensions
to page layout. The upstream application and its public Hugging Face Space
remain separate from the deployed Kissa runtime. The private Space renderer runs the original SDXL base model using the upstream 30-step, guidance-9 settings and adds consented reference conditioning. The public Space is not a public inference API. The prior FLUX custom renderer remains available only as an explicitly selected configuration.

Full upstream license: see AI-COMIC-FACTORY-LICENSE.md.

## Mukta typeface

Mukta Regular is distributed under the SIL Open Font License 1.1. The bundled
font and its license are in `frontend/public/fonts/`. The MIT license applies
to Kissa's original code; third-party components retain their respective licenses.

## Sarvam Voice Agents Web SDK

`frontend/src/vendor/sarvam-voice/browser.mjs` bundles the browser entry point of `@sarvam/voice-agents-sdk` 0.0.42 under the MIT license. Its license is included alongside the bundle. The browser build uses native WebSocket and excludes the SDK's optional Node audio packages. The bundle can be reproduced with esbuild using `dist/browser.js` as the entry point and `--bundle --platform=browser --target=es2022 --format=esm --minify --legal-comments=eof`.

Kissa patches that bundle to omit signed-session URLs and raw provider messages from console logs, wait for the server acknowledgement or greeting audio before reporting a connection, handle WebSocket promise errors, and avoid leaving a periodic send timer running after a call.
