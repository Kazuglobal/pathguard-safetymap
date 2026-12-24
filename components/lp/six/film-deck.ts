import type { EyeOrientation } from "@/lib/lp-eye-level"

export type FilmName = "crouch" | "out" | "peek"
export const FILMS: readonly FilmName[] = ["crouch", "out", "peek"]

interface Film {
  video: HTMLVideoElement
  src: string
  /** 再生できることを確かめて、最初のコマで止めてある */
  primed: boolean
  broken: boolean
  /** 何回目の読み込みか。前の読み込みの遅れて届いた結果を見分ける */
  attempt: number
  detach: () => void
}

const START_TOLERANCE = 0.05
const END_TOLERANCE = 0.1

export const filmSrc = (name: FilmName, orientation: EyeOrientation) => `/videos/lp/six/${name}-${orientation}.mp4`

/** 通信量や動きを減らす設定の人には動画を読み込まない(写真の重ね合わせだけで同じ体験ができる)。最初の描画では設定がまだ分からないので、読み込む直前に確かめる */
const avoidsFilms = () =>
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true ||
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true

/** 最初から最後まで届いているか。途中までの動画を使うと、回線が止まったときに体験も止まる */
const isComplete = ({ buffered, duration }: HTMLVideoElement) =>
  Number.isFinite(duration) && duration > 0 && buffered?.length > 0 && buffered.start(0) <= START_TOLERANCE && buffered.end(buffered.length - 1) >= duration - END_TOLERANCE

/**
 * 体験で使う3本の動画の管理。
 * 使ってよいのは「実際に再生できて、最後まで届いていて、最初のコマで止まっている」ものだけ(usable)。
 * それ以外のときは呼び出し側が写真の重ね合わせで進めるので、動画のせいで体験が止まることはない。
 */
export function createFilmDeck() {
  const films = new Map<FilmName, Film>()

  const fail = (name: FilmName) => {
    const film = films.get(name)
    if (!film) return
    film.broken = true
    film.video.dataset.on = "false"
    film.video.pause()
  }

  const attach = (name: FilmName, video: HTMLVideoElement | null) => {
    films.get(name)?.detach()
    films.delete(name)
    if (!video) return
    const onError = () => { if (films.get(name)?.src) fail(name) }
    video.addEventListener("error", onError)
    films.set(name, { video, src: "", primed: false, broken: false, attempt: 0, detach: () => video.removeEventListener("error", onError) })
  }

  /** 読み込み、音なしの自動再生ができるかを確かめる(iOS は一度再生しないと最初のコマも出ない。低電力モードでは断られる) */
  const load = (names: readonly FilmName[], orientation: EyeOrientation) => {
    if (avoidsFilms()) return
    for (const name of names) {
      const film = films.get(name)
      const src = filmSrc(name, orientation)
      if (!film || film.src === src) continue
      const { video } = film
      const attempt = film.attempt + 1
      Object.assign(film, { src, primed: false, broken: false, attempt })
      video.dataset.on = "false"
      video.src = src
      video.load()
      // 読み込みを替えた・付け直したあとに届く古い結果は数えない
      const current = () => films.get(name) === film && film.attempt === attempt
      video.play()?.then(
        () => {
          if (!current()) return
          video.pause()
          video.currentTime = 0
          film.primed = true
        },
        (error: DOMException) => {
          if (!current()) return
          // 裏のタブなどで中断されただけなら、次に押したときの load で試し直す
          if (error.name === "AbortError") film.src = ""
          else fail(name)
        },
      )
    }
  }

  const usable = (name: FilmName) => {
    const film = films.get(name)
    return film !== undefined && film.primed && !film.broken && film.video.paused && !film.video.seeking && film.video.currentTime < START_TOLERANCE && isComplete(film.video)
  }

  /** 1本だけ見せて、残りは隠して最初のコマに戻す */
  const show = (name: FilmName | null) => {
    for (const [key, film] of films) {
      film.video.dataset.on = String(key === name)
      if (key === name || !film.primed) continue
      if (!film.video.paused) film.video.pause()
      if (film.video.currentTime > 0) film.video.currentTime = 0
    }
  }

  const play = (name: FilmName, seconds: number) => {
    const film = films.get(name)
    if (!film || !film.video.paused || film.video.ended) return
    film.video.playbackRate = film.video.duration / seconds
    // pause() で止めたときの AbortError は失敗ではない
    film.video.play()?.catch((error: DOMException) => { if (error.name !== "AbortError") fail(name) })
  }

  return {
    attach,
    load,
    usable,
    show,
    play,
    fail,
    get: (name: FilmName) => films.get(name)?.video ?? null,
    isBroken: (name: FilmName) => films.get(name)?.broken ?? true,
    loaded: () => FILMS.filter((name) => films.get(name)?.src),
  }
}

export type FilmDeck = ReturnType<typeof createFilmDeck>
