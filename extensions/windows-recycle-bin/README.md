# Recycle Bin

Search the Windows Recycle Bin by file name or original path. Items appear in order of deletion, newest first.

## Commands

| Command | What it does |
| --- | --- |
| Search Recycle Bin | Press Enter to show or hide the original location, type, size, and deletion time. Use the action menu to copy the original path, refresh the list, or open File Explorer. |
| Open Recycle Bin | Open the Recycle Bin in File Explorer to restore individual items. |
| Empty Recycle Bin | Ask for confirmation before permanently deleting **all your Recycle Bin items on all drives**. A search does not limit what gets deleted. Cancel to keep everything. |

The extension uses Windows PowerShell 5.1 and the Windows Shell. It reads item metadata locally and does not upload file names, paths, or contents. No account or extra setup is required.

## 中文说明

适用于 Windows 的 Raycast 扩展。在 Raycast 中搜索「回收站」或 `Recycle Bin`。

| 命令 | 功能 |
| --- | --- |
| 查看回收站 | 按删除时间从新到旧列出项目，可搜索名称和原路径。按 Enter 切换详情，在操作菜单中复制原路径、刷新或打开回收站。 |
| 打开回收站 | 在 Windows 文件资源管理器中打开回收站，可在那里还原文件。 |
| 清空回收站 | 弹出二次确认框。选择「确认清空」会永久删除当前用户在所有驱动器上的回收站项目。选择「取消」或关闭弹窗会保留所有项目。 |

列表只读取 Windows Shell 的项目属性，不读取文件内容。清空命令调用 Windows PowerShell 的 `Clear-RecycleBin -Force`，完成后重新检查剩余项目。搜索条件不会限制清空范围。

## 本地开发

在 Windows 上安装 Node.js 22.22.2 或更高版本，保留系统自带的 Windows PowerShell 5.1。
使用 Raycast 的 Import Extension 选择含 `package.json` 的项目根目录，或在此目录运行以下命令。

```powershell
npm ci
npm run dev
```

`npm run typecheck` 检查类型，`npm test` 使用模拟对象测试清空流程，不会操作真实回收站。`npm run build -- -o ./dist` 可在项目内生成独立构建。
