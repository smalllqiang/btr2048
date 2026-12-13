# 项目文档

这里是 2048 PWA 的深度文档。面向玩家和第一次运行的说明在根目录
[README](../README.md)。

| 文档 | 内容 |
| --- | --- |
| [架构与技术设计](architecture.md) | 模块职责、数据流、渲染与 PWA 机制、存储结构、构建与部署边界 |
| [开发、部署与维护](maintenance.md) | 本地开发、测试、Cloudflare 发布、缓存版本、回滚、故障排查 |

## 阅读路径

- 想运行、游玩或安装：从 [README](../README.md) 开始。
- 想改游戏规则或界面：先读 [架构与技术设计](architecture.md)，再读对应源码。
- 想发布新版本或处理线上问题：直接看 [开发、部署与维护](maintenance.md)。

## 权威来源

文档解释设计和约定，不替代源码：

- 游戏规则：[`js/engine.js`](../js/engine.js)
- 界面、输入、主题、存档和安装：[`js/app.js`](../js/app.js)
- 离线缓存策略：[`sw.js`](../sw.js)
- 构建白名单：[`scripts/build-static.mjs`](../scripts/build-static.mjs)
- Cloudflare 部署配置：[`wrangler.jsonc`](../wrangler.jsonc)
