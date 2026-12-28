import { isWholeCity, type Area } from './areas'

// 2026-12-28 自治体・公立学校の公開資料を確認。各都道府県の先頭は地域選択前に紹介する例。
// 市区町村コードで関連付ける。学校の指定経路や児童個人の情報は収集しない。
export const SCHOOL_ROUTE_SOURCES = [
  { code: '01100', name: '札幌市', label: '区別の小学校の対策箇所一覧', url: 'https://www.city.sapporo.jp/s328/63089.html' },
  { code: '02201', name: '青森市', label: '要対策箇所と対策の進み具合', url: 'https://www.city.aomori.aomori.jp/anzen_kinkyu/koutsuanzen/1002774/1002775.html' },
  { code: '03205', name: '花巻市', label: '地区ごとの通学路対策箇所図', url: 'https://www.city.hanamaki.iwate.jp/kurashi/douro_kotsu/douro_kotsu/1001258/1001266.html' },
  { code: '04100', name: '仙台市', label: '区・総合支所別の合同点検結果', url: 'https://www.city.sendai.jp/shogakuchose/kurashi/manabu/kyoiku/inkai/kanren/tsugakuro/r8tenken/r8tenken.html' },
  { code: '05214', name: 'にかほ市', label: '年度別の対策箇所一覧', url: 'https://www.city.nikaho.akita.jp/soshikikarasagasu/gakkokyoikuka/gyomuannai/1/2/1516.html' },
  { code: '06201', name: '山形市', label: '小学校別の安全点検の対策一覧', url: 'https://www.city.yamagata-yamagata.lg.jp/kosodatekyoiku/school/1006628/1002316.html' },
  { code: '07201', name: '福島市', label: '定期合同点検の対策一覧', url: 'https://www.city.fukushima.fukushima.jp/soshiki/11/1056/1/912.html' },
  { code: '08201', name: '水戸市', label: '学区別の対策箇所図と一覧', url: 'https://www.city.mito.lg.jp/site/education/4918.html' },
  { code: '09201', name: '宇都宮市', label: '合同点検に基づく歩道などの整備予定箇所', url: 'https://www.city.utsunomiya.lg.jp/kosodate/gakko/1012029/1016129/1016136.html' },
  { code: '10201', name: '前橋市', label: '校区別の要対策箇所と対策一覧', url: 'https://www.city.maebashi.gunma.jp/soshiki/kensetsu/dorokanri/gyomu/1/1/1/index.html' },
  { code: '11100', name: 'さいたま市', label: '年度別の合同点検箇所一覧と対策箇所図', url: 'https://www.city.saitama.lg.jp/003/002/012/p048980.html' },
  { code: '12202', name: '銚子市', label: '小学校の点検箇所図と対策一覧', url: 'https://www.city.choshi.chiba.jp/edu/education/page200022_00001.html' },
  { code: '13202', name: '立川市', label: '登下校時の危険箇所を示す通学マップ', url: 'https://www.city.tachikawa.lg.jp/kosodate/gakko/1004254/1023127.html' },
  { code: '14150', name: '相模原市', label: '区ごとに開ける通学路危険箇所マップ', url: 'https://www.city.sagamihara.kanagawa.jp/kurashi/1026529/1026549/1026551/1026553/1033787.html' },
  { code: '15100', name: '新潟市', label: '区別の対策一覧と箇所図の閲覧窓口', url: 'https://www.city.niigata.lg.jp/kosodate/gakko/sho_chu_school/kodomo/tuugakuro-program.html' },
  { code: '16210', name: '南砺市', label: '合同点検箇所の一覧と位置図', url: 'https://www.city.nanto.toyama.jp/soshiki/kyoikusomu/1/1/556.html' },
  { code: '17201', name: '金沢市', label: '年度別の安全対策実施箇所一覧', url: 'https://www4.city.kanazawa.lg.jp/kosodate_kyoiku/kyoikuiinkai/shugaku_tsugakukuiki/12726.html' },
  { code: '18205', name: '大野市', label: '対策の要望箇所の一覧と位置図', url: 'https://www.city.ono.fukui.jp/kurashi/douro-kotsu/kansendouro/tuugakuror05.html' },
  { code: '19201', name: '甲府市', label: '学校別の対策一覧と箇所図', url: 'https://www.city.kofu.lg.jp/k091/p001685.html' },
  { code: '20201', name: '長野市', label: '交通安全・防犯の合同点検結果一覧', url: 'https://www.city.nagano.nagano.jp/n600500/contents/p001560.html' },
  { code: '21201', name: '岐阜市', label: '通学路ワークショップの対策箇所一覧', url: 'https://www.city.gifu.lg.jp/kosodate/kyouikuiinkai/1004000/1004004.html' },
  { code: '22212', name: '焼津市', label: '通学路の合同点検箇所一覧', url: 'https://www.city.yaizu.lg.jp/safety/traffic-safety/tsugakuro/tenken2025.html' },
  { code: '23211', name: '豊田市', label: '市立竜神中学校の通学路マップと交通安全資料', url: 'https://www2.toyota.ed.jp/c_ryujin/page/MAP' },
  { code: '24201', name: '津市', label: '年度別の現地調査箇所一覧', url: 'https://www.info.city.tsu.mie.jp/kosodate_kyouiku/kyouikuiinkai/1002745/1009845/1002778.html' },
  { code: '25211', name: '湖南市', label: '要望年度ごとの対策一覧と箇所図', url: 'https://www.city.shiga-konan.lg.jp/soshiki/kyoiku_iinkai/gakko_kyoiku/2_1/39838.html' },
  { code: '26206', name: '亀岡市', label: '実施日ごとの合同点検の内容', url: 'https://www.city.kameoka.kyoto.jp/soshiki/44/4112.html' },
  { code: '27100', name: '大阪市', label: '小学校区の対策必要箇所の位置図', url: 'https://www.city.osaka.lg.jp/kyoiku/page/0000678166.html' },
  { code: '28204', name: '西宮市', label: '年度別の合同点検対策一覧', url: 'https://www.nishi.or.jp/kosodate/kyoiku/kyoikuiinkai/torikumi/tsugakuro-torikumi.html' },
  { code: '29361', name: '川西町', label: '合同点検の対策案と箇所図', url: 'https://www.town.nara-kawanishi.lg.jp/0000006922.html' },
  { code: '30201', name: '和歌山市', label: '小中学校別の対策一覧と箇所図', url: 'https://www.city.wakayama.wakayama.jp/kurashi/gakkou_kyouiku/1008317/1001821.html' },
  { code: '31201', name: '鳥取市', label: '学校別の安全点検資料', url: 'https://www.city.tottori.lg.jp/page/45321.html' },
  { code: '32203', name: '出雲市', label: '危険箇所の対策一覧と箇所図', url: 'https://www.city.izumo.shimane.jp/www/contents/1454047437187/index.html' },
  { code: '33205', name: '笠岡市', label: '通学路の安全対策箇所一覧', url: 'https://www.city.kasaoka.okayama.jp/soshiki/36/59172.html' },
  { code: '34462', name: '世羅町', label: '合同点検の対策一覧', url: 'https://www.town.sera.hiroshima.jp/soshiki/14/16218.html' },
  { code: '35203', name: '山口市', label: '通学路の安全対策検討一覧', url: 'https://www.city.yamaguchi.lg.jp/site/shiseijoho/1739.html' },
  { code: '36203', name: '小松島市', label: '対象小学校の合同点検結果と実施箇所', url: 'https://www.city.komatsushima.lg.jp/docs/5650787.html' },
  { code: '37205', name: '観音寺市', label: '小中学校区別の点検実施箇所図', url: 'https://www.city.kanonji.kagawa.jp/soshiki/7/7669.html' },
  { code: '38206', name: '西条市', label: '危険箇所一覧と学校別の対策箇所図', url: 'https://www.city.saijo.ehime.jp/soshiki/gakkokyoiku/puropokouhyou20241209.html' },
  { code: '39201', name: '高知市', label: '年度別の通学路の危険箇所', url: 'https://www.city.kochi.kochi.jp/soshiki/78/tuugakurokouhyou2.html' },
  { code: '40130', name: '福岡市', label: '要対策箇所の状況と一覧', url: 'https://www.city.fukuoka.lg.jp/kyoiku-iinkai/anzenanshin/child/tuugakuronoanzenkakuho.html' },
  { code: '41201', name: '佐賀市', label: '合同点検の対策箇所一覧と進捗状況', url: 'https://www.city.saga.lg.jp/bosai-anzen/seikatsuanzen/1/3/505.html' },
  { code: '42205', name: '大村市', label: '中学校区ごとの合同点検と対策結果', url: 'https://www.city.omura.nagasaki.jp/kyouikushidou/kyoiku/kyoiku/kaigi/tugakurokotsu.html' },
  { code: '43206', name: '玉名市', label: '年度別の合同点検結果一覧と箇所図', url: 'https://www.city.tamana.lg.jp/q/aview/270/28505.html' },
  { code: '44201', name: '大分市', label: '通学路の対策箇所一覧', url: 'https://www.city.oita.oita.jp/o190/kosodate/shochugakko/1512951144021.html' },
  { code: '45201', name: '宮崎市', label: '箇所一覧と写真付きの箇所図', url: 'https://www.city.miyazaki.miyazaki.jp/life/preventio/traffic_safety/223448.html' },
  { code: '46201', name: '鹿児島市', label: '小学校別の対策箇所図と一覧', url: 'https://www.city.kagoshima.lg.jp/kensetu/douro/dourokensetu/machizukuri/kotsu/doro/tuugakuro.html' },
  { code: '47208', name: '浦添市', label: '通学路と防犯上の危険箇所一覧', url: 'https://cms.city.urasoe.lg.jp/doc/2025032700023/' },
  // 地域別に選べる追加資料。地図・点検結果・手順のどれが公開されているかをラベルで区別する。
  { code: '03201', name: '盛岡市', label: '通学路の緊急合同点検結果', url: 'https://www.city.morioka.iwate.jp/kurashi/douro_kotsu/douroseibi/1050424/1001759/1001761.html' },
  { code: '05201', name: '秋田市', label: '通学路の合同点検（令和7年度）', url: 'https://www.city.akita.lg.jp/kurashi/kyoiku-gakko/1013022/1052533.html' },
  { code: '12100', name: '千葉市', label: '年度別の通学路の合同点検と安全対策（平成24〜令和2年度）', url: 'https://www.city.chiba.jp/kensetsu/doboku/dobokuhozen/tuugakuro_goudoutenken_taisaku.html' },
  { code: '13104', name: '新宿区', label: '年度別の通学路の交通安全対策の実施結果', url: 'https://www.city.shinjuku.lg.jp/seikatsu/index17_12.html' },
  { code: '13106', name: '台東区', label: '学校別の通学経路の点検と対策結果', url: 'https://www.city.taito.lg.jp/kosodatekyouiku/kyoiku/kyoikuiinkai/oshirase/goudoutennkenn.html' },
  { code: '13107', name: '墨田区', label: '年度別の通学路合同点検結果', url: 'https://www.city.sumida.lg.jp/kurashi/jitensha/koutsuu/tsuugakuro-anzen/index.html' },
  { code: '13108', name: '江東区', label: '通学路の点検と対策結果の一覧表', url: 'https://www.city.koto.lg.jp/470901/kurashi/kotsu/kotsuanzen/shisaku/96340.html' },
  { code: '13109', name: '品川区', label: '通学路の緊急合同点検結果（平成24年）', url: 'https://www.city.shinagawa.tokyo.jp/kodomo/gakkokyoiku/1002177/1004571.html' },
  { code: '13110', name: '目黒区', label: '通学路の危険箇所と点検結果（令和7年度）', url: 'https://www.city.meguro.tokyo.jp/kyouikuseisaku/kosodatekyouiku/gakkoukyouiku/07tsugakuro.html' },
  { code: '13111', name: '大田区', label: '年度別に見る通学路の要対策箇所一覧', url: 'https://www.city.ota.tokyo.jp/seikatsu/sumaimachinami/kotsuanzen/torikumi/ota_tugakuro_program.html' },
  { code: '13112', name: '世田谷区', label: '通学路の合同点検結果と対応の一覧', url: 'https://www.city.setagaya.lg.jp/02056/1923.html' },
  { code: '13113', name: '渋谷区', label: '通学路の合同点検結果一覧', url: 'https://www.city.shibuya.tokyo.jp/kodomo/gakko-kyoiku/kyoiku-shisaku/handbook.html' },
  { code: '13114', name: '中野区', label: '小学校の通学路の主な対策箇所一覧', url: 'https://www.city.tokyo-nakano.lg.jp/kosodate/kyoikuiinkai/torikumi/kikianzen/anzentenken.html' },
  { code: '13115', name: '杉並区', label: '通学路の合同安全点検結果（令和6年度・PDF）', url: 'https://www.city.suginami.tokyo.jp/documents/19703/r6.pdf' },
  { code: '13116', name: '豊島区', label: '通学路の合同点検結果', url: 'https://www.city.toshima.lg.jp/353/1903261455.html' },
  { code: '13117', name: '北区', label: '通学路点検の進め方と公表時期', url: 'https://www.city.kita.lg.jp/children-edu/schools/1003985/1025565.html' },
  { code: '13119', name: '板橋区', label: '「どこナビいたばし」の通学路点検箇所地図の案内', url: 'https://www.city.itabashi.tokyo.jp/kusei/joho/sisetsu/1010234.html' },
  { code: '13120', name: '練馬区', label: '通学路の安全点検の仕組みと相談先', url: 'https://www.city.nerima.tokyo.jp/kosodatekyoiku/kyoiku/shochu/anzentaisaku.html' },
  { code: '13121', name: '足立区', label: '学校から保護者に配信される通学路の地図の案内', url: 'https://www.city.adachi.tokyo.jp/hisho/ku/kucho/20250611.html' },
  { code: '13122', name: '葛飾区', label: '通学路の安全点検と対策の実施状況', url: 'https://www.city.katsushika.lg.jp/kosodate/1000057/1002475/1043180.html' },
  { code: '13123', name: '江戸川区', label: '過去3年分の通学路合同安全点検結果', url: 'https://www.city.edogawa.tokyo.jp/e069/kosodate/kyoiku/kyouiku/shiryo/keikaku/20200203.html' },
  { code: '14100', name: '横浜市', label: '小学校名から探す通学路の対策箇所図', url: 'https://www.city.yokohama.lg.jp/kurashi/machizukuri-kankyo/doro/anzenshisetsu/torikumi/tuugakuropgm.html' },
  { code: '14130', name: '川崎市', label: '通学路の点検と対策を実施した箇所数', url: 'https://www.city.kawasaki.jp/880/page/0000151804.html' },
  { code: '16201', name: '富山市', label: '学校教育課の通学路・移動経路の危険箇所対策図', url: 'https://www.city.toyama.lg.jp/shisei/soshiki/1010718/1007388.html' },
  { code: '18201', name: '福井市', label: '通学路の危険箇所の点検と対策状況', url: 'https://www.city.fukui.lg.jp/kyoiku/school/hoken/p015165.html' },
  { code: '22100', name: '静岡市', label: '通学路の対策箇所と進み具合', url: 'https://www.city.shizuoka.lg.jp/kyoiku/s002310.html' },
  { code: '22130', name: '浜松市', label: '年度別の通学路の要対策箇所一覧', url: 'https://www.city.hamamatsu.shizuoka.jp/kenkou/23anzentugakurotaiou.html' },
  { code: '23100', name: '名古屋市', label: '通学路の安全対策と検討結果', url: 'https://www.city.nagoya.jp/bousai/anzen/1014355/1014739/1014744.html' },
  { code: '25201', name: '大津市', label: '小学校区別の危険箇所の一覧・地図・写真', url: 'https://www.city.otsu.lg.jp/soshiki/070/2485/g/pro/34901.html' },
  { code: '26100', name: '京都市', label: '通学路と子どもの移動経路の対策内容・件数', url: 'https://www.city.kyoto.lg.jp/kyoiku/page/0000219476.html' },
  { code: '27140', name: '堺市', label: '通学路の整備要望箇所と対応状況', url: 'https://www.city.sakai.lg.jp/kosodate/kyoiku/gakko/yutakana/anzen/tuugakuro.html' },
  { code: '28100', name: '神戸市', label: '通学路の点検方法と道路の相談窓口', url: 'https://www.city.kobe.lg.jp/a59714/kurashi/access/road/torikumi_kotsuanzen.html' },
  { code: '29201', name: '奈良市', label: 'ブロック別の学校一覧から探す通学路点検結果', url: 'https://www.city.nara.lg.jp/site/kyouiku/57604.html' },
  { code: '32201', name: '松江市', label: '通学路の安全点検結果（令和元年以降）', url: 'https://www.city.matsue.lg.jp/kosodate_kyoiku/kyoikuiinkai/3/7420.html' },
  { code: '33100', name: '岡山市', label: '通学路の合同点検結果（令和3年度）', url: 'https://www.city.okayama.jp/0000034932.html' },
  { code: '34100', name: '広島市', label: '年度ごとの通学路の対策箇所と実施状況', url: 'https://www.city.hiroshima.lg.jp/education/kyouiku-suishin/1026032/1009070.html' },
  { code: '36201', name: '徳島市', label: '通学路の緊急合同点検の対策案と箇所図', url: 'https://www.city.tokushima.tokushima.jp/smph/kurashi/koutsu/tsugakuro.html' },
  { code: '37201', name: '高松市', label: '通学路の交通安全プログラム', url: 'https://www.city.takamatsu.kagawa.jp/kurashi/kosodate/shouchugakkou/bosai_anzen/gakkou.html' },
  { code: '38201', name: '松山市', label: '小学校別の通学路の対策箇所図と一覧', url: 'https://www.city.matsuyama.ehime.jp/kurashi/kosodate/anzen/h29tuugakurotenken.html' },
  { code: '40100', name: '北九州市', label: '通学路の安全点検結果と対策内容', url: 'https://www.city.kitakyushu.lg.jp/contents/05600040.html' },
  { code: '42201', name: '長崎市', label: '通学路の危険箇所一覧と地図（令和5年2月時点）', url: 'https://www.city.nagasaki.lg.jp/page/5574.html' },
  { code: '43100', name: '熊本市', label: '通学路の合同点検と対策の進め方', url: 'https://www.city.kumamoto.jp/kiji00355963/index.html' },
  { code: '47201', name: '那覇市', label: 'スクールゾーンの対策箇所図と合同点検結果', url: 'https://www.city.naha.okinawa.jp/child/education/1008199/1006099.html' },
]

export function schoolRouteSources(prefecture: string) {
  const sources = SCHOOL_ROUTE_SOURCES.filter(row => row.code.slice(0, 2) === prefecture)
  if (!sources.length) throw new Error('地域の通学路資料が見つかりません')
  return sources
}

/** 区を選んだときは所属する政令市の資料も使える。ほかの市の例には置き換えない。 */
export function sourceForArea(prefecture: string, town?: Pick<Area, 'code' | 'name'>) {
  const sources = schoolRouteSources(prefecture)
  if (!town) return sources[0]
  if (!town.code.startsWith(prefecture)) return undefined
  return sources.find(source => source.code === town.code) ?? sources.find(source =>
    isWholeCity(source.code) && town.name.startsWith(source.name) && town.name.endsWith('区'))
}
