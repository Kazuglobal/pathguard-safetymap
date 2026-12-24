import { BRAND } from "./brand"

/** 応援ページ(/lp/support)。お金の受け取りは OFUSE で行い、このサイトは決済の情報を扱わない */
export const SUPPORT_PATH = "/lp/support"

/** OFUSE の自分のページの URL だけを通す(書きまちがいで、よそのサイトや OFUSE のトップへ送らない) */
export function ofusePageUrl(value: string | null): string | null {
  if (!value || !URL.canParse(value)) return null
  const url = new URL(value)
  return url.origin === "https://ofuse.me" && url.pathname.length > 1 ? url.href : null
}

/** 応援の送り先。null の間はボタンも案内も出さない */
export const OFUSE_URL = ofusePageUrl(BRAND.ofuseUrl)

export const LP_SUPPORT = {
  link: "運営を応援する",
  metaTitle: "運営を応援する",
  metaDescription: "無料の通学路みまもりアプリ PathGuardian の運営を、OFUSE で応援できます。使いみちと、送る前に知っておいてほしいことをまとめました。",
  title: ["「ただいま」を、", "毎日きけるように。"],
  lead: "PathGuardian は、通学路の危険を家族で見つけるための無料のアプリです。続けていくための費用を、応援していただけませんか。",
  button: "OFUSEで応援する",
  buttonNote: "OFUSE(オフセ)のサイトが新しいタブで開きます。「ファンレターを送る」から、メッセージといっしょに応援を送れます。",
  preparing: "応援の受け付けは、いま準備中です。",
  usesTitle: "いただいた応援の使いみち",
  usesLead: "アプリを動かし続けるための、次のような費用にあてます。",
  uses: [
    { title: "地図", body: "通学路や危険箇所の地図を表示し、住所を調べるための費用" },
    { title: "写真と投稿の確認", body: "公開してよい内容かどうかを、AIで確かめるための費用" },
    { title: "サイトの運営", body: "ページを届け、報告や写真を安全に保管するための費用" },
  ],
  faqTitle: "よくあるご質問",
  faq: [
    { q: "応援しないと、使えない機能はありますか？", a: "ありません。応援の有無にかかわらず、すべての機能を無料で使えます。" },
    { q: "支払いの情報は、PathGuardian に渡りますか？", a: "支払いは OFUSE のサイトで行います。カード番号などを PathGuardian が受け取ることはありません。" },
    { q: "寄付金控除は受けられますか？", a: "いいえ。寄付金控除の対象にはなりません。控除のための受領証明書も発行していません。" },
    { q: "送った金額は、全額が運営に届きますか？", a: "OFUSE の手数料などを引いた金額が届きます。手数料、取り消しや返金の決まりは、OFUSE のサイトで確かめてください。" },
    { q: "子どもが送ってもいいですか？", a: "お子さまだけで送らないでください。応援は、保護者の方の判断でお願いします。" },
  ],
  back: "紹介ページへ戻る",
} as const
