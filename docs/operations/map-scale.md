# 地図と通知の負荷対策

## 適用順と判断基準

1. P0。隔離したD1で 20261219090000_map_search.sql、20261219090100_notification_bounds.sql を順番に検証する。後者は既存の通学路を読み直す。件数、所要時間、JSON異常、保存容量、トリガーの挙動を確認してからアプリを切り替える。アプリだけ先行すると通知候補の取得に失敗する。派生した矩形も位置情報として扱い、公開しない。
2. P0。個人別上限を維持し、運用側が承認した総量上限を設定する。全体停止時は新しいAI審査を保留し、審査待ちを監視する。プロフィールの管理者フラグは表示だけに使い、各APIの本人確認を維持する。
3. P1。幅または高さが1度以上の標準表示では公開済みの件数と最大危険度を最大17×17区画に集計する。境界の区画には画面外の報告も含まれる。共有する期間は30秒。審査待ちは本人のみ、応答全体は保存禁止。拡大、絞り込み、一覧表示、管理者表示では従来の個別取得を使う。
4. P1。既存の未通知行を永続キューとして使う。定期処理は最大500件を4件ずつ、各報告で8人ずつ送る。付近の候補を250件ずつ取り、300mの判定は従来と同じTurfで行う。長い経路は候補に残す。新形式の処理中記録は30分経過後に再取得できる。途中で配信が止まると一部の端末は再受信し得る。古い形式の処理中記録は自動解除しない。
5. P2。日次運用レポートで過去24時間に承認され、30分以上未完了の通知を警告する。月間使用量はDB側でプロバイダーごとに合計する。強い整合性が必要な本人・権限・通知処理は主DBに残す。実環境で地域別のキャッシュ命中率、D1の読み取り行数、待ち時間、過負荷エラー、認証回数を測定し、公開集計の読み込みが支配的なら集計専用DBまたは読み取り複製を比較する。未計測のまま本番DBを分割しない。

## 全体上限

設定名は GLOBAL_{種別}_{期間}_UNITS。種別は AI、MAPBOX、IMAGE_PROCESSING、IMAGE_GENERATION。期間は MINUTE、DAY、MONTH。例えば GLOBAL_AI_MONTH_UNITS はAI月間単位数。分は固定窓、日と月は日本時間で切り替わる。未設定の枠には追加の制限がない。ゼロや不正な設定は停止を意味する。Redisで全枠を確認してから一括加算し、80%到達時に警告を記録する。失敗分も予約済みとして数える。

単位は各APIの受付単位。画像審査は本文と対象画像数を数える。経路・行列・タイル検索はリクエスト単位のため、内部の複数呼び出しと一致しない。ブラウザからの直接通信、対象外の経路、料金の差は別途管理する。請求額を保証する仕組みではない。GeminiとMapbox MCPの接続開始は実行インスタンスごとにそれぞれ16件、32件まで。通信失敗か5xxが5回連続すると15秒休止する。応答本文の読み取り時間は並列枠に含まない。

## ローカル再試験

PowerShellで依存関係を導入した作業ツリーから実行する。NodeのWeb Storageとjsdomが競合する場合はテストプロセスで --no-experimental-webstorage を使う。

```powershell
$env:RUN_REPORT_LOAD_100K='1'
pnpm exec vitest run tests/unit/db/report-overview.test.ts tests/unit/db/push-repo.test.ts --maxWorkers=1
pnpm exec vitest run tests/unit/app/api/reports-local-load.test.ts --maxWorkers=1 --silent=false
```

投稿は100件ずつ計10万件をローカル関数に渡す。別途、合成報告10万件で索引と集計を、合成通学路10万件で候補のページ送りを確認する。外部サービスや10万同時接続の検証は含まない。

## 既存データの移行と地図の集中アクセス

以下は独立した作業ツリーで動くローカル検査。大規模試験はほかの試験と並列に実行しない。試験用フラグは実行後に元に戻す。

```powershell
npm run typecheck
$oldUpgrade = $env:RUN_MAP_UPGRADE_100K
$oldBurst = $env:RUN_MAP_BURST_100K
try {
  $env:RUN_MAP_UPGRADE_100K = '1'
  pnpm exec vitest run tests/unit/db/map-scale-upgrade.test.ts --maxWorkers=1 --silent=false
  if ($LASTEXITCODE -ne 0) { throw 'DB移行検査に失敗' }
  $env:RUN_MAP_BURST_100K = '1'
  pnpm exec vitest run tests/unit/app/api/reports-local-load.test.ts --maxWorkers=1 --silent=false
  if ($LASTEXITCODE -ne 0) { throw '地図負荷試験に失敗' }
} finally {
  $env:RUN_MAP_UPGRADE_100K = $oldUpgrade
  $env:RUN_MAP_BURST_100K = $oldBurst
}
```

- Workerの型検査はビルド前にOpenNext付属の型定義を参照する。ビルドでは実際の worker.js の生成を別に検査する。
- 移行前のメモリDBに合成した報告10万件と通学路10万件を入れる。移行後に元の件数、経路形状、派生矩形、更新・削除、外部キー、DB整合性を検査する。実D1の移行時間やクエリ上限は別途確認する。
- 地図は同じ広域表示のGETを10万件開始し、全件を模擬認証で待たせてから100件ずつ通す。地図データは公開1件と本人限定1件。30秒キャッシュを模擬し、ほかのユーザーに本人限定の報告が渡らないことを検査する。待ち時間を含めたp95と、通過後のp95を分けて記録する。10万端末、異なる地域、実際の認証やCDNは再現しない。
- 利用停止の検査は tests/unit/lib/upstash-rate-limiter.test.ts で実行する。テスト内だけで GLOBAL_AI_MONTH_UNITS、GLOBAL_MAPBOX_MONTH_UNITS、GLOBAL_IMAGE_PROCESSING_MONTH_UNITS、GLOBAL_IMAGE_GENERATION_MONTH_UNITS をゼロにし、対象の制限関数がRedisへ行く前に拒否することを確認する。これらの設定は本番へ自動で適用されない。個別の認証、DB、ブラウザからの直接通信などの課金までは停止できない。
