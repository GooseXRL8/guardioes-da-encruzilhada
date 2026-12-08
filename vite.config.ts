import { defineConfig } from 'vite';

// es2022: main.ts usa await no topo para iniciar o WASM.
export default defineConfig({ base: './', build: { target: 'es2022' } });
