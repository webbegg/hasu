import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { hasuBrain } from './server/plugin.ts'

export default defineConfig({
  plugins: [react(), hasuBrain()],
  server: { port: 5199 },
})
