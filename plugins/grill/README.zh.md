# dsh-plugin-grill

给 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 用的交互式设计审问插件。
输入 `/grill-me <你的目标>`，智能体会以「轮」为单位向你提问：每一轮把当前所有**可问的决策**做成
结构化问题卡片，逐轮收敛，最后交出一份决策记录，而不是直接写代码。

[English](README.md)

---

## 为什么还要再造一个 grill-me

两个项目各自贡献了一半：

- [`mattpocock/skills` · grill-me](https://github.com/mattpocock/skills/tree/main/skills/productivity/grill-me)
  提供**方法**：把工作看成决策树，每轮只问「前沿」——前置决策已经确定、现在就能问且不必猜的那一批；
  事实自己查，只有决策交给用户；前沿空了才算聊完。
- [`Domush/dsh-plugin-grill-me`](https://github.com/Domush/dsh-plugin-grill-me)
  提供**集成**：`/grill-me` 斜杠命令、自动进入 plan mode、用 `ask_user_question` 卡片提问。

本项目两者都保留，并补上两者都没有的部分：**会话是有状态的**。它从持久化会话日志里数真实的提问轮次、
每次组装提示时回显你的目标、不会擅自重新打开你自己关掉的 plan mode，并在轮次预算用尽时强制收敛。

## 命令

| 命令 | 作用 |
| --- | --- |
| `/grill-me <目标>` | 激活会话、打开 plan mode，并用你的目标开始第 1 轮 |
| `/grill-me` | 只激活会话；你的下一条消息就是目标 |
| `/grill-me status` | 查看当前轮次、已存目标、plan mode 状态 |
| `/grill-me off` | 结束会话；只有本轮 plan mode 是插件打开的才会顺手关闭 |

激活后，智能体遵循一段按会话门控的系统提示：

1. 每一轮只发起**一次** `ask_user_question`，把整个前沿一起问（默认最多 5 题）。
2. 每题把推荐项放在第一位并标注 `(Recommended)`，同时给出真正的备选；可多选时设置 `multi_select`。
3. 收到回答后，用 `D<n> 决策 → 选择` 的形式复述已定结论，再重算前沿、开启下一轮。
4. 事实性问题由它自己查（读文件、查依赖、开 subagent），只把决策抛给你。
5. 5 轮用完或前沿已空时停止提问，通过 `exit_plan_mode` 提交决策记录——你不批准就不动手。

## 安装

本插件位于 [`personal-plugins`](https://github.com/18706/personal-plugins) 仓库，以**本地目录**方式安装，
不发布到 npm，也不进插件市场。

1. 打开 Web UI → **Settings** → **Plugins** → **Add plugin**。
2. 粘贴仓库中 `plugins/grill` 的绝对路径并确认。
3. 新开一个会话，输入 `/grill-me status` 验证。

对应的行是 `cordis.patch.yml` 里的 `grill-me`。在 **Plugins** 中删除该 bundle 即可卸载，
命令与引导会一起消失。

## 配置

可选。在插入的行上加 `config`：

```yaml
- insert:
    - id: grill-me
      name: dsh-plugin-grill
      config:
        maxRounds: 4
        maxQuestionsPerRound: 3
        language: zh
```

| 键 | 默认 | 含义 |
| --- | --- | --- |
| `commandName` | `grill-me` | 命令名（小写、`[a-z0-9_-]`）。与其他插件冲突时改名即可 |
| `planMode` | `true` | 激活会话时进入 plan mode |
| `maxRounds` | `5` | 允许的提问轮数，超过即转入收敛（1–20） |
| `maxQuestionsPerRound` | `5` | 每轮最多几题（1–12） |
| `language` | `auto` | `auto` 跟随你的语言；`en` / `zh` 强制指定 |
| `section` | *内置* | 替换引导全文，支持 `{goal}` `{round}` `{max}` `{maxQuestions}` |

非法值会退回默认值，而不是让插件激活失败。

## 实现方式

纯 Host bundle：只有一个 `apply(ctx, config)` 导出，无构建步骤，**运行时不依赖任何
`@deepseek-ai/*` 包**，因此在任何 0.2.x 配置档里都能直接加载，不需要额外解析垫片。

| 部件 | 使用的 API | 作用 |
| --- | --- | --- |
| 斜杠命令 | `ctx.commands.register()` | 直接作用在 agent 上，不产生模型消息 |
| 提示段落 | `ctx.systemPrompt.section()` | `grill-me:guidelines`，排在 `plan:policy` 之后；未激活时返回空串 |
| 轮次计数 | `ctx.on('session/event')` | 数 `ask_user_question` 的 `tool/call`，是真实轮次而非估计 |
| Plan mode | `ctx.get('planMode')` | 可选依赖；`get()`/`set()` 全部 try/catch，并记录归属，尊重你自己的 `/plan off` |

提示段落在**每次组装**时求值，所以它能穿越压缩与分叉：即使对话被裁剪，目标与决策树仍会被重新注入。
你一旦退出 plan mode，会话自动退役——段落返回空串、状态被清理。

## 要求与已知限制

- DeepSeek Harness **0.2.x**（`dsh.compatibility.dsh` = `>=0.2.0-0 <0.3.0-0`），Node.js ≥ 20。
- 当前 preset 必须提供 `ask_user_question`，且需要有交互客户端在等待回答；没有应答方时该工具调用会失败。
- plan mode 是软约束：所有工具依然可用。本插件用提示文本约束行为，不做强制拦截——需要硬限制请用
  sandbox 模式与审批。
- 轮次统计的是 `ask_user_question` 调用次数，不是决策数量；一轮问两次也算两轮。
- 插件自身不发起模型请求、不落盘；状态只存在于该会话 agent 的内存里。

## 开发

```sh
npm test      # 在本目录：基于假 Host 上下文的行为测试
```

仓库级检查（语法、清单、locale、详情文档、图标、导入规则、打包文件清单）在仓库根目录执行：

```sh
npm run check
npm run pack:dry
```

全部刻意零依赖，CI 在干净的 Node 镜像上就能跑。
设计取舍（为什么不 import `@deepseek-ai/*`、状态为什么只放内存、收敛与 plan mode 归属怎么实现）
见 [docs/DESIGN.md](docs/DESIGN.md)。

## 致谢

方法来自 [Matt Pocock](https://github.com/mattpocock/skills) 的 `grilling` skill（MIT）；
DSH 侧的集成最早由 [Domush](https://github.com/Domush/dsh-plugin-grill-me) 演示（MIT）。
本仓库为独立实现，差异见 [CHANGELOG.md](CHANGELOG.md)。

## 许可

[MIT](LICENSE) © 2026 minh
