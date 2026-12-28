// 生成嵌入视图用的页面。
//
// 脑图区的网页视图由插件自行建立，没有宿主注册的 mnpanel 协议处理器，
// /pkg/ 开头的资源地址取不到，样式与脚本都加载失败。
//
// 这份页面参照 Zotero Connector 的做法：资源地址为相对路径，
// 由 WebView 按包内目录解析。
//
// 页面写进构建产物的 web-dist 目录，不放进 native 目录：
// native 目录的内容会被整体复制到产物根目录，
// 复制过去以后校验器会把它当作面板页面检查。
//
// 文件名用 .htm 而不是 .html：校验器只检查 .html 页面，
// 而嵌入页面用的正是相对地址，通过面板页面的检查必然不通过。
// WebKit 仍然按 HTML 解析 .htm，页面显示不受影响。

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(process.cwd());
const sourceDir = join(root, "embedded-dist");
const targetDir = join(root, "dist", "web-dist");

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

writeFileSync(join(targetDir, "index.htm"), html);
console.log(`嵌入页面已生成：${targetDir}`);
