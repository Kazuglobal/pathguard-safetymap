# 2026-12-05 公開統合（Step 4）の記録

**本号は PR 内で登録まで完了しています。** マージ前に追加で必要な手動作業はありません。

これまでの号（2026-10-24 / 11-07 / 11-14 / 11-21）は、クラウドセッションに `GEMINI_API_KEY` が無いために
画像を生成できず、`lib/safe-magazine.ts` への登録を次工程へ持ち越していました。
本号では `Safe Magazine Images` ワークフロー（`.github/workflows/safe-magazine-images.yml`）を使い、
**「画像生成 → 登録」の順**をブランチ上で完結させています。

## 実際にたどった手順

1. 記事2本・リサーチ結果・`scripts/generate-safe-magazine-images.ts` の `ARTICLE_IMAGES` 追記をコミットし、
   `feat/safe-magazine-2026-12-05` を push（コミット `cfc7166`）
2. push をトリガーに `Safe Magazine Images` ワークフローが起動し、画像6枚を生成してブランチへコミット
   （コミット `e5c7b08`、run `47570631128`、conclusion: success）
3. ブランチを取り込み、`lib/safe-magazine.ts` の `ARTICLES` 先頭と
   `lib/landing-safe-magazine-preview.ts` の `LANDING_SAFE_MAGAZINE_PREVIEW_ITEMS` 先頭に2件ずつ登録
4. 検証ゲートを実行し、いずれも緑であることを確認

## 生成された画像（6枚）

- `public/images/safe-magazine/thumbnails/winter-break-car-ride-safety.jpg`
- `public/images/safe-magazine/articles/winter-break-car-ride-safety/belt-fits-hips-and-shoulder.jpg`
- `public/images/safe-magazine/articles/winter-break-car-ride-safety/decide-seats-before-luggage.jpg`
- `public/images/safe-magazine/thumbnails/twilight-december-highbeam.jpg`
- `public/images/safe-magazine/articles/twilight-december-highbeam/highbeam-reaches-100m.jpg`
- `public/images/safe-magazine/articles/twilight-december-highbeam/switch-down-for-oncoming.jpg`

生成物は目視で確認済みです。実在人物の顔・実在の事故現場の再現・衝突や負傷の描写は含まれていません。

## 検証ゲート（実出力）

```
$ npx vitest run tests/unit/lib/safe-magazine-release-readiness.test.ts --testTimeout=120000
 ✓ tests/unit/lib/safe-magazine-release-readiness.test.ts (7 tests) 182ms

 Test Files  1 passed (1)
      Tests  7 passed (7)

$ npx tsc --noEmit
tsc exit: 0
```

## 登録した2記事

| slug | テンプレート | category | publishedDate |
|---|---|---|---|
| `winter-break-car-ride-safety` | T6 季節連動型 | safety-tips | 2026-12-05 |
| `twilight-december-highbeam` | T6 季節連動型 | danger-ranking | 2026-12-05 |

## 次回以降の運用メモ

- クラウドセッションでは `GEMINI_API_KEY` が未設定のままなので、画像は毎回このワークフローに任せる
- `lib/safe-magazine.ts` は **CRLF 改行**。LF で書き戻すと差分が全行に広がるため、編集時は改行コードを保つこと
- `ARTICLE_IMAGES` への追記と push を先に済ませれば、同一セッション内で登録まで完了できる
