# OpenCode 的 OpenDock 插件市场

[English](https://github.com/qunqin24/opendock/blob/HEAD/packages/opencode-plugin/README.md) · 简体中文

装上它，OpenCode 里就多了一个插件市场：浏览 [OpenDock](https://www.opendock.net/zh) 收录的所有插件，点一下就能安装，以后更新、卸载也在这里，不用离开 OpenCode，也不用改配置文件。桌面版和终端都能用，也可以直接让智能体帮你找。

![OpenCode 桌面版设置里的“插件市场”页：可以搜索、筛选，每个插件都有安装按钮](https://raw.githubusercontent.com/qunqin24/opendock/HEAD/packages/opencode-plugin/docs/market.zh.png)

## 安装

需要 OpenCode 2（在 2.6 上测试过）。在终端里运行这条命令，不是在 OpenCode 里：

```sh
opencode plugin add opencode-opendock
```

然后重启 OpenCode。桌面版会问一次要不要启用 OpenDock，点**启用**就行。它列出的权限“Send actions and mutations to OpenCode servers”，就是用来安装、更新和卸载插件的。

## 在 OpenCode 桌面版里

打开**设置**，左侧会多出两页。

### 插件市场

找插件、装插件。

- **搜索**：按名称或功能搜索，也可以按分类、支持的 OpenCode 版本、是否已安装来筛选。
- **排序**：按综合排名、下载量、星标、最近更新或名称排序，可以切换列表和卡片。
- **看详情**：点开插件，能看到它的 README、星标、下载量、健康度和最近版本，还能查看作者的其他插件。
- **安装**：可以装到所有项目，也可以只装到当前打开的项目。

![插件详情页：README、概况、最近版本和安装按钮](https://raw.githubusercontent.com/qunqin24/opendock/HEAD/packages/opencode-plugin/docs/plugin.zh.png)

### 已安装插件

列出这个 OpenCode 加载的所有 npm 插件和版本。可以检查更新，更新一个或全部更新，也可以卸载不再用的。加载失败的插件会在这里显示错误原因。有新版本时会弹出提醒，最多一天一次。

![“已安装插件”页：显示版本，有“检查更新”按钮，每个插件都能卸载](https://raw.githubusercontent.com/qunqin24/opendock/HEAD/packages/opencode-plugin/docs/installed.zh.png)

在输入框里输入 `/market` 或 `/market-installed`，也能打开这两页。

## 在终端里

| 输入 | 看到什么 |
|---|---|
| `/market` | 所有插件，按排名排列 |
| `/market git` | 和关键词匹配的插件 |
| `/market-installed` | 已经装了哪些，哪些有更新 |

在插件上按回车，就能看它的简介，并安装、更新或卸载。

![在终端里用 /market git 搜索，再打开一个插件选择安装方式](https://raw.githubusercontent.com/qunqin24/opendock/HEAD/packages/opencode-plugin/docs/terminal.zh.png)

在插件列表里，`ctrl+o` 切换到已安装插件，`ctrl+r` 重新加载目录；在已安装列表里，`ctrl+u` 全部更新。这两个命令也在命令面板（`ctrl+p`）的 OpenDock 分组里。

## 让智能体帮你找

像平时一样说出需求就行：

> 帮我找个能写提交信息的插件。

智能体会去 OpenDock 搜索，把结果告诉你。安装或卸载之前都会先征求你同意。

## 说明

- **所有项目，还是当前项目**：“所有项目”会写进全局的 OpenCode 配置；“只安装到当前项目”会写进项目里的`.opencode/opencode.jsonc`，保留原有的注释和格式。
- **OpenCode 1 的插件**：只支持 OpenCode 1 的插件在 OpenCode 2 里无法加载。市场里能看到它们，但不会帮你安装。
- **远程服务器**：插件装在 OpenCode 服务端所在的机器上，所以终端连的是远程服务器时也能用。
- **语言**：插件简介有英语、简体中文、繁体中文、日语、韩语、西班牙语、法语、德语、葡萄牙语和俄语（有译文时）。终端里跟随系统语言。

## 选项

可以不设。需要时，在 `~/.config/opencode/opencode.json` 里这样写：

```jsonc
{
  "plugins": [
    { "package": "opencode-opendock", "options": { "locale": "ja" } }
  ]
}
```

| 选项 | 默认值 | |
|---|---|---|
| `locale` | 取自 `OPENDOCK_LOCALE`、`LC_ALL`、`LANG` | 简介和分类名的语言 |
| `site` | `https://www.opendock.net` | 使用另一个 OpenDock 站点 |

## 卸载

```sh
opencode plugin remove opencode-opendock
```

用它装的插件会保留。

## 更多

- [报告问题](https://github.com/qunqin24/opendock/issues)
- [工作原理和开发说明（英文）](https://github.com/qunqin24/opendock/blob/HEAD/packages/opencode-plugin/docs/development.md)
- MIT 许可证
