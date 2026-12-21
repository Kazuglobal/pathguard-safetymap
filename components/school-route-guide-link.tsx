import Link from "next/link"

export function SchoolRouteGuideLink() {
  return (
    <Link
      href="/lp/school-route-safety"
      prefetch={false}
      className="mb-5 block rounded-xl bg-amber-50 px-4 py-3 text-sm font-bold leading-6 text-stone-900 underline underline-offset-4 hover:bg-amber-100"
    >
      通学路の危険箇所の見つけ方と安全マップの作り方 →
    </Link>
  )
}
