# 开发、部署与维护

本文是 2048 PWA 的操作手册。它回答“改什么、在哪里改、怎么验证、怎么上线”；
游戏规则和渲染机制见[架构文档](architecture.md)。

## 环境要求

- Node.js 20 或更高版本。
- 首次安装依赖：`npm ci`。
- Cloudflare 操作需要一个已激活的 `slq.moe` Zone，以及对该 Zone 有 Workers 权限的
  Cloudflare 账户。

## 本地开发

```bash
npm ci
npm start
```

`npm start` 会先构建 `dist/`，再启动 <http://127.0.0.1:4173>。服务只暴露
`dist/`，不会暴露项目根目录中的 Wrangler 凭据、测试或开发工具。

`npm start` 只在启动时构建一次。改完源码后可以：

```bash
npm run build
```

然后刷新浏览器；不需要重启静态服务器。直接改 `dist/` 没有意义，下一次构建会覆盖。

不要用 `python3 -m http.server` 指向项目根目录。需要普通静态服务器时，指向
`dist/`。

## 测试

```bash
npm test
```

测试使用 Node.js 内置 runner，直接导入 `js/engine.js`，覆盖：

- 四个方向的移动和合并；
- 单轮不重复合并；
- 计分；
- 生成分布的概率、边界和生成位置；
- 棋盘校验、尺寸和结束判定。

UI、Service Worker 和 Cloudflare 行为不在这组单元测试内，发布前需要做一次浏览器
验证（见下文）。

## 发布前检查清单

1. 修改源文件，不直接修改 `dist/`。
2. 如果改动会影响前端缓存内容，提升 `sw.js` 中的 `CACHE_NAME`。
3. 执行 `npm test`。
4. 执行 `npm run cf:dry-run` 检查构建和 Wrangler 配置。
5. 本地执行 `npm start`，至少验证一次开始游戏、移动、刷新恢复、数字样式切换、明暗主题切换和弹窗打开/关闭。
6. 提交 Git（建议），保证线上版本能对应到代码版本。
7. 执行 `npm run cf:deploy`。
8. 按“线上验证”检查自定义域名和 PWA。

只修改 `README.md`、`docs/` 或测试文件时，不会影响 `dist/`，不需要重新部署。

### 什么时候必须改缓存版本

只要以下文件有变化，就应把 `CACHE_NAME` 从当前值提升，例如
`btr2048-v2` → `btr2048-v3`：

- `index.html`
- `styles.css`
- `js/app.js`
- `js/engine.js`
- `manifest.webmanifest`
- `fonts/`、`icons/`、`screenshots/`
- `sw.js` 的预缓存清单

字体子集只包含当前文案用到的字符；新增界面文案后，如果要让新字符也使用
Maple Mono CN，按 [`fonts/README.md`](../fonts/README.md) 重新生成子集。

`sw.js` 本身会被浏览器重新检查，但已安装用户的应用资源来自 Cache Storage。版本号
不变时，新安装的 Service Worker 会继续复用同名缓存，旧文件也可能残留。提升版本号
可以让新 Worker 写入新缓存并在激活时删除旧缓存。

## 首次部署与 Cloudflare 授权

```bash
npm run cf:whoami    # 检查当前登录状态
npm run cf:login     # 打开浏览器完成 OAuth
npm run cf:deploy
```

在无桌面浏览器、容器或远程环境中，使用设备授权：

```bash
npm run cf:login -- --device
```

按照命令输出的地址和代码在任意浏览器中授权即可。

授权信息保存在仓库内的 `.wrangler-home/`，该目录已被 `.gitignore` 忽略。不要提交
它，也不要把它复制到公开目录。所有 Wrangler 命令应通过 `npm run cf:*` 或
`node scripts/wrangler.mjs ...` 运行，确保使用同一个配置目录。

## 发布到 Cloudflare Workers

```bash
npm run cf:deploy
```

这个命令实际做三件事：

1. 执行 `npm run build`，从源文件生成 `dist/`。
2. 把 `dist/` 作为 Workers Static Assets 上传。
3. 发布新的 Worker 版本，Custom Domain 继续指向
   <https://2048.game.slq.moe>。

不需要登录 Cloudflare 后台手动拖文件。正常更新也不需要重新添加域名。

### 部署配置

部署目标由 [`wrangler.jsonc`](../wrangler.jsonc) 决定：

- Worker 名称：`btr2048`
- 静态资源目录：`./dist`
- Custom Domain：`2048.game.slq.moe`

`cloudflare/_headers` 会随构建进入 `dist/_headers`，控制响应头。当前关键规则：

- `sw.js` 使用 `Cache-Control: no-cache`，便于浏览器检查更新。
- `manifest.webmanifest` 使用短缓存。
- 全站附带基础安全响应头。

### 自定义域名

`2048.game.slq.moe` 是 `slq.moe` Zone 下的三级域名。使用 Workers Custom Domain
时，Cloudflare 会为它创建 DNS 记录并签发证书。要求：

- `slq.moe` 是当前账户下的 active Zone。
- 目标主机名没有冲突的 CNAME。
- Custom Domain 与 Route 是两种不同方式，本项目使用 Custom Domain。
- 根域和 `www` 是不同主机名，不会自动共享同一个 Worker 绑定。

刚部署后如果出现 `TLS handshake failure`，通常是证书仍在签发。等待几分钟再试；
不要立即删除并重复创建域名。

## 线上验证

```bash
curl -I https://2048.game.slq.moe/
curl -I https://2048.game.slq.moe/sw.js
curl -I https://2048.game.slq.moe/manifest.webmanifest
```

预期：

- 首页返回 `200`。
- `sw.js` 返回 `Content-Type: text/javascript`，且有 `Cache-Control: no-cache`。
- Manifest 返回 `application/manifest+json`。
- 不存在的静态资源返回 `404`，不会回退成首页 HTML。

浏览器验证：

1. 打开 <https://2048.game.slq.moe/>，开始新游戏并移动几步。
2. 刷新页面，确认本地最高分和当前对局恢复。
3. 切换一次日间/夜间主题，刷新页面确认选择被记住。
4. DevTools → Application → Manifest，确认无安装错误。
5. Application → Service Workers，确认状态为 activated。
6. 勾选 Network 的 Offline，刷新，确认仍能进入游戏。
7. 已安装的 PWA 应能接收新版 Service Worker；必要时关闭并重新打开应用。

## 回滚

优先使用 Wrangler 回滚到上一个 Worker 版本：

```bash
node scripts/wrangler.mjs rollback
```

也可以进入 Cloudflare Dashboard：

**Workers & Pages → btr2048 → Deployments / Versions**

选择历史版本重新发布。回滚不会删除 Custom Domain，也不需要重新配置 DNS。

如果回滚了 Worker，但用户浏览器里仍缓存着新前端，需要同时回滚 `CACHE_NAME` 或发布
一个带新缓存版本的修复版。

## CI 部署

Cloudflare 提供 API Token 方式，适合 GitHub Actions 或其他 CI。CI 中执行：

```bash
npm ci
npm run cf:deploy
```

环境变量：

- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`

Token 至少需要 Workers Scripts 编辑权限，以及目标 Zone 的读取和 Workers Routes
权限。Token 只能放在 CI Secret 中，不要写入仓库、`.env` 提交文件或日志。

## 常见问题

| 现象 | 优先检查 |
| --- | --- |
| `npm run cf:deploy` 提示未登录 | 执行 `npm run cf:login`；远程环境使用 `-- --device` |
| 部署后线上仍是旧页面 | `CACHE_NAME` 是否已提升；硬刷新；DevTools 中卸载旧 Service Worker 后重开 |
| 页面打不开或 DNS 无记录 | Custom Domain 是否已创建；Zone 是否 active；等待 DNS 传播 |
| TLS handshake failure | 证书可能仍在签发，等待几分钟；确认没有冲突 DNS 记录 |
| 部署失败并提示 Custom Domain 冲突 | 检查是否有已有 CNAME 或同主机名绑定到其他 Worker |
| 本地预览出现 404 | 先执行 `npm run build`；确认访问的是 4173 而不是旧端口 |
| 修改源码后页面没变 | 本地先重新构建；线上确认部署的是新 Worker 版本 |
| 最高分“消失” | 不同 origin 的 localStorage 不共享；确认访问的是同一个自定义域名 |

## 安全约定

- `dist/` 只包含公开静态资源；构建脚本使用白名单，不要把源码目录直接上传。
- `.wrangler-home/` 包含 Cloudflare OAuth 凭据，必须保持在 `.gitignore` 中。
- 本地预览只服务 `dist/`，不要改回项目根目录。
- 不要把 API Token 粘贴到对话、代码或提交记录中。
- 发布前检查 `git status`，确认没有把 `.env`、凭据或构建工具配置加入暂存区。

## 其他静态托管

`npm run build` 生成的 `dist/` 可以部署到任何静态托管。所有路径均为相对路径，但
Service Worker 必须位于站点根路径或对应的子路径 scope 内；如果部署在子路径，
Manifest 的 `start_url`、`scope` 和 Service Worker 注册路径都需要一起验证。
