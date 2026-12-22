import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    rolldownOptions: {
      onLog(level, log, defaultHandler) {
        const clientOnlyLucideDirective = level === 'warn'
          && log.code === 'MODULE_LEVEL_DIRECTIVE'
          && /lucide-react[\\/](?:dist[\\/])?esm[\\/](?:Icon|context)\.mjs$/i.test(log.id || '');
        if (clientOnlyLucideDirective) return;
        defaultHandler(level, log);
      },
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'firebase-auth',
              test: /node_modules[\\/](?:firebase[\\/]auth|@firebase[\\/]auth)[\\/]/,
              priority: 20,
            },
            {
              name: 'firebase-firestore',
              test: /node_modules[\\/](?:firebase[\\/]firestore|@firebase[\\/]firestore)[\\/]/,
              priority: 20,
            },
            {
              name: 'react-vendor',
              test: /node_modules[\\/](?:react|react-dom|scheduler)[\\/]/,
              priority: 15,
            },
            {
              name: 'firebase-vendor',
              test: /node_modules[\\/](?:firebase|@firebase)[\\/]/,
              priority: 10,
            },
            {
              name: 'icon-vendor',
              test: /node_modules[\\/]lucide-react[\\/]/,
              priority: 5,
            },
          ],
        },
      },
    },
  },
});
