# Project Launcher

简体中文 | [English](README.md)

一个搜索框，找到机器上的所有项目。Project Launcher 把 **VS Code**、**Cursor**、**Windsurf**、**VSCodium** 和 **Winc** 的最近打开项目，与你选择索引的目录合并成一份列表，按 frecency 排序，再在你想要的地方打开。

## 功能

- **一份统一的列表。** 同一个文件夹在三个编辑器里打开过，只显示一行，三个来源作为徽章并列 —— 每个徽章是编辑器自己的图标，打包在 `assets/` 里，不依赖编辑器是否安装。
- **单个文件也算。** 索引目录里散落的脚本、笔记本或笔记同样是项目，和文件夹一样在编辑器里打开。隐藏文件会跳过。
- **包含远程工作区。** SSH、WSL 和 dev container 项目与本地项目并列，通过编辑器的 URL scheme 重新打开。
- **只读你启用的来源。** 每个编辑器在扩展设置里各有一个开关；只要配置了至少一个目录，目录扫描就会运行。未启用的来源永远不会被读取。
- **Frecency 排序。** 最近打开和经常打开的权重都计入，与 Quick Open Project 的排序方式一致。
- **按名称和路径模糊搜索。** `winc` 能找到 `~/dev/winc-vscode-project`；`dev/winc` 也能找到，得分略低。
- **置顶项目** 始终在最上方，单独分组。
- **编辑器、备用编辑器、终端、Finder / 资源管理器** —— 另有 _Open With_、复制路径、复制名称。
- **已删除的项目会被告知**，不会静默失败：打开一个已不存在的目录会弹出 toast，而不是毫无反应。
- **可删除历史。** 项目可以从某个编辑器的最近列表里真正删掉：条目是从该编辑器自己的存储中删除，而不是在这里隐藏。扫描出来的目录没有这个动作，因为它们本来就没有被记录过。

## 数据来源

| 来源     | 读取位置                                                         |
| -------- | ---------------------------------------------------------------- |
| VS Code  | `~/Library/Application Support/Code/User/globalStorage`          |
| Cursor   | `~/Library/Application Support/Cursor/User/globalStorage`        |
| Windsurf | `~/Library/Application Support/Windsurf/User/globalStorage`      |
| VSCodium | `~/Library/Application Support/VSCodium/User/globalStorage`      |
| Winc     | `~/Library/Application Support/winc/state.json`（`recent` 数组） |
| Scan     | 你所配置目录的直接子项：文件夹**和**文件                         |

Windows 上同样的路径位于 `%APPDATA%\<editor>\User\globalStorage`。若某个 build 在多个安装之间共享状态，最近列表会改放在 `~/.<build>-shared/sharedStorage/state.vscdb`，这个位置会被优先检查。

Raycast 本身只提供 macOS 与 Windows 版本，`platforms` 声明的就是这两个。Windows 上通过 `node:sqlite` 读取状态数据库；`sqlite3` 命令行只是 macOS 的兜底，Windows 上不会使用。

### 最近列表到底是怎么读的

VS Code 家族把同一份信息存在三个不同位置，取决于 build：

1. **`globalStorage/state.vscdb`** —— 表 `ItemTable`，键为 `recently.opened`（当前 build）或 `history.recentlyOpenedPathsList`（较旧的 build）。条目有序，最近的在最前。通过 `node:sqlite` 读取，失败时退回 Raycast 提供的公共 `executeSQL` 助手（macOS 上它用 `sqlite3` 命令行读取）。
2. **`~/<sharedDataFolder>/sharedStorage/state.vscdb`** —— 启用了 shared data 的 build（`product.json` → `sharedDataFolderName`；VS Code 用的是 `.vscode-shared`）把列表放在这里，`globalStorage` 里那份是过期副本。这一处**优先检查**，`ItemTable` 结构相同。目录名由 `storageFolder` 推导，所以新增一个 fork 不需要额外配置。
3. **`globalStorage/storage.json`** —— 当没有任何数据库存有这个键时使用（VS Code 1.9x 就是这样）。列表由 `profileAssociations.workspaces` 隐含（按打开顺序追加，所以最后一个 key 是最新的）和 `backupWorkspaces`（当前打开的窗口）推导出来。

只有前两处可以**写回**：从 `storage.json` 推导出来的条目由编辑器根据自己的 profile 重建，因此删除会返回“不支持”，并且不会碰那个文件。

`file://` URI 会转换成绝对路径。`vscode-remote://` URI 会变成远程项目：authority 会被解码（`ssh-remote+7b2268…` 这类十六进制载荷变成 `ssh://user@host`），条目通过 `<scheme>://vscode-remote/<authority>/<path>` 重新打开，其中 `<scheme>` 是你用来打开它的那个编辑器的 URL scheme，没有时退回发现它的那个编辑器。

来源只提供**顺序**，不提供时间戳。所以列表排序用的是基于名次的“新近”加成，而真正的时间戳来自你自己的使用记录：每个通过 Project Launcher 打开的项目都会在本地记下来。

## 排序

置顶项目始终在最前，其次是最近打开的那个项目（空搜索浏览时保留一周），最后才按分数排列搜索结果：

```
score = match quality + 0.35 × (frecency + 120 / (1 + rank / 3))
```

`frecency` 累加每一次记录的打开权重 —— 一小时内 100、一天内 50、一周内 25、一个月内 12、一年内 3、更早 1 —— 再加上打开总次数的一点小加成。`rank / 3` 一项把编辑器自己的最近顺序换算成加成。搜索过程中匹配质量占主导：天天在用的项目也要先匹配上查询才会出现，而两个匹配程度相当的项目，由最近和经常打开的记录分出先后。

## 快捷键

| 动作                         | 快捷键  |
| ---------------------------- | ------- |
| 在编辑器中打开               | `⌘ E`   |
| 在备用编辑器中打开           | `⌘ ⇧ E` |
| 在终端中打开                 | `⌘ T`   |
| 在编辑器和终端中打开         | `⌘ ⇧ O` |
| 在 Finder / 资源管理器中显示 | `⌘ F`   |
| Open With…                   | `⌘ O`   |
| 复制路径                     | `⌘ ⇧ C` |
| 复制名称                     | `⌘ ⇧ .` |
| 复制远程 URI（远程项目）     | `⌘ ⇧ U` |
| 置顶 / 取消置顶              | `⌘ ⇧ P` |
| 刷新                         | `⌘ R`   |
| 从最近项目中移除             | `⌘ ⌫`   |

快捷键沿用了 Quick Open Project，肌肉记忆可以直接迁移。Windows 上表中 `⌘` 一律换成 `Ctrl`（如 `⌘ ⇧ C` → `Ctrl + Shift + C`）。

_Remove from Recent Projects…_ 打开的是一个二级面板，而不是直接执行：每个能写历史的来源（VS Code、Cursor、Windsurf、VSCodium、Winc）一行，末尾另有独立分组的 _All Editors_。二级面板标题已经说明了动作，行内只写编辑器名。用 ↑↓ 选择（或直接输入筛选）后按 ↵，再由一次不可撤销操作确认弹窗二次确认，才会改写对应编辑器的历史。_All Editors_ 只确认一次，随后依次改写各编辑器历史；即使只有单个编辑器持有该项目，这一项也始终存在。

## 设置项

- **数据来源**：VS Code、Cursor、Windsurf、VSCodium、Winc —— 各一个勾选框。前四个读取其 `state.vscdb` / `storage.json` 历史（或共享数据副本，见上文）；Winc 读取 `~/Library/Application Support/winc/state.json`（Windows 上为 `%APPDATA%\winc\state.json`）里的 `recent`。
- **要扫描的目录**：逗号分隔，`~` 会展开。扫描始终可用，一旦填了这个字段就参与发现。目录只索引一层，文件夹和散落文件都算；含 `.git`、`package.json`、`Cargo.toml`、`go.mod`、`pyproject.toml` 等的文件夹会按技术栈打标签。每个目录最多索引 500 项，超出时会在警告里点出该目录名——没进索引的条目连搜索也找不到。对于单个文件，“在终端中打开”和“在编辑器和终端中打开”作用于它所在的目录。
- **默认编辑器**（`⌘E`）、**备用编辑器**（`⌘⇧E`）、**终端**（`⌘T`）：可以是任意应用。选 `Visual Studio Code`、`Cursor`…… 决定“在编辑器中打开”启动哪个应用，与项目是从哪里发现的无关。

## 已知限制

- 远程工作区没有本地目录，所以终端、Finder 和 _Open With_ 对它们隐藏，改为在编辑器中重新打开。
- _Remove from &lt;editor&gt;_ 改的是那个编辑器自己的历史。编辑器只在启动时读它，所以它自己的窗口列表要重启后才会变化。Winc 随时可能把整个 `state.json` 写回，因此 Winc 运行期间拒绝删除：先退出 Winc 再试。关闭之后，删除会在替换前重新读一遍文件，只有内容仍是本次读取到的那一份才换入自己的副本（不一致就重试，最多三次），因此不会丢掉 Winc 写过的状态。
- 只存在于 `storage.json`（`profileAssociations`）里的项目无法删除：那张 profile 映射归编辑器管，动作只做提示，不去编辑它。
- 项目按路径去重，所以同一个仓库的两份 checkout 仍是两个条目。

## 致谢

基于两个已有的 Raycast 扩展，均为 MIT 许可：

- **[Quick Open Project](https://github.com/raycast/extensions/tree/main/extensions/quick-open-project)**，作者 [Nathan Witmer](https://github.com/zerowidth) —— 动作集合、它的键盘快捷键，以及 frecency 排序。
- **[Visual Studio Code](https://github.com/raycast/extensions/tree/main/extensions/visual-studio-code-recent-projects)**，作者 [Thomas Paul Mann](https://github.com/thomaspaulmann) —— `state.vscdb` / `storage.json` 历史读取，以及 `INSERT OR REPLACE` + 事务写回，移植在 `src/lib/recent-entries.ts`。
