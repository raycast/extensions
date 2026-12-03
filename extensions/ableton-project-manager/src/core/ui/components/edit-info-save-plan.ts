/** 表单里之后保存要用的项目身份。改名成功后换成改名后的值，再按 Save 时不会把改名再做一次。 */
export type ProjectIdentity = { id: string; title: string; folderPath: string };

/** 这次保存要做什么。改名成功后 identity 已换成新值，再保存时 rename 为 false，只重试没存上的 Role。 */
export function planSave({
  typedName,
  identity,
  role,
  currentRole,
  inCollection,
  removedFromCollection,
}: {
  typedName: string;
  identity: ProjectIdentity;
  role: string | null;
  currentRole: string | null;
  inCollection: boolean;
  removedFromCollection: boolean;
}): { rename: boolean; role: boolean } {
  const trimmed = typedName.trim();
  return {
    // 名字被清空时不改名。
    rename: trimmed !== "" && trimmed !== identity.title,
    // Role 只在合集里出现；移出了这个合集时，轨号和角色已经清掉，不再写。
    role: inCollection && !removedFromCollection && role !== currentRole,
  };
}
