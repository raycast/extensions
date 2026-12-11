import { ReactNode } from "react";

/** 検索画面に並べる 1 種類のデータ（開いているタブ・保管したタブ・ブックマーク） */
export type Source = {
  isLoading: boolean;
  /** 読み込みに失敗し、1 件も出せないとき */
  failed: boolean;
  /** 絞り込み後に表示する件数 */
  matched: number;
  /** List に並べる Section */
  sections: ReactNode;
  /** この種類だけを表示しているときの、0 件の画面 */
  emptyView: ReactNode;
};
