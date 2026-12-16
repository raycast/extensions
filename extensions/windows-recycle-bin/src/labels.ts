const chinese = new Intl.DateTimeFormat().resolvedOptions().locale.startsWith("zh");

export const labels = {
  refresh: chinese ? "刷新回收站" : "Refresh Recycle Bin",
  open: chinese ? "在资源管理器中打开回收站" : "Open Recycle Bin in File Explorer",
  bin: chinese ? "回收站" : "Recycle Bin",
  search: chinese ? "搜索名称或原路径…" : "Search by name or original path…",
  loading: chinese ? "正在读取回收站…" : "Loading Recycle Bin…",
  failed: chinese ? "无法读取回收站" : "Could Not Load Recycle Bin",
  noMatch: chinese ? "没有匹配的项目" : "No Matching Items",
  empty: chinese ? "回收站为空" : "Recycle Bin Is Empty",
  retry: chinese
    ? "请刷新重试，或在资源管理器中打开回收站。"
    : "Refresh the list or open the Recycle Bin in File Explorer.",
  recent: chinese ? "最近删除" : "Recently Deleted",
  unknown: chinese ? "未知" : "Unknown",
  size: chinese ? "大小" : "Size",
  deleted: chinese ? "删除时间" : "Date Deleted",
  name: chinese ? "名称" : "Name",
  location: chinese ? "原位置" : "Original Location",
  type: chinese ? "类型" : "Type",
  folder: chinese ? "文件夹" : "Folder",
  file: chinese ? "文件" : "File",
  hide: chinese ? "隐藏详情" : "Hide Details",
  show: chinese ? "查看详情" : "Show Details",
  copy: chinese ? "复制原路径" : "Copy Original Path",
  openError: chinese ? "无法打开回收站" : "Could Not Open Recycle Bin",
  checkExplorer: chinese ? "请检查 Windows 文件资源管理器是否可用。" : "Check that File Explorer is available.",
  confirmTitle: chinese ? "确定要清空回收站吗？" : "Empty Recycle Bin?",
  confirmMessage: chinese
    ? "这会永久删除你在所有驱动器上的回收站项目。此操作无法撤销。"
    : "This will permanently delete your Recycle Bin items on all drives. You can’t undo this action.",
  confirm: chinese ? "确认清空" : "Empty Recycle Bin",
  cancel: chinese ? "取消" : "Cancel",
  clearing: chinese ? "正在清空回收站…" : "Emptying Recycle Bin…",
  cleared: chinese ? "已清空回收站" : "Recycle Bin emptied",
  alreadyEmpty: chinese ? "回收站已经是空的" : "Recycle Bin is already empty",
  clearError: chinese ? "未能确认回收站已清空" : "Could Not Verify That the Recycle Bin Is Empty",
  checkBin: chinese ? "请打开回收站检查剩余项目。" : "Open the Recycle Bin to check for remaining items.",
  count: (n: number) => (chinese ? `${n} 个项目` : `${n} ${n === 1 ? "item" : "items"}`),
};
