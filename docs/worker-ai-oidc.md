# Workers の AI 認証を OIDC に切り替える

本番の pathguardian Worker を対象に、サービスごとに設定する。
発行者は `https://oidc.cloudflare.com/accounts/<ACCOUNT_ID>/federated`、
対象は `worker:<WORKER_ID>` の完全一致とし、プレビューや開発環境を含めない。
Worker 名ではなく Cloudflare の Worker ID を使う。

1. [Anthropic](https://developers.cloudflare.com/workers/configuration/federated-credentials/anthropic/) または [OpenAI](https://developers.cloudflare.com/workers/configuration/federated-credentials/openai/) の手順で、専用サービスアカウントと信頼ルールを作成する。Claude は Messages、OpenAI は画像生成・編集など利用する API に権限を限定する。
2. GitHub Actions のリポジトリ変数に下表の ID を登録する。設定中に本番ワークフローが走らないようにする。必須 ID が一部だけ設定されていると公開を中止する。

| サービス | 必須 | 任意 |
| --- | --- | --- |
| Anthropic | `CLAUDE_OIDC_ORGANIZATION_ID`, `CLAUDE_OIDC_FEDERATION_RULE_ID` | `CLAUDE_OIDC_WORKSPACE_ID`（複数ワークスペースでは必須） |
| OpenAI | `OPENAI_OIDC_IDENTITY_PROVIDER_ID`, `OPENAI_OIDC_SERVICE_ACCOUNT_ID` | なし |

3. 最新 main の Cloudflare Production で公開する。設定済みのサービスについては、固定キーをデプロイ用の secrets ファイルから除外する。バインディング経由で失敗した場合、同じサービスの固定キーで再試行しない。
4. 本番で画像解析・生成を実行し、各社の認証ログでサービスアカウントの利用を確認する。既存 Worker のシークレットは自動削除されない。他の利用先を確認後、承認された変更手順で残存キーを削除・失効させる。

未設定のサービスでは従来のキーを利用する。GitHub Actions 内の記事画像生成は別の実行環境であり、引き続き GEMINI_API_KEY を利用する。

## Gemini を Vertex AI に切り替える

1. 課金が有効な対象プロジェクトで Vertex AI API、IAM API、Security Token Service API を有効にする。Google Cloud の global エンドポイントを使うため、データの処理地域に制約がある場合は有効化前に確認する。
2. [Cloudflare の Google Cloud 連携手順](https://developers.cloudflare.com/workers/configuration/federated-credentials/google-cloud/) に従い、専用 Workload Identity Pool と OIDC プロバイダを作成する。上記の発行者、既定の audience、マッピング `google.subject=assertion.sub` を使用する。条件は `assertion.sub == 'worker:<WORKER_ID>' && assertion.execution == 'deployed'` とする。
3. 推論先プロジェクトで `principal://iam.googleapis.com/projects/<PROJECT_NUMBER>/locations/global/workloadIdentityPools/<POOL_ID>/subject/worker:<WORKER_ID>` に推論権限 `aiplatform.endpoints.predict` を含む最小限のロールを付与する。サービスアカウントの秘密鍵は不要。
4. GitHub の Settings → Secrets and variables → Actions → Variables に以下の2つを登録する。両方が空なら従来の Gemini Developer API を使い、片方だけならデプロイを中止する。

| 変数 | 登録内容 |
| --- | --- |
| `VERTEX_AI_PROJECT_ID` | 推論先の Google Cloud プロジェクト ID |
| `VERTEX_AI_WORKLOAD_IDENTITY_PROVIDER` | `projects/<PROJECT_NUMBER>/locations/global/workloadIdentityPools/<POOL_ID>/providers/<PROVIDER_ID>`（プールのあるプロジェクトの数字の番号） |

5. 最新 main の Cloudflare Production で公開後、Google Cloud 側の利用記録で Vertex AI へのリクエストを確認する。写真解析、画像生成、投稿審査、地域情報の Google 検索を確認する。Claude や代替処理でも画面は成功することがあるため、画面だけで判定しない。

[Google Cloud で提供終了した 2.5 Flash](https://docs.cloud.google.com/gemini/platform/models/model-versions) は Vertex AI 経由の場合だけ 3.5 Flash に置き換える。画像生成は Nano Banana 3 を維持する。Vertex AI の料金とクォータが適用される。モデルが返す URL に Google Cloud の認証情報を渡さず、応答に含まれる画像データを使う。
