# 「町の交通事故が多い場所」(/accidents)のデータ

## なぜ作り直したか(2026-12-24)

前の集計(`national-current-rule-v1-20261014`、D1 の `accident_snapshots` など)は、国道・一方通行・中央分離帯のある道・複数の接続点を持つ交差点を保留にしていた。
その結果、事故 2,182,298 件のうち場所に入ったのは 329,033 件(15%)だけで、半径30mに50件以上ある全国40か所は1つも順位に入っていなかった。元の本票 CSV は正しい(7年ぶんとも公式の SHA-256 と一致)。

## 数え方

- 警察庁の本票 2019〜2025年に起きた人身事故 2,171,836 件。高速道路・自動車専用道(路線コード 4000〜5999)41,829 件と、位置のない 169 件は場所に入れない
- 半径30m以内をまとめ、いちばん多い中心から順に場所にして、中の事故を取りのぞいて数え直す。1件を2つの場所で数えない
- 2件以上の場所をすべて出す(371,823 か所・1,497,106 件)。1件だけの場所を出すのは、そういう場所が10か所に満たない町と、「死亡事故だけ」を選んだとき(道路の死亡事故 17,810 件はすべてどこかの場所に入れてある)
- 「登校時間帯」「下校時間帯」は、土日祝をのぞいた日の 7〜8時台 と 14〜16時台。学校の休校日・通行目的・児童の年齢は判定しない。学校周辺は指定通学路ではない
- 全国・都道府県・政令指定都市の一覧は、画面の条件の組み合わせすべてで上位30に入る場所だけを持つ
- 名前: 交差点・踏切は OpenStreetMap(ODbL)、町名は令和2年国勢調査の町丁・字等の境界(e-Stat)、読みがなは総務省の団体コード表
- 都道府県道の番号は本票のコードと実際の番号が違うので出さない。国道だけ出す

## 事故件数・事故率・通学目的の区別

- この地図は実績の事故件数順であり、事故率順ではない。交通量あたりの事故率は未算出。件数が少ない場所、掲載外の場所も安全と断定しない。
- 事故率を追加する場合、事故件数と同一地点または適切な道路区間、期間、時間帯、交通主体の通過量を対応させる。例：自動車の通過台数で児童の歩行事故率を代替しない。交通量不明、ゼロ、対応範囲外は未算出とする。候補データは [国土交通省 全国道路・街路交通情勢調査](https://www.mlit.go.jp/road/census/r3/index.html)。調査時点や観測地点が事故集計と一致するか、生活道路の欠測も含め検証が必要。
- 通学目的を確認できる別の一次統計（例：[令和7年交通安全白書 特集・第4図](https://www8.cao.go.jp/koutu/taisaku/r07kou_haku/zenbun/genkyo/feature/feature_1_1.html)）は、この地図の時刻別集計と別に表示し、件数と人数・期間・対象を混同しない。
- 参考：[FHWA Network Screening](https://highways.dot.gov/safety/local-rural/improving-safety-rural-local-and-tribal-roads-safety-toolkit/step-2-conduct)。既存の集計・時間キー・共有URLは維持し、表示と説明を統一する。

## 作り直し方(新しい年を足すとき)

1. `load.py` の `LAST_YEAR`・`EXPECTED_*` と `scripts/accidents/definitions/<年>.json` を直す
2. `python -m pip install -r scripts/accidents/requirements.txt`
3. 国勢調査の境界を `t01.zip`〜`t47.zip` で1つのフォルダに置く(`https://www.e-stat.go.jp/gis/statmap-search/data?dlserveyId=A002005212020&code=<県>&coordSys=1&format=shape&downloadType=5`)
4. `python -m scripts.accidents.places.fetch_junctions <フォルダ>`
5. 総務省の団体コード表 `https://www.soumu.go.jp/main_content/000925835.xlsx` を置く
6. `python -m scripts.accidents.places.build --csv 2019=<CSV> … --towns <3> --junctions <4> --kana <5>`(約3分。メモリを2GBほど使う)
7. `python -m scripts.accidents.places.verify --csv 2019=<CSV> …`(集計とは別のコードで、すべての場所を CSV から数え直す。合わなければ終了コード1)

2026-12-25 の検算: 392,917 か所で合わないもの 0 件。離れている 249,315 か所のうち 234,239 か所は年・時刻・歩行者・自転車・死亡・土日祝の内訳まで一致(残りは円のふちに事故があり、幅の中にあることを確認)。全国・都道府県・政令指定都市の上位30も、2,025 通りの範囲と条件で、全場所から数えた結果と一致。

## 残っている前の仕組み

D1 の前の集計と、CI の `publish-accidents`(`publish_verified_national.py`)はそのまま。新しい画面は使わない。安定を確かめてから別の PR で片付ける。
