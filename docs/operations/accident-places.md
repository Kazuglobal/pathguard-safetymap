# 「町の交通事故が多い場所」(/accidents)と「事故の再生」(/accidents/replay)のデータ

## なぜ作り直したか(2026-12-24)

前の集計(`national-current-rule-v1-20261014`、D1 の `accident_snapshots` など)は、国道・一方通行・中央分離帯のある道・複数の接続点を持つ交差点を保留にしていた。
その結果、事故 2,182,298 件のうち場所に入ったのは 329,033 件(15%)だけで、半径30mに50件以上ある全国40か所は1つも順位に入っていなかった。元の本票 CSV は正しい(7年ぶんとも公式の SHA-256 と一致)。

## 数え方

- 警察庁の本票 2019〜2025年に起きた人身事故 2,171,836 件。高速道路・自動車専用道(路線コード 4000〜5999)41,829 件と、位置のない 169 件は場所に入れない
- 半径30m以内をまとめ、いちばん多い中心から順に場所にして、中の事故を取りのぞいて数え直す。1件を2つの場所で数えない
- 2件以上の場所をすべて出す(371,823 か所・1,497,106 件)。1件だけの場所を出すのは、そういう場所が10か所に満たない町と、「死亡事故だけ」を選んだとき(道路の死亡事故 17,810 件はすべてどこかの場所に入れてある)
- 残りの1件だけの場所の事故 611,640 件は、`public/data/accidents/singles/<市区町村>.json` に入れる(名前はなく、位置と事故の条件だけ)。「事故の再生」が、町のファイルと合わせて読む。`/accidents` は読まない
- 「登校」「下校」は、土日祝をのぞいた日の 7〜8時台 と 14〜16時台
- 全国・都道府県・政令指定都市の一覧は、画面の条件の組み合わせすべてで上位30に入る場所だけを持つ
- 名前: 交差点・踏切は OpenStreetMap(ODbL)、町名は令和2年国勢調査の町丁・字等の境界(e-Stat)、読みがなは総務省の団体コード表
- 都道府県道の番号は本票のコードと実際の番号が違うので出さない。国道だけ出す

## 「事故の再生」(/accidents/replay)が1件だけの場所も読む理由(2026-12-25)

学校や自宅のまわりを見る画面なので、2件以上の場所だけだと抜けが大きい。国勢調査の人口に合わせて選んだ4,000地点で測ると、半径300mで見える事故は中央値で67%(下位4分の1の所では46%以下)、事故があるのに0件と出る所が12.6%あった。
`singles` を足すと、一般道の事故 2,129,840 件がすべて、どれも1回だけ入る(場所 1,518,200 件 + 1件だけの場所 611,640 件)。

- 円の中の件数は、30m以内の事故をまとめた場所の中心が円に入るかで決まる。CSV から直接数えた件数とは、円のふちの分だけ違う(4つの駅 × 4つの半径で、差はどれも円の前後30mの幅の中)
- 1件だけの場所は、いちばん近い「場所」と同じ町のファイルに入れてある(画面に町の名前は出さない)
- 「雨の日・日暮れ」だけは別の集計(`public/replay-conditions-2025.json`、`scripts/accidents/replay_conditions.py`)。2025年だけ・約250m四方の区画ごとで、高速道路の事故も入っている

## 作り直し方(新しい年を足すとき)

1. `load.py` の `LAST_YEAR`・`EXPECTED_*` と `scripts/accidents/definitions/<年>.json` を直す
2. `python -m pip install -r scripts/accidents/requirements.txt`
3. 国勢調査の境界を `t01.zip`〜`t47.zip` で1つのフォルダに置く(`https://www.e-stat.go.jp/gis/statmap-search/data?dlserveyId=A002005212020&code=<県>&coordSys=1&format=shape&downloadType=5`)
4. `python -m scripts.accidents.places.fetch_junctions <フォルダ>`
5. 総務省の団体コード表 `https://www.soumu.go.jp/main_content/000925835.xlsx` を置く
6. `python -m scripts.accidents.places.build --csv 2019=<CSV> … --towns <3> --junctions <4> --kana <5>`(約4分。メモリを2GBほど使う)
7. `python -m scripts.accidents.places.verify --csv 2019=<CSV> …`(集計とは別のコードで、すべての場所を CSV から数え直す。合わなければ終了コード1)

2026-12-25 の検算: 392,917 か所で合わないもの 0 件。離れている 249,315 か所のうち 234,239 か所は、年・時刻・歩行者・自転車・死亡・土日祝・交差点・信号・雨・暗さの内訳まで一致(残りは円のふちに事故があり、幅の中にあることを確認)。全国・都道府県・政令指定都市の上位30も、2,025 通りの範囲と条件で、全場所から数えた結果と一致。1件だけの場所 611,640 件は、どれも CSV の1件と位置・内訳まで同じ。場所の中心も含めた 1,004,557 か所に、28m より近い組はない(まとめる半径は30m。位置を約1mに丸めてあるので、その分を引いて確かめた)。

## 紹介ページ(/lp)の数字も作り直す

紹介ページの「うちの町は、何時が多い？」は、本票から直接数えた別の静的なファイル(`public/data/lp/town-hours/<都道府県>.json` と `lib/data/lp-town-hours.json`)を読む。新しい年の本票を取り込んだら、こちらも作り直す。

1. `scripts/lp/build-town-hours.py` の `LAST_YEAR` と `EXPECTED`(全国の件数)を直す。`rows`・`inPeriod` は `load.py` の `EXPECTED_ROWS`・`EXPECTED_IN_PERIOD`、`walk`・`bike` は作り直した `public/data/accidents/regions/jp.json` と同じ値にする
2. `python scripts/lp/build-town-hours.py 2019=<honhyo_2019.csv> …` を流す。`scripts/accidents/definitions/<年>.json` の原本ハッシュと違う CSV や、全国の件数が合わないときは書き出さずに止まる
3. `tests/unit/lib/lp-town.test.ts` の件数を直して流す

数えるのは市区町村と時刻ごとの件数だけで、地点は出さない。区の再編で番号だけでは振り分けられない浜松市は、市でまとめている。

## 前の仕組み(2026-12-30 に外した)

前の集計を本番の D1 に入れる処理(CI の `publish-accidents`)と、そのスクリプト・テストは外した。どの画面も読んでいなかった。外す前のコードはコミット `bae13979b` に残っている。手順と検証の記録(`accident-rankings.md`・`verified-national-production.md`・`data/`)は残してある。

D1 の6つの表(`accident_snapshots`・`accident_areas`・`accident_locations`・`accident_location_counts`・`accident_quality_counts`・`accident_regional_uncertainty_counts`)とマイグレーションはそのまま。表を消すのは本番への書き込みなので、別に決める。消すときは外部キーがあるので、`accident_location_counts` を `accident_locations` より先に、`accident_snapshots` を最後にする。
