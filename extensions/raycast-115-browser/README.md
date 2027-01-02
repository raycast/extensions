# 115 Drive

[中文使用说明](#中文使用说明)

Browse your 115 Drive, preview files, and send magnet links to a cloud folder from Raycast on macOS. This community extension has a Chinese interface and is independent of 115.

## Getting started

1. Run **Browse 115**, press ⌘K, and choose **扫码登录（网页会话）**. Read the session notice, then scan the QR code in the 115 mobile app. This can sign you out of another 115 web session.
2. Confirm on your phone, then select **完成登录** in Raycast. Enter a folder or select a file to preview it. Search filters the items already loaded.
3. Run **Add Cloud Download** (115 云下载). Check the link and destination. Use ⌘D to browse folders and ⇧⌘N to create one. Confirming a new folder immediately creates it on 115. Press Return in the download form to submit the task.
4. Run **View Download Tasks** (115 下载任务) and press ⌘R to refresh. If submission times out, check the task list before trying again. Duplicate checks cover the first page only.

Cloud downloads and folder creation require a web session and the corresponding permissions on your 115 account. This extension uses 115 web endpoints that may change. Use only content you have permission to access. If a session expires, return to **Browse 115** and sign in again. If a folder becomes unavailable, choose another with ⌘D.

## Choose a cloud folder

The **保存到** field shows where 115 will save your files. Press ⌘D in **Add Cloud Download** to open the last folder you selected for this account. You can keep that destination for later downloads by pressing Return in the download form.

| In the folder picker | Action |
| --- | --- |
| Return on a folder | Open the folder |
| ⌘↑ | Go up one level |
| ⌘↵ on a folder | Select it without opening it |
| 保存到当前文件夹 | Select the current folder |
| ⇧⌘N | Name a new folder and press Return to create and select it |
| ⌘← while naming a folder | Cancel and return to the folder list |
| 使用 115 默认云下载目录 | Clear the saved choice and use the 115 default |

Creating a folder and submitting a download are separate actions. Once the folder exists, the extension returns to the download form with the new destination selected. Review the link and press Return to start the download.

## Preview files

In **Browse 115**, choose **浏览 115 文件** and press Return on a file.

| File type | Preview | Size limit |
| --- | --- | --- |
| TXT, Markdown, CSV and other supported text | Plain text in Raycast | 192 KiB |
| JPEG, PNG, GIF, WebP and other supported images | Press Return again for macOS Quick Look | 8 MiB |
| PDF, DOCX, XLSX, PPTX and supported audio | macOS Quick Look | 24 MiB |
| Video | Choose **在 115 播放视频** for the 115 web player | Streaming handled by 115 |

Quick Look support depends on macOS. If a preview is unavailable, open the containing folder in 115. The browser may require a separate sign-in.

## Troubleshooting

- **Empty link field** — Copy one magnet URI containing a BTIH hash without surrounding text, or paste it manually. The extension accepts 40 hexadecimal or 32 Base32 characters for the hash.
- **Missing download** — Open **View Download Tasks** and press ⌘R. Search filters the current page. Use ⌘← and ⌘→ to page through results when available. An accepted task can still be in progress. The extension does not automatically retry an uncertain submission.
- **Expired session** — Open **Browse 115** and press ⌘K to sign in again. A new session replaces the previous one only after validation. Choose **登出 115** to remove credentials from Raycast.
- **Open tokens** — Use **导入 115 Open 令牌** only with an access token and refresh token authorized for this extension. There is no built-in OAuth app ID. A successful refresh updates the stored tokens. Switch to a web session to create folders or submit downloads.

## Privacy and access

- Raycast local storage holds one session and remembers the selected folder ID and path for each account. Signing out clears local credentials. Folder choices persist until you choose the default download folder. Revoke remote access separately in 115.
- You can also import your own web session or an authorized pair of 115 Open tokens in the password fields under ⌘K. Open tokens support browsing and previews only. Never share credentials in issues or screenshots.
- Opening **Add Cloud Download** reads clipboard text once to prefill a single valid magnet link. Only the submitted link is sent to 115. No background clipboard monitoring or extension-operated server is involved.
- Quick Look uses temporary local copies. Videos open in the 115 web player. Files from cloud download tasks stay in your drive.

## Development

Use Node.js 24 and npm from the extension directory.

```sh
npm ci --ignore-scripts
npm test
npm run typecheck
npm run lint
npm run build
npm run dev
```

The automated tests use mocked network responses. Keep account data, credentials and private links out of test fixtures and screenshots.

## 中文使用说明

本扩展独立开发，与 115 官方无隶属关系。没有后台服务，不读浏览器，不提供常规下载到 Mac、移动、分享和删除操作。用 `Browse 115` 打开。首页首项「浏览 115 文件」读取真实目录。登录、切换和登出都在 Actions（⌘K）。插件同一时间只保存一个会话；新方式通过验证才替换现有会话。扫码确认并完成登录后直接进入目录。

- 网页会话：显式同意登录提醒后，从 115 获取二维码。在手机确认，再点「完成登录」。115 可能使同类型设备会话退出。网页接口没有独立的只读权限；浏览和预览只读取文件。选择保存目录时可在网盘新建文件夹。「115 云下载」会向 115 提交任务。
- 115 Open：手动导入获准供本扩展使用的 Access Token 和 Refresh Token；此版本不内置 App ID，不提供一键 OAuth 授权。刷新若成功，会把旋转后的令牌保存在 Raycast 的加密本地数据库。退出只清除本机凭据，服务器端授权要在 115 自己撤销。
- 若手动导入凭据，只填扩展自己的本地密码输入框，不要贴到聊天中。凭据不进入代码、日志、剪贴板或项目文件。
- 目录读取名字、文件夹类型、大小和预览标识；搜索只筛选当前已加载的条目。无跨网盘索引。

## 115 云下载与下载任务

在 Browse 115 首页按 ⌘K 选择扫码登录（网页会话）。云下载使用 115 网页接口，仅支持网页会话。两个命令都可以从 Raycast 直接搜索，或在 Browse 115 首页按 ⌘K 打开。

- **115 云下载** 打开时读取一次剪贴板文本，只预填整段为一条有效 BTIH 磁力链接的内容。可以手动粘贴或编辑。按回车才提交到表单显示的网盘目录，不下载到 Mac。再次回车可查看任务。提交前会按哈希检查首屏任务，无法确认提交结果时不会自动重试，请先核对任务列表。
- **选择保存目录** 在云下载表单按 ⌘D。回车进入文件夹，⌘↑ 返回上一级。选择「保存到当前文件夹」，或在子文件夹上按 ⌘↵ 直接选中。选择后立即按账号记住目录 ID 和路径，下次回车沿用，重新打开选择器也会定位到该目录。可选择「使用 115 默认云下载目录」清除偏好。无法访问已选目录时请重新选择。
- **新建文件夹** 在目录选择器中进入目标父目录，选择「新建文件夹」或按 ⇧⌘N。输入名称并按回车，创建成功后自动选中、记住并返回云下载表单。再按回车才提交下载。创建前可按 ⌘← 返回当前目录。
- **115 下载任务** 显示名称、状态和进度，支持筛选当前页。按 ⌘R 刷新，115 返回多页时用 ⌘← 和 ⌘→ 翻页。

## 文件预览

在「浏览 115 文件」里选中文件，按 Return：

- 文本（TXT、Markdown、CSV 等）直接在 Raycast 查看纯文本，上限 192 KiB。
- JPEG、PNG、GIF、WebP 等，和 PDF、DOCX、XLSX、PPTX、常见音频会准备 macOS 快速查看，再按 Return 打开。图片上限 8 MiB，其余快速查看上限 24 MiB；实际可解码格式以 macOS 为准。
- 视频不拉取原文件，选择「在 115 播放视频」交给网页播放器。浏览器可能需要独立登录。无法本地预览时可以打开 115 中的所在文件夹。
- 预览仅在选中文件并打开操作后读取；快速查看使用临时副本，退出预览后清理。CDN 不接收登录 Cookie 或 Open 令牌。

开发：`npm ci --ignore-scripts` 后运行 `npm test`、`npm run typecheck`、`npm run build`、`npm run dev`。
