import Link from 'next/link'

export function AccidentExplorerIntro() {
  return (
    <>
      <h1 className="text-2xl font-bold sm:text-3xl">あなたの街の交通事故が多い場所を調べる</h1>
      <p className="mb-4 mt-2 leading-6">
        警察庁の交通事故オープンデータをもとに、地域や移動の種類を選んで事故の多い場所を地図で確認できます。
        {" "}<a className="underline underline-offset-4" href="/lp/school-route-safety">通学路の危険箇所を親子で点検する方法</a>
        <Link href="/accidents/year-end" className="block w-fit py-2 font-bold text-forest-strong underline underline-offset-4">
          年末年始、事故が増えるのはどこ？ 都道府県別の地図を見る
        </Link>
      </p>
    </>
  )
}
