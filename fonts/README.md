# 界面字体

界面使用 [Maple Mono CN](https://github.com/subframe7536/maple-font) v7.9，
OFL-1.1 许可（见 [`LICENSE.txt`](LICENSE.txt)）。只保留界面实际用到的 400 和 700
两档字重，并按当前文案裁切字符集：每个文件约 75 KB，合计约 150 KB。

`index.html`、`js/app.js`、`js/engine.js`、`sw.js`、`manifest.webmanifest` 中出现
的字符都会被收集，另外包含全部可打印 ASCII 字符。新增文案时如果出现子集外的
字符，浏览器会改用系统字体；需要让新字符也使用 Maple Mono CN 时，重新生成子集：

```bash
# 1. 下载并解压 MapleMono-CN.zip（v7.9），保留 MapleMono-CN-Regular.ttf 与
#    MapleMono-CN-Bold.ttf 在仓库根目录，例如 .fonts-tmp/ 下。
# 2. 收集界面字符：
node -e '
const fs = require("node:fs");
const files = ["index.html", "js/app.js", "js/engine.js", "sw.js", "manifest.webmanifest"];
const text = files.map((file) => fs.readFileSync(file, "utf8")).join("");
let chars = "";
for (let code = 0x20; code <= 0x7e; code += 1) chars += String.fromCharCode(code);
chars += "\u00a0" + [...new Set([...text])].filter((char) => char.codePointAt(0) > 0x7f).join("");
fs.writeFileSync(".fonts-chars.txt", chars);
'
# 3. 生成 WOFF2 子集（需要 fonttools）：
pyftsubset .fonts-tmp/MapleMono-CN-Regular.ttf --text-file=.fonts-chars.txt \
  --flavor=woff2 --output-file=fonts/maple-mono-cn-400.woff2
pyftsubset .fonts-tmp/MapleMono-CN-Bold.ttf --text-file=.fonts-chars.txt \
  --flavor=woff2 --output-file=fonts/maple-mono-cn-700.woff2
```

完成后删除临时文件，并在 `styles.css` 中确认 `@font-face` 的字重与文件名一致。
字体会进入 Service Worker 的预缓存清单；改动字体文件后要提升 `sw.js` 中的
`CACHE_NAME`。
