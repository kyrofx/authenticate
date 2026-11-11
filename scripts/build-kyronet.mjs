#!/usr/bin/env node
// Generates the KyroNET token stylesheet from design/kyronet/tokens.json and
// copies the system's stylesheet and fonts to the two places that load them.
// Run with: npm run kyronet:build
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'design/kyronet');
const tokens = JSON.parse(fs.readFileSync(path.join(src, 'tokens.json'), 'utf8'));

const themes = tokens.color.themes.map((t) => t.id);
const primary = themes[0];

function fontFaces(fontDir) {
  return tokens.type.fonts
    .map((f) => {
      const file = path.basename(f.file);
      return [
        '@font-face {',
        `  font-family: "${f.family}";`,
        `  src: url("${fontDir}/${file}") format("woff2");`,
        `  font-weight: ${f.weight};`,
        `  font-style: ${f.style || 'normal'};`,
        '  font-display: swap;',
        '}',
      ].join('\n');
    })
    .join('\n\n');
}

function declarations(theme) {
  const lines = [];
  for (const t of tokens.color.tokens) {
    const value = typeof t.value === 'string' ? t.value : t.value[theme] ?? t.value[primary];
    lines.push(`  --${t.name}: ${value};`);
  }
  return lines;
}

function staticDeclarations() {
  const lines = [];
  for (const [name, stack] of Object.entries(tokens.type.families)) {
    lines.push(`  --font-${name}: ${stack};`);
  }
  for (const family of ['spacing', 'radius', 'size']) {
    for (const t of tokens[family]?.tokens ?? []) {
      lines.push(`  --${t.name}: ${t.value};`);
    }
  }
  return lines;
}

function build(fontDir) {
  const out = [
    `/* ${tokens.name} — generated from tokens.json (version ${tokens.version}). Do not edit; run npm run kyronet:build. */`,
    '',
    fontFaces(fontDir),
    '',
    `:root, [data-theme="${primary}"] {`,
    `  color-scheme: ${primary};`,
    ...staticDeclarations(),
    ...declarations(primary),
    '}',
  ];
  for (const theme of themes.slice(1)) {
    out.push('', `[data-theme="${theme}"] {`, `  color-scheme: ${theme};`, ...declarations(theme), '}');
  }
  return out.join('\n') + '\n';
}

function writeTarget(dir, { stylesheet }) {
  fs.mkdirSync(path.join(dir, 'fonts'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'tokens.css'), build('./fonts'));
  for (const f of tokens.type.fonts) {
    const file = path.basename(f.file);
    fs.copyFileSync(path.join(src, 'fonts', file), path.join(dir, 'fonts', file));
  }
  if (stylesheet) {
    fs.copyFileSync(path.join(src, 'kyronet.css'), path.join(dir, 'kyronet.css'));
    fs.copyFileSync(path.join(src, 'icons.svg'), path.join(dir, 'icons.svg'));
  }
  console.log(`wrote ${path.relative(root, dir)}`);
}

// Hosted pages link the system stylesheet directly.
writeTarget(path.join(root, 'packages/server/public/kyronet'), { stylesheet: true });
// The dashboard implements the system with Tailwind, so it only needs tokens.
writeTarget(path.join(root, 'packages/dashboard/src/styles/kyronet'), { stylesheet: false });
