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

未設定のサービスでは従来のキーを利用する。Gemini の AI Studio キーと GitHub Actions 内の記事画像生成は対象外。
