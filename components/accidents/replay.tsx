'use client'

import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Baby, Bike, CarFront, ChartNoAxesColumn, ChevronDown, ChevronUp, CircleHelp, CloudRain,
  Footprints, Layers, MapPin, MapPinned, Pause, Play, Route, Search, Share2, Sunrise, X } from 'lucide-react'
import { BrandLogo } from '@/components/brand/brand-logo'
import { useEventCallback } from '@/hooks/use-event-callback'
import { loadAreaIndex } from '@/lib/accidents/areas'
import { placeSubtitle } from '@/lib/accidents/place-text'
import { ACCIDENT_PLACES_META, DEFAULT_FILTERS, type Participant } from '@/lib/accidents/places'
import {
  PERIODS, RADII, hourCounts, hourlyCounts, inPeriod, loadReplaySpots, nextHour, periodTotals, replayPoints, tourStops,
  type Period, type ReplayArea, type ReplayPoint, type ReplaySpot,
} from '@/lib/accidents/replay'
import { PlaceDetail } from './place-detail'
import ReplayPlayer from './replay-player'
import ReplayStop, { STOP_MS, type Tour } from './replay-stop'
import { analyzeWalk, conditionCells, sharedView, type Condition, type Path, type Trip } from '@/lib/accidents/family'
import { WalkEditor, WalkPanel, useMotion, initialMotion } from './replay-walk'
import { Modal, Sharing, Conditions, Digest, Checklist, Lesson, type Story } from './replay-family'
import s from './family.module.css'
import styles from './replay.module.css'

const ReplayMap = dynamic(() => import('./replay-map'), { ssr: false })
const MapSearch = dynamic(() => import('@/components/map/map-search'), { ssr: false })
const { firstYear, lastYear, radiusMeters } = ACCIDENT_PLACES_META
const YEARS = `${firstYear}〜${lastYear}年`
const NO_SPOTS: readonly ReplaySpot[] = []
const NO_POINTS: ReplayPoint[] = []
const firstArea: ReplayArea = { latitude: 35.8623, longitude: 139.9715, radius: 1000 }
const formatRadius = (m: number) => m >= 1000 ? `${m / 1000} km` : `${m} m`
const participants = [
  { id: 'all', label: 'すべて', icon: MapPinned },
  { id: 'pedestrian', label: '歩行者', icon: Footprints },
  { id: 'bicycle', label: '自転車', icon: Bike },
] as const

/** 読み込んだ結果。spots が null なら、読み込めなかった */
interface Loaded {
  area: ReplayArea
  spots: readonly ReplaySpot[] | null
}

function reducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function ReplayLinks() {
  const link = 'inline-flex min-h-11 items-center font-bold text-forest-strong underline underline-offset-4'
  return (
    <nav aria-label="地図とあわせて読む" className="flex flex-col items-start">
      <Link className={link} prefetch={false} href="/accidents/prefectures#hourly">全国の時間帯別の事故件数を表で見る</Link>
      <Link className={link} prefetch={false} href="/accidents/prefectures#regions">都道府県を選んで市区町村の件数を見る</Link>
      <Link className={link} prefetch={false} href="/lp/school-route-safety">通学路の危険箇所マップを作る</Link>
    </nav>
  )
}

export default function AccidentReplay() {
  const [area, setArea] = useState(firstArea)
  const [place, setPlace] = useState('柏駅')
  const [result, setResult] = useState<Loaded | null>(null)
  const [ready, setReady] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [hour, setHour] = useState<number | null>(null)
  const [period, setPeriod] = useState<Period>('all')
  const [participant, setParticipant] = useState<Participant>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [tour, setTour] = useState<Tour | null>(null)
  const help = useRef<HTMLDialogElement>(null)
  const guideButton = useRef<HTMLButtonElement>(null)
  // 前の場所の結果が、次の場所を選んだのと同じ瞬間に届いても、次の場所の件数として出さない
  const loaded = result?.area === area ? result : null
  const failed = loaded !== null && loaded.spots === null
  const data = failed ? null : loaded
  const spots = data?.spots ?? NO_SPOTS
  // すべての事故 / 選んだ人が関わった事故 / そのうち、選んだ時間帯の事故
  const everyone = useMemo(() => replayPoints(spots, 'all', 'all'), [spots])
  const filtered = useMemo(() => replayPoints(spots, participant, 'all'), [spots, participant])
  const points = useMemo(() => replayPoints(spots, participant, period), [spots, participant, period])
  const totals = useMemo(() => periodTotals(spots, participant), [spots, participant])
  const playbackCounts = useMemo(() => hourCounts(points), [points])
  const stops = useMemo(() => tourStops(points, area), [points, area])
  const scope = period === 'all' ? '全時間帯' : PERIODS.find(p => p.id === period)?.name
  const [kid, setKid] = useState(false)
  const [heat, setHeat] = useState(false)
  const [folded, setFolded] = useState(false)
  const [modal, setModal] = useState<'lesson' | 'share' | 'walk' | 'detail' | null>(null)
  const [story, setStory] = useState<Story | null>(null)
  const [condition, setCondition] = useState<Condition | null>(null)
  const [grid, setGrid] = useState<number[][] | 'error' | null>(null)
  const [trip, setTrip] = useState<Trip | null>(null)
  const [paths, setPaths] = useState<Path[]>([])
  const [route, setRoute] = useState(0)
  const [searchKey, setSearchKey] = useState(0)
  const [day, setDay] = useState(false)
  const nextPlayback = useRef<'auto' | 'story' | 'still'>('auto')
  const cells = useMemo(() => condition && grid && grid !== 'error' ? conditionCells(grid, area, condition) : null,
    [condition, grid, area])
  const walks = useMemo(() => paths.map(path => analyzeWalk(path, everyone, area)), [paths, everyone, area])
  const walk = walks[route]
  const [motion, setMotion] = useMotion(walk)
  const walkPoints = useMemo(() => walk?.stops.map(s => s.point), [walk])
  const scene = story ? PERIODS[story.index]?.id ?? 'all' : period
  const scenePoints = useMemo(() => replayPoints(spots, participant, scene), [spots, participant, scene])
  const counts = useMemo(() => hourlyCounts(spots, participant, scene), [spots, participant, scene])
  const highlights = useMemo(() => tourStops(everyone, area), [everyone, area])
  const featured = story ? highlights[story.index - 4] : undefined
  // 選んだ点は番号だけを覚え、件数はいまの条件の点から読む(30秒ガイドの場面の件数を、「全時間帯」と書かないように)
  const focus = tour ? stops[tour.index] : points.find(point => point.id === selectedId) ?? null
  const focusSpot = focus ? spots.find(spot => spot.id === focus.id) : undefined
  const collapsed = folded || !!walk || !!condition || !!story
  const mapped = condition ? NO_POINTS : walkPoints ?? (story ? scenePoints : points)
  const bicycleCount = useMemo(() => periodTotals(spots, 'bicycle').all, [spots])

  useEffect(() => {
    if (!condition || grid) return
    const controller = new AbortController()
    fetch('/replay-conditions-2025.json', { signal: controller.signal })
      .then(r => { if (!r.ok) throw Error(); return r.json() })
      .then(rows => {
        if (!Array.isArray(rows) || rows.length !== 50853) throw Error()
        if (!controller.signal.aborted) setGrid(rows)
      })
      .catch(() => { if (!controller.signal.aborted) setGrid('error') })
    return () => controller.abort()
  }, [condition, grid])

  // 共有リンクで開いたとき。同じタブに別のリンクを貼ったときも、その場所を開く
  const openShared = useEventCallback(() => {
    const view = sharedView(window.location.hash)
    if (!view) return
    stopExtras()
    setTrip(null)
    setModal(null)
    setSearchKey(n => n + 1)
    nextPlayback.current = 'still'
    show(view.area, '共有された場所付近')
    setPeriod(view.period)
    setParticipant(view.participant)
  })
  useEffect(() => {
    openShared()
    const onPaste = () => {
      // 貼ってできた履歴を、この画面のものとして Next.js に覚えさせる。知らないままだと、別のページから「戻る」を押しても画面が変わらない
      window.history.replaceState(window.history.state, '', window.location.href)
      openShared()
    }
    window.addEventListener('hashchange', onPaste)
    return () => window.removeEventListener('hashchange', onPaste)
  }, [openShared])

  useEffect(() => {
    if (!story?.running || !ready) return
    const timer = window.setTimeout(() => {
      setStory(story.index === 5 ? null : { index: story.index + 1, running: true })
    }, STOP_MS)
    return () => clearTimeout(timer)
  }, [story, ready])

  // 円がかかる町のファイルをブラウザで読んで数える。さがした場所の位置は、このサイトのサーバーに送らない
  useEffect(() => {
    let current = true
    loadAreaIndex().then(index => loadReplaySpots(index, area)).then(
      found => { if (current) setResult({ area, spots: found }) },
      () => { if (current) setResult({ area, spots: null }) },
    )
    return () => { current = false }
  }, [area])

  // Start a new search at its busiest hour. Changing a filter leaves the summary visible.
  const lastPlayed = useRef<Loaded | null>(null)
  useEffect(() => {
    if (!data || lastPlayed.current === data) return
    lastPlayed.current = data
    const next = nextPlayback.current
    nextPlayback.current = 'auto'
    if (next === 'still' || modal || help.current?.open || condition) return
    if (next === 'story' && spots.length && !reducedMotion()) {
      setStory({ index: 0, running: true })
      return
    }
    if (!reducedMotion() && playbackCounts.filter(Boolean).length > 1 && !help.current?.open) {
      setHour(playbackCounts.indexOf(Math.max(...playbackCounts)))
      setPlaying(true)
    }
  }, [data, spots, playbackCounts, modal, condition])

  useEffect(() => {
    if (!playing || !ready) return
    const timer = window.setInterval(() => setHour(h => day ? ((h ?? 5) + 1) % 24 : nextHour(playbackCounts, h)), (day ? 1100 : 1600) / speed)
    return () => clearInterval(timer)
  }, [playing, ready, speed, playbackCounts, day])

  useEffect(() => {
    if (!tour?.playing || !ready) return
    const index = tour.index + 1
    const timer = window.setTimeout(() => setTour({ index, playing: index < stops.length - 1 }), STOP_MS)
    return () => clearTimeout(timer)
  }, [tour, ready, stops.length])

  const pause = useCallback(() => {
    setPlaying(false)
    setStory(v => v?.running ? { ...v, running: false } : v)
    setMotion(v => v.running ? { ...v, running: false } : v)
    setTour(current => current?.playing ? { ...current, playing: false } : current)
  }, [setMotion])

  useEffect(() => {
    const onVisibility = () => { if (document.hidden) pause() }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [pause])

  function seek(value: number | null) {
    setStory(null)
    setDay(false)
    setTour(null)
    setSelectedId(null)
    setPlaying(false)
    if (value !== null && !inPeriod(value, period)) setPeriod('all')
    setHour(value)
  }

  function show(next: ReplayArea, label: string) {
    seek(null)
    setResult(null)
    setPlace(label)
    setArea(next)
  }

  function search(next: ReplayArea, label = place) {
    // 共有リンクで開いたあとに範囲を変えたら、前の場所を URL に残さない(読み直しや、URL の写しで前の場所にもどるため)
    if (window.location.hash) window.history.replaceState(window.history.state, '', window.location.pathname)
    show(next, label)
  }

  const inspect = useCallback((point: ReplayPoint) => {
    setPlaying(false)
    setTour(null)
    if (walk || condition) { pause(); return }
    setStory(null)
    setSelectedId(point.id)
  }, [walk, condition, pause])

  function startStory(auto: boolean) {
    seek(null)
    setParticipant('all')
    setPeriod('all')
    setStory({ index: 0, running: auto })
  }

  function stopExtras() {
    setStory(null)
    setCondition(null)
    setPaths([])
    setRoute(0)
    setMotion(initialMotion)
  }

  function loadTrip(t: Trip, results: Path[]) {
    const next = { ...t.destination, radius: 3000 as const }
    setModal(null)
    setTrip(t)
    setPaths(results)
    setRoute(0)
    setMotion(initialMotion)
    seek(null)
    setPeriod('all')
    setParticipant('all')
    setCondition(null)
    setHeat(false)
    if (place !== t.name) setSearchKey(n => n + 1)
    if (!data || area.radius !== 3000 || area.latitude !== next.latitude || area.longitude !== next.longitude) {
      nextPlayback.current = 'still'
      search(next, t.name)
    }
  }

  function openModal(name: NonNullable<typeof modal>) {
    pause()
    setModal(name)
  }

  // 検索の答えは遅れて届く。待つあいだに変えた半径を、前の値にもどさない
  const pickPlace = useEventCallback(([lng, lat]: [number, number], label: string) => {
    stopExtras()
    setTrip(null)
    setFolded(false)
    setParticipant('all')
    setPeriod('all')
    nextPlayback.current = 'story'
    search({ ...area, latitude: Number(lat.toFixed(6)), longitude: Number(lng.toFixed(6)) }, label)
  })

  const beginDay = () => {
    seek(6)
    setPeriod('all')
    setDay(true)
    setPlaying(true)
  }

  const notice = !loaded ? '周辺の事故を集計中…'
    : failed ? '事故データを読み込めませんでした。'
    : !spots.length ? `この範囲には、${YEARS}の事故の記録がありません。安全だという意味ではないので、道の確認は続けましょう。`
    : !filtered.length ? 'この条件に当てはまる事故の記録はありませんでした。' : null
  const noPeriod = !notice && !points.length

  return <main className={styles.page + ' ' + s.app} data-kid={kid} data-folded={collapsed} data-weather={!!condition} onKeyDown={e => {
    if (e.key === 'Escape' && !help.current?.open && focus) {
      setTour(null)
      setSelectedId(null)
      guideButton.current?.focus()
    }
  }}>
    <header className={styles.header}>
      <Link href="/landing" prefetch={false} className={s.brand} aria-label="PathGuardian のホーム"><BrandLogo size="compact" /></Link>
      <h1>{kid ? 'じこマップ' : '交通事故マップ'}</h1>
      <Link href="/accidents" className={styles.back}><ChartNoAxesColumn size={18} />事故が多い場所</Link>
      <button aria-label="通学路をくらべる" onClick={() => openModal('walk')}><Route size={19}/>{kid ? 'みち' : '通学路'}</button>
      <button aria-pressed={kid} aria-label="こどもモード" onClick={() => { pause(); setKid(!kid) }}>
        <Baby size={19}/>{kid ? 'おとな' : 'こども'}
      </button>
      <button aria-label="家族に共有・印刷" onClick={() => openModal('share')}><Share2 size={18}/><span>共有・印刷</span></button>
      <button onClick={() => { pause(); help.current?.showModal() }} aria-label="使い方とデータについて">
        <CircleHelp size={20} /><span>使い方</span>
      </button>
    </header>
    <noscript>
      <section className="mx-auto max-w-2xl space-y-4 px-5 py-8 leading-7">
        <h2 className="text-xl font-bold">時間帯ごとに事故を調べる</h2>
        <p>地図の再生にはJavaScriptが必要です。統計表では、警察庁が公表した{YEARS}の人身事故のうち、歩行者・自転車が関わる事故を確認できます。</p>
        <p>登下校の時間に起きた事故には、通学中以外の事故も含まれます。</p>
        <ReplayLinks />
      </section>
    </noscript>
    <div className={styles.stage}>
      <section aria-label="調べる場所" className={styles.search} hidden={collapsed}>
        <div className={styles.searchBox} onFocus={pause}>
          <MapSearch key={searchKey} map={null} inputClassName="h-12 rounded-xl text-base" onPickPlace={pickPlace} />
        </div>
        <div className={styles.radius} role="group" aria-label="検索半径">
          <span>半径</span>
          {RADII.map(radius => <button key={radius} aria-pressed={area.radius === radius}
            onClick={() => { if (area.radius !== radius) search({ ...area, radius }) }}>
            {formatRadius(radius)}
          </button>)}
        </div>
        <div className={styles.participants} role="group" aria-label="事故に関係した人">
          {participants.map(({ id, label, icon: Icon }) => <button key={id} aria-pressed={participant === id}
            onClick={() => { if (!data) nextPlayback.current = 'still'; seek(null); setParticipant(id) }}><Icon size={17} aria-hidden />{kid ? ({ all: 'ぜんぶ', pedestrian: 'あるく', bicycle: 'じてんしゃ' })[id] : label}</button>)}
        </div>
        <div className={styles.summary}>
          <div className={styles.place}>
            <MapPin aria-hidden size={18} /><span>{place.split('　')[0]}</span>
            {filtered.length > 0 && <strong><small>全時間帯 </small><span>計 {totals.all.toLocaleString()} 件</span></strong>}
          </div>
          <p>{YEARS}に起きた、けがや死亡のあった事故</p>
        </div>
        <div className={s.quick}>
          <button disabled={!spots.length || !ready} onClick={() => startStory(!reducedMotion())}>
            <Play size={16} fill="currentColor"/>{kid ? '30びょうでみる' : '30秒で見る'}
          </button>
          <button ref={guideButton} disabled={!stops.length || !ready}
            onClick={() => {
              if (tour) { setTour(null); return }
              seek(null)
              setTour({ index: 0, playing: stops.length > 1 && !reducedMotion() })
            }}>
            {tour ? <><X size={16}/>ガイドを終了</> : <><Route size={16}/>{kid ? 'ばしょをみる' : '地点を巡る'}</>}
          </button>
        </div>
        <button className={s.fold} onClick={() => setFolded(true)}><ChevronUp size={16}/>検索パネルを閉じる</button>
      </section>
      {collapsed && <button className={s.reopen} aria-label="検索パネルを開く" onClick={() => {
        stopExtras()
        setFolded(false)
        pause()
      }}><Search size={17}/><span>{place.split('　')[0]}</span><ChevronDown size={16}/></button>}
      <div className={styles.map}>
        <ReplayMap area={area} points={mapped} hour={hour} selected={featured ?? focus}
          overlays={{ heat: heat && !condition && !walk, cells, walks, route, meters: motion.meters, collapsed }}
          touring={!!tour || !!featured} onSelect={inspect} onReady={setReady} onInteract={pause} />
        {!condition && !walk && !focus && <div className={s.mapTools}>
          <button aria-label="ヒートマップ" aria-pressed={heat} onClick={() => setHeat(!heat)}>
            <Layers size={18}/><span>ヒート</span>
          </button>
          <button aria-label="雨の日・日暮れ" onClick={() => { seek(null); setCondition('rain') }}>
            <CloudRain size={18}/><span>雨・日暮れ</span>
          </button>
        </div>}
        {noPeriod && !condition && !walk && !story && <div className={styles.none} role="status">この時間帯の該当地点はありません
          <button onClick={() => { seek(null); setPeriod('all') }}>全時間帯に戻す</button>
        </div>}
        {condition ? <div className={s.scale}><i/>1件<i/>2〜3件<i/>4件以上</div> :
          !walk && !notice && !noPeriod && !focus && !featured && <div className={s.scale}>
            {heat ? <>少ない<em/>多い</> : <><i/>1件<i/>2〜4件<i/>5件以上</>}
            {hour !== null && <span>・{hour}時台</span>}
          </div>}
      </div>
    </div>
    <div className={styles.deck}>
      {collapsed && !condition && <div className={s.periodNote}>{YEARS}に起きた、けがや死亡のあった事故</div>}
      {condition ? <Conditions value={condition} change={setCondition} error={grid === 'error'} retry={() => setGrid(null)}
        cells={cells} close={() => setCondition(null)}/> :
        walk && data ? <WalkPanel walks={walks} route={route} motion={motion} change={setMotion}
          choose={i => { setRoute(i); setMotion(initialMotion) }} edit={() => openModal('walk')} via={!!trip?.via}
          lesson={() => openModal('lesson')} exit={stopExtras}/> :
        notice ? <div className={styles.message} role="status">
        {notice}
        {walk && <button onClick={stopExtras}>通学路を閉じる</button>}
        {failed && <button onClick={() => show({ ...area }, place)}>再試行</button>}
        {data && !!spots.length && !filtered.length &&
          <button onClick={() => { seek(null); setParticipant('all') }}>すべてに戻す</button>}
        {data && !filtered.length && area.radius < 3000 &&
          <button onClick={() => search({ ...area, radius: 3000 })}>3 kmに広げる</button>}
      </div> : focus && focusSpot ?
        <ReplayStop lesson={() => openModal('lesson')} point={focus} spot={focusSpot} area={area} period={period} hour={hour}
          tour={tour} length={stops.length} onTour={setTour} onDetail={() => openModal('detail')}
          onClose={() => { setTour(null); setSelectedId(null); guideButton.current?.focus() }} /> :
        <ReplayPlayer kid={kid} onDay={beginDay} counts={counts} totals={totals} period={scene} hour={hour} playing={playing} speed={speed}
          onPeriod={id => { seek(null); setPeriod(id) }} onSeek={seek} onSpeed={setSpeed}
          onToggle={() => {
            if (day) { setPlaying(!playing); return }
            const multiple = playbackCounts.filter(Boolean).length > 1
            if (hour === null || !multiple) setHour(nextHour(playbackCounts, null))
            setPlaying(!playing && multiple)
          }}>
          {story ? <Digest state={story} change={setStory} stop={featured} area={area} totals={totals}
            bicycle={bicycleCount} kid={kid} end={() => setStory(null)}/> :
            kid ? <div className={s.kidBar}><button onClick={() => openModal('lesson')}>
              <CarFront/>わたりかたを みる</button><button onClick={beginDay}>
              <Sunrise/>{hour === null ? 'あさから みる' : hour + 'じ ' + counts[hour] + 'けん'}</button>
              {playing && <button aria-label="とめる" onClick={pause}><Pause/></button>}</div> : undefined}
        </ReplayPlayer>}
    </div>
    {modal && <Modal title={modal === 'walk' ? '通学路の検索' : modal === 'share' ? '共有と印刷' : modal === 'detail' ? '地点の詳細' : 'みちのわたりかた'}
      close={() => setModal(null)}>
      {modal === 'detail' ? focusSpot?.place && <div className={s.detail}>
        <h2>{focusSpot.title}</h2>
        <p>{placeSubtitle(focusSpot.place)}</p>
        <PlaceDetail place={focusSpot.place} filters={{ ...DEFAULT_FILTERS, participant, time: period }} circleOnMap={false}/>
      </div> :
        modal === 'walk' ? <WalkEditor area={area} place={place} trip={trip} onLoad={loadTrip}/> :
        modal === 'share' ? <Sharing area={area} period={period} participant={participant}
          print={() => { setModal(null); window.setTimeout(() => window.print(), 100) }}/> :
        <Lesson bicycle={participant === 'bicycle'}/>}
    </Modal>}
    <Checklist place={place} area={area} stops={stops} years={YEARS} walk={walk}
      filter={scope + '・' + participants.find(p => p.id === participant)?.label}/>
    <dialog ref={help} aria-labelledby="replay-help" className={styles.dialog}>
      <button aria-label="説明を閉じる" onClick={() => help.current?.close()}><X /></button>
      <h2 id="replay-help">地図の見方</h2>
      <p>住所や学校名を入力して候補を選ぶと、緑のピンを中心に点線の円の内側を調べます。地図を動かしても検索範囲は変わりません。</p>
      <p>「登校」は平日の7時台と8時台、「下校」は平日の14〜16時台、「夕方」は17時台と18時台です。登校・下校を選んでいるあいだは、棒グラフも土日祝をのぞいて数えます。全年齢の事故が入っています。歩行者と自転車の両方が関わる事故は、どちらの条件にも該当し、「すべて」では1件と数えます。</p>
      <p>日本時間で1時間ごとに集計し、件数が最も多い時間帯から該当のある時間を順に再生します。棒グラフをなぞると好きな時間で止められます。丸が大きく濃いほど件数が多く、灰色はほかの時間の地点です。ヒートマップは件数と近隣の点の集中を示し、縮尺によって変わります。</p>
      <p>「朝から」は6時から24時間を順に再生します。学校名や住所の検索後は、全員の記録をもとに約30秒で時間帯と上位の地点を案内します。端末で動きを減らしている場合は自動再生しません。</p>
      <p>「地点を巡る」では、選択中の時間帯全体で件数の多い地点を最大5か所、同数なら中心に近い順に表示します。距離は緑のピンからの直線距離です。</p>
      <h2>データについて</h2>
      <p>警察庁が公開している<a className="underline" href="https://www.npa.go.jp/publications/statistics/koutsuu/opendata/index_opendata.html" target="_blank" rel="noopener noreferrer">交通事故統計情報のオープンデータ</a>の、{YEARS}に起きた、けがや死亡のあった事故をすべて数えています。車が傷ついただけの事故と、高速道路などの事故、位置の記録がない事故は入っていません。</p>
      <p>半径{radiusMeters}m以内で起きた事故は1つの丸にまとめ、その中心が円の中にあるかどうかで数えます。車や人がたくさん通る所ほど件数は多くなります。件数が少ない所や、丸がない所が、安全とは限りません。</p>
      <p>交差点と踏切の名前は <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>(ODbL)、町の名前は<a className="underline" href="https://www.e-stat.go.jp/gis" target="_blank" rel="noopener noreferrer">国勢調査の境界(総務省統計局・e-Stat)</a>を加工して付けました。くわしい数え方は「<Link className="underline" href="/accidents#about-data">町の事故が多い場所</Link>」にあります。</p>
      <ReplayLinks />
    </dialog>
  </main>
}
