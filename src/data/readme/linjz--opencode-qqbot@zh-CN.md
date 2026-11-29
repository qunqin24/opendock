# OpenCode QQ Bot

[English](README.md) | [简体中文](README.zh-CN.md)

通过 QQ 机器人与 [OpenCode](https://opencode.ai) AI 编程助手对话——双向监控桌面会话、远程发起任务、权限审批与选择弹窗直达 QQ、图片语音双向、长任务不丢答案。

[![npm version](https://img.shields.io/npm/v/@linjz/opencode-qqbot)](https://www.npmjs.com/package/@linjz/opencode-qqbot)
[![License](https://img.shields.io/badge/license-MIT-green)](./LICENSE)
[![QQ Bot](https://img.shields.io/badge/QQ_Bot-API_v2-red)](https://bot.q.qq.com/wiki/)
[![Bun](https://img.shields.io/badge/Bun->=1.0-fbf0df)](https://bun.sh)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6)](https://www.typescriptlang.org/)

> 面向中文用户。OpenCode V2（桌面后台服务）+ QQ 官方开放平台机器人（C2C 单聊 / 群聊 @）。

## 功能一览

| 能力 | 说明 |
|---|---|
| 双向对话 | QQ 消息直达 opencode 会话，AI 回复推回 QQ（markdown 渲染、长文自动结构化分条：表格不拆散、代码块围栏自动修补） |
| 桌面会话镜像 | 📋 摘要卡：桌面会话的最近一轮问答实时推送到 QQ（默认全文） |
| 驾驶舱 | `/status` 单点总控——服务器/会话/模型/Agent/观察/镜像/队列/日志一屏尽收；`/status watch on|off` 与 `/status mirror on|off` 是观察与桌面摘要镜像的唯一开关（工具里程碑 🔧 推送） |
| **权限审批** | opencode 发起权限请求 → QQ 收 🔐 四键卡片（允许一次/总是允许/拒绝/忽略），点按钮静默生效（点击后该按钮回显 ✓/✗，其余按钮保持原样），也可文字回复"允许/总是/拒绝" |
| **选择弹窗桥接** | opencode 的 Form（选择/多选/布尔/文本）→ QQ 📝 卡片，点按钮或回字母（A/B/C）作答；桌面端回合发起的审批/表单**同样**推送（常驻监听，12s 轮询，bot 空闲也收得到） |
| 远程指令 | `/new /cancel /status /sessions /history /models /agents /rename /progress /queue /ledger /send /undo /amend /goal /compact /redo /btw` |
| 忙时 steer | 回合进行中收到新消息默认并入当前回合（官方 steer 语义）；`/queue <文本>` 显式排队；`QQ_BUSY_DEFAULT=queue` 切回经典 FIFO |
| goal 模式 | `/goal <目标>` 直通引擎目标模式——状态变化通知 + kickoff 🎯 归属；`/goal` 查状态，pause/resume/clear 控制 |
| 富媒体 | 收图（原生附件给 AI 看图）；**收语音**（QQ 内置 ASR 免费转文字进 prompt）；**收文本/PDF/Office 文档**（txt/md/代码等直接注入，docx/xlsx/pptx 本地提取文本，PDF 原样注入；旧版 doc/xls/ppt 明确指引转换）；**发图/发文件**——AI 调原生 `qq_send_file` 工具（路径白名单+幂等去重+精确错误，失败会告诉你可以发哪些根目录；`QQ_SEND_FILE:` 标记保留为降级通道）或 `/send <路径>`，20MB 上限 |
| 引用上下文 | 长按引用某条消息提问，AI 能感知被引用的内容（我方回复也会入索引缓存） |
| 长任务不丢 | 前台 30min 超时 → 后台等待（SSE + 轮询，最长 24h）；停滞 30min 主动提醒（带「已停滞/状态不明/已终结未回传」状态位 + 最近工具动作 + 无进展时长） |
| 投递幂等 | 双层去重：同 msgId 跨进程原子占位 + 同内容在途指纹（窗口=并发在途；已完成消息的重发按重发处理）；同文长回复 24h 出站去重；「已收到」受理回执默认关（`QQ_ACK_RECEIPT=1` 调试召回） |
| 重启恢复 | 网关 session/seq 落盘，重启优先 RESUME（服务端只补断线窗口，不重放 backlog）；在途台账启动对账——已答补投、在跑重挂、排队挂失只通知永不误派 |
| 渲染保真 | 出站有序列表 `1.` 自动转 `1、`（QQ 渲染器对 `N.` 型会跨段续编，实测 `N、`/`一、` 完全保真），代码块内不动、幂等 |
| 自恢复 | 开机竞态退避、端口漂移自动发现与热换基、巡检告警（QQ 主动消息）、看门狗进程守护、单实例锁心跳 + 60s 周期自检（锁被他人接管/锁文件消失 → 自杀退出，杜绝多实例暗跑） |
| 安全 | fail-closed 名单准入（名单外一律拒绝）、下载域白名单、日志密钥打码、推送内容脱敏、危险命令审批由 opencode 权限表驱动（QQ 端四键直达） |

### v0.3.18 新特性

- **v0.3.19 热修**：`bin/openqq.js` 的 TDZ（暂时性死区）曾致 0.3.16-0.3.18 全部 `openqq` 子命令启动即 `ReferenceError`——声明顺序已修并补 bin 冒烟套件入测试链；同批修复监督租约 `--once` 自相让贤（5min 巡检被稀释成 10min，改 channel 优先级+时间戳租约，pid 仅诊断）。
- **`qq_send_file` 一等工具**：AI 经原生工具发本机文件/图片到 QQ——JSON Schema 契约+结构化精确错误（白名单拒绝时直接列出可用根目录）；旧 `QQ_SEND_FILE:` 文本标记保留为降级。不再猜标记。
- **系统级通道指令**：QQ 渲染/格式规则以会话指令注入（`<context key="qq">`），不再拼接进 prompt 正文——桌面端会话历史零污染。
- **驾驶舱**：`/status` 升为单点总控，观察（`watch`）与桌面摘要镜像（`mirror`）的唯一开关入口；独立 `/watch` `/mirror` 命令退役。
- **死回合诚实续作**：三信号判死（末活动阈值+工具在飞豁免窗+回合未终结）→ abort 结果留痕（判据/动作/后果三段）→ 续作 prompt 点名在飞工具去重；abort 未确认时强制模型先核进程/副作用再重做写操作。
- **忙时默认 steer**：回合进行中收到消息默认并入当前回合（官方 steer 语义）；`/queue <文本>` 显式排队。
- 工程面：69 套件并发测试链、state 存储加固、`deploy/` 退役、设计文档双向对账。详见 [v0.3.18 Release](https://github.com/linjz3376/opencode-qqbot/releases/tag/v0.3.18)。

## 快速开始

### 前置条件

1. **QQ 机器人凭据**：到 [QQ 开放平台](https://q.qq.com) 创建机器人，拿到 **AppID** 与 **AppSecret**（沙箱调试先在管理端配沙箱账号；正式环境需配服务器公网 IP 白名单）。
2. **OpenCode V2** 在本机运行（bot 连接其后台服务 API）。
3. **运行时**：bun 或 node 任一（推荐 bun；node ≥ 20 亦可，自动改用内置运行包）。

### 安装形态（默认 = 插件）

本项目**出厂形态即 OpenCode 插件**：默认安装就是插件。独立部署只是面向「无桌面 OpenCode 的服务器 / 自管守护进程」场景的显式备选，不是平级二选一。两形态并存时仲裁已内置：显式注册的 service 通道优先保活，插件通道自动让贤；摘掉 service 自启即回归插件默认（插件升级也才真正生效）。

| | 插件形态（默认） | 独立部署形态（显式备选） |
|---|---|---|
| 适合 | 默认选择：本机有 opencode 就用它 | 仅当明确声明需要：无桌面 opencode 的服务器 / 自管守护 |
| 安装 | `opencode plugin add @linjz/opencode-qqbot`（或 plugins 数组加 `"@linjz/opencode-qqbot"`） | `npm i -g @linjz/opencode-qqbot`（或 `github:linjz3376/opencode-qqbot`） |
| 常驻 | 插件自动拉起 bot，serve 重启自动恢复 | 自管：`openqq` 前台 / systemd / 任务计划 |
| 配置入口 | `openqq-setup`（扫码 + 默认注册插件）或手写 `~/.openqq/.env` | `openqq-setup --standalone`（扫码 + 独立形态指引） |

开发者从源码直装插件形态：`bun run deploy:plugin`（全量包解到全局插件目录，与应用者拿到的发布物一致）。

> **我这套算不算插件安装？** 看两层：代码装在哪（OpenCode 插件体系 vs npm 全局目录）＋ 谁在保活（插件巡检 vs OS 自启；当前当值者见 `~/.openqq/supervisor-lease.json` 的 `channel`）。两层都在插件侧才是完整插件形态；任一落在独立侧即属独立部署，按上表右侧管理。

### 配置（`~/.openqq/.env`，单点密钥）

手机 QQ 扫码绑定（自动写凭据 + **默认自动注册插件形态**，等价 `opencode plugin add`；connector 按需临时安装）：

```bash
npx -p @linjz/opencode-qqbot openqq-setup
# 显式独立部署形态：openqq-setup --standalone（已装 -g 直接可用；npx 形式同样追加该旗标）
```

或手工创建：

```ini
QQ_APP_ID=你的AppID
QQ_APP_SECRET=你的AppSecret
ALLOWED_USERS=你的QQ openid   # fail-closed：必填，非名单用户一律拒绝
OPENCODE_BASE_URL=http://127.0.0.1:<端口>/api   # opencode 桌面服务地址（2.1.x 端口动态；失联时 bot 启动会自动发现）
OPENCODE_PASSWORD=opencode 服务密码（桌面端服务配置的 Basic auth 密码）
QQ_SANDBOX=false
```

### 启动

- **插件形态**：无需手动启动——装好插件 + 配好凭据后，插件巡检自动拉起 bot；opencode 服务重启也会自动恢复。
- **独立部署形态**：`openqq` 前台运行；常驻按 OS 自选（Windows：`openqq service install` 注册计划任务；Linux `systemd --user`；macOS launchd 或 `nohup`）。

### 停止与卸载（避免误解）

- **停止 bot**：`openqq stop`（默认等待在途回合空闲，走监督矩阵优雅停止，不拉起新进程；停止后巡检不会复活，`openqq restart` 解除并恢复）。
- **只移除自启**：`openqq service uninstall`（bot 仍可能继续运行）。
- **完整停用**：`openqq service uninstall --stop-bot`（先注销自启，再受控停止 bot）。
- **插件移除边界**：`opencode plugin remove @linjz/opencode-qqbot` 只移除 OpenCode 宿主内的引导与巡检，**不会停止已独立运行的 bot**；要彻底停用请再执行 `openqq service uninstall --stop-bot`。
- **孤儿退役**：受监督拉起的 bot 在监护人（插件巡检/计划任务）全部失联且超 `QQ_ORPHAN_GRACE_MS`（默认 30 分钟，0 关闭）未续约时自动退役——杜绝「无自启、无看门狗、无人知晓」的野进程；手动前台 `openqq` 不武装此判定。插件侧另有卸任自检：插件缓存目录被移除/漂移时，巡检自动停止并不再拉起 bot。
- **不要给插件缓存打本地补丁**：`~/.cache/opencode/npm/...` 下的插件实体在 `plugin update` 后换新目录，补丁静默失效；`@latest` 未钉版本每 24h 自动更新也会冲掉——钉精确版本或接受重打（bot 启动检测到多份缓存并存会打 warn）。
- **独立部署迁回插件形态**：`openqq service uninstall`（摘除自启）→ `openqq restart`（等空闲，插件巡检接管保活）→ 可选 `npm uninstall -g @linjz/opencode-qqbot`（下次拉起即插件副本）。只注册插件而不摘 service 自启时，service 通道仍在选举中优先——扭转不生效；`openqq-setup` 默认注册时会自动检出并给出本指引。

<details>
<summary>Linux：systemd --user 单元（复制即用）</summary>

`~/.config/systemd/user/openqq.service`：

```ini
[Unit]
Description=OpenCode QQ Bot
After=network.target

[Service]
Type=simple
ExecStart=openqq
Restart=on-failure
RestartSec=30
# 凭据与数据目录（.env 写入后权限自动 0600）
Environment=HOME=%h

[Install]
WantedBy=default.target
```

```bash
systemctl --user daemon-reload
systemctl --user enable --now openqq
# 登录外也常驻：loginctl enable-linger $USER
```
</details>

<details>
<summary>macOS：launchd plist（复制即用）</summary>

`~/Library/LaunchAgents/net.opencode-qqbot.plist`：

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>net.opencode-qqbot</string>
  <key>ProgramArguments</key>
  <array><string>/usr/local/bin/openqq</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>/tmp/openqq.out.log</string>
  <key>StandardErrorPath</key><string>/tmp/openqq.err.log</string>
</dict></plist>
```

```bash
launchctl load ~/Library/LaunchAgents/net.opencode-qqbot.plist
```
</details>

> **单实例**：bot 启动时持文件锁（`~/.openqq/openqq-<appId>.lock`，10s 心跳、30s 僵尸判定）——双开时后到实例待命，宿主退出后自动接管，避免同 bot 多实例被 QQ 网关互踢。`QQ_INSTANCE_LOCK=false` 可关闭。

> **跨平台**：bot 本体零 OS 分支（纯 TS，与 QQ 官方 SDK 同形态）；运行时 bun 优先、node ≥20 自动兜底（跑内置运行包）。Linux/macOS 常驻用 `systemd --user` 或 `nohup` 即可；端口自动发现在三个系统都可用（Linux 走 `ss -tln`，macOS 走 `netstat -an -p tcp`，Windows 走 `netstat -ano -p tcp`）。

## 指令一览

| 指令 | 说明 |
|---|---|
| `/new` | 开新会话 |
| `/cancel` | 中止当前生成并清空忙碌队列 |
| `/status` | 驾驶舱：服务器/鉴权/会话/模型/Agent/观察/镜像/队列/日志；`watch` / `mirror` + `on`/`off` 为唯一开关入口 |
| `/sessions` | 列出会话并可选择切换 |
| `/history [N]` | 最近 N 轮历史（默认 3，上限 10；换行/代码块/表格完整保留） |
| `/models` | 查看或切换模型（session 级） |
| `/agents` | 查看或切换 Agent |
| `/rename <名>` | 重命名当前会话（仅本地会话标题，不改服务端标题） |
| `/progress` | 手动进度查询：工具调用/失败统计、当前在途状态（本地事件源，零模型调用） |
| `/queue` | 忙碌队列：查看 / `clear` 清空 / `drop <编号>` 定点删除 / `<文本>` 显性入队（忙碌时消息默认 steer 并入当前任务，`QQ_BUSY_DEFAULT=queue` 可改回自动排队） |
| `/ledger` | 台账视图：快照 / `check` 对账会话历史 / `settle <尾号> confirm` 人工结清（孤儿与在途可追溯） |
| `/send <路径>` | 把白名单目录内的文件/图片发到 QQ |
| `/undo` | 对齐官方：撤销上一回合，并恢复文件（回执带被撤指令，可改后重发） |
| `/amend <补充>` | 忙时插话并入当前任务（官方 steer 语义）；也可 `/queue <文本>` 显式排队 |
| `/goal <目标>` | 官方目标模式（引擎内置，v2.2.1+）：会话自主推进直到达成/卡住；`/goal` 查状态，`pause`/`resume`/`clear` 控制 |
| `/compact` `/redo` `/btw` | 官方引擎命令直通：压缩会话 / 恢复撤销 / 侧问（不写会话上下文） |

## 环境变量（可选调优）

| 变量 | 默认 | 说明 |
|---|---|---|
| `QQ_ACTIVE_DAILY_LIMIT` | 100 | 主动消息日配额（QQ 官方限制 1000/天/关系，留余量） |
| `QQ_PASSIVE_RIDE_WINDOW_MS` | 300000 | 主动降级前"骑"被动窗口的时间窗 |
| `QQ_STREAM_STAGGER_MS` | 300 | 多片回复片间错峰（0=一次性全发） |
| `QQ_SESSION_IDLE_HOURS` | 6 | 闲置会话回收阈值 |
| `QQ_INTERACTION_WATCH_SECONDS` | 12 | 常驻交互监听轮询间隔（0=关闭） |
| `QQ_BUSY_DEFAULT` | `steer` | 忙时投递默认（对齐官方 TUI「忙时 Enter steers」）：新消息并入在途回合；设 `queue` 切回客户端 FIFO 排队（旧行为） |
| `QQ_REDISPATCH_MAX_AGE_MS` | 7200000 | 启动对账时丢失消息的自动重派窗口（0=关闭自动重派只通知；受台账 24h 清账线封顶） |
| `QQ_ACK_RECEIPT` | 关 | 受理即回执气泡「已收到，正在处理」（调试期设 `true`/`on`/`1` 开启） |
| `QQ_GATEWAY_STATE_MAX_HOURS` | 6 | 网关会话持久化恢复窗口（超龄 / RESUME 被拒自动回退 IDENTIFY） |
| `QQ_EVENT_PROBE` | 关 | 插件侧事件探针（`true` 时全量事件类型落 `~/.openqq/opencode-events.jsonl`，诊断用） |
| `OPENCODE_TURN_TIMEOUT_MINUTES` | 30 | 前台回合时限（超时转后台等待） |
| `QQ_DIGEST_ANSWER_MAX_CHARS` | 0（全文） | 摘要卡答案截断上限 |
| `QQ_HISTORY_USER_CLIP` / `QQ_HISTORY_TEXT_CLIP` | 500 / 1200 | /history 用户/AI 行截断 |
| `QQ_SEND_EXTRA_ROOTS` | — | `/send` 额外允许目录（逗号分隔）；默认白名单=QQ 图片缓存 + bot 工作目录 + 数据目录 `~/.openqq`（插件形态下 bot cwd 随更新漂移，数据目录跨形态稳定） |
| `QQ_ORPHAN_MS` | 90000 | 孤儿判定阈值（受理后无下文超此时长记孤儿；合法 5s 至 60min，非法回退默认） |
| `QQ_WATCHDOG_INTERVAL_MS` | 300000 | 插件引导器巡检间隔（5min；计划任务侧由 service install 注册，默认 10min） |
| `QQ_PERM_DEFER_MS` | 500 | 审批弹卡延迟判定窗（0 至 10s）：窗口内 ask 已被其他端处置则不推 QQ 卡，与桌面静默放行对齐 |
| `QQ_PERM_SEND_GRACE_MS` | 1000 | 审批卡调 QQ API 前的可取消发送窗（0 至 10s，0 关闭）：窗内请求已被其他端处置则弃发，防“已处理通知先到、死卡后到”；与延迟判定窗合计 1500ms 总窗口 |
| `QQ_QUEUE_RECEIPTS` | 关 | 队列完成回执「队列 #N 完成」（批量排空防刷，默认关） |
| `QQ_LOG_FILE` | `~/.openqq/openqq.log`（统一日志，bot 与看门狗同文件） | 进程内文件日志路径；滚动 20MB×4 代、总预算 100MB（`QQ_LOG_MAX_MB`/`QQ_LOG_KEEP`/`QQ_LOG_TOTAL_MB` 可调） |
| `QQBOT_DEFAULT_CWD` | bot 进程工作目录 | 新会话默认项目目录（目录继承链兜底值） |
| `QQ_SANDBOX` | false | QQ 沙箱环境（REST 域切至 sandbox） |
| `QQ_INSTANCE_LOCK` | 开 | 单实例文件锁（`false` 关闭，仅排查多实例问题时临时用） |
| `QQ_BOTS` | — | 多角色 JSON 表（单进程挂多个 QQ 机器人，数据按角色分桶；缺省=单角色 legacy 形态） |
| `QQ_LANE_SCOPE` | `per-session-peer` | 会话隔离粒度：`per-session-peer`（官方 per-peer 的会话级细化）或 `per-peer` |

**内部调参（排障/测试用，日常无需理会）**

| 变量 | 默认 | 说明 |
|---|---|---|
| `QQ_ACTIVE_MINUTE_LIMIT` | 20 | 主动消息分钟滚动窗（对齐官方 20 条/分） |
| `QQ_API_CALL_TIMEOUT_MS` | 30000 | 单次引擎 API 调用超时（P11 req 层防线） |
| `QQ_SSE_SILENCE_MS` | 120000 | SSE 静默判死阈值（P8：零字节即主动重连） |
| `QQ_BG_RESUME_MAX` | 3 | 死回合自动续作上限（0=关闭；合法 0 至 5） |
| `QQ_BG_STREAM_DEAD_MS` | 15min | 后台流活性判死阈值（合法 1 至 60min） |
| `QQ_BG_TOOL_GRACE_MS` | 60min | 工具执行中的判死豁免宽限窗（有界豁免） |
| `QQ_REAPER_MIN_AGE_MS` | 40min | 僵尸收割年龄门 |
| `QQ_REAPER_SILENCE_MS` | 30min | 僵尸收割静默门 |
| `QQ_REAPER_SCAN_SECONDS` | 60 | 僵尸/孤儿巡检间隔（同巡逻 tick） |
| `QQ_ORPHAN_SCAN_SECONDS` | 60 | 孤儿账巡检间隔 |
| `QQ_DISPATCH_STALL_MS` | 120000 | 派发悬挂哨兵阈值（合法 30s 至 60min） |
| `QQ_NOTIFY_MAX_ATTEMPTS` | 8 | `openqq notify` 投递尝试上限 |
| `QQ_NOTIFY_TTL_HOURS` | 24 | notify outbox 队列保留时长 |
| `QQ_ORPHAN_GRACE_MS` | 1800000 | 孤儿退役宽限：受监督拉起的 bot 连续无有效监督租约超此值即退役（0 关闭） |
| `QQ_DATA_DIR` | `~/.openqq` | 运行时数据根目录（台账/日志/锁全在此，可整目录迁移） |
| `QQ_INFLIGHT_FILE` | `<数据目录>/inflight.json` | 在途台账文件路径 |
| `QQ_OUTBOX_FILE` | `<数据目录>/outbox.json` | notify outbox 文件路径；多角色默认 `roles/<appId>/outbox.json`——CLI 按收件人归属角色自动路由（`--bot <名称\|appId>` 显式指定），设置本项则 CLI 与 bot 同用该文件 |
| `QQ_FORM_JOURNAL_FILE` | `<数据目录>/forms.json` | 表单桥持久化文件 |
| `QQ_DELIVERY_DEDUPE_FILE` | `<数据目录>/delivery-dedupe.json` | 出站去重状态文件 |

> 以上全部写入 `~/.openqq/.env`（单行 `键=值`）。 Secrets 纪律：该文件只被 bot 读取，任何工具/会话不得回显其内容。

### 行为配置（`~/.openqq/config.json`，可选）

对齐 OpenCode 官方的「json=行为配置、env=密钥」分层：行为调参可移到 `config.json`（平铺 JSON，**键名与 env 相同**），`.env` 收敛为只装密钥。层级从高到低：

```
继承环境  >  ~/.openqq/.env  >  ~/.openqq/config.json  >  内置默认
```

```json
{
  "QQ_BUSY_DEFAULT": "queue",
  "QQ_STREAM_STAGGER_MS": 500
}
```

`QQ_CONFIG_FILE` 可覆盖配置文件路径（测试/多实例用）。密钥（QQ_APP_SECRET、OPENCODE_PASSWORD 等）**不要**写进 config.json——它只收行为键。

## 架构

四层（每文件带 `@input/@output/@pos` 头注释）：

```
src/qq/        QQ 传输层（WS 网关 / REST API / 发送器 / 媒体）
src/opencode/  opencode V2 客户端（REST + SSE 事件流 / 会话 / 历史渲染）
src/core/      业务域（审批/卡片/表单桥/投递/镜像/巡检/端口发现/限额/上下文缓存/发文件，及投递幂等 inbound-dedupe、网关持久化 gateway-state、在途台账 inflight-journal、单实例锁 instance-lock）
src/bridge.ts  编排门面 + 命令系统 commands.ts + 入口 index.ts
```

## 测试

```bash
npm run verify        # tsc + 56 个单元套件（受理幂等/网关持久化/回合归属/渲染适配/台账恢复等）
npm run test:e2e      # 五套 e2e（需 opencode 服务在跑）
```

## 运维入口（全 TS，跨平台，随包分发）

```bash
openqq restart                            # 等空闲 → 停 → 拉（旧 safe-restart.ps1 的替代）
openqq restart --force                    # 跳过空闲等待（维护窗口）
openqq watchdog --once                    # 单次巡检（自启项 / systemd timer / launchd 调用）
openqq watchdog --loop --interval-min 10  # 常驻循环
openqq service install|uninstall|status   # 自启注册：win32=schtasks / linux=systemd user / darwin=launchd
```

判活 = 锁文件 pid + `process.kill(pid, 0)` + 心跳新鲜度（>5 分钟触发重启，启动期有 60s 宽限）。
`~/.openqq/` **只放运行时数据**（`.env`、台账、统一日志 `openqq.log`、`heartbeat`），不放任何脚本。

## 排障

| 症状 | 先看 |
|---|---|
| QQ 无响应 | 统一日志 `~/.openqq/openqq.log`（bot 输出与看门狗审计同文件，滚动 20MB×4 代、总预算 100MB） |
| 进程疑似僵死 | `openqq watchdog --once` —— 一次判定并自愈（先杀残留再拉起） |
| ECONNREFUSED | 桌面服务端口漂移——重启 bot 会自动发现新端口（`~/.openqq/last-discovered.json` 留痕） |
| 桌面弹窗卡住任务 | 后台等待会发带任务的停滞通告（含最近动作与无进展时长）；`/cancel` 可终止 |
| 日志见「已有实例待命」 | 单实例锁生效中——另一实例持锁（60s 自检会在锁异动时收敛双活，正常无需处理） |

## 平台注意事项

以下发现来自真实部署（Windows 11 / OpenCode v2.2.2），插件无法修复但会反复绊倒用户，集中存档：

**QQ 平台侧**

1. token 接口 `POST https://bots.qq.com/app/getAppAccessToken` 的参数是 **`clientSecret`**（旧文档写作 `appSecret`）；报错 `100016 invalid appid or secret` 极具误导性——先核对字段名，别急着重置密钥。
2. token 与正式/沙箱无关，统一走正式域名 `bots.qq.com`；**沙箱域名 `sandbox.api.sgroup.qq.com` 没有 token 端点**（请求会返回 `11001 不支持的调用`）。
3. 沙箱 bot 有独立网关：`GET https://sandbox.api.sgroup.qq.com/gateway` → `wss://sandbox.api.sgroup.qq.com/websocket`；沙箱 bot 连正式网关会被 4914 拒绝。

**OpenCode 侧**

4. `opencode plugin add` 偶发无输出挂起（>3min），重试通常成功。
5. `opencode reload` **只增不删**：plugins 数组移除的条目在服务端内存不卸载（旧插件的定时器仍存活），彻底生效需重启服务。
6. 全局插件目录扫描器只认根级入口（package.json exports 指向 `./dist` 子路径会被跳过），**仅影响本地目录形态**；npm 包形态无此限制。
7. `opencode plugin update` 必须带 scope 全名（`@linjz/opencode-qqbot`），裸写包短名报 `Plugin is not configured`。
8. npm 插件缓存在 `~/.cache/opencode/npm/<pkg>@<tag>/<时间戳>/`，update 会新建时间戳目录——对「在缓存文件上打本地补丁」的用户，补丁会静默失效；请避免在缓存副本上打补丁。

## 与 OpenCode 桌面版能力对齐矩阵

QQ 桥的本质是「opencode 交互事件 → QQ 交互原语」的适配器。桌面版 TUI 能处理的每类阻塞式交互，QQ 侧应有对应物（桥接或明确降级）：

| 桌面端交互类型 | QQ 侧现状 | 差距 |
|---|---|---|
| 权限审批（PermissionRequest） | ✅ 四键卡片（允许一次/总是/拒绝/忽略）+ 文字回复 + 桌面端挂起的审批同样推送（常驻监听 12s） | 无 |
| 单字段 Form（单选/多选/布尔/文本） | ✅ 字母按钮卡片 + 文本解析 + 30min TTL + form-journal 持久化 | 无 |
| **多字段 Form（Questions）** | ⚠️ 回退「请在桌面端完成」（明确降级） | 逐字段向导为候选增强（见提案，未实施） |
| 未来 opencode 新增交互类型 | ⚠️ 无对齐机制，只能事后逐个补 | 按矩阵验收：要么随版本桥接、要么登记为「明确降级」，不允许出现未定义状态 |

原则：未支持的类型永远给出明确文案 + 桌面端指引，不允许静默丢弃；多字段向导等增强按最小侵入接入。


## English Summary

**OpenCode QQ Bot** bridges [OpenCode](https://opencode.ai) (an open-source AI coding agent) into QQ (China's largest IM). Talk to your coding agent from your phone: send tasks, approve dangerous tool calls via interactive cards, dictate prompts with built-in voice-to-text, receive long-running results, and even send/receive files.

- **Approval cards & form prompts**: OpenCode permission requests and multi-step forms render as interactive QQ cards (tap to allow/deny, or reply by text)
- **Long tasks never lost**: 30-min foreground timeout falls back to a 24h background wait with status-aware stall notices; results are pushed back on completion
- **Duplicate-proof delivery**: cross-process msgId claim + same-content fingerprint admission; gateway session/seq persisted across restarts (RESUME, no backlog replay)
- **Notify channel**: cron / CI / any process can push results to QQ via `openqq notify` (file-locked outbox, TTL, idempotent by --id)
- **QQ rendering fix**: ordered lists auto-flatten to the `、` style — what you see on desktop matches what lands on QQ

Install: `opencode plugin add @linjz/opencode-qqbot` — Chinese README below, docs/review playbook in the repo.

## 合规、商标与免责声明

- **项目独立性**：本项目为独立开源项目，不是腾讯、QQ 或 OpenCode 的官方产品，也未获得其赞助、认证或背书。文中“官方 API”“官方 SDK”“官方语义”“官方配额对齐”等表述，仅用于描述平台文档、协议或行为对齐，不表示本项目属于官方产品。
- **平台规则**：部署者和使用者须自行阅读并遵守 QQ 开放平台及 OpenCode 当前有效的服务协议、API 使用条款、机器人管理规范、内容安全规则及适用法律法规。不得绕过鉴权、访问控制、配额、权限审批、内容审查以及沙箱与正式环境限制。具体功能可用性以各平台当前规则和账号权限为准。
- **商标**：QQ、腾讯、OpenCode 及相关标识归其权利人所有，仅在说明兼容性和互操作目的下使用，不暗示官方身份、赞助或背书。未经授权，不使用官方 logo、认证形象或进行暗示官方关系的宣传。
- **数据与 AI 输出**：部署者应向相关用户说明消息、语音、图片、文件、会话及日志的收集、传输、处理和保存方式，并依法取得必要授权或具备其他合法处理依据。请勿提交不必要的敏感个人信息、密钥或保密信息。AI 生成内容可能不准确，使用者应自行复核，尤其是权限审批、危险操作和专业事项。详见 [PRIVACY.md](./PRIVACY.md)。
- **许可与责任**：本项目按 MIT 许可证发布，许可证及免责声明以 [LICENSE](./LICENSE) 为准。部署者对其配置、数据处理、内容和使用行为负责；本声明不限制 MIT 许可证授予的权利，也不排除适用法律要求承担的责任。
- **第三方声明**：上游及打包第三方组件的来源与许可说明见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)，包括派生的回复限额器、QQ 上游项目及打包的 `ws` 代码。

## License

MIT — 完整许可与免责声明见 [LICENSE](./LICENSE)。

