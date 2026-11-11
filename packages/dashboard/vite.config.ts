import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'fs';

/*
 * kyronet-guard: fails the build when source references something outside the
 * KyroNET design system. Tailwind's theme is already restricted to the
 * system's tokens, but an unknown class only generates no CSS; this makes it
 * an error instead. The spec is design/kyronet/BRAND.md.
 */
const SPACE_STEPS = new Set(['0', 'px', '0.5', '1', '2', '3', '4', '6', '8', '12', '16', '24']);

const FORBIDDEN: Array<{ pattern: RegExp; why: string }> = [
  { pattern: /#[0-9a-fA-F]{3,8}\b/g, why: 'hex colour literal; use a KyroNET token' },
  { pattern: /\bfont-(serif|bold|extrabold|black|light|thin|extralight)\b/g, why: 'Geist and Geist Mono at 400/500/600 only' },
  { pattern: /\bitalic\b/g, why: 'no italics; use weight 500 for emphasis' },
  { pattern: /\b(shadow|drop-shadow|ring|ring-offset|blur)-[\w[\]./%-]+/g, why: 'no shadows, rings or blur' },
  { pattern: /\bbackdrop-blur\b/g, why: 'no blurred glass; the scrim is bg at 70%' },
  { pattern: /\bbg-gradient-[\w-]+/g, why: 'no gradients' },
  { pattern: /\banimate-(spin|ping|pulse|bounce)\b/g, why: 'nothing loops; no spinners' },
  { pattern: /\b(Loader2?|LoaderCircle|shimmer)\b/g, why: 'no spinners or shimmer' },
  { pattern: /\brounded(-[trbl]{1,2})?-(xl|2xl|3xl)\b/g, why: 'radius is sm, md, lg or full' },
  { pattern: /\btext-(2xs|xs|sm|base|lg|xl|[2-9]xl)\b/g, why: 'use a KyroNET text style (text-h1 ... text-small)' },
  { pattern: /\bmax-w-(xs|sm|md|lg|xl|[2-7]xl|prose|screen-\w+)\b/g, why: 'use max-w-content, max-w-measure or a component width' },
  { pattern: /\b(text|bg|border|rounded|shadow|p[xytrbl]?|m[xytrbl]?|gap|tracking|leading|font|duration)-\[/g, why: 'arbitrary value; use a token' },
  { pattern: /\bduration-(?!80\b|120\b)\w+/g, why: 'motion is 80ms or 120ms' },
  { pattern: /@fontsource/g, why: 'fonts ship with the KyroNET tokens' },
  { pattern: /aegis-theme/g, why: 'theme lives in the kn_theme cookie' },
];

const SPACING_CLASS =
  /(?<![\w-])-?(?:p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|gap|gap-x|gap-y|space-x|space-y|inset|inset-x|inset-y|top|bottom|left|right|h|w|size|min-h|min-w|max-h)-(\d+(?:\.\d+)?)(?![\w.[/-])/g;

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(tsx?|css)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function kyronetGuard(): Plugin {
  return {
    name: 'kyronet-guard',
    buildStart() {
      const src = path.resolve(__dirname, 'src');
      // The generated token file is the one place values are allowed to live.
      const generated = path.join(src, 'styles', 'kyronet');
      const problems: string[] = [];

      for (const file of walk(src)) {
        if (file.startsWith(generated)) continue;
        const lines = fs.readFileSync(file, 'utf8').split('\n');
        lines.forEach((line, index) => {
          const where = `${path.relative(__dirname, file)}:${index + 1}`;
          for (const { pattern, why } of FORBIDDEN) {
            pattern.lastIndex = 0;
            const match = pattern.exec(line);
            if (match) problems.push(`${where}  "${match[0]}"  ${why}`);
          }
          SPACING_CLASS.lastIndex = 0;
          let match: RegExpExecArray | null;
          while ((match = SPACING_CLASS.exec(line))) {
            if (!SPACE_STEPS.has(match[1])) {
              problems.push(`${where}  "${match[0]}"  off the spacing scale (1, 2, 3, 4, 6, 8, 12, 16, 24)`);
            }
          }
        });
      }

      if (problems.length > 0) {
        this.error(`kyronet-guard: ${problems.length} off-system reference(s)\n` + problems.join('\n'));
      }
    },
  };
}

export default defineConfig({
  plugins: [kyronetGuard(), react()],
  // Assets must be served under /panel/ because the server mounts the SPA at that path.
  base: '/panel/',
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
});
