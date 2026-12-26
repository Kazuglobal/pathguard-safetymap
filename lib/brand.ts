/**
 * 名前と外向きの表記の決まり(UIUX改装 項目1・3・4・25・41)。タイトル・OGP・フッター・認証の画面はここから読む。
 *
 * 名前のセット(これ以外の名前を画面に出さない。tests/unit/lib/brand-names.test.ts が旧名の残りを見つける):
 *   主名 PathGuardian / 説明名 通学路みまもりアプリ / 子ども向けの傘 きけんハンター
 */
export const BRAND = {
  name: 'PathGuardian',
  reading: 'パスガーディアン',
  descriptor: '通学路みまもりアプリ',
  kidsUmbrella: 'きけんハンター',
  /** ホームなど、ページ名のない画面のタイトル */
  defaultTitle: 'PathGuardian｜通学路みまもりアプリ',
  /** 各ページのタイトルの書式(Next の title.template。ページ側はページ名だけを書く) */
  titleTemplate: '%s | PathGuardian',
  description:
    '通学路の危険を家族で見つけて地図にのこし、地域のヒヤリハット報告・不審者アラート・毎日の通学路の安全ニュースで見守る、無料の通学路みまもりアプリです。',
  siteUrl: 'https://path-guardian.com',
  /** 紙の色(lib/design/tanken.ts の paper)。ブラウザの上の帯・PWA の色 */
  themeColor: '#FBF5E9',
  /** 呼び名の統一(項目25) */
  notebook: 'あんぜんノート',
  magazine: 'SAFE MAGAZINE',
  news: '通学路の安全ニュース',
  instagram: {
    handle: '@kiken_hunter_jp',
    url: 'https://www.instagram.com/kiken_hunter_jp/',
  },
  /** 外部の Google フォーム(項目4)。今はアプリ内の /contact フォームを使うので null。外部フォームに切り替えるときだけ URL を入れる */
  contactFormUrl: null as string | null,
  /** OFUSE の自分のページ(例: https://ofuse.me/xxxx)。入れると /lp/support のボタンと、紹介HPからの案内が出る */
  ofuseUrl: 'https://ofuse.me/b3a40992' as string | null,
  /**
   * 運営者。フッターにはサービス名だけ(「運営: PathGuardian」)を出し、押すとプライバシーポリシーの
   * 運営者の節(detailsHref)で代表者の名前を見られるようにする。代表者の名前はフッターに直接書かない。
   */
  operator: {
    name: 'PathGuardian',
    representative: '大舘和史',
    detailsHref: '/privacy#operator',
  },
} as const

/** ページのタイトル(ページ名だけを渡す。null ならホームのタイトル) */
export function pageTitle(name: string | null): string {
  return name ? BRAND.titleTemplate.replace('%s', name) : BRAND.defaultTitle
}
