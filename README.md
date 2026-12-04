# 2048 · 合并方块

一个可直接安装、离线可玩的 2048 PWA。原生 HTML / CSS / JavaScript 实现，没有前端框架或运行时依赖。

![桌面端界面](screenshots/wide.png)

线上地址：<https://2048.game.slq.moe>

## 功能

- **经典 2048 规则**：上下左右移动、相同数字合并、合并得分。
- **自定义棋盘**：行数 `n` 与列数 `m` 均可设为 2–10，开始新游戏前可调整。
- **1/大小 生成概率**：新方块按 `1 / 方块大小` 的权重抽取，2 约 50%，4 约 25%，8 约 12.5%……上限 2048。
- **本地最高分**：按棋盘尺寸分别记录在 `localStorage`，本局进度也会自动保存。
- **完整操作方式**：方向键 / WASD、手机滑动，滑动手势带方向判定。
- **动效与状态反馈**：方块滑行、合并弹跳、得分浮动、无效方向抖动、达成 2048 提示。
- **PWA 能力**：Web App Manifest、Service Worker、离线缓存、安装引导、Maskable 图标。
- **响应式与无障碍**：适配手机 / 平板 / 桌面，支持键盘焦点、屏幕阅读器播报与减弱动效偏好。

## 本地运行

需要 Node.js 20 或更高版本。

```bash
npm start
```

打开 <http://127.0.0.1:4173>。

`npm start` 会先执行 `npm run build`，再启动只服务 `dist/` 的零依赖本地服务器。

> 不要直接用 `python3 -m http.server` 把**项目根目录**作为静态目录启动：根目录包含
> Wrangler 凭据、测试和开发工具。需要静态服务器时，请指向 `dist/`。

### 安装到桌面

- **Chrome / Edge**：地址栏右侧会出现安装图标；也可以打开浏览器菜单选择“安装 2048”。页面顶部的“安装应用”按钮在浏览器支持时也会出现。
- **iPhone / iPad**：用 Safari 打开，点分享按钮，选择“添加到主屏幕”。

## 测试

```bash
npm test
```

使用 Node.js 内置测试运行器，覆盖移动、合并顺序、计分、生成概率、棋盘尺寸、游戏结束判定等纯逻辑。

## 规则细节

- 初始棋盘只生成一张 **2**。
- 每次有效移动后，在随机空位生成一张新方块；无效方向不生成、不计分。
- 两张相同数字相撞时合并成两倍大小的方块，得分增加合并后的数字。同一轮中每张方块最多参与一次合并。
- 新方块大小从 `2, 4, 8, …, 2048` 中按权重 `1 / 大小` 抽取。由于无限长的概率分布无法归一化，尾部以 2048 为上限。
- 当棋盘没有空位，且上下左右四个方向都无法改变局面时，本局结束。
- 最高分按 `行数 × 列数` 分开记录，避免不同尺寸的分数直接比较。

## 数据存储

所有数据仅保存在当前设备的 `localStorage`：

| 键 | 内容 |
| --- | --- |
| `btr2048.v1.best.<rows>x<cols>` | 对应尺寸的最高分 |
| `btr2048.v1.save` | 当前对局（棋盘、分数、是否结束等） |
| `btr2048.v1.last-size` | 上次使用的棋盘尺寸 |

清除站点数据会同时清除最高分与当前进度。

## 目录结构

```text
.
├── index.html              # 页面结构
├── styles.css              # 视觉样式与响应式布局
├── js/
│   ├── app.js              # 界面、输入、存储、动效、PWA 安装
│   └── engine.js           # 无 DOM 的纯游戏逻辑
├── tests/
│   └── engine.test.mjs     # Node 单元测试
├── manifest.webmanifest    # PWA 清单
├── sw.js                   # Service Worker 离线缓存
├── icons/                  # 应用图标（含 maskable）
├── screenshots/            # 安装界面截图
├── cloudflare/
│   └── _headers            # Cloudflare 静态资源响应头
├── scripts/
│   ├── build-static.mjs    # 生成 dist/ 静态产物
│   └── wrangler.mjs        # 使用仓库内配置目录运行 Wrangler
├── wrangler.jsonc          # Cloudflare Workers 配置
└── server.mjs              # 仅服务 dist/ 的零依赖本地静态服务器
```

## 部署到 Cloudflare Workers

项目使用 Workers Static Assets 托管，部署目标为自定义域名
`2048.game.slq.moe`。静态产物会生成到 `dist/`，不会被提交到 Git。

### 首次部署

需要 Node.js 20+、一个已激活的 Cloudflare Zone，以及拥有 Workers 权限的
Cloudflare 账户。

```bash
npm ci
npm run cf:whoami   # 检查登录状态
npm run cf:login    # 在浏览器中完成 Cloudflare 授权
npm run cf:deploy   # 构建 dist/ 并部署
```

`cf:login` 通过 `scripts/wrangler.mjs` 运行，授权信息与日志会保存在
`.wrangler-home/`（已加入 `.gitignore`），不会写入系统全局目录。

部署成功后，`wrangler.jsonc` 中声明了 Custom Domain，Cloudflare 会自动创建
DNS 记录并签发 HTTPS 证书。首次部署完成后，打开
<https://2048.game.slq.moe> 验证。

如果只做配置校验、不实际部署：

```bash
npm run cf:dry-run
```

在本地使用真实 Workers runtime 预览静态资源与响应头：

```bash
npm run cf:dev
# http://127.0.0.1:8787
```

### 发布新版本

1. 修改前端文件。
2. 同步提升 `sw.js` 中的 `CACHE_NAME`（当前为 `btr2048-v2`）。
3. 执行 `npm run cf:deploy`。

> `dist/` 是生成产物，不要手动修改或提交。所有修改都应发生在源文件中。

### CI 部署

Cloudflare 提供的 `CLOUDFLARE_API_TOKEN` 与 `CLOUDFLARE_ACCOUNT_ID` 环境变量
可以被 Wrangler 直接读取。CI 中执行 `npm ci && npm run cf:deploy` 即可，无需
交互式登录。API Token 至少需要 Workers Scripts 的编辑权限，并只存放在 CI
Secret 中。

### 其他静态托管

`npm run build` 生成的 `dist/` 也可以上传到任意静态托管。项目内所有资源路径
均为相对路径，支持部署在子目录；但 Service Worker 应位于站点根路径或对应的
子路径 scope 下。

## 浏览器支持

面向支持 ES Modules、`<dialog>`、Pointer Events 与 Service Worker 的现代浏览器（Chrome / Edge / Safari / Firefox 近期版本）。不支持 Service Worker 的环境仍可正常游戏，只是没有离线缓存。
