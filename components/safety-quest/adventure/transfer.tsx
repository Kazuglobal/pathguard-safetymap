"use client"

import { useEffect, useState } from "react"
import { ArrowRight, Cloud, Download } from "lucide-react"
import { loginPathFor } from "@/lib/auth/login-path"
import { adventurePath } from "@/lib/hunter/adventure/stages"
import { cards, mergeBook, symbols, type Book, type Shelf } from "@/lib/hunter/adventure/progress"
import s from "./adventure.module.css"

type Account = { owner: string; name: string; revision: number; books: Book[] }
const endpoint = "/api/safety-quest/notebooks"

export function Transfer({
  book,
  shelf,
  onSelect,
}: {
  book: Book
  shelf: Shelf
  onSelect: (book: Book) => void
}) {
  const [account, setAccount] = useState<Account>()
  const [message, setMessage] = useState("保存先を確認しています…")
  const [guest, setGuest] = useState(false)
  const [target, setTarget] = useState("")
  const [busy, setBusy] = useState(false)
  const [restore, setRestore] = useState<Book>()
  useEffect(() => {
    const controller = new AbortController()
    void (async () => {
      try {
        const response = await fetch(endpoint, { cache: "no-store", signal: controller.signal })
        if (response.status === 401) {
          setGuest(true)
          setMessage("保護者の方がログインした後、保存するノートを確認できます。")
          return
        }
        if (response.status === 403) {
          setMessage("共有デモでは引き継げません。ご自身のアカウントをご利用ください。")
          return
        }
        if (!response.ok) throw Error()
        const result: Account = await response.json()
        setTarget(result.books.find((b) => b.id === book.id)?.id ?? "")
        setAccount(result)
        setMessage("")
      } catch {
        if (!controller.signal.aborted)
          setMessage("保存先を確認できません。端末の記録はそのままです。閉じてから再度お試しください。")
      }
    })()
    return () => controller.abort()
  }, [book.id])
  const local = restore && shelf.books.find((b) => b.id === restore.id)
  const freeMark = symbols.findIndex((_, i) => !shelf.books.some((b) => b.symbol === i))
  async function transfer() {
    if (!account || busy) return
    setBusy(true)
    setMessage("")
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          owner: account.owner,
          confirmed: true,
          revision: account.revision,
          target: target || null,
          book,
        }),
      })
      if (!response.ok) {
        setMessage(
          response.status === 409 || response.status === 403
            ? "アカウントまたは保存内容が変わりました。閉じてからもう一度確認してください。"
            : "保存できませんでした。端末の記録は残っています。",
        )
        return
      }
      const result: Pick<Account, "books" | "revision"> & { saved: Book } = await response.json()
      setAccount({ ...account, books: result.books, revision: result.revision })
      setTarget(result.saved.id)
      setMessage("「" + symbols[result.saved.symbol] + "のノート」を保存しました。端末の記録も残ります。")
    } catch {
      setMessage("通信が中断されました。端末の記録を残しました。もう一度確認してください。")
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className={s.transfer}>
      <p>
        この端末の「{symbols[book.symbol]}のノート」　図鑑 {cards(book).length}枚
      </p>
      <small>
        端末には自動保存します。別の端末で続けるときは、保護者の方がノートを選んで保存・読み込みをしてください。写真や位置情報は含みません。
      </small>
      {message && (
        <p role="status" className={s.notice}>
          {message}
        </p>
      )}
      {guest && (
        <a className={s.primary} href={loginPathFor(adventurePath + "?sync=1")}>
          ログインして確認する <ArrowRight size={18} />
        </a>
      )}
      {account && (
        <>
          <p>保存先　{account.name}</p>
          <label>
            アカウントのノート
            <select
              value={target}
              onChange={(e) => {
                setTarget(e.target.value)
                setMessage("")
              }}
              disabled={busy || account.books.some((b) => b.id === book.id)}
            >
              <option value="">別のノートとして保存</option>
              {account.books.map((b) => (
                <option key={b.id} value={b.id}>
                  {symbols[b.symbol]}のノート（{cards(b).length}枚）にまとめる
                </option>
              ))}
            </select>
          </label>
          <small>
            {target
              ? "まとめると、両方のカードと高い方の習得段階を残します。お子さまを確認してください。"
              : "同じマークがある場合は別のマークで保存します。最大6冊です。"}
          </small>
          <button
            className={s.primary}
            onClick={transfer}
            disabled={busy || (!target && account.books.length >= symbols.length)}
          >
            <Cloud size={18} />
            確認して保存する
          </button>
          {account.books.length > 0 && (
            <>
              <h3>端末に読み込む</h3>
              {account.books.map((b) => (
                <button key={b.id} className={s.pale} disabled={busy} onClick={() => setRestore(b)}>
                  <Download size={17} />
                  {symbols[b.symbol]}のノート　{cards(b).length}枚
                </button>
              ))}
              {restore && (
                <div className={s.notice}>
                  <p>
                    「{symbols[restore.symbol]}のノート」を
                    {local
                      ? "この端末の同じノートにまとめます。"
                      : freeMark < 0
                        ? "追加する空きがありません。"
                        : "この端末に追加します。"}{" "}
                    このブラウザを使う人も開けます。
                  </p>
                  {(local || freeMark >= 0) && (
                    <button
                      className={s.primary}
                      onClick={() =>
                        onSelect(
                          local
                            ? mergeBook(local, restore)
                            : {
                                ...restore,
                                symbol: shelf.books.some((b) => b.symbol === restore.symbol)
                                  ? freeMark
                                  : restore.symbol,
                              },
                        )
                      }
                    >
                      確認して読み込む
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  )
}
