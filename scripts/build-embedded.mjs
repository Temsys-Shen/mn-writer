// 生成嵌入视图用的页面。
//
// 脑图区的网页视图由插件自行建立，没有宿主注册的 mnpanel 协议处理器，
// /pkg/ 开头的资源地址取不到，样式与脚本都加载失败。
//
// 这份页面参照 Zotero Connector 的做法：资源地址为相对路径，
// 由 WebView 按包内目录解析。

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(process.cwd());
const sourceDir = join(root, "embedded-dist");
const targetDir = join(root, "native", "web-dist");

const script = readFileSync(join(sourceDir, "assets", "app.js"), "utf8");
const style = readFileSync(join(sourceDir, "assets", "app.css"), "utf8");

mkdirSync(join(targetDir, "assets"), { recursive: true });
writeFileSync(join(targetDir, "assets", "app.js"), script);
writeFileSync(join(targetDir, "assets", "app.css"), style);

const html = `<!doctype html>
<html lang="zh-Hans">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <meta name="theme-color" content="#f4f1ea" />
    <title>MN Writer</title>
    <link rel="stylesheet" href="./assets/app.css" />
  </head>
  <body>
    <div id="root"></div>
    <script src="./assets/app.js"></script>
  </body>
</html>
`;

writeFileSync(join(targetDir, "index.html"), html);
console.log(`嵌入页面已生成：${targetDir}`);
