# きけんハンター：写真から通学路を体験

## プレイヤー体験

写真を見てキケンを探す従来の遊びとは別に、同じ写真をヒントに作った「練習の道」で、どこで止まり・何を見るかを試せる。子どもの目線からは隠れて見えないものが、見下ろし視点に切り替えると分かる。成功は「早く渡ること」ではなく、待って見え方を確かめること。衝突や怪我は見せない。

## 何が事実か

- **周辺の事故記録**：確定した撮影地点の周辺を対象に既存の交通事故データを集計。集計できなかった場合は未取得であり、0件と区別する。0件でも安全を意味しない。近くの事故を撮影場所の事故として表示しない。
- **写真の手がかり**：マスク済み写真からのAIの見立て。検出漏れや誤認があり、現地確認の代わりにはならない。
- **体験用の道**：一致する手がかりで練習用の場面を選ぶ。見えない空間や車両の動きは仮想で、実際の縮尺・建物・過去の事故の動きを再現していない。

出典：[警察庁 交通事故統計情報のオープンデータ](https://www.npa.go.jp/publications/statistics/koutsuu/opendata/index_opendata.html)。学習行動の参考：[千葉県警察「止まる・見る・待つ」](https://www.police.pref.chiba.jp/kotsusomuka/traffic-safety-educational-movie_00013.html)。

## プライバシーと確認

写真は既存のマスク確認・地図ピン確定・AI送信同意を通す。写真の記録は別の任意同意のまま。追加入力や新しい外部AI呼び出しをこのモードのために増やさない。試遊・検証には架空の写真と模擬応答を使い、実際の児童の通学路写真、現在地、実在事故の個票を使わない。

広げる前の確認事項：320px幅で文字とボタンが隠れないこと、動きを減らす設定で答え合わせまでできること、失敗や未取得を事実として扱わないこと、従来の写真探索が壊れていないこと。本番前は実機と、同意済みの検証写真を使った認証・画像処理・事故記録連携を個別に確認する。

## 再現手順（ローカル）

- 写真ゲームのブラウザ検証: `node scripts/qa/hunter-photo-journey.cjs street-demo 390 844`。同じスクリプトで `street-multi`、`street-empty-portrait-reduce 320 568`、`street-unavailable 1280 800`、`street-zero` と、従来の `drag-miss` を検証。実データ・実AIへのアクセスなし。
- 変更箇所・周辺のユニット検証: `pnpm exec vitest run tests/unit/lib/hunter tests/components/hunter tests/unit/app/api/hunter.test.ts tests/unit/app/api/hunter-photo.test.ts tests/unit/app/safety-quest-hunter-page-auth.test.tsx tests/unit/app/safety-quest-hunter-loading.test.tsx --maxWorkers 2`。
- スマホ幅のChromiumで写真の確認、方向確認、上からの答え合わせ、やり直しと複数場面を確認。実機Safariと実運用AI/D1への接続は未検証。
