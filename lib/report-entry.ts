/**
 * 報告の入口の名前と行き先(UIUX改装 項目5)。
 * 中央のボタンとシート・/report・ホーム・マイページ・ミッションで同じものを使う。
 */

/** 中央のボタンとシートの名前。中身はヒヤリハット報告・不審者アラート・きけんハンター */
export const REPORT_SHEET_TITLE = "知らせる・さがす"

/** 報告の入口のボタンの名前 */
export const REPORT_ENTRY_LABEL = "危険を報告する"

export const REPORT_PRIVACY_BEFORE_ENTRY =
  "写真は任意です。端末でぼかした写真を外部のAIで確認・分析します。場所は約100mの精度に丸めて外部の住所検索に使い、公開時も概略位置を表示します。"

/** 報告の入口の行き先。地図を開き、報告フォームも開く(components/map/map-page-client.tsx の report=open) */
export const REPORT_PATH = "/map?report=open"
