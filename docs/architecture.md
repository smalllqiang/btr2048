# 架构与技术设计

## 定位与边界

2048 是一个纯静态、可安装、可离线运行的单页 PWA：

- 没有后端、数据库、账号系统或网络 API。
- 游戏状态、最高分和进行中的对局全部保存在浏览器的 `localStorage`。
- 生产环境只把静态产物交给 Cloudflare Workers Static Assets 托管。
- 服务器仅负责传输文件，不参与游戏逻辑。

因此，修改规则、界面或存档时只需要改前端源码；修改托管方式时只需要改构建和
Wrangler 配置。

## 模块结构

| 位置 | 职责 |
| --- | --- |
| [`js/engine.js`](../js/engine.js) | 纯游戏逻辑：棋盘、移动、合并、计分、生成方块、结束判定。无 DOM、无存储。 |
| [`js/app.js`](../js/app.js) | 页面状态、DOM 渲染、键盘/滑动输入、动画、`localStorage`、主题切换、弹窗与安装入口。 |
| [`index.html`](../index.html) | 页面骨架、设置/帮助/结算弹窗、可访问性标记、首屏主题初始化。 |
| [`styles.css`](../styles.css) | 明暗两套颜色变量、视觉系统、方块配色、动画、响应式布局、减弱动效适配。 |
| [`sw.js`](../sw.js) | 离线缓存、导航回退、缓存版本管理。 |
| [`manifest.webmanifest`](../manifest.webmanifest) | PWA 名称、图标、启动路径、主题色和安装截图。 |
| [`scripts/build-static.mjs`](../scripts/build-static.mjs) | 把允许公开的静态文件复制到 `dist/`。 |
| [`scripts/wrangler.mjs`](../scripts/wrangler.mjs) | 在仓库内隔离 Wrangler 配置目录后运行 Wrangler。 |
| [`server.mjs`](../server.mjs) | 本地预览，只服务 `dist/`。 |
| [`wrangler.jsonc`](../wrangler.jsonc) | Cloudflare Worker 名称、静态资源目录和 Custom Domain。 |

游戏引擎与界面之间只通过普通值传递数据，因此 `engine.js` 可以脱离浏览器运行，
由 Node 测试直接导入。

## 游戏数据流

1. 开局创建空棋盘，随机生成一张值为 2 的方块。
2. 输入方向后，`move(board, direction)` 返回新棋盘、是否发生变化、得分增量和
   每张旧方块的目标位置。
3. 有变化时更新分数，并按当前选择的新方块分布，在随机空位生成一张新方块。
4. 如果新方块无处生成，且没有任何方向能改变棋盘，则本局结束。
5. 每次有效移动后把棋盘、分数、分布和状态写入本地存档。
6. 页面刷新时优先恢复存档；没有存档时才显示棋盘尺寸与分布设置。

移动和合并的具体实现、边界条件与顺序约束都在 `engine.js` 中，测试位于
[`tests/engine.test.mjs`](../tests/engine.test.mjs)。需要修改规则时，以源码和测试
为准，不在文档中复制算法代码。

### 规则中的固定约定

- 棋盘尺寸支持 `2–10` 行和列。
- 初始方块固定为 `2`。
- 合并得分等于合并后新方块的数值。
- 新方块分布可选，取值集中在 `engine.js` 的 `SPAWN_DISTRIBUTIONS`：
  - `inverse`（默认）：权重为 `1 / 方块大小`，取值上限为 `2048`；
  - `mostly-two`：90% 生成 `2`，10% 生成 `4`。
- 分布属于开局设置，和棋盘尺寸一样只在开始新游戏时生效，并随对局存档。
- 最高分按 `行数 × 列数` 和分布分别记录，避免不同难度互相覆盖。

## 渲染与动画

棋盘由三层 DOM 组成：

- 背景格子层：根据行列数生成单元格。
- 方块层：每个数字一个绝对定位节点，通过百分比 `transform` 对齐格子。
- 动画影子层：移动时克隆旧方块，滑向目标格后在下一帧重新渲染最终棋盘。

方块宽度和高度按棋盘行列均分，字体大小、间距和圆角由 `app.js` 根据实际棋盘尺寸
计算。棋盘不是固定 4×4 尺寸，矩形棋盘和 2×10、10×2 等极端比例也需要保持可用。

动画只负责视觉过渡，游戏状态在动画开始前已经更新。快速连续输入会在动画期间被
忽略，避免视觉状态与模型状态错位。

无障碍约定：

- 棋盘和方块带有可读标签，移动结果通过 `aria-live` 区域播报。
- 弹窗使用原生 `<dialog>`，设置、帮助和结算共享同一套焦点管理。
- `prefers-reduced-motion` 开启时跳过滑行动画和大部分装饰动画。

## 颜色主题

配色由 `styles.css` 顶部的语义变量集中管理：`:root` 是日间主题，
`[data-theme="dark"]` 覆盖为夜间主题。组件只引用 `--bg`、`--paper`、`--ink`、
`--surface`、`--inverse-bg` 这类语义变量，不再各自写死颜色。棋盘和方块始终保持
深色背景与暖色方块，因此两套主题共用同一组方块配色。

主题状态：

- 未手动选择时跟随系统 `prefers-color-scheme`，系统切换时会实时更新。
- 顶部按钮手动切换后写入 `localStorage`，之后不再跟随系统。
- `index.html` 头部内联脚本在样式表加载前恢复主题，避免夜间用户看到浅色闪屏；
  `js/app.js` 负责切换按钮、`<meta name="theme-color">` 和 `color-scheme` 同步。
- 主题只是界面偏好，不写入对局存档，也不影响游戏规则和最高分。

## PWA 与离线策略

`manifest.webmanifest` 使用相对路径，生产环境部署在
`https://2048.game.slq.moe/` 根路径。

Service Worker 行为：

- 安装时预缓存应用外壳、图标、截图和核心脚本。
- 导航请求网络优先，离线时回退到缓存的 `index.html`。
- 其他同源静态资源缓存优先，未命中时再请求网络并写入缓存。
- 激活时删除旧版本缓存。
- 使用 `skipWaiting()` 和 `clients.claim()`，新版本可以接管已打开的页面。

缓存名集中在 `sw.js` 的 `CACHE_NAME`。修改任何会被预缓存的资源后必须提升该版本，
否则已安装用户可能继续使用旧资源。具体发布步骤见[维护文档](maintenance.md)。

## 本地存储

全部键名以 `btr2048.v1` 为前缀，具体常量定义在 `js/app.js` 顶部。当前结构：

| 键 | 值 |
| --- | --- |
| `btr2048.v1.best.<rows>x<cols>` | 对应棋盘尺寸、默认 `inverse` 分布的最高分 |
| `btr2048.v1.best.<rows>x<cols>.<distribution>` | 同尺寸、非默认分布的最高分 |
| `btr2048.v1.save` | 当前对局：尺寸、分布、棋盘、分数、是否结束、是否已达成 2048、步数 |
| `btr2048.v1.last-size` | 上次使用的棋盘尺寸 |
| `btr2048.v1.spawn-distribution` | 上次使用的新方块分布 |
| `btr2048.v1.theme` | 手动选择的主题：`light` 或 `dark`；没有该键时跟随系统 |

默认 `inverse` 分布沿用旧版最高分键，已有记录升级后不会丢失；其他分布使用带
分布后缀的独立键。存档会校验版本、尺寸、棋盘形状和方块值。无效或过期的存档会被
忽略，不会阻止游戏启动。旧存档缺少分布字段时按 `inverse` 恢复。用户清除站点数据
会同时删除最高分和当前对局。

## 构建与部署边界

生产产物由 `npm run build` 生成到 `dist/`。构建脚本使用显式白名单，只复制：

- 页面、样式、PWA 清单和 Service Worker；
- `js/` 下的两个前端模块；
- `icons/` 与 `screenshots/`；
- `cloudflare/_headers`。

`dist/` 是生成目录，不进入 Git。这样部署包不会包含测试、Wrangler 凭据、开发工具或
本地配置。

Cloudflare Worker 没有自定义入口脚本，只使用 Workers Static Assets；域名和
Custom Domain 在 `wrangler.jsonc` 中声明。响应头由 `cloudflare/_headers` 控制，
其中 `sw.js` 明确使用 `no-cache`，避免 Service Worker 更新被边缘缓存延迟。

## 关键约束与陷阱

- **必须保留相对路径。** 站点部署在根路径；如果未来改到子路径，需要同时检查
  Manifest 的 `start_url`/`scope`、Service Worker 注册路径和缓存路径。
- **`sw.js` 必须在站点根路径。** 当前位置可以获得全站 scope，离线导航才能覆盖
  整个应用。
- **不要直接修改 `dist/`。** 它每次构建都会被删除重建。
- **不要把项目根目录作为静态服务器目录。** 根目录包含 `.wrangler-home/` 本地凭据。
  本地预览只服务 `dist/`。
- **不要把 Wrangler 凭据提交到 Git。** `.wrangler-home/`、`.dev.vars` 和 `.env`
  都应在忽略列表中。
- **最高分按 origin 隔离。** 自定义域名和 workers.dev 预览地址属于不同来源，各自
  拥有独立的本地分数和存档。
