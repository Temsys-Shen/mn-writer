import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { bootstrapStorage } from './lib/storage'
import { waitForHost } from './mn/host'

// 先等宿主通道就绪。
// 浮动窗口立即可用，嵌入脑图区的视图要等原生层注入垫子。
void Promise.all([bootstrapStorage(), waitForHost()]).finally(async () => {
  const { default: App } = await import('./App')
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})
