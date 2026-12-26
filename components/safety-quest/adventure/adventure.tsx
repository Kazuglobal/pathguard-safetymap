"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Camera,
  Check,
  ChevronRight,
  Cloud,
  Compass,
  Leaf,
  Play as PlayIcon,
  Plus,
  Star,
  X,
  Zap,
} from "lucide-react"
import { Lupe } from "@/components/brand/lupe"
import {
  cards,
  mastery,
  newBook,
  nextStage,
  parseShelf,
  record,
  shelfKey,
  symbols,
  type Book,
  type Shelf,
} from "@/lib/hunter/adventure/progress"
import { levels, movie, pins, skills, stages, type Stage } from "@/lib/hunter/adventure/stages"
import { Play } from "./play"
import { Transfer } from "./transfer"
import s from "./adventure.module.css"

const decorations = [Star, Zap, Leaf]
const marks = ["★", "☾", "✿", "☁", "🌈", "🌊"]

function Partner({ book }: { book: Book }) {
  const Pin = book.pin === null ? null : decorations[book.pin]
  return (
    <span className={s.partner}>
      <Lupe size="md" mood={Pin ? "wow" : "happy"} decorative />
      {Pin && (
        <span>
          <Pin size={14} fill="currentColor" />
        </span>
      )}
    </span>
  )
}

function loadShelf(): Shelf {
  try {
    const parsed = parseShelf(JSON.parse(localStorage.getItem(shelfKey) || "null"))
    if (parsed) return parsed
  } catch {
    /* Guest play remains available without persistent storage. */
  }
  const first = newBook(0)
  return { current: first.id, books: [first] }
}

function AdventureGuide() {
  return (
    <section className="mx-auto grid max-w-3xl gap-2 py-8 text-sm leading-7">
      <h2 className="text-lg">保護者の方へ　通学路の危険予測ゲーム「ルペとぼうけん」</h2>
      <p>壁の向こうや工事中の道など、通学路の{stages.length}つの場面で、次に何が起きそうかを親子で考える無料のゲームです。写真の撮影やログインは必要ありません。</p>
      <p>子どもの目線で気になった場所を選び、上からの映像で見え方を比べます。遊んだ後は「いつもの道にも似た場所がある？」と話してみてください。</p>
      <Link className="underline underline-offset-4" href="/lp/school-route-safety">親子で通学路を点検するチェックリスト</Link>
    </section>
  )
}

export function Adventure() {
  const [shelf, setShelf] = useState<Shelf>()
  const [error, setError] = useState("")
  const [modal, setModal] = useState<"books" | "transfer" | "badges" | null>(null)
  const [themes, setThemes] = useState<number[]>([])
  const [selected, setSelected] = useState<Stage>()
  const [round, setRound] = useState(0)
  const [last, setLast] = useState<Stage>()
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    const loaded = loadShelf()
    try {
      if (!localStorage.getItem(shelfKey)) localStorage.setItem(shelfKey, JSON.stringify(loaded))
    } catch {
      setError("この端末に自動保存できません。画面を閉じると今回の記録は消えます。")
    }
    setShelf(loaded)
    const query = new URLSearchParams(location.search)
    const match = query.get("practice")
    if (match && /^[012]{1,3}$/.test(match)) setThemes([...match].map(Number))
    if (query.get("sync") === "1") setModal("transfer")
    const refresh = (e: StorageEvent) => {
      if (e.key !== shelfKey && e.key !== null) return
      // Do not switch the active child underneath an in-progress game.
      setError("ほかの画面でノートが変わりました。読み直してから遊んでください。")
    }
    window.addEventListener("storage", refresh)
    return () => window.removeEventListener("storage", refresh)
  }, [])
  useEffect(() => {
    if (modal && !dialog.current?.open) dialog.current?.showModal()
    else if (!modal) dialog.current?.close()
  }, [modal])
  if (!shelf)
    return (
      <main className={s.page}>
        <div className={s.loading}>
          <h1 className="text-2xl">きけんハンター</h1>
          <p role="status">ノートを ひらいているよ…</p>
          <noscript>ゲームを始めるにはJavaScriptを有効にしてください。</noscript>
        </div>
        <AdventureGuide />
      </main>
    )
  const book = shelf.books.find((b) => b.id === shelf.current)!
  const done = cards(book)
  const growth = mastery(book)
  const pick = nextStage(book, last, themes.length ? themes : undefined)
  const level = growth.reduce((a, b) => a + b, 1)

  function save(next: Shelf) {
    setShelf(next)
    try {
      if (error.startsWith("ほかの画面")) return
      localStorage.setItem(shelfKey, JSON.stringify(next))
      setError("")
    } catch {
      setError("この端末に自動保存できません。画面を閉じると今回の記録は消えます。")
    }
  }
  function update(next: Book) {
    save({ current: next.id, books: shelf!.books.map((b) => (b.id === next.id ? next : b)) })
  }
  function start(stage: Stage) {
    setSelected(stage)
    if (themes.length) window.history.replaceState(null, "", location.pathname)
    setThemes([])
    setRound((n) => n + 1)
    window.scrollTo(0, 0)
  }
  function show(which: typeof modal) {
    if (!modal) trigger.current = document.activeElement as HTMLButtonElement
    setModal(which)
  }
  function close() {
    setModal(null)
    if (location.search.includes("sync=1")) window.history.replaceState(null, "", location.pathname)
    trigger.current?.focus()
  }
  function choose(next: Book) {
    save({
      current: next.id,
      books: shelf!.books.some((b) => b.id === next.id)
        ? shelf!.books.map((b) => (b.id === next.id ? next : b))
        : [...shelf!.books, next],
    })
    setLast(undefined)
    close()
  }
  return (
    <main className={s.page}>
      <div className={s.wrap}>
        {!selected && (
          <header className={s.header}>
            <Link href="/safety-quest" className={s.plain}>
              <ArrowLeft size={18} />
              クエスト
            </Link>
            <h1>
              <Compass size={26} />
              きけんハンター
            </h1>
            <button className={s.switch} onClick={() => show("books")}>
              <span>{marks[book.symbol]}</span>
              {symbols[book.symbol]}の ノート <ChevronRight size={15} />
            </button>
          </header>
        )}
        {error && (
          <p role="alert" className={s.alert}>
            {error} <button onClick={() => location.reload()}>読み直す</button>
          </p>
        )}
        {selected ? (
          <Play
            stage={selected}
            key={round}
            onBack={() => {
              setSelected(undefined)
              window.scrollTo(0, 0)
            }}
            onNext={() => start(nextStage(book, selected))}
            onRetry={() => start(selected)}
            onComplete={(a) => {
              const next = record(book, a)
              const improved = mastery(next)[selected.skill] > growth[selected.skill]
              update(next)
              setLast(selected)
              if (!done.includes(selected.id) && done.length === stages.length - 1) {
                return "9まい そろったよ！ ずかん かんせい！" + (improved ? " ルペも レベルアップ！" : "")
              }
              if (improved)
                return growth[selected.skill]
                  ? "レベルアップ！ この ちからを マスター！"
                  : pins[selected.skill] + "の バッジを ゲット！"
              if (!done.includes(selected.id)) return "「" + selected.title + "」の カードを ゲット！"
              return a.hint ? "こんどは じぶんで さがしてみよう！" : "ふりかえり かんりょう！"
            }}
          />
        ) : (
          <>
            <section className={s.hero} aria-labelledby="mission">
              <div className={s.cover}>
                <img src={movie(pick.id, "start")} alt={pick.title} />
                <div className={s.ribbon}>
                  <span /> STAGE　{String(pick.id).padStart(2, "0")} / 09
                </div>
                <div className={s.speech}>
                  <Partner book={book} />
                  <b>
                    {themes.length
                      ? "にている みちを さがしたよ！"
                      : level === 7
                        ? "みっつの ちからを マスター！"
                        : done.length
                          ? "こんどは ここを しらべよう！"
                          : "いっしょに まちを たんけんしよう！"}
                  </b>
                </div>
              </div>
              <div className={s.heroInfo}>
                <div className={s.kicker}>
                  {themes.length
                    ? "つうがくろの しゃしんから"
                    : done.length === 9
                      ? "ずかん かんせい！ もういちど たんけん"
                      : "きょうの ぼうけん"}
                </div>
                <h2 id="mission">{pick.title}</h2>
                <p>
                  {themes.length
                    ? "しゃしんに にた「" +
                      skills[pick.skill] +
                      "」の " +
                      (growth[pick.skill] ? "ふくしゅう" : "れんしゅう") +
                      "だよ。"
                    : "ルペと いっしょに、つぎに おきそうな ことを よそうしよう。"}
                </p>
                <button className={s.primary} onClick={() => start(pick)}>
                  <PlayIcon size={19} fill="currentColor" />
                  ぼうけん スタート <ArrowRight size={20} />
                </button>
                <small>しゃしんも ログインも いらないよ</small>
              </div>
            </section>
            <div className={s.notebook}>
              <section>
                <div className={s.collectionTop}>
                  <h2>
                    <BookOpen size={23} /> はっけん ずかん
                  </h2>
                  <strong>{done.length} / 9 まい</strong>
                </div>
                {skills.map((label, i) => {
                  const Pin = decorations[i]
                  return (
                    <div className={s.chapter} key={label}>
                      <div className={s.chapterHeading}>
                        <h3>
                          <Pin size={16} />
                          {label}
                        </h3>
                        <span>{["れんしゅう", "ひとりで できた！", "マスター！"][growth[i]]}</span>
                      </div>
                      <div className={s.gallery}>
                        {stages
                          .filter((st) => st.skill === i)
                          .map((st) => (
                            <button
                              key={st.id}
                              onClick={() => start(st)}
                              className={s.tile}
                              data-done={done.includes(st.id)}
                            >
                              <img src={movie(st.id, "stop")} loading="lazy" alt="" />
                              <span>{done.includes(st.id) ? <Check size={14} /> : st.id}</span>
                              <b>{st.title}</b>
                              <small>{levels[(st.id - 1) % 3]}</small>
                            </button>
                          ))}
                      </div>
                    </div>
                  )
                })}
              </section>
              <aside className={s.side}>
                <button className={s.partnerCard} onClick={() => show("badges")}>
                  <Partner book={book} />
                  <span>
                    <small>ルペ　Lv.{level}</small>
                    <b>
                      きせかえ <ChevronRight size={17} />
                    </b>
                  </span>
                </button>
                <Link href="/safety-quest/hunter" prefetch={false} className={s.pale}>
                  <Camera size={19} />
                  つうがくろの しゃしん <ChevronRight size={17} />
                </Link>
                <button className={s.plain} onClick={() => show("transfer")}>
                  <Cloud size={19} />
                  保護者の方へ・引き継ぎ
                </button>
                <small>おうちの人と、とまった ところで あそぼう。あるきながら スマホを みないでね。</small>
              </aside>
            </div>
            <AdventureGuide />
          </>
        )}
        {modal && (
          <dialog
            className={s.dialog}
            ref={dialog}
            onCancel={(e) => {
              e.preventDefault()
              close()
            }}
            aria-labelledby="modal-title"
          >
            <div className={s.modalTitle}>
              <h2 id="modal-title">
                {modal === "books"
                  ? "ぼうけん ノート"
                  : modal === "badges"
                    ? "ルペの きせかえ"
                    : "冒険ノートの引き継ぎ"}
              </h2>
              <button aria-label="とじる" className={s.plain} onClick={close}>
                <X />
              </button>
            </div>
            {modal === "books" && (
              <>
                <p>じぶんの マークを えらぼう。</p>
                {shelf.books.map((b) => (
                  <button key={b.id} className={s.pale} onClick={() => choose(b)}>
                    {marks[b.symbol]} {symbols[b.symbol]}の ノート　{cards(b).length}まい{" "}
                    {b.id === book.id && <Check size={18} />}
                  </button>
                ))}
                {shelf.books.length < symbols.length && (
                  <button
                    className={s.primary}
                    onClick={() =>
                      choose(newBook(symbols.findIndex((_, i) => !shelf.books.some((b) => b.symbol === i))))
                    }
                  >
                    <Plus size={19} />
                    ノートを ふやす
                  </button>
                )}
                <small>
                  このブラウザを使う人はどのノートも開けます。ブラウザのデータを消すと端末の記録は消えます。
                </small>
                <button className={s.plain} onClick={() => show("transfer")}>
                  <Cloud size={18} />
                  保護者の方へ・引き継ぎ
                </button>
              </>
            )}
            {modal === "badges" && (
              <>
                <div className={s.prompt}>
                  <Partner book={book} />
                  <b>
                    ルペ　Lv.{level}
                    <br />
                    べつの みちで じぶんで できたら、バッジが もらえるよ。
                  </b>
                </div>
                {skills.map((skill, i) => {
                  const Pin = decorations[i]
                  return (
                    <button
                      className={s.pale}
                      disabled={!growth[i]}
                      key={skill}
                      aria-pressed={book.pin === i}
                      onClick={() => update({ ...book, pin: book.pin === i ? null : i })}
                    >
                      <Pin size={19} /> {skill}　{growth[i]}/2 {book.pin === i && <Check size={18} />}
                    </button>
                  )
                })}
              </>
            )}
            {modal === "transfer" && <Transfer shelf={shelf} book={book} onSelect={choose} />}
          </dialog>
        )}
      </div>
    </main>
  )
}
