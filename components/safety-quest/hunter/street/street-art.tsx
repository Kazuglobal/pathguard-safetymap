import type { StreetScene } from "@/lib/hunter/street-scenes"

// Original SVG artwork. All scenery is illustrative, never inferred street geometry.
export function Tree({ x, y, size = 1 }: { x: number; y: number; size?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <path d="M-5 0L-3-61 4-61 6 0M0-25L-18-51 0-35 17-54Z" fill="#675942" />
      <path d="M-31-57Q-43-82-18-93Q0-117 18-96Q42-94 37-70Q48-46 22-43Q10-28-14-40Q-39-36-31-57" fill="#267061" />
      <path d="M-34-59Q-48-83-24-94Q-12-116 13-99Q33-103 36-77Q22-83 18-66Q2-71-3-55Q-17-68-34-59" fill="#70ac65" />
      <path d="M-34-78Q-39-93-23-95Q-13-116 10-100L-5-91-9-82Q-19-89-34-78" fill="#b8d879" />
    </g>
  )
}

function House({ x, y, scale, color }: { x: number; y: number; scale: number; color: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <rect x="-64" y="-121" width="128" height="121" fill={color} />
      <path d="M32-121H64V0H32ZM-64-121H64V-105L-64-112Z" fill="#405867" opacity=".22" />
      <path d="M-74-118L-49-145H42L74-118V-113H-74Z" fill="#3d596c" />
      <path d="M-74-118L-49-145H13L32-118Z" fill="#54768a" />
      <path d="M-70-121H67M-62-129H59M-56-137H50" stroke="#9bb8bb" opacity=".54" strokeWidth="2" />
      {[-49, -7, 41].map((offset) => (
        <g key={offset} transform={`translate(${offset} -96)`}>
          <path d="M0 0H25V34H0Z" fill="#39586c" stroke="#f2fcfc" strokeWidth="3" />
          <path d="M2 3L23 3 2 26Z" fill="#8ec4d7" />
          <path d="M12 0V34M-3 34H28" stroke="#d5e6e4" strokeWidth="2" />
        </g>
      ))}
      <rect x="-55" y="-45" width="41" height="45" fill="#658595" />
      <rect x="-2" y="-43" width="24" height="43" fill="#856856" />
      <path d="M-66-64H31L35-58V-49H-66M-65-56H35" fill="#94a4a3" stroke="#587685" strokeWidth="2" />
      <path d="M-65-81H29V-62H-65ZM-18-81V-62M-43-81V-62M6-81V-62" stroke="#425d6d" strokeWidth="2" fill="none" />
    </g>
  )
}

export function Skyline({ sky }: { sky: string }) {
  return (
    <>
      <path d="M-150-150H750V260H-150Z" fill={sky} />
      <path d="M130 82Q143 66 161 72Q178 41 213 67Q249 59 256 76L302 82ZM365 109Q376 95 398 101Q419 73 443 90Q471 82 483 102L528 109Z" fill="#fffdf0" opacity=".92" />
      <path d="M-140 191Q22 94 156 175L229 144 287 164 381 137 414 152 484 119 753 180V244H-140Z" fill="#90bfc1" />
      <path d="M80 210H241V172H268V198H289V155H319V173H331V165H353V202H381V177H404V210H505V245H80Z" fill="#b2ced6" />
      <House x={274} y={217} scale={0.32} color="#dfded2" />
      <House x={365} y={217} scale={0.48} color="#fff0d1" />
      <Tree x={330} y={220} size={0.4} />
      <House x={223} y={225} scale={0.66} color="#f5dfc3" />
      <House x={426} y={226} scale={0.76} color="#ffeecd" />
      <Tree x={395} y={225} size={0.74} />
      <Tree x={200} y={228} size={1.2} />
      <House x={85} y={236} scale={1.34} color="#fff1d5" />
      <House x={548} y={236} scale={1.43} color="#e7ece1" />
      <Tree x={665} y={235} size={1.8} />
      <Tree x={-26} y={236} size={1.72} />
      <path d="M-125 192H240V218H284V237H-125ZM359 212H424V192H715V237H359Z" fill="#97a8a1" />
      <path d="M-120 192H238M425 192H715M-120 207H233M425 207H715" stroke="#dae5db" strokeWidth="4" />
      <path d="M-125 182Q-50 165 44 180T163 183L159 204H-125ZM465 207Q446 172 497 177Q521 136 566 170Q651 147 714 179V216H465Z" fill="#508d62" />
      <g stroke="#3d596b" fill="none">
        <path d="M-92-41Q177 86 475 35Q600 16 736-65M-92-23Q192 98 475 46Q645 28 736-44M475 43Q354 149 335 152L310 185M475 54Q384 139 335 161L312 188" strokeWidth="2.2" />
        <path d="M475-2V259" stroke="#6f8388" strokeWidth="12" />
        <path d="M471-2V259" stroke="#afbcbb" strokeWidth="4" />
        <path d="M440 34H508M457 51H494M335 137V226M323 152H348" strokeWidth="5" />
        <path d="M445 35V26M461 35V26M498 35V26" strokeWidth="6" />
        <rect x="483" y="65" width="21" height="34" rx="4" fill="#899fa1" />
        <path d="M475 201V234" stroke="#fbd258" strokeWidth="13" />
        <path d="M469 211L481 202M469 224L481 215M469 236L481 227" strokeWidth="5" />
      </g>
    </>
  )
}

export function Road({ kind, asphalt }: { kind: StreetScene["kind"]; asphalt: string }) {
  const straight = kind === "narrow_sidewalk" || kind === "flood_dip" || kind === "falling_object"
  const crossing = kind === "crossing_no_signal" || kind === "turning_car"
  return (
    <>
      <path d="M-145 235H750V601H-145Z" fill={asphalt} />
      <path d="M298 204H324L418 246H194Z" fill="#8d9a9a" />
      <path d="M303 206L211 244M321 206L399 244" stroke="#fffbea" strokeWidth="3" />
      {straight ? (
        <>
          <path d="M-148 239L264 228-135 578H-148ZM360 229L749 236V600H426Z" fill="#cbd2c6" />
          <path d="M279 226L-119 592M341 225L362 600" stroke="#fffde4" strokeWidth="8" />
          <path d="M342 232L366 600H438L363 231Z" fill="#729d83" />
          <path d="M360 229L435 600" stroke="#efeddb" strokeWidth="6" />
          <path d="M359 231L424 600" stroke="#98a4a0" strokeWidth="4" />
        </>
      ) : (
        <>
          <path d="M-146 233H204L191 241H-146ZM405 233H740V241H417Z" fill="#dce3d4" />
          <path d="M-125 247H164M444 247H747M-90 316H741" stroke="#fffbe5" strokeWidth="5" />
          <path d="M-102 280H715" stroke="#ffedbe" strokeWidth="3" strokeDasharray="37 46" />
          <path d="M-149 324H748V600H-149Z" fill="#cccfba" />
          <path d="M-149 325H748V334H-149Z" fill="#8b9893" />
          <path d="M-149 325H748" stroke="#fcf6dc" strokeWidth="6" />
          <path d="M-125 402H749M-125 516H749M250 340L75 560M358 340L433 522M478 340L683 516" stroke="#a9b1a4" strokeWidth="3" />
          {crossing && (
            <>
              {[0, 1, 2, 3, 4].map((i) => (
                <path key={i} d={`M${285-i*11} ${247+i*14}h${69+i*22}l6 9H${279-i*11}Z`} fill="#fffef1" />
              ))}
              <path d="M255 333H377L392 359H240Z" fill="#ffcc44" />
              {[0, 1, 2].map((i) => <path key={i} d={`M253 ${338+i*8}H379`} stroke="#d69e35" strokeWidth="3" strokeDasharray="5 9" />)}
              <path d="M282 360H349L404 555H234Z" fill="#f2bb38" />
              <path d="M301 370L280 551M319 370L322 555M336 370L364 555" stroke="#cf9230" strokeWidth="6" />
            </>
          )}
        </>
      )}
      <path d="M-141 373L182 319 375 480 428 598H-141ZM-132 342L252 459 72 418Z" fill="#32536b" opacity=".17" />
      <path d="M643 271L315 545 356 545 669 276Z" fill="#2d4955" opacity=".1" />
    </>
  )
}

export function Wall({ hedge }: { hedge: boolean }) {
  return (
    <>
      <path d="M-138 163L194 211 202 329-138 430Z" fill="#b4bfb6" />
      <path d="M-140 397L195 311M-140 329L195 288M-140 258L195 265M-140 193L195 240M34 179V379M129 204V351M-69 196V403" fill="none" stroke="#859894" strokeWidth="3" />
      <path d="M-140 131L198 205 198 221-140 171Z" fill="#d9ddcc" />
      <path d="M-140 165L192 217V231L-140 189Z" fill="#718989" />
      <path d="M-140 398L202 318V328L-140 432Z" fill="#738783" />
      <path d="M184 203L203 207V328L184 331Z" fill="#e7e7d3" />
      {hedge ? (
        <>
          <Tree x={126} y={218} size={1.14} />
          <path d="M-143 26Q-41-17 1 74Q62 46 83 98Q148 71 190 142Q225 153 196 185V216L-143 160Z" fill="#39775a" />
          <path d="M-142 27Q-41-17 1 74Q62 46 83 98Q148 71 190 142L162 131 138 153 91 126 26 146-33 111-140 138Z" fill="#8cbd5a" />
        </>
      ) : (
        <>
          <path d="M-140-87L180 81V204L-140 128Z" fill="#f4dfbd" />
          <path d="M-145-49L150 91V115L-145-9Z" fill="#bcaa8d" />
          <path d="M-145-85L196 79V98L-145-48Z" fill="#3f5e72" />
          <path d="M8 83L126 124V177L8 142Z" fill="#456678" stroke="#fff1d7" strokeWidth="6" />
          <path d="M14 93L83 117 14 131Z" fill="#88b3c0" />
          <path d="M66 103V158" stroke="#e8e1d4" strokeWidth="6" />
        </>
      )}
    </>
  )
}

// Side-on compact vehicle, or front three-quarter view when turning.
export function Car({ parked = false, front = false }: { parked?: boolean; front?: boolean }) {
  const color = parked ? "#e8f3ee" : "#ee6046"
  const shade = parked ? "#98aeb0" : "#b5352e"
  return (
    <g strokeLinejoin="round">
      <ellipse cx="0" cy="0" rx="114" ry="11" fill="#294853" opacity=".33" />
      {[-67, 55].map((x) => (
        <g key={x}>
          <circle cx={x} cy="-19" r="21" fill="#243947" />
          <circle cx={x} cy="-19" r="12" fill="#bacbd2" />
          <circle cx={x} cy="-19" r="6" fill="#647c80" />
        </g>
      ))}
      <path d="M-109-24L-109-61Q-107-95-86-101L11-101Q35-99 61-61L91-53Q108-49 108-24L107-14H80Q76-43 55-43Q33-43 30-18H-42Q-44-43-67-43Q-88-43-92-18H-105Z" fill={shade} stroke="#273e4a" strokeWidth="3" />
      <path d="M-108-63L-100-89Q-97-97-85-98H11Q31-94 55-60L90-50 104-42V-31H78Q65-53 43-43L28-30H-45Q-61-53-87-39L-106-33Z" fill={color} />
      <path d="M-95-63L-91-85Q-90-91-80-91H9Q30-84 42-61Z" fill="#254558" />
      <path d="M-81-89H-45L-68-67H-92ZM-31-90H-10L-28-66H-46ZM2-88Q17-88 35-64H-17Z" fill="#729db4" />
      <path d="M-55-94V-60M-7-96V-62M-103-55H61" stroke={color} strokeWidth="5" />
      <path d="M-88-100H8M-104-55H44" stroke="#fff1d9" strokeWidth="4" opacity=".85" />
      <path d="M-104-49H-93V-40H-104Z" fill="#e13b26" />
      {front ? (
        <g transform="translate(-4 0)">
          <path d="M-23-97L32-96Q49-95 69-61L92-55Q108-53 111-37V-15L104-10H4L-4-19V-56Z" fill={color} />
          <path d="M-16-91L29-90Q39-91 59-62H-3Z" fill="#284b61" />
          <path d="M-12-87L29-86 9-66H0Z" fill="#8cbac5" />
          <path d="M-1-56H80L100-47H11Z" fill="#ffe0b6" opacity=".52" />
          <path d="M11-41H35L41-32H15ZM85-41H103L101-32H78Z" fill="#ffefbb" />
          <path d="M17-26H103L99-16H22Z" fill="#254555" />
          <path d="M47-26H74V-15H47Z" fill="#fff2ca" />
          <path d="M5-15H23V-2H6ZM85-15H103V-2H85Z" fill="#243947" />
        </g>
      ) : (
        <>
          <rect x="84" y="-48" width="19" height="10" rx="3" fill="#fff7b4" />
          <rect x="-34" y="-50" width="14" height="4" rx="2" fill="#455969" />
          <rect x="5" y="-50" width="14" height="4" rx="2" fill="#455969" />
        </>
      )}
    </g>
  )
}

export function Cyclist() {
  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      <ellipse cy="0" rx="95" ry="9" opacity=".38" fill="#294855" />
      {[-53, 51].map((x) => (
        <g key={x}>
          <circle cx={x} cy="-29" r="30" fill="#f1fcf8" fillOpacity=".3" stroke="#283b49" strokeWidth="6" />
          <path d={`M${x-20}-48l40 40m-41 0 40-40`} stroke="#bac9c8" strokeWidth="3" />
        </g>
      ))}
      <path d="M-53-29L-25-76-4-29H-53M-23-68L35-74-5-29M33-82L51-29M26-89H43" stroke="#244458" fill="none" strokeWidth="8" />
      <path d="M-53-29L-25-76-4-29H-53M-23-68L35-74-5-29M33-82L51-29" stroke="#f58d2b" fill="none" strokeWidth="4" />
      <path d="M-26-85L4-50-23-22M-26-85L13-73 8-37" stroke="#24394e" strokeWidth="14" fill="none" />
      <path d="M-23-22H-13M8-37L20-36" stroke="#fff8e4" strokeWidth="9" />
      <path d="M-49-83L-34-117Q-28-130-9-133L6-118-11-82Z" fill="#fa6635" stroke="#833c29" strokeWidth="3" />
      <path d="M-15-120L5-96 34-88" fill="none" stroke="#ffb884" strokeWidth="11" />
      <path d="M-15-121L-4-108" fill="none" stroke="#ef5124" strokeWidth="15" />
      <circle cx="-2" cy="-147" r="21" fill="#ffca8f" stroke="#463b40" strokeWidth="3" />
      <path d="M-24-144Q-29-169-4-172Q17-175 21-152H29V-147H-9L-12-134H-21Z" fill="#ffe15b" stroke="#53473d" strokeWidth="3" />
      <circle cx="11" cy="-143" r="2.5" fill="#333545" />
    </g>
  )
}

export function Pedestrian() {
  return (
    <g strokeLinecap="round" fill="none">
      <ellipse cy="0" rx="46" ry="8" opacity=".38" fill="#294855" />
      <path d="M-5-68L-13-30-28-7M4-66L21-39 30-7" stroke="#26445b" strokeWidth="17" />
      <path d="M-28-7H-19M30-7H40" stroke="#fff9ec" strokeWidth="11" />
      <path d="M-10-98L-34-63M12-93L36-72" stroke="#e6a673" strokeWidth="11" />
      <path d="M-27-68Q-28-118 0-118Q24-116 22-64Z" fill="#f06536" stroke="#913627" strokeWidth="3" />
      <circle cy="-139" r="23" fill="#ffd1a3" stroke="#554545" strokeWidth="3" />
      <path d="M-24-126Q-37-167 0-166Q22-166 25-147L6-150-9-132Z" fill="#4f3a34" />
      <circle cx="14" cy="-134" r="3" fill="#3b3540" />
    </g>
  )
}

// On a straight street the vehicle approaches the viewer, not across the pavement.
export function Oncoming({ bike }: { bike: boolean }) {
  if (bike) return (
    <g strokeLinecap="round" strokeLinejoin="round">
      <ellipse cy="0" rx="50" ry="9" opacity=".34" fill="#283d49" />
      <path d="M-12-83L-14-30M12-83L15-47" stroke="#233c50" strokeWidth="16" />
      <path d="M-22-28H-13M10-45H20" stroke="#fff7dc" strokeWidth="9" />
      <path d="M-24-82Q-35-140 0-136Q35-140 24-82Z" fill="#ef6233" stroke="#813b2e" strokeWidth="4" />
      <path d="M-20-117L-36-99-30-81M20-117L36-99 30-81" stroke="#f7b985" strokeWidth="13" fill="none" />
      <path d="M-34-82H34M0-82V-14" stroke="#324450" strokeWidth="8" />
      <path d="M0-70V-26" stroke="#f58724" strokeWidth="5" />
      <rect x="-5" y="-53" width="10" height="53" rx="5" fill="#263c44" />
      <circle cy="-68" r="7" fill="#fffcd2" stroke="#394e5d" strokeWidth="4" />
      <circle cy="-150" r="23" fill="#ffd09a" stroke="#594338" strokeWidth="3" />
      <path d="M-25-151Q-23-178 0-178Q24-179 25-151Z" fill="#ffcf36" stroke="#604535" strokeWidth="4" />
      <path d="M-9-146V-143M9-146V-143" stroke="#3d3840" strokeWidth="4" />
    </g>
  )
  return (
    <g strokeLinejoin="round">
      <ellipse cy="0" rx="100" ry="12" fill="#283d49" opacity=".34" />
      <path d="M-81-22V-7Q-81-2-74-2H-59V-27M81-22V-7Q81-2 74-2H59V-27" fill="#20333b" />
      <path d="M-92-74L-68-69-55-106Q-51-118-38-118H38Q51-118 55-106L68-69 92-74 90-61 72-60 78-39 76-16H-76L-78-39-72-60-90-61Z" fill="#dd493a" stroke="#433739" strokeWidth="4" />
      <path d="M-60-70L-48-104Q-47-110-38-110H38Q47-110 48-104L60-70Z" fill="#2e4c5f" stroke="#ffad79" strokeWidth="3" />
      <path d="M-54-75L-42-105H17L-18-75ZM-3-75L32-105H39L7-75Z" fill="#82a9bc" />
      <path d="M-61-64H61L73-53 36-48H-36L-73-53Z" fill="#ff8055" />
      <path d="M-72-49L-35-45-32-35-68-37ZM72-49L35-45 32-35 68-37Z" fill="#fff9c1" />
      <path d="M-44-31H44L39-19H-39Z" fill="#213644" />
      <path d="M-17-32H17V-18H-17Z" fill="#ffe5b6" />
    </g>
  )
}
