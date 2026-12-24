# 「町の交通事故が多い場所」(/accidents)のデータ

## なぜ作り直したか(2026-12-24)

前の集計(`national-current-rule-v1-20261014`、D1 の `accident_snapshots` など)は、国道・一方通行・中央分離帯のある道・複数の接続点を持つ交差点を保留にしていた。
その結果、事故 2,182,298 件のうち場所に入ったのは 329,033 件(15%)だけで、半径30mに50件以上ある全国40か所は1つも順位に入っていなかった。元の本票 CSV は正しい(7年ぶんとも公式の SHA-256 と一致)。

## 数え方

- 警察庁の本票 2019〜2025年に起きた人身事故 2,171,836 件。高速道路・自動車専用道(路線コード 4000〜5999)41,829 件と、位置のない 169 件は場所に入れない
- 半径30m以内をまとめ、いちばん多い中心から順に場所にして、中の事故を取りのぞいて数え直す。1件を2つの場所で数えない
- 2件以上の場所をすべて出す(371,823 か所・1,497,106 件)。そういう場所が10か所に満たない町では、1件の場所も出す
- 全国・都道府県・政令指定都市の一覧は、画面の条件の組み合わせすべてで上位30に入る場所だけを持つ
- 名前: 交差点・踏切は OpenStreetMap(ODbL)、町名は令和2年国勢調査の町丁・字等の境界(e-Stat)、読みがなは総務省の団体コード表
- 都道府県道の番号は本票のコードと実際の番号が違うので出さない。国道だけ出す

## 作り直し方(新しい年を足すとき)

1. `load.py` の `LAST_YEAR`・`EXPECTED_*` と `scripts/accidents/definitions/<年>.json` を直す
2. `python -m pip install -r scripts/accidents/requirements.txt`
3. 国勢調査の境界を `t01.zip`〜`t47.zip` で1つのフォルダに置く(`https://www.e-stat.go.jp/gis/statmap-search/data?dlserveyId=A002005212020&code=<県>&coordSys=1&format=shape&downloadType=5`)
4. `python -m scripts.accidents.places.fetch_junctions <フォルダ>`
5. 総務省の団体コード表 `https://www.soumu.go.jp/main_content/000925835.xlsx` を置く
6. `python -m scripts.accidents.places.build --csv 2019=<CSV> … --towns <3> --junctions <4> --kana <5>`(約3分。メモリを2GBほど使う)
7. `python -m scripts.accidents.places.verify --csv 2019=<CSV> …`(集計とは別のコードで、すべての場所を CSV から数え直す。合わなければ終了コード1)

2026-12-24 の検算: 384,226 か所で合わないもの 0 件。離れている 242,285 か所のうち 227,208 か所は年・時刻・歩行者・自転車・死亡の内訳まで一致(残りは円のふちに事故があり、幅の中にあることを確認)。

## 残っている前の仕組み

D1 の前の集計と、CI の `publish-accidents`(`publish_verified_national.py`)はそのまま。新しい画面は使わない。安定を確かめてから別の PR で片付ける。
