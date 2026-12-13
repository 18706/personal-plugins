# dsh-plugin-handoff

给 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 用的 `/handoff` 命令：把当前会话
整理成一份交接文档，写进系统临时目录——时间戳、工作目录、git 状态、已定决策、未决问题、踩过的坑——
新开的智能体读一遍就能接着干。

[English](README.md)

---

## 它能做什么

| 命令 | 作用 |
| --- | --- |
| `/handoff <下一段的焦点>` | 立刻写文档，并由智能体按这个焦点补全各节 |
| `/handoff` | 先写文档，再问你一句「下一段要做什么」，然后补全 |
| `/handoff help` | 只打印用法，不写文件 |

文件落在 `<系统临时目录>/dsh-handoff/<YYYY-MM-DD-HHmm>-<slug>-<id>.md`，**不会**写进工作区：交接备注
是过程产物，不是交付物。

## 为什么是「文档」而不是压缩

压缩保留的是对话，交接保留的是工作。它能跨越新窗口、另一台机器、另一个模型，也能交给一个从没参与过
这段对话的评审者。而且「我试过什么、为什么不行」只有在文档里才能被便宜地记下来。

## 用法

```
/handoff 收尾 auth 重构，token 刷新那条路径还没定
```

或者还没想好：

```
/handoff
```

→ 智能体会问：*「下一段会话要做什么？」*，把你的回答写进文档，再补全其余部分。

### 文档结构

插件在模型启动**之前**就写好：

- 带精确时间戳的表头，以及「以下每一条都只在该时刻成立」的提醒；
- 会话事实：工作目录、git 分支 + 短 SHA + 工作区状态、会话 id、插件版本；
- 下一段会话的焦点；
- 待补全的空小节（`_TODO_`）。

智能体就地补全：**现状**、**已定决策**、**未决问题**、**建议先加载的 skill**、**坑**、**要先读的产物**——
并遵守三条规则：不复述 spec/diff 已有的内容（改为引用）、脱敏、控制在 120 行内。

## 安装

本插件位于 [`personal-plugins`](https://github.com/18706/personal-plugins) 仓库，以**本地目录**方式安装，
不发布到 npm，也不进插件市场。

1. 打开 Web UI → **Settings** → **Plugins** → **Add plugin**。
2. 粘贴仓库中 `plugins/handoff` 的绝对路径并确认。
3. 新开会话，输入 `/handoff help` 验证。

## 配置

可选。在插入的行上加 `config`：

```yaml
- insert:
    - id: handoff
      name: dsh-plugin-handoff
      config:
        directory: /Users/you/handoffs
        language: zh
```

| 键 | 默认 | 含义 |
| --- | --- | --- |
| `commandName` | `handoff` | 命令名（小写、`[a-z0-9_-]`） |
| `directory` | `<临时目录>/dsh-handoff` | 输出目录，**必须是绝对路径**；相对路径会被忽略，避免误写进工作区 |
| `includeGitFacts` | `true` | 读取分支、短 SHA、工作区状态 |
| `language` | `auto` | `auto` 跟随对话语言；`en` / `zh` 强制指定 |
| `section` | *内置* | 替换协议全文，支持 `{file}` `{focus}` `{cwd}` |

非法值会退回默认值，而不是让插件激活失败。

## 实现方式

纯 Host bundle：只有一个 `apply(ctx, config)` 导出，无构建步骤，运行时不依赖任何 `@deepseek-ai/*`。

| 部件 | 使用的 API | 作用 |
| --- | --- | --- |
| 斜杠命令 | `ctx.commands.register()` | 直接作用在 agent 上，不产生模型消息 |
| 文档写入 | `node:fs` | 由插件自己写，因此即使本轮被打断，交接也已经落盘 |
| 工作目录 | `ctx.get('workingDirectory').get(session)` | 可选依赖，取不到就退回宿主 cwd |
| Git 事实 | `git rev-parse` / `git status`（2 秒超时） | 省去下一段会话的猜测 |
| 提示段落 | `ctx.systemPrompt.section()` | `handoff:protocol`，只在命令之后的**两个回合**内生效 |

段落靠 `turn/end` 的回合预算自动退役，而不是靠模型自觉——所以它不会残留在无关回合里。

## 要求与已知限制

- DeepSeek Harness **0.2.x**（`dsh.compatibility.dsh` = `>=0.2.0-0 <0.3.0-0`），Node.js ≥ 20。
- 只有「不带焦点」的路径会用 `ask_user_question`；没有它也可以把焦点作为参数传入。
- 脱敏是对模型的指令，不是硬过滤：分享文档前请自行过一眼。
- git 事实是尽力而为；不在仓库里时该行写 `not a git repository`。
- 插件只在你显式调用时往临时目录写文件；除 git 输出外不读取任何文件，内存里只留当前待补全的文件路径。

## 开发

```sh
npm test
```

测试用假 Host 上下文驱动真实 handler，并写入一个用后即删的临时目录。

## 致谢

协议参考 Matt Pocock 的 [`handoff` skill](https://github.com/mattpocock/skills/tree/main/skills/productivity/handoff)
（MIT）：临时目录输出、带时间戳的表头、suggested skills 小节、只引用不复述、以及脱敏要求。

## 许可

[MIT](LICENSE) © 2026 minh
