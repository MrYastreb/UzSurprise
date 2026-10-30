import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,  // ✅ Это позволяет заходить с телефона
    port: 5173,  // Порт можно указать явно (не обязательно, но удобно)
    open: true   // Автоматически открывает браузер при запуске
  }
})