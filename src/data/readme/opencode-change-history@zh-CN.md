# OpenCode Change History

[English](./README.md) · 简体中文

查看 [OpenCode](https://opencode.ai/) 当前终端会话中已记录的文件变更，包括逐文件统计、修改历史和 Diff。

**No Git. No Snapshots. No Extra Storage.** 变更历史根据 OpenCode 已有的会话记录在内存中生成，也适用于非 Git 项目。

## 核心特性

- **Changes** 侧边栏展示累计行数、增删行比例和可折叠的文件树；统计数字滚动更新，刚变更的文件会短暂高亮。
- **Change history** 弹窗展示逐文件时间线、原生统一格式 Diff、精确的完整写入量、重建的 edit/patch Diff、子代理任务变更，以及有明确标记的局部预览。
- 随 OpenCode 记录工具结果而更新，支持手动刷新，以及暂存撤销、重做和提交撤销。
- 支持 OpenCode V2 原生工具结果，以及迁移到 V2 后可识别的 V1 工具记录。

## 界面展示

| 位置 | 展示内容 |
| --- | --- |
| 会话侧边栏 → **Changes** | 会话累计统计和有变更记录的文件。会话目录外的文件归入 **Other files**。 |
| 宽终端中的 **Change history** | 左侧是文件列表，右侧是所选文件的编号时间线和 Diff。可拖动分隔线调整列表宽度。 |
| 窄终端中的 **Change history** | 每次显示一个区域。打开文件查看时间线和 Diff，再通过 **‹ Files** 返回。 |

## 从 npm 安装

请使用本版本的兼容目标 **OpenCode CLI v2.4.2**。运行以下命令安装：

```sh
opencode plugin add opencode-change-history@latest
```

也可以在 `~/.config/opencode/cli.json`（或 `$XDG_CONFIG_HOME/opencode/cli.json`）中加入同一配置项，保留已有设置：

```json
{
  "plugins": ["opencode-change-history@latest"]
}
```

OpenCode 会安装 npm 包并加载它的 `./tui` TSX 入口。这是一个纯 TUI 插件，应配置在 `cli.json` 中。无需全局安装 npm 包、启动额外服务或执行构建。OpenCode 会监听 `cli.json`，需要时可用 `/reload` 强制重新加载。

## 使用方法

1. 打开或创建会话，显示会话侧边栏即可看到 **Changes**。
2. 点击 **View details ›**、输入 `/changes`，或在命令面板选择 **Session change history**。快捷键为 `<leader>` 后按 `h`（默认 Leader 为 `Ctrl+X`）。点击侧边栏里的文件可直接打开它的最新修改记录。
3. 使用 `Tab` / `Shift+Tab` 切换焦点。在文件列表中用方向键浏览、`Enter` 打开文件、`v` 切换树形／平铺视图、`s` 切换排序。在时间线中点击编号，或用 `←` / `→` 和 `Home` / `End` 切换记录。在 Diff 中用方向键滚动。`Page Up` / `Page Down` 在文件列表有焦点时滚动列表，其他情况下滚动 Diff。按 `r` 刷新，按 `Esc` 关闭弹窗。

## 更新

安装示例使用 `@latest`，由 OpenCode 管理更新。如果在 `cli.json` 中固定了版本，请将其替换为更新且兼容的版本。参阅 [OpenCode 插件文档](https://opencode.ai/docs/plugins#manage)。

## 禁用或卸载

- **暂时禁用：**在 `cli.json` 中的安装项后面加入 `"-opencode-change-history"`。删除禁用项即可恢复。
- **卸载：**从 `cli.json` 中删除安装项和禁用项；或运行 `opencode plugin remove opencode-change-history@latest`（如果安装时使用了其他版本标识，请替换成实际使用的标识），再删除可能存在的禁用项。OpenCode 可能保留自己的包缓存和界面偏好，原有会话历史也仍保留在 OpenCode 中。

## 工作原理

插件通过 OpenCode V2 的公开客户端分页读取当前会话消息，从工具的成功结果中提取文件操作和经过验证的 Read 结果，在内存中汇总。工具完成事件会触发增量更新。切换会话会释放上一会话的内存历史；重连或手动刷新会从 OpenCode 重新读取。

本项目统计的是**操作写入量**，不是文件首尾版本之间的净变化：

- 成功的 `write` 按提交内容的完整行数计入“写入”。新建和覆盖都计全量，因为这就是该操作写入的内容。
- `edit` 按替换实际新增/删除的行数计入。
- `patch` / `apply_patch` 按 chunk 中的 `+` / `-` 行数计入，支持同一路径重复修改、移动与空文件创建。
- 删除操作在原生 Diff 或已验证的旧状态可用时，按删除行数计入。

完整 `write` 输入是写入量的主要证据。完整 `Read` 仍用于为 `edit` / `patch` 提供重放基线，并在可用时提供与旧文件的对比。插件识别两种 Read 格式：迁移记录中的 `display` 行范围元数据，以及 V2 带行号输出（用请求的 `offset`/`limit` 校验完整性）。返回行数恰好用满 `limit` 的 Read 按部分文件处理，不会冒充完整基线。

后续完整 `Read` 可以验证文件状态，引擎因此能反向重放可逆的 edit/patch。若 `Read` 与无法验证的重放链冲突，会报告 `baseline_conflict`；写入量不会因此被改写。

Diff 使用带资源预算的线性空间 Myers 算法。整文件完全不同的重写会走精确快速路径。预算耗尽时会生成合法的粗略 Diff，并将行数标记为近似（`~`）和原因 `diff_budget_exceeded`；降级结果绝不会冒充精确值。CRLF、空文件、末尾换行、重复文本和大文件均有明确处理。

`write` 的展示是 **Full write**（新建时为 **New file**）：把提交的完整内容显示为全 `+` 块，而不是与旧文件的对比。若存在已验证的旧状态，引擎仍保留旧文件对比能力，但不会改变操作写入量。

源码审计、状态模型、原因码与剩余上游限制见 [`docs/reconstruction-audit.md`](./docs/reconstruction-audit.md)。

插件不通过 Git、快照、工作目录或 OpenCode 数据库重建变更。安装缓存由 OpenCode 管理，拖动分隔线时 OpenCode 会保存宽度偏好。插件不会单独存储变更历史。

### 开发诊断

设置 `OPENCODE_CHANGE_HISTORY_DEBUG=1` 后，插件会输出不含文件内容的汇总和每条不完整/部分记录。每条记录包含稳定的原因码（如 `truncated_input`、`truncated_read`、`baseline_conflict`、`ambiguous_replace`、`partial_diff`、`diff_budget_exceeded`），以及基线类型、行数质量和 Diff 质量。日志不会输出文件源码。

## 变更统计规则

- **`+` 表示写入行数**，不是首尾版本之间的净新增。`write` 统计提交的完整内容；`edit`/`patch` 统计新增行。重复写入相同内容会再次计入，因为那是一次新的写入操作。
- **`-` 表示移除行数**，来自 `edit`、`patch` 和删除操作。整文件 `write` 计入 `-0`，因为该视图不声称知道旧文件的 delta。
- 统计的是历史操作量。先新增 10 行、随后删除同样的 10 行，累计为 **+10 / −10**。
- 成功的 `edit`、`patch`、`write`、迁移后的 `apply_patch`，以及 Code Mode `execute` 等提供明确文件变更元数据的工具，均可提供统计依据。失败或未完成的调用、没有结构化文件变更结果的 Shell 命令不计入。
- 精确行数来自完整的结构化工具输入、原生已记录数据，或作为统计口径的已验证前后状态。edit/patch 的 **Reconstructed** 行数是精确的，不再显示 `~`。
- `~` 只用于真正近似的结果，例如截断的写入内容，或资源预算耗尽后的粗略 Diff。近似值不会掩盖未知记录：总计可能显示 `+~12?`。
- `?` 表示至少有一条记录的行数未知，例如写入内容缺失，或删除操作的旧文件行数不可得。即使同时存在精确值或估算值，未知标记也会保留。
- **No Changes** 表示已确认操作没有写入任何文本；空 `write` 显示为 **Empty file write**。同内容覆盖在操作写入量语义下仍然是一次完整写入。
- **Partial** 表示缺少完整 Diff，但该记录的行数仍可能是精确的。从工具输入生成的预览会明确标记，不能用于确认变更。
- 暂存撤销会隐藏受影响的历史，重做后恢复。提交撤销后，OpenCode 已删除的消息不再产生历史记录。分支显示 OpenCode 复制过来的历史。任务结果暴露子会话 ID 时，子代理的文件变更会归入父会话对应的 task 消息之下，并遵循子会话的目录、撤销边界和文件操作。

## 已知限制

- OpenCode 不会为 `write` 记录原生 Diff。完整提交内容的写入量仍然精确，但若此前没有完整 `Read` 或 `write` 建立旧状态，就无法提供与旧文件的对比。
- 截断或缺失的写入内容无法给出精确全量。会按记录到的片段显示 `~`（估算），完全没有内容时显示 `?`。
- 格式化不会单独记录。写入量反映提交内容，不一定等于磁盘上格式化后的文件。后续完整 `Read` 可以证明格式化结果，但不会改写操作写入量。
- 未被当前会话工具记录的编辑不可见。无法重建没有元数据的 Shell 变更，也无法重建工具报错前留下的文件变更。后续 `Read` 与重放链冲突时会报告 `baseline_conflict`。
- 超大重写通常通过“完全不同”的快速路径获得精确结果。若部分重叠的重写耗尽 Diff 工作预算，行数会标记为 `~` 和原因 `diff_budget_exceeded`，不会冒充精确值。
- 返回行数用满请求 `limit` 的 Read 按部分文件处理，因为文件可能还有后续内容，不会作为完整基线。
- Code Mode 对记录数量和补丁大小有限制。超过四层嵌套的子代理会话不会被继续追踪；已删除或无法访问的子会话会被跳过。
- 路径按词法归一化，无法事后解析未记录的工作目录、符号链接及跨环境别名。记录了来源和目标的移动归在目标路径下。

## 兼容版本

本版本面向 **OpenCode CLI v2.4.2**（OpenCode V2、OpenTUI 0.9.9、Solid 1.9.17）。本次发布验证不覆盖其他 OpenCode 版本或平台。OpenCode V1 不能作为宿主，本包也不提供桌面端或网页端界面。

## 本地开发与测试

在仓库根目录使用 Bun 1.4.2、Node.js/npm 和 `tar`：

```sh
bun install --frozen-lockfile
bun test
bun run check
npm pack --dry-run
archive=$(npm pack)
node scripts/check-package.mjs "$archive"
```

如需在单次启动中加载源码，从要打开的项目目录执行以下命令，并将示例路径替换为插件仓库的绝对路径：

```sh
OPENCODE_CLI_CONFIG_CONTENT='{"plugins":["/absolute/path/to/opencode-change-history"]}' opencode
```

`src/core/` 的解析器处理会话消息和工具结果，不导入 SDK 或 TUI 运行时。`src/session-history.ts` 接入 SDK，`src/tui.tsx` 注册侧边栏和弹窗命令。参阅 [OpenCode TUI 插件开发文档](https://opencode.ai/docs/build/plugins/cli)和[变更日志](./CHANGELOG.zh-CN.md)。

## 许可证

[MIT](./LICENSE)
