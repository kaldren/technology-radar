import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Relative paths, so the site works under any GitHub Pages address.
export default defineConfig({ base: './', plugins: [react()] })
