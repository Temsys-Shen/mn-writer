import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { bootstrapStorage } from './lib/storage'
import { waitForHost } from './mn/host'

// 先等宿主通道就绪，再读存储。
//
// 浮动窗口立即可用，嵌入脑图区的视图要等原生层注入垫子。
// 读存储要判断通道是否存在，通道没就绪时判断结果是错的，
// 嵌入视图会因此读自己那份空的浏览器存储，读不到文稿。
void waitForHost()
  .then(() => bootstrapStorage())
  .finally(async () => {
  const { default: App } = await import('./App')
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
  })
