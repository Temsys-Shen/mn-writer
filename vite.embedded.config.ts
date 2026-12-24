import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/**
 * 嵌入视图用的页面构建。
 *
 * 脑图区的网页视图由插件自行建立，没有宿主注册的 mnpanel 协议处理器，
 * /pkg/ 开头的资源地址取不到，样式与脚本都加载失败。
 *
 * 这份构建参照 Zotero Connector 的做法：产出一个 iife 单文件，
 * 页面用普通脚本标签引用，资源地址为相对路径。
 * 打包器必须同时降级 import.meta 与动态导入，
 * 否则普通脚本无法解析这些语法。
 */
export default defineConfig({
  base: "./",
  define: {
    __MN_NATIVE_BRIDGE__: true,
    "import.meta.url": JSON.stringify("./assets/app.js"),
    "import.meta.resolve": JSON.stringify((specifier: string) => specifier),
  },
  plugins: [react()],
  build: {
    outDir: "embedded-dist",
    emptyOutDir: true,
    target: "safari17",
    minify: false,
    sourcemap: false,
    manifest: false,
    modulePreload: false,
    assetsInlineLimit: 0,
    cssCodeSplit: false,
    rollupOptions: {
      output: {
        // 打成单个文件，页面用普通脚本标签引用，不受模块脚本的跨源限制。
        inlineDynamicImports: true,
        entryFileNames: "assets/app.js",
        assetFileNames: "assets/app[extname]",
      },
    },
  },
});
