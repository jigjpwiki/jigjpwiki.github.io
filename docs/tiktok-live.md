# TikTok LIVE再開の準備（#110）

## 状況・許諾の条件

2026-12-11の単発試験（[配信検出](https://github.com/jigjpwiki/jigjpwiki.github.io/actions/runs/48717305775)、[時刻確認](https://github.com/jigjpwiki/jigjpwiki.github.io/actions/runs/48717526064)）では TikTokLive 7.0.1 で公開LIVE状態・Room ID・タイトル有無・create_time が取得できた。start_time=0、finish_timeは配信中にも値があり、正確な開始/終了とみなさない。61件の実巡回、終了後の挙動、サムネイル取得は未検証。

[TikTokサービス規約（その他の地域・第5条）](https://www.tiktok.com/legal/page/row/terms-of-service/ja) は自動スクリプトによる情報収集を禁止している。ライブラリが無料でも利用許諾を意味しない。取得、継続監視、保存、再公開の許諾を確認しない限り、本番の自動取得も追加の実アクセス試験も実施しない。アクセス制限の回避、Cookieやプロキシの追加、署名サーバー・WebSocket接続は行わない。

## 収集と履歴

- 既存 update-streams.yml の15分間隔・main専用writer・Cloudflare起動の切替を維持。別のcronなし。
- 既存タレントマスターの適格なTikTokアカウントだけを順次確認（最大100件、並列なし、各アカウント間2秒）。通信・認証・応答異常時は再試行せず全バッチを失敗とし、旧データを保持。明示的な個別取得不能は unknown として扱い、終了判定しない。他媒体の成功結果は独立して公開。
- liveのみRoom ID・公開タイトル・時刻候補を取得。IDは文字列。配信映像・音声、視聴者、コメント、ギフト、API応答全文は保存しない。既存ローカルプロフィール画像を使用できる場合だけ使用し、サムネイルは既存フォールバック。追加画像取得は未実装。
- start_timeの有効値を優先、なければcreate_time、なければ初回観測。timeBasisで区別し、推定時刻は「頃」と表示。
- 明示的なofflineを2回観測して終了とする（未知・例外は終了にしない）。別Room IDへの切替も終了判定の根拠とする。終了範囲は最後のlive観測から最初のoffline観測（または別Room観測）まで。正確な終了時刻とは表示しない。
- data/tiktok.json は既存JST表示期間（当日＋直近3日、未来5日）の配信用フィード。data/tiktok_history.json は日数で削除しない履歴。履歴ファイルはPages生成allowlistから除外し、_config.ymlでも除外。**ただしリポジトリ自体は公開であり、Git履歴や第三者のコピーを完全に消せない。履歴の公開を許諾・レビューできない場合はこの保存方式を採用せず、削除可能な非公開ストレージへの変更を先に実施する。** 非公開ストレージはこのPRでは実装していない。
- 終了済み配信のリンクはプロフィールへ。録画へのリンクではない。現段階で過去履歴の検索画面、月次統計、個別タレントページの動的TikTok一覧は未実装。
- 訂正・削除の窓口は既存Wiki X。削除依頼や許諾撤回時は収集を停止し、該当の収集対象と公開・保存データの削除を別途実施。公開Gitの履歴削除には管理者による追加処置が必要。

## 本番導入と設定

GitHub Actionsのrepository variablesは不要。コード側の `scripts/tiktok-live-config.json` を管理者が編集し、レビュー・マージする。設定は厳密なbooleanで、すべてが true の場合だけ既存main workflowに追加の収集が実行される。APIキーやログインは使用しない。

- `enabled`: 運営側の収集スイッチ。停止時は false に変更。
- `permissionConfirmed`: 取得・継続監視・長期保存・再公開の許諾を文書化して確認した場合のみ true。
- `publicHistoryApproved`: 公開Git履歴の削除リスクを含め、保存方式が承認された場合のみ true。

2026-12-12、運営者から利用許諾に問題がない旨と定期収集の開始指示を受けた。これまでの期限なし履歴保存の要望と公開Git履歴の注意事項を踏まえ、運営者の稼働指示に基づき3条件を true に設定した。許諾書面そのものを独立確認したわけではない。許諾範囲や公開履歴の承認条件が異なる場合は enabled を false にして停止する。不正・欠落した設定では収集せず、他媒体の処理を継続する。

初回稼働は運営者の開始指示に基づく。実アカウント全件の処理時間、終了確認、APIの安定性は初回以降の実行結果で検証する。現行の処理は最大100件、一括失敗時に停止する初期案であり、制限や障害が発生した場合は再試行せず旧データを保持する。許諾条件がより厳しい場合は停止し、対象・頻度を変更する。

## テスト

node --test tests/tiktok-history.test.js で状態遷移・時刻・ID・保持・不正応答を確認。通常CIでは既存の npm run check / npm test / npm run build / npm run test:browser を行い、外部TikTokへアクセスしない。PRではPython構文検査も実施。CIは本番APIに接続せず、実API連続収集の成功を保証しない。

## サムネイルの単発検証

`python3 scripts/tiktok-thumbnail-probe.py --self-test` は模擬レスポンスの cover.url_list と owner.avatar_thumb / avatar_medium / avatar_large を区別し、HTTPS CDNホスト、URLの検証、画像シグネチャをネットワークなしでテストする。実際のフィールドの存在や配信画像の表示を証明するものではない。

自動取得と画像の取得に必要な許諾を文書で確認後、TikTokLive 7.0.1 をインストールした環境で、許諾済みの配信中アカウント1件について `python3 scripts/tiktok-thumbnail-probe.py --live HANDLE` を実行する。コード側の permissionConfirmed が true の場合のみ実行できる。追加の認証情報・署名・回避は使わない。出力は候補フィールドの有無、寸法、許可ホストURLの件数、画像HTTP応答・形式のみ。URLや画像本体を保存しない。画像の再公開・長期保存は別途許諾が必要であり、この検証は配信フィードへの画像導入を意味しない。期限付きURLの長期保存・配信終了後の有効性は未検証。

## 2026-12-12 初回稼働障害への対応

初回から4回、Pythonの観測処理が非ゼロ終了し、全件を破棄していた。旧Node実装はstderrを転送せず、根本例外は未特定。個別アカウントのUserNotFound/UserOffline/AgeRestrictedのみ unknown として記録し、既存履歴を保持する。3連続unknown、全件unknown、その他の通信・認証・応答異常はバッチ停止。再試行なし。ログには対象の公開ハンドル、処理段階、例外型、HTTPステータスのみを出す。生レスポンス・URL・例外メッセージは出さない。模擬テストで隔離と停止を確認する。実APIでの成功は未確認。
