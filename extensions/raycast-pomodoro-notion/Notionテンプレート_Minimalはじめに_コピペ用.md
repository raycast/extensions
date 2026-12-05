# Minimal「はじめに」— 照合メモ ＋ コピペ用本文

公開テンプレ: [PomoNotion Dashboard (Minimal)](https://steady-lighter-6fe.notion.site/PomoNotion-Dashboard-Minimal-e88cd1874cd5837d9b19013da2c206e0)  
「はじめに」ページ: https://steady-lighter-6fe.notion.site/462cd1874cd58231a1a3018ab1dac922

一次情報: Store 公開版拡張（`Configure Notion` / `REQUIRED_FOCUS_OPTIONS` / OAuth）。作者表記は **khndmkt**（Store ID は `hk_raycast`）。

---

## 照合結果（公開中の「はじめに」との齟齬）

公開ページは動的読み込みのため全文は取れなかったが、冒頭〜コネクト作成までとリポジトリ内の旧文案（`Notionテンプレート_Minimalはじめに_文案.md`）から、次が現行仕様とずれる。

| 項目 | 公開／旧文案 | 現行仕様 | 影響 |
|------|--------------|----------|------|
| 拡張名 | `RaycastPomodoroNotion` | **PomoNotion** / PomoNotion Raycast Extension | 表記の古さ |
| 接続の主経路 | 自分で **コネクト作成 → Token / Database ID** | **Configure Notion → Connect Notion Account（OAuth）→ 作業ログ DB 選択 → Validate** | 手順が旧経路のまま。Store 利用者は迷う |
| Token 手順 | 必須のように書かれている | **Advanced（手動）**。Token と Database ID の両方が Preferences にあるときだけ Manual 優先 | 不要な Connect 作成を促す |
| `Focus` 選択肢 | 旧設計メモに `高` / `中` / `低` | 拡張は **`High` / `Medium` / `Low`** を書き込む | DB が日本語のままだと保存・検証で警告／失敗しうる |
| `Session Type` 例 | `メイン作業` など日本語例 | デフォルト **`Main Work` / `Writing` / `Reading` / `Admin`** | 選択肢不一致で Select 保存エラー |
| Standard / MK Labo | 「MK Labo 内の Standard」 | 公開ユーザー向けには内部名は不要 | 外部読者には意味不明 |
| リンク | Note / X / YouTube への案内 | **Store のみ**（Note・X・YouTube は載せない） | サポート導線の方針 |
| macOS 専用 | 明記が弱い | **macOS 専用**（Windows Raycast 不可） | 誤解防止 |

問題なさそうな点:

- Minimal は **chart なし・無料プランでログ保存可**（Dashboard 説明と一致）
- 含まれるもの（Dashboard / 今日・今週 / 作業ログ / はじめに）の骨格
- `Time` = 一時停止を除いた実働分、休憩は Notion に残さない

※ 英語 README（`README.md`）側には「Minimal Dashboard に chart」と読める記述が残っており、テンプレ実体・日本語ガイドとは別系統のドキュメント齟齬あり（本ファイルの貼り付け対象外）。

---

## コピペ用本文（ここから下を Notion「はじめに」へ）

> Notion では見出し・箇条書き・区切り線をそのまま貼れる想定。  
> callout にしたい段落は、貼ったあと Notion で Callout に変換してよい。

```
このテンプレートは、Raycast 拡張 **PomoNotion** と組み合わせて、ポモドーロの作業ログを Notion に残すための **Minimal（Notion 無料プラン対応）** 構成です。

流れのイメージは次のとおりです。

Raycast で作業開始 → 終了時にメモと集中度を入力 → **作業ログ** データベースに 1 行追加

💡 初めての方へ
このページを上から進めれば、Notion と Raycast の設定が完了します。所要時間の目安は 10〜15 分です。
PomoNotion は **macOS 専用**です（Windows 版 Raycast では動きません）。

---

## 1. このテンプレートに含まれるもの

- **PomoNotion Dashboard (Minimal)** … トップページ
  - **今日の作業** / **今週の作業** … 作業ログ DB へのリンクドテーブル（chart なし）
- **作業ログ** データベース（拡張の保存先・必須）
  - ビュー: **すべて** / **今日** / **今週**
- このセットアップガイド（いま読んでいるページ）

✅ Notion 無料プランで利用できます
Minimal 版は chart ビューを使いません。拡張からの作業ログ保存も、Notion 無料プランで問題ありません。

📊 日別チャートなどのダッシュボードをしっかり見たい場合
Notion Plus 以上がおすすめです。無料プランでは、作業ログの「今日」「今週」ビューで振り返れます。

---

## 2. リンク（拡張）

- Raycast Store（拡張）: https://www.raycast.com/hk_raycast/raycast-pomodoro-notion
- 作者: khndmkt

感想・不具合は Store の Feedback までどうぞ。
PomoNotion は Raycast / Notion の公式製品ではありません。

---

## 3. 拡張のおもなコマンド

| コマンド | 用途 |
| --- | --- |
| **Start Pomodoro** | 作業タイプを選んでセッション開始 |
| **Pomodoro Status** | 残り時間・一時停止／再開・終了・設定 |
| **Configure Notion** | Notion 接続・作業ログ DB 選択・接続確認 |
| **Pause / Resume Pomodoro** | 一時停止・再開 |
| **Finish Current Session** | いまの作業／休憩を終了して続ける |
| **Discard Session** | 作業中: ログ保存して停止／休憩中: 保存せず停止 |

休憩セッションは Notion に **記録されません**（作業セッションのみ保存）。

デフォルト時間: 作業 25 分／短休憩 5 分／長休憩 15 分／長休憩は作業 4 セットごと。
時間・音量・BGM・作業タイプは Raycast の拡張 Preferences / Status から変更できます。

---

## 4. 事前準備

必要なもの:

- Notion アカウント（**無料プラン可**）
- Raycast（**macOS**）
- PomoNotion（Raycast Store からインストール）

このテンプレートをまだ自分のワークスペースに入れていなければ、公開ページから **複製（Duplicate）** してください。

---

## 5. いちばん簡単な接続（おすすめ・OAuth）

コネクトを自分で作ったり、Token を手入力したりしなくても始められます。

1. Raycast で **Configure Notion** を開く
2. **Connect Notion Account** で Notion にサインインし、アクセスを許可する
   - 許可画面で、このテンプレの **作業ログ** データベースにチェックを入れる
3. **Choose Work Log Database**（または同等の DB 選択）で **作業ログ** を選び、保存先に設定する
4. **Validate Connection** を実行し、必須プロパティが OK であることを確認する
5. **Start Pomodoro** で 1 セッション試す

ポイント:

- Notion の許可画面でチェックしただけでは不十分です。必ず拡張側で **作業ログ DB を選択**してください
- 接続後にもう一度 Configure Notion を開き、保存先 DB と Validate を確認すると安心です

---

## 6. 作業ログ DB のプロパティ（必須）

プロパティ名と型は拡張が固定で書き込みます。**リネームしないでください。**

| プロパティ | 型 | 備考 |
| --- | --- | --- |
| Name | Title | 拡張が自動入力 |
| Start | Date（時刻 ON） | |
| End | Date（時刻 ON） | |
| Work Note | Text | 空でも可 |
| Focus | Select | 選択肢は下表 |
| Session Type | Select | 拡張の作業タイプと揃える |
| Time | Number | Formula にしない |

### Focus（必須の選択肢）

拡張が書き込む値は次の英語表記です。

- High
- Medium
- Low

※ `高` / `中` / `低` のままだと一致しません。テンプレ複製直後に英語になっていない場合は、選択肢を上記に合わせてください。

### Session Type（テンプレ初期値＝拡張デフォルト）

- Main Work
- Writing
- Reading
- Admin

拡張側で作業タイプを増やしたら、Notion の Select 選択肢にも同じ文言を追加してください（拡張は Notion 側へ選択肢を自動追加しません）。

---

## 7. 上級者向け：Token 手動設定（Advanced）

OAuth を使わず、従来どおり Connect のアクセストークンでつなぐ方法です。通常は不要です。

1. https://app.notion.com/developers/connections でコネクトを作成し、アクセストークンをコピー
2. **作業ログ** DB をフルページで開き、⋯ → **コネクションを追加** でそのコネクトを接続
3. 作業ログ DB の URL から Database ID をコピー（`?v=` 以降は含めない）
4. Raycast → 拡張 Preferences の **Notion Token (Advanced)** と **Notion Database ID (Advanced)** に貼る
5. **Configure Notion** で Validate

注意:

- Token と Database ID の **両方が** Preferences に入っていると、**Manual が OAuth より優先**されます
- Token はパスワード同様に扱い、公開しないでください

---

## 8. 1 日の使い方

1. Raycast → **Start Pomodoro**（または Pomodoro Status）
2. 作業タイプを選んで開始
3. 終了したらメモ・集中度を入力して Notion に保存
4. 短休憩 or 長休憩 → 次の作業へ

振り返り（Minimal）:

- Dashboard の **今日の作業** / **今週の作業**
- 作業ログ DB の **今日** / **今週**（`Time` 列の合計）

---

## 9. Time の意味（重要）

`Time` は Start〜End のカレンダー上の長さではありません。

- 拡張が **一時停止を除いた実作業時間** を **分（整数）** で書き込みます
- テーブルの Calculate → Sum で合計できます
- Notion 側に Formula を足す必要はありません

---

## 10. よくある質問

Q. 休憩も記録されますか？
A. いいえ。Notion に残るのは作業セッションのみです。

Q. chart は使えますか？
A. Minimal 版には chart がありません。無料プランではテーブルビューで振り返ってください。

Q. 保存に失敗する
A. Configure Notion の接続状態、作業ログ DB の選択、必須プロパティ名、Focus / Session Type の選択肢を確認してください。

Q. OAuth したのに保存できない
A. 許可画面のチェックだけでは不十分です。Configure Notion で作業ログ DB を選び、Validate してください。

Q. 今日の合計が想定と違う
A. Notion のタイムゾーンと、「今日」フィルタが Start 基準かを確認してください。
```

---

## 貼り付け後の作業メモ（テンプレ制作者向け）

1. 公開「はじめに」を上記で全文置換
2. **作業ログ** DB の `Focus` が `High` / `Medium` / `Low` か確認（違えば修正してから再公開／複製案内）
3. `Session Type` が `Main Work` 等か確認
4. Dashboard の Untitled リンクがあれば「今日の作業」「今週の作業」にリネーム
5. Overview のチェック「テンプレはじめにに Store URL」を完了扱いにできる
