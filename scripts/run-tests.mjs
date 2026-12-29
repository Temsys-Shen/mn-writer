// 用项目自带的 Vite 打包 TypeScript 测试，再交给 Node 执行，不新增测试依赖。
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { build } from 'vite'

const root = process.cwd()
const testsDir = join(root, 'tests')
const files = readdirSync(testsDir)
  .filter((name) => name.endsWith('.test.ts'))
  .sort()

let passed = 0
let failed = 0

for (const name of files) {
  const entry = join(testsDir, name)
  const result = await build({
    configFile: false,
    root,
    logLevel: 'silent',
    build: {
      write: false,
      target: 'node22',
      lib: { entry, formats: ['es'], fileName: name.replace(/\.ts$/, '') },
      rollupOptions: {
        external: ['node:assert/strict'],
      },
    },
  })
  const output = Array.isArray(result) ? result[0] : result
  const code = output.output[0].code
  const url = 'data:text/javascript;base64,' + Buffer.from(code).toString('base64')
  try {
    await import(url)
    console.log(`✓ ${name}`)
    passed += 1
  } catch (error) {
    console.error(`✗ ${name}`)
    console.error(error)
    failed += 1
  }
}

console.log(`\n测试文件：${passed} 通过，${failed} 失败`)
if (failed > 0) process.exitCode = 1
