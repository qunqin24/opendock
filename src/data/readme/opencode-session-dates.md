# opencode-session-dates

给 OpenCode Desktop 的 Home 会话列表加上"最后更新时间"，方便在几十条会话里快速判断哪条是新的。

A small GUI plugin for OpenCode Desktop that shows the last-updated date on each Home session row.

## 功能

- 每行右侧显示日期：
  - 今天：`今天 18:06`
  - 昨天：`昨天 09:12`
  - 今年：`11-18 18:06`
  - 更早：`2025-11-18`
- 鼠标悬停显示完整时间
- 每分钟刷新相对日期，每 5 分钟重新读取一次会话时间
- 中英文界面自动切换（`今天/昨天` 或 `Today/Yesterday`）
- 纯 GUI 插件，不修改 `app.asar`，不联网，不上传任何数据

## 安装

在全局或项目的 `opencode.jsonc` 里加入插件：

```jsonc
{
  "plugins": ["opencode-session-dates"]
}
```

本地开发时也可以直接写目录：

```jsonc
{
  "plugins": ["C:/Users/you/Documents/opencode-session-dates"]
}
```

要求：

- OpenCode Desktop 2.4.x
- GUI 插件 API 目前是实验性接口，升级 OpenCode 后可能需要适配

## 卸载

从 `plugins` 数组里删掉这一项，或在 **Settings → Extensions → Plugins** 里关闭插件。不会留下任何应用文件改动。

## 工作原理

1. 插件 `setup` 里用 `ctx.client.session.list()` 分页读取根会话的 `time.updated`；
2. 用 `MutationObserver` 监听 Home 列表的会话行；
3. 在每行的 `[data-slot="home-session-labels"]` 末尾追加一个日期 `span`；
4. 用 `ctx.add(Style, css)` 注入样式。

所有数据来自本机 OpenCode 服务，不发起外部请求。

## 限制

- 只装饰 **Home** 列表；搜索弹窗、侧边栏标签页不加日期
- 通过 DOM 注入实现，不是官方行渲染 API；OpenCode 改版导致选择器变化时会失效（删掉插件即可恢复原样）
- 日期按系统本地时区显示

## 开发

```bash
# 语法检查
npm test

# 本地加载：在 opencode.jsonc 的 plugins 里写本目录路径
```

插件入口是 `gui-experimental.cjs`，CommonJS，默认导出 `Plugin.define({ setup })`。修改后 OpenCode Desktop 会热加载插件。

## License

MIT
