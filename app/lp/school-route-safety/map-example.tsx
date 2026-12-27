export function MapExample() {
  return (
    <figure className="my-5 overflow-hidden rounded-2xl border border-ink-faint bg-paper-card">
      <svg
        viewBox="0 0 480 238"
        role="img"
        aria-label="架空の通学路。集合場所から公園の角の①で曲がり、駐車場の出入口の②を通って学校へ向かう例"
        className="block w-full bg-white font-bold text-ink"
      >
        <g className="fill-paper-deep">
          <rect x="0" y="207" width="133" height="48" rx="8" />
          <rect x="190" y="113" width="96" height="39" rx="8" />
          <rect x="296" y="113" width="184" height="39" rx="8" />
          <rect x="190" y="207" width="182" height="48" rx="8" />
          <rect x="384" y="207" width="96" height="48" rx="8" />
          <rect x="190" width="36" height="59" rx="6" />
        </g>
        <rect x="0" width="133" height="152" rx="10" className="fill-forest-soft" />
        <g className="fill-forest stroke-forest-strong" strokeWidth="3">
          {[36, 67, 98].map((x, i) => (
            <g key={x} transform={`translate(${x} ${i === 1 ? 34 : 46})`}>
              <path d="M0 0v26" strokeLinecap="round" />
              <circle r="13" />
            </g>
          ))}
        </g>
        <path d="M16 138H120V99" fill="none" className="stroke-ink-soft" strokeWidth="5" strokeDasharray="11 3" />
        <rect x="237" width="109" height="59" rx="5" className="fill-slate-200" />
        <path d="M244 39H339M270 39v20M313 39v20" strokeWidth="4" className="stroke-white" />
        <rect x="359" width="121" height="59" rx="6" className="fill-sun-soft" />
        <g fill="currentColor" fontSize="22" textAnchor="middle">
          <text x="66" y="109">公園</text>
          <text x="291" y="29">駐車場</text>
          <text x="419" y="37">学校</text>
          <text x="66" y="230" fontSize="20">集合場所</text>
        </g>
        <path d="M65 197V179H161V86H419V58" fill="none" className="stroke-forest-strong" strokeWidth="7" strokeLinejoin="round" strokeLinecap="round" />
        <path d="M88 167l17 12-17 12ZM149 137l12-17 12 17ZM216 74l17 12-17 12ZM359 74l17 12-17 12Z" className="fill-forest-strong" />
        <g className="stroke-ink fill-sun" strokeWidth="3">
          <circle cx="161" cy="179" r="21" />
          <circle cx="291" cy="86" r="21" />
        </g>
        <g textAnchor="middle" fontSize="26" fill="currentColor">
          <text x="161" y="188">1</text>
          <text x="291" y="95">2</text>
        </g>
      </svg>
      <figcaption className="border-t border-paper-deep px-4 py-4 leading-7 sm:px-6">
        <p className="text-sm font-bold text-ink-soft">記入例　架空の町の通学路</p>
        <dl className="mt-3 space-y-3">
          <div>
            <dt className="font-bold">① 公園の角・登校時</dt>
            <dd>塀の先から自転車が来ても見えにくい。角の手前で止まって、左右を見る。</dd>
          </div>
          <div>
            <dt className="font-bold">② 駐車場の出入口・下校時</dt>
            <dd>歩道を横切って車が出てくる。出入口の前で止まり、車が動いていないか確かめる。</dd>
          </div>
        </dl>
      </figcaption>
    </figure>
  )
}
