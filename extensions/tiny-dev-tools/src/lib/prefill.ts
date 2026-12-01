/**
 * 输入自动预填 Hook：选中优先、剪贴板回退。
 * UI 层模块（依赖 @raycast/api），决策纯函数在 pure.ts（Node 可直接导入，smoke 覆盖）。
 * 来源优先级理由：选区是当下意图的最精确信号；剪贴板是可靠性兜底（选区切应用易丢、
 * 且「复制→打开命令」是验收确认的主工作流）。两路过同一 detector，误判防线不变。
 * 取向：漏判优于误判（漏判退回手动粘贴=现状，误判多填一次可清空的输入）。
 *
 * 单次读取：一次打开只读一轮（选区 → 未命中再读剪贴板），并行多次读取会以到达顺序决定
 * 注入的文本与模式（base64 / url-codec 曾各调两次本 Hook）。需要按多种形态分类的命令传
 * detector 数组——任一命中即采用、返回**同一段原文**——再对它按固定优先序分类（classifyPrefill）。
 *
 * DEBUG_PREFILL=1 时 Toast 显示来源诊断（selection/clipboard/none），用于排查预填不生效。
 */
import { useEffect, useState } from "react";
import { getSelectedText, Clipboard, showToast, Toast } from "@raycast/api";
import { pickPrefillCandidate, pickPrefillText, prefillHits } from "./pure";

export interface PrefillResult {
  /** 采用的文本（hash 以原文注入，其余为 trim 后的文本）；未命中或尚未读完时为 null */
  text: string | null;
  /** 读取是否已完成——无论命中、未命中还是读取抛错，完成后均为 true；调用方据此显示加载态 */
  loaded: boolean;
}

/**
 * @param detectors 该命令接受的形态（单个或数组）。数组时任一命中即采用
 * @param keepWhitespace 为 true 时以原文注入（hash：首尾空白参与哈希计算）；
 *   默认 false，注入 trim 后的文本（其余命令中首尾空白无语义）
 */
export function usePrefill(
  detectors: ((text: string) => boolean) | Array<(text: string) => boolean>,
  keepWhitespace = false,
): PrefillResult {
  const [result, setResult] = useState<PrefillResult>({ text: null, loaded: false });
  const list = Array.isArray(detectors) ? detectors : [detectors];

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let selection: string | null = null;
      let clipboard: string | null = null;

      // 来源一：系统选中文本（需辅助功能权限，失败则 selection 保持 null → 回退剪贴板）
      try {
        selection = await getSelectedText();
      } catch {
        /* 无选中文本或权限缺失：回退剪贴板 */
      }

      // 来源二：剪贴板（Clipboard.read 无需辅助功能权限）——只在选区未命中时读。
      // 命中判定用 pure.ts 的 prefillHits（与 pickPrefillCandidate 同一实现），此处不重复逻辑
      if (!prefillHits(selection, list)) {
        try {
          clipboard = (await Clipboard.read()).text ?? "";
        } catch {
          /* clipboard unreadable: silent */
        }
      }

      const picked = pickPrefillCandidate(selection, clipboard, list);
      if (cancelled) return;
      setResult({ text: picked ? pickPrefillText(picked.raw, keepWhitespace) : null, loaded: true });

      if (process.env.DEBUG_PREFILL === "1") {
        const detail = picked ? `${picked.source} · ${picked.raw.slice(0, 30)}` : "No match from either source";
        await showToast(Toast.Style.Animated, `prefill: ${picked ? picked.source : "none"}`, detail);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return result;
}
