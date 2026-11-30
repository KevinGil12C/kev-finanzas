import 'sweetalert2/dist/sweetalert2.min.css'
import './style.css'
import { boot } from './app'

async function syncBuildCache(): Promise<void> {
  try {
    const prev = localStorage.getItem('kf_build_v')
    if (prev !== __APP_VERSION__) {
      localStorage.setItem('kf_build_v', __APP_VERSION__)
      if ('caches' in window) {
        const keys = await caches.keys()
        await Promise.all(keys.map((key) => caches.delete(key)))
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations()
        await Promise.all(regs.map((reg) => reg.update()))
      }
    }
  } catch {
    /* ignorar si storage/caches no están disponibles */
  }
}

void syncBuildCache().finally(() => {
  void boot()
})
