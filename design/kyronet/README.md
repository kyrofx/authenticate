# KyroNET design system (vendored)

Aegis is styled from the KyroNET design system. This folder is a verbatim copy
of the system's published files; do not edit them here.

- Source: https://claude.ai/artifact/98DhnN1wBr5BcXfXLKzQXz (tokens version 2)
- `BRAND.md` is the brand book. Read it before changing any interface.
- `tokens.json` is the single source of every colour, size, radius and type value.
- `kyronet.css` is the system's stylesheet of `kn-` classes.
- `templates/` holds the reference markup for each page template.

## Updating

1. Replace the files in this folder with the new published versions.
2. Run `npm run kyronet:build` from the repository root.
3. Commit the regenerated files under `packages/server/public/kyronet/` and
   `packages/dashboard/src/styles/kyronet/`.

`scripts/build-kyronet.mjs` generates `tokens.css` (CSS custom properties and
`@font-face` rules) from `tokens.json` and copies the stylesheet and fonts to
where the server and the dashboard load them. Nothing else defines token
values: the dashboard's Tailwind theme and the hosted pages both read these
variables.

## What Aegis keeps of its own

Deliberate differences from the system live in Aegis's own files, never in
this folder:

- `packages/server/public/aegis.css` for the hosted pages.
- `packages/dashboard/src/styles/globals.css` and the dashboard components.
