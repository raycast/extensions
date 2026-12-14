# Nirvana GTD for Raycast

在 Raycast 里收集、查找和处理 Nirvana 任务。支持 macOS、Raycast 2.16+ 和 Node.js 22.13+。

## 登录

在 Raycast 中搜索 **Browse Nirvana**。首次使用选 **Sign in to Nirvana** 并完成浏览器授权。也可以在扩展设置中填写 [Nirvana Personal Access Token](https://mcp.nirvanahq.com/developers)。OAuth 优先。退出 OAuth 后，如已配置个人令牌，会使用该令牌。

免费账号可以浏览、搜索和创建事项。完成、编辑、重新打开、移动、删除和恢复已有任务需要 [Nirvana Pro](https://www.nirvanahq.com/mcp)。

## 常用入口

| 入口 | 适用场景 |
| --- | --- |
| Quick Add | 输入标题直接放进 Inbox。按原文保存，适合单独绑定热键。 |
| New Task | 指定清单、项目、Area、标签和 Focus。展开附加字段填写备注、截止日和提醒。用 ⌘ K 切换为新建项目。 |
| Quick Find | 跨清单搜索开放任务、项目、参考资料，包含暂停项目里的任务。标题、备注、项目名和标签都可匹配。 |
| Browse Nirvana | 首页按清单、Area、情境、联系人浏览。选中后回车进入，按 Esc 返回。可输入「收件箱」「逾期」「废纸篓」查找。 |
| Show Inbox / Focus / Next / Waiting / Scheduled / Someday List | 从 Raycast 主搜索直达清单，可独立绑定快捷键。 |
| Show Projects / New Project | 查看项目和内部任务，或直接新建项目。 |
| Show Deadlines | 按截止日期查看未完成任务。 |

从首页选择 Area 后，按 ⌘ P 切换清单会保留当前 Area。用 ⇧ ⌘ A 切换 Area，⌘ K 选择标签或重置筛选。在 Reference 中按回车查看资料夹内容。Completed 列出近 90 天的已完成任务。

**Default Capture Area** 可填账号里已有的 Area 全名，留空时快速收集进未分配的 Inbox。在指定 Area 内通过列表新建时，优先带入当前选择。Unassigned 默认不加 Area。项目下方的 From Project 显示继承标签。

## Ask Nirvana GTD

先在 Browse Nirvana 里登录。使用 Raycast Pro 时，在主搜索框输入 **Ask Nirvana GTD**，或在 AI Chat 输入 **@** 选中 Nirvana GTD。

- 「列出工作 Area 中本周到期的任务。」
- 「在个人 Area 创建任务，明天给宠物医院打电话，上午十点提醒我。」
- 「把给宠物医院打电话标为完成。」

支持查 Area、搜任务和项目、新建任务，以及逐条完成、重开、改名、加星、改期、移动、设置提醒和移入废纸篓。创建和更新时请核对 Raycast 的确认卡片。新建时未指定 Area 会使用 Default Capture Area。使用 Ask 时，提示和工具返回的任务标题、ID、日期、Area 等信息会交给 Raycast AI，搜索结果不含备注正文。

## 常用操作

| 在完整列表中 | 操作 |
| --- | --- |
| ↩ | 展开或收起任务详情，进入选中的项目 |
| ⌘ ↩ | 完成任务，或在 Completed 中重新打开 |
| ⌘ N / ⌘ E | 新建 / 编辑 |
| ⌘ S | 手动加入或移出 Focus。自动进入 Focus 的任务可在详情查看原因 |
| ⌘ D | 选择开始日期、截止日或提醒时间 |
| ⇧ ⌘ M | 移到 Next、Later、Someday，独立任务还可移到 Inbox |
| ⌘ P / ⌘ R | 在 Browse 内切换清单，直达命令和 Widget 列表中切换 Area / 刷新 |
| ⌘ ⌫ | 核对任务并确认移入 Trash。在 Trash 中用 Restore to Next 恢复到 Next |

安排开始日期会设为 Scheduled，并取消手动星标。已有截止日独立保留。日期按 Mac 的本地日历输入，提醒按实际时刻发送。编辑 Waiting 可填写等待对象。项目支持编辑标题、备注、标签与期限。参考资料和重复模板提供查阅。删除项目、管理重复规则和清空废纸篓请使用 Nirvana。

## Widget

运行 **Manage Widgets** 添加 Focus、Next、Waiting 或 Custom。选中卡片按 ⌘ K，可独立配置 List、Area 和 Tag。默认严格筛选，包含项目继承的 Area。选定 Area 后隐藏重复名称。开启 Include unassigned 后，未分配任务仍有标记。

选中卡片，在 **Configure Widget → Open With** 设置回车或点击任务时的打开方式。四张卡片可以分别设置。按 ⌘ K 也可临时选用其他方式。

- **Raycast List**（默认）保留筛选和排序，点击任务会定位到对应行。
- **Nirvana for Mac** 打开 Mac 客户端。未安装或无法唤起时，自动打开网页版。
- **Nirvana Web** 通过默认浏览器打开网页版。

客户端和网页版打开 Nirvana 本身，不传入任务或筛选条件。**View More** 始终在 Raycast 中从首条未展示记录继续。

**Configure Widget** 还可以更改行数、元数据、排序和摘要。卡片最多容纳 12 行，每页显示 3、6 或 9 行。按 ⇧ ⌘ ↓ / ↑ 翻页。卡片菜单中的 Mark a Task as Completed 可直接勾选预览内的任务。

列表会先显示 10 分钟内的本地加密预览，同时刷新最新内容。未命中预览时，首批任务返回即可显示。备注全文不进入预览，后台同步完成后可搜索备注和编辑详情。退出登录或在扩展内修改任务会使原预览失效。

扩展通过 Nirvana MCP 读取和写入。完整列表会请求备注，Widget 仅获取任务元数据。筛选配置、OAuth 注册信息和变更标识保存在 Raycast LocalStorage，令牌使用 Raycast 的 OAuth 存储或密码偏好。Raycast 自身会缓存卡片画面。后台卡片刷新间隔为 5 分钟，显示时会检查扩展内的操作变更。若写入结果未确认，请先检查 Nirvana 的实际状态再重试。
