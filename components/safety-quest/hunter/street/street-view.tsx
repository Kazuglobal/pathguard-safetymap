"use client"

import { useEffect, useId, useRef } from "react"
import type { StreetScene } from "@/lib/hunter/street-scenes"
import { Car, Cyclist, Oncoming, Pedestrian, Road, Skyline, Tree, Wall } from "./street-art"

type ViewProps = {
  scene: StreetScene
  look: "left" | "right" | "ahead" | "up" | "down"
  showActor: boolean
  overhead: boolean
  reduceMotion: boolean
}

function WarningRays({ x, y }: { x: number; y: number }) {
  const d = "M-24-12L-36-27M0-22V-43M24-12L36-27"
  return (
    <g transform={`translate(${x} ${y})`} strokeLinecap="round">
      <path d={d} stroke="#fffdf3" strokeWidth="14" />
      <path d={d} stroke="#ff7824" strokeWidth="8" />
    </g>
  )
}

function Puddle({ active }: { active: boolean }) {
  return (
    <g transform={active ? undefined : "translate(0 99) scale(1 .7)"}>
      <path d="M108 366Q54 341 153 333L225 330Q303 298 387 316Q431 354 399 361Q471 393 362 407Q218 409 203 385Q57 395 108 366" fill="#497b92" stroke="#376578" strokeWidth="5" />
      <path d="M121 367L155 342 257 331 316 355 357 323 385 343 360 394 266 384 229 364 174 378Z" fill="#8fccdc" />
      <path d="M146 356H243M194 361H222M267 379H377M326 365H397M309 335H349" stroke="#efffff" strokeWidth="4" strokeLinecap="round" />
      {active && <WarningRays x={275} y={326} />}
    </g>
  )
}

function Balcony({ active, reduceMotion }: { active: boolean; reduceMotion: boolean }) {
  const pot = useRef<SVGGElement>(null)
  useEffect(() => {
    if (!active || reduceMotion || !pot.current?.animate) return
    const animation = pot.current.animate([
      { transform: "translate(186px,-51px) rotate(0deg)", offset: 0 },
      { transform: "translate(228px,-44px) rotate(24deg)", offset: .48 },
      { transform: "translate(262px,44px) rotate(62deg)", offset: 1 },
    ], { duration: 840, easing: "ease-in" })
    return () => animation.cancel()
  }, [active, reduceMotion])
  return (
    <g>
      <path d="M-140-125H144V365L-140 456Z" fill="#ecd5b0" />
      <path d="M-140-101H132V-19L-140-10Z" fill="#54768b" />
      <path d="M-140-18L225-26V-14L-140 31Z" fill="#806a5e" />
      <path d="M-139 86L125 94V274L-139 312Z" stroke="#fff3d6" strokeWidth="9" fill="#7b909b" />
      <path d="M25 89V291M92 97V275M-55 87V308" stroke="#ead8be" strokeWidth="7" />
      <g ref={pot} transform={active ? "translate(262 44) rotate(62)" : "translate(186 -51)"}>
        <path d="M-1-11Q-54-38-25-56Q-11-57-5-38Q2-79 17-67Q36-58 14-31Q37-49 45-31Q45-20 6-11Z" fill="#328753" />
        <path d="M-28-21H29L20 23H-21Z" fill="#ce5232" stroke="#76332a" strokeWidth="4" />
        <path d="M-30-23H31V-11H-30Z" fill="#fa9355" />
      </g>
      {active && <WarningRays x={276} y={-16} />}
    </g>
  )
}

function MovingActor({ scene, reduceMotion }: Pick<ViewProps, "scene" | "reduceMotion">) {
  const group = useRef<SVGGElement>(null)
  const approaching = scene.kind === "narrow_sidewalk"
  const turning = scene.kind === "turning_car"
  useEffect(() => {
    const node = group.current
    if (!node?.animate || reduceMotion) return
    // Play once, never cross the whole viewport. The final pose remains inspectable.
    const animation = node.animate([
      { transform: approaching ? "translate(70px,-94px) scale(.4)" : "translate(-226px,-14px) scale(.86)" },
      ...(turning ? [{ transform: "translate(-58px,-26px) scale(.92)", offset: .62 }] : []),
      { transform: "translate(0,0) scale(1)" },
    ], { duration: 780, easing: "cubic-bezier(.22,.66,.25,1)" })
    return () => animation.cancel()
  }, [reduceMotion, approaching, turning])
  const x = approaching ? 245 : scene.actor === "car" ? 176 : 271
  const y = approaching ? 340 : turning ? 308 : 290
  return (
    <g transform={`translate(${x} ${y})`}>
      <g ref={group}>
        <WarningRays x={0} y={scene.actor === "car" ? (approaching ? -127 : -112) : -170} />
        {approaching ? <Oncoming bike={scene.actor === "bicycle"} /> : scene.actor === "car" ? <Car front={turning} /> : scene.actor === "bicycle" ? <Cyclist /> : <Pedestrian />}
      </g>
    </g>
  )
}

function StreetLevel({ scene, look, showActor, reduceMotion }: ViewProps) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "")
  const { kind } = scene
  const shift = look === "left" || look === "right" ? (look === scene.side ? 1 : -1) : 0
  const tilt = look === "up" ? 132 : look === "down" ? -78 : 0
  const layer = (distance: number) => ({
    transform: `translate(${shift * distance}px,${tilt}px)`,
    transition: reduceMotion ? "none" : "transform 320ms cubic-bezier(.2,.7,.25,1)",
  })
  return (
    <>
      <defs>
        <linearGradient id={id + "-sky"} x2="0" y2="1">
          <stop stopColor="#48a1d4" /><stop offset="1" stopColor="#fffce1" />
        </linearGradient>
        <linearGradient id={id + "-road"} x2="0" y2="1">
          <stop stopColor="#919fa2" /><stop offset="1" stopColor="#526573" />
        </linearGradient>
      </defs>
      <g style={layer(26)}><Skyline sky={`url(#${id}-sky)`} /></g>
      <g style={layer(42)}>
        <Road kind={kind} asphalt={`url(#${id}-road)`} />
        <Tree x={610} y={288} size={2.25} />
        {kind === "flood_dip" && <Puddle active={showActor} />}
        {showActor && scene.actor !== "water" && scene.actor !== "object" && <MovingActor scene={scene} reduceMotion={reduceMotion} />}
      </g>
      <g style={layer(72)}>
        {kind === "parked_car_shadow" && <g transform="translate(50 344) scale(1.48)"><Car parked /></g>}
        {(kind === "blind_corner" || kind === "popout_spot") && <Wall hedge={kind === "popout_spot"} />}
        {kind === "falling_object" && <Balcony active={showActor} reduceMotion={reduceMotion} />}
        {kind === "narrow_sidewalk" ? (
          <>
            <path d="M378 147L758-50V595L389 255Z" fill="#bbc0b2" />
            <path d="M381 171L751 25M384 198L750 171M388 227L745 325M435 118V297M552 60V401" stroke="#839396" strokeWidth="4" />
            <path d="M376 154L740-46" stroke="#f4f6d8" strokeWidth="12" />
          </>
        ) : (
          <>
            <path d="M499 275L740 276V600L527 489Z" fill="#46825d" />
            <path d="M502 272Q496 215 540 234Q574 160 623 223Q657 187 726 229V289L532 306Z" fill="#83b75b" />
            <path d="M498 275L742 316V599L498 309Z" fill="#aeb7b0" />
            <path d="M498 275L739 319" stroke="#e7e9dc" strokeWidth="10" />
          </>
        )}
      </g>
    </>
  )
}

function Roof({ x, y, color }: { x: number; y: number; color: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M-2 7H167V112H-2Z" fill="#283f4c" opacity=".25" />
      <path d="M0 0H156V103H0Z" fill={color} stroke="#f4edce" strokeWidth="5" />
      <path d="M0 0L41 50H116L156 0V104H0Z" fill="#263e51" opacity=".24" />
      <path d="M0 0L41 50H116L156 0M41 50L0 103M116 50L156 103" fill="none" stroke="#fff7dc" strokeOpacity=".48" strokeWidth="4" />
    </g>
  )
}

function TopCar({ parked = false }: { parked?: boolean }) {
  return (
    <g>
      <rect x="-64" y="-31" width="132" height="70" rx="19" fill="#354451" opacity=".42" />
      <rect x="-65" y="-34" width="130" height="68" rx="15" fill={parked ? "#e8f2f4" : "#ef5c3d"} stroke="#344152" strokeWidth="3" />
      <path d="M-47-28H36L46-18V20L36 27H-47Z" fill="#325265" />
      <rect x="-37" y="-23" width="62" height="46" rx="5" fill={parked ? "#cdd9df" : "#ff8254"} />
      <path d="M58-26V-16M58 16V26" stroke="#fff6ac" strokeWidth="7" />
    </g>
  )
}

function Overhead({ scene }: { scene: StreetScene }) {
  const { actor, kind } = scene
  const narrow = kind === "narrow_sidewalk"
  const straight = narrow || actor === "object" || actor === "water"
  const crosswalk = kind === "crossing_no_signal" || kind === "turning_car"
  const corner = kind === "blind_corner" || kind === "popout_spot"
  const carAngle = narrow ? 90 : kind === "turning_car" ? 32 : 0
  const actorX = narrow ? 261 : actor === "object" ? 199 : 146
  const playerX = actor === "object" ? 202 : straight ? 387 : 300
  const arrow = narrow ? "M261 282V334M243 316L261 334 279 316"
    : kind === "turning_car" ? "M222 208Q261 225 274 263M253 251L274 263 285 242"
    : "M221 185H288M269 167L288 185 269 203"
  return (
    <>
      <path fill="#aac781" d="M0 0H600V450H0Z" />
      <path d="M180 0H429V451H180Z" fill="#e6e2cc" />
      <path d="M210 0H361V451H210Z" fill="#7b8c92" />
      <path d="M214 0V451M354 0V451" stroke="#fff8d9" strokeWidth="5" />
      {!straight && (
        <>
          <path fill="#d4d9c8" d="M0 89H600V311H0ZM176 271H437V450H176Z" />
          <path fill="#738790" d="M0 112H600V285H0Z" />
          <path d="M0 125H600M0 276H600" stroke="#fffde8" strokeWidth="5" />
          <path d="M0 201H600" stroke="#f9d97f" strokeDasharray="35 24" strokeWidth="3" />
          {crosswalk && <path d="M249 148H362M249 174H362M249 200H362M249 226H362M249 252H362" stroke="#f9f8e8" strokeWidth="15" />}
        </>
      )}
      {[0, 1].map((side) => (
        <g key={side} transform={side ? "translate(600 0) scale(-1 1)" : undefined}>
          <Roof x={-6} y={-34} color="#638092" />
          <Roof x={-4} y={328} color="#a96f54" />
          {straight && <Roof x={-12} y={129} color="#768a7f" />}
          {[0, 1, 2].map((i) => <circle key={i} cx={150 - i*34} cy={76} r="17" fill={i%2 ? "#78a75a" : "#447d57"} />)}
        </g>
      ))}
      {corner && (
        <>
          <path d="M300 368L221 294 107 164H0V294Z" fill="#384c5d" opacity=".31" />
          <path d="M0 295H218V450" fill="none" stroke={kind === "popout_spot" ? "#407852" : "#9ba6a2"} strokeWidth="23" />
          <path d="M0 292H218V450" fill="none" stroke={kind === "popout_spot" ? "#83b95c" : "#e3e1cd"} strokeWidth="10" />
        </>
      )}
      {kind === "parked_car_shadow" && <g transform="translate(113 269) scale(1.37)"><TopCar parked /></g>}
      <path d={`M${playerX} 374l-62-222h124Z`} fill="#fffacb" opacity=".47" />
      {actor === "water" ? (
        <g transform="translate(78 -164) scale(.9 1.1)"><Puddle active /></g>
      ) : (
        <g transform={`translate(${actorX} 183)`}>
          <ellipse rx={actor === "car" ? 89 : 63} ry={narrow ? 86 : 57} fill="#fff4bf" fillOpacity=".48" stroke="#ff923b" strokeWidth="5" strokeDasharray="10 7" />
          <g transform={`rotate(${carAngle})`}>
            {actor === "car" && <TopCar />}
            {actor === "bicycle" && <g>
              <path d="M-45 0H45M12-20V20" stroke="#253846" strokeWidth="8" strokeLinecap="round" />
              <path d="M-22-12L-2-22 13-18M-22 12L-2 22 13 18" fill="none" stroke="#f18744" strokeWidth="10" strokeLinecap="round" />
              <ellipse cx="-17" rx="19" ry="16" fill="#de582b" />
              <circle r="16" fill="#ffcd3e" stroke="#52463c" strokeWidth="3" />
              <path d="M-5-6H7M-5 6H7" stroke="#fff1a8" strokeWidth="4" />
            </g>}
            {actor === "pedestrian" && <g transform="translate(0 41) scale(.5)"><Pedestrian /></g>}
            {actor === "object" && <><circle r="35" fill="#c55332" /><Tree x={0} y={29} size={.58} /></>}
          </g>
        </g>
      )}
      {(actor === "car" || actor === "pedestrian" || actor === "bicycle") && (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d={arrow} stroke="#fff6d7" strokeWidth="17" />
          <path d={arrow} stroke="#ee6727" strokeWidth="9" />
        </g>
      )}
      <g transform={`translate(${playerX} 367)`}>
        <circle r="36" fill="#139973" stroke="#fffcec" strokeWidth="5" />
        <path d="M-18-36L0-58 18-36Z" fill="#139973" stroke="#fffcec" strokeWidth="4" />
        <rect x="-16" y="0" width="32" height="26" rx="7" fill="#c74832" stroke="#5e422e" strokeWidth="3" />
        <circle cy="-6" r="20" fill="#ffc83b" stroke="#614833" strokeWidth="3" />
        <path d="M-16-15Q0-29 16-15" stroke="#fff192" strokeWidth="6" fill="none" />
      </g>
    </>
  )
}

/** Reversible, non-geographic teaching model. The parent describes what happens for assistive technology. */
export function StreetView(props: ViewProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 600 450" style={{ width: "100%", height: "auto", display: "block", overflow: "hidden" }}>
      <g transform={props.scene.side === "right" ? "translate(600 0) scale(-1 1)" : undefined}>
        {props.overhead ? <Overhead scene={props.scene} /> : <StreetLevel {...props} />}
      </g>
    </svg>
  )
}
