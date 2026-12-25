# Agent Monitor for Rex

Raycast からローカルの [Rex](https://www.superlogical.com/rex) で動く Codex、Claude Code、Pi を探し、承認や返答を待つペインに移動できます。個人が開発した非公式の macOS 用拡張です。

## 利用前の準備

1. Rex を `/Applications/Rex.app` にインストールして起動します
2. Raycast Store で Agent Monitor for Rex をインストールします
3. Rex でエージェントを起動し、Raycast の List Agents で状態を確認します

## 待っているペインへの移動

| コマンド・Widget | 使い方 |
| --- | --- |
| List Agents | エージェント名、セッション名、ペイン名、ID で絞り込み、Return で移動します。⌘R で更新できます |
| Jump to Waiting Agent | 待ちが 1 件なら直接移動し、複数なら候補から選べます。ホットキーを割り当てると便利です |
| Agent Monitor | Raycast の Add Widgets から追加します。承認待ち（Approval）と返答待ち（Reply）を先頭に表示します |

Widget は表示中に約 10 秒ごとに更新し、非表示中の更新間隔は 1 分に設定しています。アイコンにカーソルを合わせるとペイン名と ID を確認できます。

## 判定の条件とプライバシー

Rex の CLI からローカルのセッション名、ペイン名、プロセス情報、状態報告を取得します。前面のプロセスに対応する報告を特定できない場合は Unknown と表示します。端末の出力は読みません。外部への送信、キー入力、承認の代行は行いません。

移動直前に対象と状態を確認します。ペインが消えた場合や状態が変わった場合は一覧を更新してください。接続中の Rex ウィンドウが複数ある場合は移動先を選べます。

## 一覧が表示されないとき

Rex が起動していることと、インストール場所を確認してから List Agents で ⌘R を押してください。リモートホストのペインは対象外です。
