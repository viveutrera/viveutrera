import { createHash } from 'node:crypto';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

const base = '/acogida/';
const projectFile = (path: string) => fileURLToPath(new URL(path, import.meta.url));

function buildMediaEndpoint(directory: string, mode: string) {
  const env = loadEnv(mode, process.cwd(), 'VITE_ACOGIDA_SUPABASE_');
  const url = env.VITE_ACOGIDA_SUPABASE_URL?.trim();
  const key = env.VITE_ACOGIDA_SUPABASE_PUBLIC_KEY?.trim();
  if (!url && !key) return;
  if (!url || !key) throw new Error('Configura la URL y la clave pública de Supabase para Acogida.');

  let publicKey = key.startsWith('sb_publishable_');
  if (!publicKey) {
    try {
      publicKey = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString('utf8')).role === 'anon';
    } catch {
      publicKey = false;
    }
  }
  if (!publicKey) throw new Error('La compilación de Acogida requiere una clave pública publishable o anon.');

  const destination = join(directory, 'api');
  const config = Buffer.from(JSON.stringify({ url: new URL(url).origin, public_key: key })).toString('base64');
  cpSync(projectFile('./sw-hosting/api'), destination, { recursive: true });
  writeFileSync(join(destination, 'media-config.php'), [
    '<?php',
    "$config = json_decode(base64_decode('" + config + "'), true);",
    "$config['media_directory'] = dirname(__DIR__, 2) . '/media/acogida';",
    'return $config;',
    '',
  ].join('\n'));
}

export default defineConfig(({ mode }) => ({
  base,
  plugins: [
    react(),
    {
      name: 'acogida-service-worker',
      apply: 'build',
      writeBundle({ dir }) {
        if (!dir) throw new Error('La PWA requiere un directorio de compilación.');
        const source = readFileSync(projectFile('./src/offline/sw.js'), 'utf8');
        const publicHtml = readFileSync(join(dir, 'index.html'), 'utf8');
        const publicAssets = [...publicHtml.matchAll(/(?:src|href)="([^"]+)"/g)]
          .map((match) => match[1])
          .filter((url) => url.startsWith(base + 'assets/'));
        const urls = [
          base,
          ...['manifest.webmanifest', 'icons/acoge-cruz-192.png', 'icons/acoge-cruz-512.png'].map((file) => base + file),
          ...new Set(publicAssets),
        ];
        const version = createHash('sha256')
          .update(source)
          .update(JSON.stringify(urls))
          .update(publicHtml)
          .update(readFileSync(projectFile('./public/manifest.webmanifest')))
          .update(readFileSync(projectFile('./public/icons/acoge-cruz-192.png')))
          .update(readFileSync(projectFile('./public/icons/acoge-cruz-512.png')))
          .digest('hex').slice(0, 16);

        const worker = source
          .replace('__CACHE_VERSION__', version)
          .replace("'__SHELL_URLS__'", JSON.stringify(JSON.stringify(urls)));
        writeFileSync(join(dir, 'sw.js'), worker);
        buildMediaEndpoint(dir, mode);
      },
    },
  ],
  build: {
    rollupOptions: {
      input: {
        guide: projectFile('./index.html'),
        admin: projectFile('./admin/index.html'),
      },
    },
  },
}));
