/**
 * SAFE MAGAZINE 記事用画像生成スクリプト
 * Gemini 3.1 Flash Lite Image (Nano Banana 2 Lite) を使用
 * 高品質な教育用イラストを生成
 */

import fs from "fs"
import path from "path"
import dotenv from "dotenv"

// Load .env.local
dotenv.config({ path: ".env.local" })

const GEMINI_API_KEY = process.env.GEMINI_API_KEY
const GEMINI_MODEL = process.env.GEMINI_IMAGE_MODEL || "gemini-3.1-flash-lite-image"
// 実行環境のプロキシが generativelanguage.googleapis.com への認証を付与する場合は、
// このスクリプトから API キーを送らない（GEMINI_USE_PROXY_CREDENTIALS=1 で明示的に有効化）。
// キーも未設定・フラグも未設定なら従来どおり実行を中止する。
const USE_PROXY_CREDENTIALS = process.env.GEMINI_USE_PROXY_CREDENTIALS === "1"

console.log("API Key loaded:", GEMINI_API_KEY ? "Yes" : USE_PROXY_CREDENTIALS ? "No (using proxy credentials)" : "No")
console.log("Model:", GEMINI_MODEL)

interface ImageConfig {
  articleId: string
  articleSlug: string
  category: string
  title: string
  thumbnailPrompt: string
  contentImages: Array<{
    id: string
    prompt: string
    description: string
  }>
}

// 日本向け高品質プロンプトテンプレート
const QUALITY_SUFFIX = `
Technical specifications:
- High resolution, sharp details
- Professional Japanese editorial illustration quality
- Clean lines and smooth gradients
- Balanced composition with visual hierarchy
- Suitable for web and print media
- No watermarks, no text overlays, no signatures
- Use stylized anime/manga inspired art style suitable for Japanese audiences
- Warm, friendly aesthetic appropriate for family and education content
`

// 記事ごとの画像設定（高品質プロンプト）
const ARTICLE_IMAGES: Array<ImageConfig | { articleSlug: string; title: string; source: "map" }> = [
  {
    articleSlug: "year-end-accident-map",
    title: "年末年始の人身事故マップ",
    source: "map",
  },
  {
    articleId: "2026-12-26-crosswalk-pedestrian-priority-5years",
    articleSlug: "crosswalk-pedestrian-priority-5years",
    category: "danger-ranking",
    title: "歩行者の死亡事故の7割は横断中——横断歩道まで歩く",
    thumbnailPrompt: `Create a warm Japanese editorial illustration about a parent and a child choosing to walk the extra distance to a proper zebra crossing instead of cutting straight across the road.

Composition: a single illustration, viewed from across the street at a slight angle. In the middle distance, a Japanese elementary school child in a yellow school cap and a winter coat, with a randoseru backpack, walks hand in hand with a parent along the pavement towards a clearly marked zebra crossing a little further ahead. Both are seen from behind and three-quarters, faces not detailed.

Main focus:
- The zebra crossing ahead: crisp white stripes across the asphalt, a pedestrian crossing sign on a pole beside it, a stop line painted before it
- A car has come to a complete stop behind the stop line, waiting, its brake lights glowing softly
- The pair are walking past a nearer point where a gap between parked cars would have tempted a shortcut; that gap is visible but they are passing it by, continuing towards the crossing

Background:
- A quiet Japanese residential street in late December: a green-painted pedestrian belt along the kerb, a guardrail on the far side, a school zone sign at the corner, low garden walls, bare trees, a vending machine and a distant low apartment block
- Low winter afternoon light, long soft shadows, clear pale sky

Mood: Calm, patient and quietly sensible — the small virtue of the detour. No collision, no near miss, no injury, no alarm, nobody being scolded, no speeding car.
Style: Japanese manga/anime inspired editorial illustration, soft winter light, clean lines, gentle shading
Color palette: Cool winter blues and greys with warm amber afternoon light, the white of the crossing stripes as the brightest element, a green accent from the pedestrian belt
Avoid (negative prompt): photographic realistic faces, identifiable real people, real brand logos, recognisable real locations, depiction of a crash, a fall or an injury, blood, emergency vehicles, text overlays, any readable lettering or numbers anywhere in the image
${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "where-crossings-happen",
        prompt: `Create a wordless Japanese educational illustration, split into two equal panels side by side, contrasting two places where a pedestrian crosses a road. The image must contain absolutely no writing: no letters, no words, no numbers, no captions, no titles, no labels, no badges, no banners, no signage text, in any language. Everything is communicated by drawing alone.

Left panel — crossing at the zebra crossing: a zebra crossing with crisp white stripes, a pedestrian crossing sign on a pole, a plain white transverse stop bar (a single unbroken white line, never a painted word) and a car halted behind that white line with its front wheels still. A child in a yellow school cap with a randoseru stands at the kerb with one hand raised, waiting, not yet stepping out. The scene is open and bright; sight lines between the child and the driver are clear and unobstructed, suggested by open space and even light.

Right panel — crossing between parked cars: the same street further along, with a row of parked cars along the kerb and no crossing markings, no sign, no white line. A child figure is shown stepping out from the narrow gap between two parked vehicles. The parked bodywork blocks the view in both directions, suggested by deep shadow in the gap and the bulk of the vehicles cutting across the sight line. A moving car approaches in the lane beyond, its driver's view of the gap plainly obstructed. Nothing has happened yet: no impact, no contact, no fallen figure — only the obstructed view.

Shared elements across both panels: the same Japanese residential street setting, a green-painted pedestrian belt along the kerb, a guardrail, low garden walls, bare winter trees, a school zone sign on a corner pole, soft low winter sunlight.

Camera and framing: view both panels from a raised vantage point, roughly first-floor height, looking down the street at a shallow angle. Crop the composition so that the nearest few metres of road surface are outside the frame; no large area of empty foreground asphalt is visible in either panel.

CRITICAL TEXT REQUIREMENTS: The road surface carries nothing but plain white stripes and plain unbroken white lines. There is no painted writing anywhere on the asphalt: no painted words, no painted kanji, no painted kana, no painted letters, no painted numerals, no speed numbers, no stop-word markings, no arrows containing characters, no pseudo-characters. Vehicle number plates are blank white rectangles. Signs carry pictograms only. Draw absolutely no text of any kind anywhere in the image, in any language.

Mood: Instructive and calm, not frightening. The difference between the panels is carried by light, open space and sight lines, not by any depiction of injury.
Style: Japanese manga/anime inspired educational illustration, clean lines, flat soft shading, clear visual hierarchy between the two panels
Color palette: Cool winter blues and greys; the left panel brighter and more open with white crossing stripes and a green belt accent, the right panel darker and more enclosed with heavy shadow in the gap between the vehicles
Avoid (negative prompt): photographic realistic faces, identifiable real people, real brand logos, recognisable real locations, depiction of a crash, a fall, contact or an injury, blood, emergency vehicles, text overlays, any readable lettering or numbers anywhere in the image
${QUALITY_SUFFIX}`,
        description: "横断する場所による見通しの違い。左＝横断歩道で渡る場面。白い縞模様の横断歩道、横断歩道の標識、停止線の手前で止まっている車、手を上げて歩道の端で待つ黄色い通学帽の子ども。子どもと運転者の視線が互いに通っている。右＝駐車車両の間から渡る場面。横断歩道も標識も停止線もなく、並んだ駐車車両のすきまから子どもが道路に出ようとしており、車体が左右の見通しを遮っている。車道の先から別の車が近づいているが、衝突は描かない",
      },
      {
        id: "wait-until-it-stops",
        prompt: `Create a wordless Japanese educational illustration, split into three equal vertical panels side by side, showing the correct order of actions for a child crossing at a zebra crossing. The image must contain absolutely no writing: no letters, no words, no numbers, no captions, no titles, no labels, no arrows containing text, no signage text, in any language. Everything is communicated by drawing alone.

Panel 1 — show the intention: a Japanese elementary school child in a yellow school cap with a randoseru stands at the kerb at the end of a zebra crossing, one arm raised straight up, both feet firmly on the pavement, not yet on the road. A car is approaching in the distance.

Panel 2 — wait for the car to stop: the same child, arm still raised, still standing on the pavement with both feet, while the approaching car has now come to a complete halt behind the stop line. Show stillness in the car: wheels not turning, body settled, brake lights glowing.

Panel 3 — then cross: the child is now walking across the white stripes of the crossing, looking towards the stopped car, with the stopped vehicle clearly waiting behind the stop line and the road ahead clear.

Shared elements across all three panels: the same Japanese residential street, the same zebra crossing and stop line, a green-painted pedestrian belt, a guardrail, a school zone sign on a corner pole, low garden walls, bare winter trees, soft low winter sunlight. Keep the child's posture and clothing consistent so the three panels read as one sequence.

Mood: Patient, orderly and reassuring — the point is the pause between raising the hand and stepping out. No collision, no near miss, no fallen figure, no alarm.
Style: Japanese manga/anime inspired educational illustration, clean lines, flat soft shading, clearly separated panels of equal size
Color palette: Cool winter blues and greys with warm amber afternoon light, the white crossing stripes as the brightest element, a green accent from the pedestrian belt and a soft red glow from the brake lights
Avoid (negative prompt): photographic realistic faces, identifiable real people, real brand logos, recognisable real locations, depiction of a crash, a fall or an injury, blood, emergency vehicles, text overlays, any readable lettering or numbers anywhere in the image
${QUALITY_SUFFIX}`,
        description: "横断歩道を渡るときの順番を3コマで示す図。1コマ目＝歩道の上で手を上げて渡る意思を見せる（まだ足は車道に出さない）、2コマ目＝手を上げたまま歩道で待ち、近づいてきた車が停止線の手前で完全に止まる、3コマ目＝止まった車を見ながら白い縞模様の上を渡る。手を上げることと渡り始めることの間に「待つ」が入ることを、同じ子ども・同じ横断歩道で連続して見せる",
      },
    ],
  },
  {
    articleId: "2026-12-26-child-crime-victims-r7",
    articleSlug: "child-crime-victims-r7",
    category: "safety-tips",
    title: "13歳未満の被害13,780件——冬休みに備える3つ",
    thumbnailPrompt: `Create a warm Japanese editorial illustration about a parent and a child walking the neighbourhood during the winter school holiday to find the local "kodomo 110-ban no ie" safe house sticker in a shop window.

Composition: a single illustration, three-quarter view from behind and slightly to the side. A Japanese elementary school child in a winter coat and a knitted hat points up at a small blank rectangular sticker in the glass door of a neighbourhood shop, while a parent stands beside the child, crouching slightly to follow the pointing hand. Faces are not detailed; the gesture of pointing and looking carries the scene. The sticker itself is a plain blank coloured rectangle with no writing and no symbols.

Main focus:
- The act of finding and pointing at the sticker: the child's raised arm, the parent's attentive posture, both looking at the same small bright rectangle on the glass
- The shop front is open, lit and welcoming, with a soft warm glow spilling onto the pavement

Background:
- A quiet Japanese residential street in late December: a green-painted pedestrian belt along the kerb, a guardrail, low garden walls with evergreen hedges, bare trees, a utility pole, a vending machine further along, and a low apartment block in the distance
- Late winter afternoon light with long soft shadows; a street lamp beginning to glow

Mood: Warm, reassuring and practical — a small discovery on an ordinary walk, not a warning. No stranger figure, no pursuit, no fear, no distress, nobody hiding or watching.
Style: Japanese manga/anime inspired editorial illustration, soft winter light, clean lines, gentle shading
Color palette: Cool winter blues and greys outside, contrasted with the warm amber light of the shop front; a clear bright accent colour on the blank sticker
Avoid (negative prompt): photographic realistic faces, identifiable real people, real brand logos, recognisable real locations, any depiction of an abduction, a stranger approaching or following a child, a frightened child, restraint, violence, police tape, emergency vehicles, text overlays, any readable lettering or numbers anywhere in the image
${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "safety-map-three-eyes",
        prompt: `Create a wordless Japanese educational illustration, split into three equal vertical panels side by side, showing the three kinds of places a child looks for when making a neighbourhood safety map with a parent. The image must contain absolutely no writing: no letters, no words, no numbers, no captions, no titles, no labels, no badges, no signage text, in any language. Everything is communicated by drawing alone.

Panel 1 — easy to enter but hard to see into: the mouth of a narrow gap between two buildings, or the far end of a small car park, seen from the pavement. The space is open and reachable at the front but falls away into deep shadow; walls and parked vehicles block any view inside. No figure lurks there and nobody is hiding: the panel shows only the empty, shadowed space itself.

Panel 2 — where people can see you: a bright, open stretch of the same neighbourhood — a shop front with its lights on, a bus stop, a wide crossroads with clear sight lines in every direction. A few neighbours go about their day at a distance, drawn as simple calm figures. The whole panel is evenly lit with no deep shadow.

Panel 3 — where you can run for help: a welcoming shop doorway with a small blank coloured rectangular sticker on the glass, an open convenience store front, and a small neighbourhood police box further along the street. Warm light spills from the doorways onto the pavement. A child in a winter coat stands at the entrance, simply looking in, calm and unhurried.

Shared elements across all three panels: the same Japanese residential neighbourhood, a green-painted pedestrian belt, a guardrail, low garden walls, bare winter trees, utility poles, soft low winter sunlight.

Mood: Instructive, calm and reassuring. The difference between the panels is carried entirely by light, openness and sight lines — never by showing a threat. The sequence should end on safety and warmth.
Style: Japanese manga/anime inspired educational illustration, clean lines, flat soft shading, three clearly separated panels of equal size
Color palette: Panel 1 cool and shadowed in deep blue-grey, panel 2 bright and even in pale winter daylight, panel 3 warm amber light from the doorways with a clear bright accent on the blank sticker
Avoid (negative prompt): photographic realistic faces, identifiable real people, real brand logos, recognisable real locations, any depiction of an abduction, a stranger approaching, following or watching a child, a lurking figure, a frightened or crying child, restraint, violence, police tape, emergency vehicles, text overlays, any readable lettering or numbers anywhere in the image
${QUALITY_SUFFIX}`,
        description: "親子で地域安全マップを作るときに子ども自身に見つけさせる3種類の場所。1コマ目＝入りやすくて見えにくい場所（建物のすきま、駐車場の奥。奥は深い影になり中が見通せないが、人影は描かない）、2コマ目＝人の目が届く場所（明かりのついた店先、バス停、見通しのよい交差点。全体が均一に明るい）、3コマ目＝逃げ込める場所（文字のない無地のステッカーが貼られた店の入口、開いているコンビニ、交番。入口から暖色の光がこぼれる）",
      },
      {
        id: "winter-break-device-check",
        prompt: `Create a wordless Japanese educational illustration showing a parent and a child sitting together at a low living-room table in winter, going through the settings of a newly unwrapped tablet and a handheld game console side by side. The image must contain absolutely no writing: no letters, no words, no numbers, no captions, no titles, no labels, no user interface text, no icons bearing letters, in any language. Every screen in the picture is shown as a soft blank glow or as plain abstract coloured shapes with no readable content.

Composition: a single warm interior scene, viewed slightly from the side and above. A Japanese parent and an elementary-school-aged child sit next to each other on the floor at a low table. The parent holds the tablet so both can see it; the child leans in, one finger reaching towards the screen. A plain, invented handheld game device lies on the table beside them, its screen also glowing blank. This handheld must not resemble any real product: give it a single uniform matte light-grey body with the controls built into the body as plain grey buttons, no detachable side controllers, no coloured controller grips, no red or blue parts, no logos and no markings of any kind. Faces are soft and not detailed; the shared attention between the two carries the scene.

Main focus:
- The two of them looking at the same screen together, deciding something as a pair rather than the parent taking the device away
- A small padlock drawn as a simple wordless pictogram glows gently at the centre of the tablet screen, suggesting a protective setting being switched on
- Open gift wrapping and a ribbon rest to one side of the table, showing the device is new

Background:
- A cosy Japanese living room in late December: a kotatsu-style low table, floor cushions, a warm rug, a window with the curtain half drawn showing a cold blue dusk outside, a small potted evergreen in the corner, a softly lit floor lamp
- Warm interior light contrasted with the cool blue of the window

Mood: Warm, collaborative and matter-of-fact — a quiet household task done together on the first day of the holiday. No conflict, no scolding, no confiscation, no child in distress, no stranger figure, nobody on the other side of the screen.
Style: Japanese manga/anime inspired educational illustration, soft warm interior light, clean lines, gentle shading
Color palette: Warm amber and cream interior tones against the cool blue dusk of the window, with a clear blue accent on the glowing screens and the padlock pictogram
Avoid (negative prompt): photographic realistic faces, identifiable real people, real brand logos, any recognisable real games console or tablet design, detachable coloured controllers, red and blue controller grips, recognisable real locations, readable user interface, app icons with lettering, chat bubbles containing text, any depiction of a stranger, an adult contacting a child online, a frightened or crying child, an argument, text overlays, any readable lettering or numbers anywhere in the image
${QUALITY_SUFFIX}`,
        description: "冬休みの初日に、親子で新しい端末の設定を一緒に確認する場面。低いテーブルに並んで座り、親がタブレットを子どもにも見えるように持ち、子どもが画面に手を伸ばしている。横には無地の携帯ゲーム機（実在の製品に似せない、単色のグレー筐体でロゴなし）が置かれ、どちらの画面も文字のない淡い光として描かれる。タブレットの中央には文字のない南京錠のピクトグラムがやわらかく光り、保護機能を有効にしていることを示す。テーブルの端には開いた包装紙とリボンがあり、端末が新しいことが分かる。叱る場面でも取り上げる場面でもなく、二人で一緒に決めている様子",
      },
    ],
  },
  {
    articleId: "2026-12-19-bicycle-helmet-rate-r8",
    articleSlug: "bicycle-helmet-rate-r8",
    category: "safety-tips",
    title: "自転車ヘルメット着用率24.4%——冬道で守る頭",
    thumbnailPrompt: `Create a warm Japanese editorial illustration about a high-school-aged student who has got off the bicycle and is pushing it on foot along a frozen winter street, wearing a bicycle helmet with the chin strap fastened.

Composition: a single illustration, three-quarter view from slightly behind. A Japanese student in a winter school uniform, a warm coat, gloves and a shoulder bag walks beside the bicycle, both hands on the handlebar, pushing it rather than riding it. A rounded bicycle helmet sits properly on the head with the chin strap clearly fastened under the chin, and the forehead is covered.

Main focus:
- The calm, deliberate act of pushing the bicycle: the student's feet are on the ground, the bicycle is upright and under control
- A bright front light is switched on at the front of the bicycle, and a small reflector on the rear mudguard catches the light
- The road surface shows a pale, glassy sheen of frost in the shaded part near a low wall, suggested only by lighter tones and soft highlights

Background:
- A quiet Japanese residential street in December: a zebra crosswalk ahead, a guardrail, a green-painted pedestrian belt along the kerb, a school zone sign on a pole at the corner, low garden walls, bare trees and a distant apartment block
- The low winter afternoon sun is close to the rooftops, casting long soft shadows; a street lamp has just started to glow
- Further ahead, a parent and a younger child in a yellow school cap walk home on the pedestrian belt

Mood: Calm, sensible and a little proud — a student making a good decision in the cold, not a warning scene. No fall, no collision, no injury, no ambulance, nobody being scolded.
Style: Japanese manga/anime inspired editorial illustration, soft winter light, clean lines, gentle shading
Color palette: Cool blue-grey winter tones with warm amber light from the low sun and the street lamp, with a clear blue accent
Avoid (negative prompt): photographic realistic faces, identifiable real people, real brand logos, recognisable real locations, depiction of a crash, a fall or an injury, blood, text overlays, any readable lettering or numbers anywhere in the image
${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "helmet-three-point-check",
        prompt: `Create a wordless Japanese educational illustration, split into three equal vertical panels side by side, showing the three things to check on a child's bicycle helmet: the fit on the head, the chin strap tension, and damage or age of the shell. The image must contain absolutely no writing: no letters, no words, no numbers, no captions, no titles, no labels, no badges, no banners, no signage text, in any language. Everything is communicated by drawing alone.

LEFT PANEL: a close view of a child's head wearing a bicycle helmet in correct position, seen in profile. The helmet sits level and the brim covers the forehead. A simple pair of hands holds the helmet lightly at both sides as if gently rocking it to test that it does not shift. A small plain tick shape, drawn as a bare check mark with no surrounding badge or writing, sits in the corner of the panel.

CENTRE PANEL: a close view of the same helmet from the front-lower angle, focusing on the fastened chin strap. One finger is slipped between the chin and the strap to show the correct one-finger gap. The buckle is drawn plainly, with no lettering on it.

RIGHT PANEL: the same helmet resting on a table, seen in three-quarter view, with a visible dent and a hairline crack on the shell, and the inside foam liner shown broken through a cut-away. A simple plain cross shape, drawn as two bare crossing strokes with no surrounding badge or writing, sits in the corner of the panel.

All panels: plain pale background with no scenery clutter, thin vertical divider lines between the panels, strong silhouettes so each check reads at a glance at small sizes. Faces are kept small, simple and partly out of frame. No speech bubbles, no thought bubbles, no arrows carrying words, no measurement scales or rulers with markings.

Mood: Instructional and matter-of-fact, like a wordless pictogram panel in a safety leaflet. Nobody is frightened, no accident, no injury.
Style: Clean flat vector-style Japanese educational illustration with light anime-inspired character drawing, high readability
Color palette: White and light grey background, a soft blue helmet, warm skin tones, a single muted red used only for the crack and the cross shape
Avoid (negative prompt): any text, letters, words, numbers, captions, titles, headings, labels, badges, watermarks or signatures anywhere in the image, gibberish or garbled lettering, speech bubbles, ruler or gauge markings, photographic realistic faces, identifiable real children, real brand logos, depiction of a crash or injury
${QUALITY_SUFFIX}`,
        description: "冬休みの5分でできるヘルメット3点チェック。左＝かぶった状態で前後に振ってもずれないか（おでこが隠れているか）、中央＝あごひもを締めてあごとの間に指1本が入るか、右＝強くぶつけたものは外見が無事でも内部が壊れていることがある（使用期限・製造年も確認）",
      },
      {
        id: "icy-road-push-and-walk",
        prompt: `Create a wordless Japanese educational illustration, split into two halves, contrasting riding a bicycle on a frozen road with getting off and pushing it. The image must contain absolutely no writing: no letters, no words, no numbers, no captions, no titles, no labels, no badges, no banners, no signage text, in any language. Everything is communicated by drawing alone.

LEFT HALF: a Japanese student riding a bicycle on a frozen road surface, the bicycle tilting sideways as the front wheel slides out, with a curved motion arc drawn under the wheel to show the sideways slip. The rider is still upright on the saddle, caught at the moment of losing grip, with no fall, no impact and no injury shown. One large plain diagonal bar, drawn as a bare stroke with no writing, crosses this half.

RIGHT HALF: the same student standing beside the bicycle on the same frozen road, both feet on the ground, both hands on the handlebar, pushing it forward at walking pace. The bicycle is upright and steady. A helmet is worn with the chin strap fastened, and the front light is on. A plain tick shape, drawn as a bare check mark with no surrounding badge or writing, sits in the corner of this half.

Both halves: the frozen patches of road are shown only as pale glassy highlights and cooler tones, with a low garden wall and a guardrail in the background; characters drawn in three-quarter or rear view with faces kept small and simple; a thin vertical divider line between the halves; strong silhouettes so both situations read at a glance at small sizes. No speech bubbles, no thought bubbles, no arrows carrying words.

Mood: Instructional and calm, like a wordless pictogram panel. Nobody is hurt, nobody has fallen to the ground, no blood, no ambulance, no police officer.
Style: Clean flat vector-style Japanese educational illustration with light anime-inspired character drawing, high readability
Color palette: Pale blue-grey ice and snow tones on a white background, a soft blue helmet and coat, a single muted red used only for the prohibition bar
Avoid (negative prompt): any text, letters, words, numbers, captions, titles, headings, labels, badges, watermarks or signatures anywhere in the image, gibberish or garbled lettering, speech bubbles, photographic realistic faces, identifiable real children, real brand logos, a rider lying on the ground, blood, visible injury
${QUALITY_SUFFIX}`,
        description: "冬の路面での転び方の違い。左＝凍結した路面で自転車が横にすべる（手が出ず頭や肩から落ちることがある）、右＝降りて押して歩けば車体は倒れない。前夜のうちに「押して歩く日」を親子で決めておく",
      },
    ]
  },
  {
    articleId: "2026-12-19-elementary-injury-afternoon-hours",
    articleSlug: "elementary-injury-afternoon-hours",
    category: "danger-ranking",
    title: "小学生の負傷の55%は14〜18時——冬休みの午後",
    thumbnailPrompt: `Create a warm Japanese editorial illustration about the late winter afternoon on a quiet residential street, when elementary-school children are out and the light is already fading.

Composition: a single illustration, wide view from street level at a gentle angle. Two Japanese elementary-school-aged children in winter coats walk home on the raised pavement, well inside the green-painted pedestrian belt that runs along the edge of a narrow road, seen mostly from behind and in three-quarter profile so no face is detailed. One wears a yellow school cap and carries a randoseru backpack; the other carries a small sports bag. The whole width of the carriageway stays empty in front of them, with a kerb clearly separating them from it.

Main focus:
- The children keep to the pedestrian belt and never set foot on the carriageway; they are walking, not running; one points ahead toward home
- Small reflective tags hang from the backpack and the bag, catching the light
- A street lamp directly above has just come on, its warm pool of light overlapping the last of the daylight

Background:
- A Japanese residential street in December: a zebra crosswalk, a guardrail, a school zone sign at the corner, low garden walls, bare trees, a vending machine glow, an apartment block behind
- The sun is very low and partly behind the rooftops, so the far end of the street is already dim while the near pavement is still lit; long soft shadows stretch across the road
- A single car approaches slowly in the distance with its headlights already switched on

Mood: Quiet, everyday and a little wistful — the ordinary hour when children are still outside and the day is ending. Not frightening, no accident, no near miss, no danger being signalled.
Style: Japanese manga/anime inspired editorial illustration, soft fading winter light, clean lines, gentle shading
Color palette: Cool blue-violet dusk tones against warm amber lamp light and low sun, with a clear orange accent
Avoid (negative prompt): children standing or walking on the carriageway, children outside the pedestrian belt, photographic realistic faces, identifiable real people, real brand logos, recognisable real locations, depiction of a collision, a near miss or an injury, text overlays, any readable lettering or numbers anywhere in the image
${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "afternoon-peak-clock",
        prompt: `Create a wordless Japanese infographic illustration showing that the afternoon is when elementary-school children are most often injured during the day, drawn as a ring around a day rather than as a chart with figures. The image must contain absolutely no writing: no letters, no words, no numbers, no captions, no titles, no labels, no clock numerals, no tick labels, no axis marks, in any language. Everything is communicated by shape, thickness and colour alone.

CENTRE: a large plain circular ring representing one day, drawn as a smooth band with no numerals, no hour marks and no hands. The band's thickness varies around the circle: it is very thin through the night section, modestly thick at the morning section, and swells to its greatest thickness across one continuous stretch of the afternoon section, tapering down again towards the evening. The thickest stretch is filled with a warm orange tone while the rest of the band stays pale grey-blue.

AROUND THE RING, four small wordless vignettes drawn as simple silhouette scenes, placed outside the band and connected to it by plain thin leader lines with no arrowheads carrying words:
- At the night section: a dark house silhouette with one small lit window
- At the morning section: two child silhouettes with backpacks walking in a line behind an adult silhouette
- At the thickest afternoon section: several child silhouettes scattered and moving in different directions near a crosswalk, a park swing and a bicycle, with no adult among them
- At the evening section: a child silhouette and an adult silhouette walking together under a street lamp

Background: plain white with a very light grid-free field, generous margins, strong silhouettes so the swelling of the band reads instantly at small sizes. No speech bubbles, no legends, no keys, no colour swatches, no percentage shapes, no pie slices with values.

Mood: Calm and explanatory, like a wordless pictogram diagram in a public safety leaflet. No accident, no injury, nobody frightened.
Style: Flat Japanese infographic design, clean geometric shapes, silhouettes only for people
Color palette: White background, pale grey-blue band, one warm orange for the thickest afternoon stretch, charcoal silhouettes
Avoid (negative prompt): any text, letters, words, numbers, numerals, captions, titles, headings, labels, legends, axis or tick marks, clock numerals, percentage signs, watermarks or signatures anywhere in the image, gibberish or garbled lettering, photographic realistic faces, identifiable real children, real brand logos, depiction of a crash or injury
${QUALITY_SUFFIX}`,
        description: "令和7年の小学生の負傷者9,778人を時間帯別に見た形。夜間は細く、登校の時間帯は中くらい、14〜18時にあたる午後の区間がいちばん太くなる（14〜18時で55.2%、うち16〜18時が30.9%）。朝は決まった道を決まった時刻に大人の目のある中で移動するのに対し、午後は行き先も時刻もばらばらになる",
      },
      {
        id: "winter-afternoon-three-actions",
        prompt: `Create a wordless Japanese educational illustration, split into three equal vertical panels side by side, showing three things a family can do during the winter school holiday afternoon: set an alarm for the hour when it gets dark, write down where the child is going and which road they will take, and walk one route together. The image must contain absolutely no writing: no letters, no words, no numbers, no captions, no titles, no labels, no badges, no clock numerals, in any language. Everything is communicated by drawing alone.

LEFT PANEL: a smartphone lying on a kitchen table with a plain alarm symbol glowing on its screen, drawn as a simple bell shape with motion ticks and no numerals or interface text anywhere on the screen. Behind it, a window shows a dimming blue dusk sky over rooftops, so the viewer understands the alarm belongs to the hour when the light fades.

CENTRE PANEL: a small whiteboard by a front door, with a child's hand drawing on it: a simple pictogram of a house, a plain line snaking from it to a second house pictogram, and a small tree beside the line to suggest a particular road. No letters or numbers appear on the board, only these drawn shapes. A parent's hand rests at the edge of the board.

RIGHT PANEL: a parent and an elementary-school-aged child walking together along a residential street, seen from behind, the parent pointing at a crosswalk ahead where the pavement gives way to the road. A street lamp stands at the corner. Both are in winter coats; a reflective tag hangs from the child's bag.

All panels: plain pale background behind the main objects with no scenery clutter, thin vertical divider lines between the panels, faces kept small, simple and mostly out of frame, strong silhouettes so each action reads at a glance at small sizes. No speech bubbles, no thought bubbles, no arrows carrying words.

Mood: Practical, warm and cooperative, like a wordless pictogram panel in a family safety leaflet. No accident, no injury, nobody being told off, no alarm or emergency feeling.
Style: Clean flat vector-style Japanese educational illustration with light anime-inspired character drawing, high readability
Color palette: White and light grey background, cool blue dusk tones in the windows, warm amber accents for the lamp and the alarm glow, with a clear orange accent
Avoid (negative prompt): any text, letters, words, numbers, numerals, captions, titles, headings, labels, badges, user-interface text, clock faces with numerals, watermarks or signatures anywhere in the image, gibberish or garbled lettering, speech bubbles, photographic realistic faces, identifiable real children, real brand logos, depiction of a crash or injury
${QUALITY_SUFFIX}`,
        description: "冬休みの午後に効く3つ。左＝暗くなる時刻に合わせて家でアラームを鳴らす（16時、低学年は15時30分）、中央＝玄関に「行き先＋通る道」を1行で書く、右＝よく行く場所までの道を1本だけ親子で歩いて、信号のない横断場所・歩道が途切れる場所・暗くなる区間を見る",
      },
    ]
  },
  {
    articleId: "2026-12-12-kickboard-under16-rules",
    articleSlug: "kickboard-under16-rules",
    category: "policy-update",
    title: "電動キックボードは16歳未満が運転できない——買い与えも禁止",
    thumbnailPrompt: `Create a calm Japanese editorial illustration about a parent and a junior-high-aged child pausing in front of an electric kick scooter in a shop, deciding not to buy it yet because of the age rule.

Composition: a single illustration, three-quarter view. Inside a bright Japanese shop corner, a standing electric kick scooter is displayed upright on a low platform, drawn clearly: a narrow deck, a tall handlebar stem, small wheels, a small rectangular number plate on the rear and a small indicator lamp on the stem.

Main focus:
- A parent crouches slightly beside a Japanese junior-high-school-aged child, both seen mostly from behind and in three-quarter profile so no face is detailed, pointing together at the scooter while talking it over
- The child's posture is curious but relaxed; the parent's gesture is explaining, not scolding
- A small blank display card stands on the platform next to the scooter with no readable writing on it

Background:
- Through the shop window, a quiet Japanese residential street in December is visible: a zebra crosswalk, a guardrail, a school zone sign at the corner, bare trees and low winter sun
- A bicycle with a yellow school cap hanging from the handlebar is parked outside the window, hinting at the family's usual way of getting around

Mood: Thoughtful, warm, unhurried — a family making a decision together before buying, not a warning poster. No accident, no injury, no police confrontation, nobody being told off.
Style: Japanese manga/anime inspired editorial illustration, soft winter daylight, clean lines, gentle shading
Color palette: Warm neutral shop interior with cool blue-grey winter light outside, with a soft purple accent
Avoid (negative prompt): photographic realistic faces, identifiable real people, real shop or vehicle brand logos, recognisable real locations, depiction of a collision or injury, text overlays, any readable lettering or numbers anywhere in the image
${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "age-16-and-handing-over",
        prompt: `Create a wordless Japanese educational illustration, split into two halves, showing that an electric kick scooter may not be ridden by a child under sixteen, and that handing one to such a child is not allowed either. The image must contain absolutely no writing: no letters, no words, no numbers, no captions, no titles, no labels, no badges, no banners, no signage text, in any language. Everything is communicated by drawing alone.

LEFT HALF: a Japanese child of junior-high-school age stands on an electric kick scooter with both hands on the handlebar, ready to ride. The scooter is drawn plainly with a deck, a tall stem, small wheels and a small blank rear plate. A single large red diagonal prohibition bar is drawn across this half of the image.

RIGHT HALF: an adult holds the same scooter out by its handlebar toward the same child, who reaches for it with both hands. This half must read clearly as giving or lending the scooter, not as riding it. A single large red diagonal prohibition bar is drawn across this half as well.

Both halves: characters drawn in three-quarter or rear view with faces kept small and simple, plain pale background with no scenery clutter, a thin vertical divider line between the halves, strong silhouettes so both situations read at a glance at small sizes. No speech bubbles, no thought bubbles, no arrows carrying words.

Mood: Instructional and matter-of-fact, like a wordless pictogram panel. Nobody is frightened, nobody is being punished, no police officer, no accident.
Style: Clean flat vector-style Japanese educational illustration with light anime-inspired character drawing, high readability
Color palette: White and light grey background, muted grey-blue scooter, red used only for the two prohibition bars, with a soft purple accent elsewhere
Avoid (negative prompt): any text, letters, words, numbers, captions, titles, headings, labels, badges, watermarks or signatures anywhere in the image, gibberish or garbled lettering, speech bubbles, photographic realistic faces, identifiable real children, real brand logos, police officers or handcuffs, depiction of a collision or injury
${QUALITY_SUFFIX}`,
        description: "電動キックボード（特定小型原動機付自転車）の2つの禁止。左＝16歳未満が運転することは禁止、右＝16歳未満の子に貸す・買い与えるなど提供することも禁止で、提供した大人の側にも罰則がある",
      },
      {
        id: "roadway-left-edge-not-sidewalk",
        prompt: `Create a wordless Japanese educational illustration, split into two halves, contrasting where an electric kick scooter is supposed to travel with where it is not, seen from the point of view of a walking child. The image must contain absolutely no writing: no letters, no words, no numbers, no captions, no titles, no labels, no badges, no banners, no readable signage, in any language. Everything is communicated by drawing alone.

Both halves show the same Japanese residential street from the same raised three-quarter angle, so the only difference between them is where the scooter is.

LEFT HALF: an adult rider on an electric kick scooter travels along the pedestrian sidewalk, passing close behind a Japanese elementary school child who wears a yellow school cap and a randoseru backpack and has just stepped out of a shop entrance. The child is drawn from behind, looking the other way, to show the rider is unnoticed. A single large red diagonal prohibition bar is drawn across this half.

RIGHT HALF: the same rider travels on the roadway, keeping to the left edge of the carriageway in the same direction as traffic, while the same child walks on the sidewalk with clear space around them. A single plain green circle outline sits in the upper corner of this half as the approval symbol.

Both halves: a quiet Japanese residential street in winter with a soft green-coloured strip marking the school route along the road edge, a guardrail separating sidewalk and roadway, a zebra crosswalk further ahead and a school zone sign drawn as a plain pictogram with no lettering. Bare trees, low winter sun. A thin vertical divider line separates the halves. No speech bubbles.

Mood: Explanatory and calm. No collision, no near-miss drama, nobody falling, no injury.
Style: Clean flat vector-style Japanese educational illustration with light anime-inspired character drawing, high readability at small sizes
Color palette: Muted winter street tones, soft green for the school-route strip, red used only for the prohibition bar, green used only for the approval circle, with a soft purple accent elsewhere
Avoid (negative prompt): any text, letters, words, numbers, captions, titles, headings, labels, badges, watermarks or signatures anywhere in the image, gibberish or garbled lettering, speech bubbles, photographic realistic faces, identifiable real children, recognisable real locations, real brand logos, depiction of a collision or injury
${QUALITY_SUFFIX}`,
        description: "特定小型原動機付自転車が走る場所。左＝歩道を走り、歩き出した子どものすぐ後ろを通り抜けるNGの状態、右＝車道の左側端を通行する原則どおりの状態。取締り件数の約6割は「通行区分」の違反",
      },
    ],
  },
  {
    articleId: "2026-12-12-year-end-drink-driving-morning",
    articleSlug: "year-end-drink-driving-morning",
    category: "safety-tips",
    title: "年末年始の飲酒運転——危ないのは翌朝のハンドル",
    thumbnailPrompt: `Create a quiet Japanese editorial illustration about the morning after a year-end party: an adult choosing not to drive the family car and walking the child to school instead.

Composition: a single illustration, three-quarter view of the entrance of a Japanese house on a winter morning just after sunrise.

Main focus:
- An adult stands at the front door in a coat, holding the car key in one hand but leaving it hooked on a key rack by the door rather than carrying it out, the gesture clearly one of putting the key back
- Beside them, a Japanese elementary school child in a winter coat, a yellow school cap and a randoseru backpack is ready to leave on foot
- The family car sits in the driveway behind them with frost on the windscreen and the doors closed, plainly not being used

Background:
- A quiet Japanese residential street in the early morning of late December: long low sunlight, bare trees, a zebra crosswalk and a guardrail down the road, a school zone sign at the corner
- A neighbourhood watch volunteer in a bright vest stands near the crosswalk in the distance, seen as a small friendly figure

Mood: Calm, responsible, affectionate, slightly sleepy — the quiet relief of a good decision made the night before. No alcohol bottles, no drinking scene, no accident, no police, nobody being blamed.
Style: Japanese manga/anime inspired editorial illustration, soft golden early-morning winter light, clean lines, gentle shading
Color palette: Cool blue winter shadows warmed by low golden sunlight, with a soft blue accent
Avoid (negative prompt): photographic realistic faces, identifiable real people, recognisable real locations, alcohol bottles or glasses, drunk or staggering figures, police officers or breath testing, depiction of a collision or injury, real car brand logos, badges or grille emblems, text overlays, any readable lettering or numbers anywhere in the image
${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "decide-the-night-before",
        prompt: `Create a wordless Japanese educational illustration, split into two halves, showing that the decision about tomorrow morning's driving is made the evening before rather than in the morning. The image must contain absolutely no writing: no letters, no words, no numbers, no captions, no titles, no labels, no badges, no banners, no clock numerals, in any language. Everything is communicated by drawing alone.

LEFT HALF, an evening scene in a Japanese house entrance hall lit by warm lamp light: an adult hangs a car key on a hook beside the door while another adult family member stands facing them, one hand raised in agreement, as if taking on tomorrow's school run. A round wall clock in the background has plain tick marks and no numerals, its hands pointing to an evening hour. A plain green circle outline sits in the upper corner of this half.

RIGHT HALF, the same entrance hall the next morning in pale early sunlight: the car key still hangs untouched on the same hook, while an adult and a Japanese elementary school child wearing a yellow school cap and a randoseru backpack step out of the open door on foot. The same numeral-free wall clock shows an early morning hour. A plain green circle outline sits in the upper corner of this half.

Between the two halves, a single simple arrow shape points from the evening half to the morning half to show the passage of time. No numbered step markers, no inset boxes, no speech bubbles, no thought bubbles.

Both halves: simple flat interior, strong silhouettes, faces small and simple.

Mood: Practical and reassuring, like a household pictogram. No alcohol bottles, no drinking, no accident, no police.
Style: Clean flat vector-style Japanese educational illustration with light anime-inspired character drawing, high readability at small sizes
Color palette: White and light grey walls, warm amber lamp light in the evening half and pale gold daylight in the morning half, green used only for the two approval circles, with a soft blue accent
Avoid (negative prompt): any text, letters, words, numbers, captions, titles, headings, labels, badges, clock numerals, watermarks or signatures anywhere in the image, gibberish or garbled lettering, speech bubbles, photographic realistic faces, identifiable real people, alcohol bottles or glasses, drunk or staggering figures, police officers or breath testing, depiction of a collision or injury, real brand logos
${QUALITY_SUFFIX}`,
        description: "翌朝の運転は前夜に決める。左＝前夜のうちに車の鍵を預け、翌朝の送り役を家族で決めておく、右＝翌朝は鍵に触れず歩いて送る",
      },
      {
        id: "handle-keeper-before-entering",
        prompt: `Create a wordless Japanese educational illustration, split into two halves, about choosing the designated non-drinking driver before the group goes inside the restaurant rather than after sitting down. The image must contain absolutely no writing: no letters, no words, no numbers, no captions, no titles, no labels, no banners, no shop signage text, no lantern lettering, in any language. Everything is communicated by drawing alone.

LEFT HALF, outside a Japanese izakaya-style entrance on a winter evening: three adults in coats stand on the pavement, still outside. One of them raises a hand to volunteer, and another places a car key into that person's open palm. A soft green glow ring surrounds the volunteer. A plain green circle outline sits in the upper corner of this half. The shop curtain and paper lanterns are drawn completely blank with no markings on them.

RIGHT HALF, inside the same restaurant: the same three adults are already seated at a table with their coats off, looking at one another and gesturing uncertainly, as if the question is being raised too late. Only plain glasses of tea and soft drink are on the table and no bottles are drawn. A single large red diagonal prohibition bar is drawn across this half.

Both halves: simple flat drawing of a Japanese restaurant exterior and interior, faces small and simple, strong silhouettes, a thin vertical divider line between the halves. No speech bubbles, no thought bubbles, no question mark symbols.

Mood: Friendly and practical, a social arrangement rather than a warning. No drunk figures, no alcohol, no accident, no police.
Style: Clean flat vector-style Japanese educational illustration with light anime-inspired character drawing, high readability at small sizes
Color palette: Warm lantern amber inside, cool blue winter evening outside, green used only for the approval circle and the volunteer glow, red used only for the prohibition bar, with a soft blue accent
Avoid (negative prompt): any text, letters, words, numbers, captions, titles, headings, labels, badges, watermarks or signatures anywhere in the image, gibberish or garbled lettering, question mark symbols, speech bubbles, photographic realistic faces, identifiable real people, real restaurant or brand logos, alcohol bottles or beer glasses, drunk or staggering figures, police officers or breath testing, depiction of a collision or injury
${QUALITY_SUFFIX}`,
        description: "ハンドルキーパーは店に入る前に決める。左＝入口の前でお酒を飲まない人を決め、車の鍵を預ける、右＝席に着いてから言い出すと決まらない",
      },
    ],
  },
  {
    articleId: "2026-12-05-winter-break-car-ride-safety",
    articleSlug: "winter-break-car-ride-safety",
    category: "safety-tips",
    title: "冬休みの帰省——子どもが座る後部座席の安全",
    thumbnailPrompt: `Create a warm Japanese editorial illustration about a family checking everyone's seat belts and the child seat before setting off on a winter holiday drive to the grandparents' house.

Composition: a single illustration. A compact Japanese family car is parked in the driveway of a quiet residential street in early winter, seen from a three-quarter rear angle with the rear door open so the back seat is clearly visible.

Main focus (the open rear door):
- A parent leans in from outside and reaches toward the back seat, checking the belt of a Japanese elementary school child who is already seated and buckled, with the lap belt sitting low across the hips and the shoulder belt crossing the middle of the shoulder
- Beside the child, an empty booster-style child seat is strapped in place, drawn clearly enough that its seat belt routing is visible
- The child's yellow school cap and randoseru backpack rest on the floor of the car, not worn, because this is a holiday trip
- A thick winter down jacket is folded on the seat rather than worn under the belt, hinting that the belt goes against the body

Background:
- A Japanese residential street in December: bare trees, low winter sun, a zebra crosswalk and a guardrail further down the road, a school zone sign at the corner
- Boxes and a travel bag wait on the ground next to the car, still to be loaded after the seats are settled

Mood: Calm, careful, affectionate, unhurried. This is a family taking thirty seconds before departure, not an emergency. Nobody is being scolded, no crash, no injury, no emergency vehicle.
Style: Japanese manga/anime inspired editorial illustration, soft low winter light, clean lines, gentle shading
Color palette: Cool winter blues and greys outside warmed by amber light inside the car, with a blue accent to match the safety-tips category colour
Avoid (negative prompt): photographic realistic faces, identifiable real people, recognisable real locations, reconstruction of a real crash site, depiction of a collision or injury, airbag deployment, real car brand logos or badges, text overlays, any readable lettering on signage, boxes or labels
${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "belt-fits-hips-and-shoulder",
        prompt: `Create a clear Japanese educational infographic showing the difference between a seat belt that fits a child correctly and one that does not, so a parent can judge whether a booster seat is still needed.

Layout: two panels side by side, the same rear car seat drawn twice from the same side-on angle, with a child of about five or six years old seated in each.

LEFT PANEL - marked with a large red diagonal prohibition bar: the child sits directly on the car seat with no booster. The lap belt rides up high across the soft belly instead of the hips, and the shoulder belt cuts across the neck and jaw. Thin red arrows point to the belly and the neck to mark the two problem points. The child's feet dangle well above the floor.

RIGHT PANEL - marked with a green circle approval symbol: the same child sits on a booster-style child seat that is strapped in place. The lap belt sits low and flat across the hip bones, and the shoulder belt passes through the booster's shoulder belt guide and crosses the middle of the shoulder and the centre of the chest. Thin green arrows point to the hip bones and the mid-shoulder.

Both panels: the child wears ordinary winter clothes with the bulky jacket removed and folded beside them. Simple flat drawing of the car interior, no clutter, generous white space, strong contrast so the belt lines read clearly at small sizes.

Mood: Instructional and matter-of-fact, like a leaflet from a public safety office. No fear, no injury, no crash.
Style: Clean flat vector-style Japanese educational infographic with light anime-inspired character drawing, high readability
Color palette: White and light grey background, muted grey-blue car interior, red only for the prohibition bar and problem arrows, green only for the approval symbol and correct arrows, blue accent for the safety-tips category
Avoid (negative prompt): photographic realistic faces, identifiable real children, real car brand logos, depiction of a collision or injury, blood, airbag deployment, text overlays, any readable lettering or numbers anywhere in the image
${QUALITY_SUFFIX}`,
        description: "子どもの体格にシートベルトが合っているかの見分け方。左＝補助装置なしで腰ベルトがお腹、肩ベルトが首にかかっているNGの状態、右＝学童用シートで腰ベルトが腰骨、肩ベルトが肩の真ん中を通るOKの状態",
      },
      {
        id: "decide-seats-before-luggage",
        prompt: `Create a friendly Japanese educational infographic about the order of loading a car for a family trip: decide where the children and the child seat go first, then fit the luggage around them.

Layout: two numbered steps shown as two panels stacked or side by side, the same car interior seen from above in a simple cut-away plan view (like a diagram, not a photo).

PANEL 1, labelled as step one with a large numeral shape only and no words: the plan view shows the rear bench with a child seat already fixed on one side and a clear seating space marked on the other, drawn with a soft highlight. The boot and the floor beside the car still hold boxes and bags waiting outside the vehicle. A green circle approval symbol sits in the corner.

PANEL 2, labelled as step two: the same plan view now has the boxes and bags packed into the boot and the footwells around the already-settled seats, with the child seat and the child's space untouched. A green circle approval symbol sits in the corner.

Add a small side note area showing a front passenger seat drawn with a red diagonal prohibition bar over a child seat placed there, indicating that the front passenger seat is not the place for the child seat.

Mood: Practical, tidy, reassuring — a packing diagram, not a warning poster.
Style: Clean flat vector-style Japanese educational infographic, simple cut-away plan view of a car, soft shadows, generous white space
Color palette: White and light grey background, muted grey-blue car body, warm amber highlight for the children's seating area, green for approval symbols, red only for the single prohibition bar, blue accent for the safety-tips category
Avoid (negative prompt): photographic realism, identifiable real people, real car brand logos, depiction of a collision or injury, airbag deployment, text overlays, any readable lettering or numbers anywhere in the image
${QUALITY_SUFFIX}`,
        description: "帰省の積み込みは「席を決めてから荷物」の順。1＝チャイルドシートと子どもの席を先に決める、2＝荷物はそのあと周りに積む。助手席にチャイルドシートを置くのはNG",
      },
    ],
  },
  {
    articleId: "2026-12-05-twilight-december-highbeam",
    articleSlug: "twilight-december-highbeam",
    category: "danger-ranking",
    title: "薄暮時間帯の死亡事故と前照灯の上向き",
    thumbnailPrompt: `Create a Japanese editorial illustration about the twilight hour on a school route in December, showing both sides of the same moment: a child walking home and a driver using the headlights properly.

Composition: a single wide illustration of a quiet Japanese residential street at the moment just after sunset, the sky still orange at the horizon and deep blue above.

Street scene:
- A Japanese elementary school child in a yellow school cap with a randoseru backpack walks home on the inside of the road, reflective tape on the backpack and shoes catching the light and glowing softly
- The child is about to cross at a zebra crosswalk that sits under a working street lamp, standing in the pool of light rather than in the dark stretch beyond it
- A green belt road edge marking runs along the shoulder, with a guardrail and a school zone sign nearby
- Further along, one car approaches at low speed with its headlights on, the upward beam drawn as a soft widening cone of pale light that reaches far down the road and picks out the child's reflective tape from a distance
- Bare winter trees, a few lit house windows, no snow needed

Mood: Quiet, cinematic, hopeful. The point is that the light reaches the child in time. No crash, no injury, no emergency vehicle, nobody running or panicking.
Style: Japanese manga/anime inspired editorial illustration, dramatic but gentle twilight lighting, clean lines, soft gradients in the sky
Color palette: Deep twilight blues and violets with a warm orange horizon, pale yellow headlight beam and street lamp pool, high-visibility yellow-green accents on the child's reflective material, orange accent to match the danger-ranking category colour
Avoid (negative prompt): photographic realistic faces, identifiable real people, recognisable real locations, reconstruction of a real crash site, depiction of a collision or injury, emergency vehicles, blood, real car brand logos, text overlays, any readable lettering on signage
${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "highbeam-reaches-100m",
        prompt: `Create a clear Japanese educational infographic comparing how far a driver can see with the headlights on low beam versus high beam on a dark road, using the official performance standard distances of forty metres and one hundred metres.

Layout: two horizontal bands stacked one above the other, each showing the same dark road at night drawn from directly behind a car, in simple side-on perspective.

TOP BAND - low beam: the car's headlights are drawn as a short, downward-angled cone of pale light that fades out close to the car. A pedestrian figure stands well beyond the edge of the light and is drawn in dark silhouette, barely distinguishable from the night. A measuring bar runs along the bottom of the band from the car to where the light ends, divided into evenly spaced tick marks so the shorter reach is obvious.

BOTTOM BAND - high beam: the same car, now with the light drawn as a long, level cone of pale light reaching far down the road, more than twice as far as the top band. The same pedestrian figure now stands inside the light and is clearly visible, with reflective material on their clothing glowing. A measuring bar runs along the bottom with the same tick spacing, extending more than twice as far.

The two measuring bars must be directly comparable, aligned at the car end, so the difference in reach reads instantly.

Mood: Instructional, clean, like a diagram from a public safety leaflet. No crash, no injury, no near-miss drama.
Style: Clean flat vector-style Japanese educational infographic, simple night road, crisp light cones with soft edges
Color palette: Dark navy night background, pale warm yellow light cones, light grey road and tick marks, high-visibility yellow-green for the pedestrian's reflective material, orange accent for the danger-ranking category
Avoid (negative prompt): photographic realism, identifiable real people, real car brand logos, depiction of a collision or injury, emergency vehicles, text overlays, any readable lettering or numbers anywhere in the image
${QUALITY_SUFFIX}`,
        description: "前照灯の保安基準の差。上＝すれ違い用（ロービーム）は前方40mの障害物を確認できる性能で歩行者が光の外、下＝走行用（ハイビーム）は前方100mで歩行者が光の中に入る",
      },
      {
        id: "switch-down-for-oncoming",
        prompt: `Create a clear Japanese educational infographic showing the three situations in which a driver must switch the headlights back down from high beam, drawn as three simple panels.

Layout: three equal panels in a row, each a simple side-on or slightly overhead view of the same two-lane road at night.

PANEL 1 - an oncoming car: a car approaches from the opposite direction. The near car's beam is drawn short and downward-angled, with a small downward arrow symbol beside it to indicate switching down. A green circle approval symbol marks the behaviour as correct.

PANEL 2 - an oncoming bicycle: a cyclist with a front lamp approaches from the opposite direction on the shoulder. The car's beam is again drawn short and downward-angled with the same downward arrow symbol, and a green circle approval symbol. The cyclist should be drawn clearly as a bicycle, not a motorbike.

PANEL 3 - directly behind another car: the near car follows close behind a leading car, seen from behind so both are in the same lane. The near car's beam is short and downward-angled, with the downward arrow symbol and a green circle approval symbol.

Add a narrow fourth strip or inset at the end showing an empty dark road with no other vehicles, where the beam is drawn long and level with a small upward arrow symbol and a green circle approval symbol, to show when high beam is appropriate.

All vehicles and people are simple stylised shapes. No faces need to be visible.

Mood: Instructional and calm, like a driving-rules leaflet. No crash, no injury, no glare dazzling anybody painfully.
Style: Clean flat vector-style Japanese educational infographic, consistent panel framing, crisp light cones
Color palette: Dark navy night background, pale warm yellow light cones, light grey road markings, green only for the approval symbols, orange accent for the danger-ranking category
Avoid (negative prompt): photographic realism, identifiable real people, real car or bicycle brand logos, depiction of a collision or injury, emergency vehicles, text overlays, any readable lettering or numbers anywhere in the image
${QUALITY_SUFFIX}`,
        description: "前照灯を下向きに戻す場面。1＝対向車と行き違うとき、2＝対向車が自転車のときも確実に、3＝ほかの車の直後を通行しているとき。対向車も先行車もいない暗い道では上向きを活用する",
      },
    ],
  },
  {
    articleId: "2026-11-21-kyousoku-child-walking-rules",
    articleSlug: "kyousoku-child-walking-rules",
    category: "safety-tips",
    title: "教則「子供の安全」10項目で読む通学路",
    thumbnailPrompt: `Create a warm Japanese editorial illustration about a parent and child reading an official booklet of road rules together at the family dining table, then putting it into practice on the way to school.

Composition: a single illustration split by a soft diagonal of light. The larger left side is the indoor scene, the smaller right side is the morning street seen through a window.

Indoor side (left):
- A parent and a Japanese elementary school child sit side by side at a plain wooden dining table in the early morning, both looking down at an open booklet with blank unlettered pages and simple diagram shapes printed on them
- The child's yellow school cap and randoseru backpack are placed ready on the chair beside them, with reflective tape on the shoulder strap catching the warm lamp light
- A simple paper checklist is pinned to the wall nearby, drawn as blank ruled lines with empty tick boxes, no readable writing
- A wall clock shows an early hour, suggesting they left extra time

Window side (right):
- A quiet Japanese residential street in the morning: a zebra crosswalk, a green belt road edge marking along the shoulder, a guardrail, a school zone sign and a volunteer crossing guard in a high-visibility vest holding a flag
- A parent and child are walking there, with the parent on the roadway side of the child

Mood: Calm, warm, encouraging, domestic. The point is that the rules come from a book and are practised together, not that danger is near. No crash, no injury, no emergency vehicle, nobody scolding anybody.
Style: Japanese manga/anime inspired editorial illustration, soft morning light, clean lines, gentle shading
Color palette: Warm cream and amber indoors, fresh light blue and soft green outdoors, with a blue accent to match the safety-tips category colour
Avoid (negative prompt): photographic realistic faces, identifiable real people, recognisable real locations, reconstruction of a real crash site, depiction of a collision or injury, real brand logos, text overlays, any readable lettering on the booklet, checklist, clock face or signage
${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "walk-on-the-roadway-side",
        prompt: `Create a clear Japanese educational infographic contrasting two ways a parent and child can walk side by side on a road without a footpath, teaching that the parent should take the roadway side.

Layout: two panels side by side, the same street drawn twice from the same angle.

LEFT PANEL - marked with a large red diagonal prohibition bar: the child in a yellow school cap and randoseru walks on the outer, roadway side while the parent walks on the inner side near the houses. A car approaches from behind along the road, passing closest to the child.

RIGHT PANEL - marked with a large green check mark: the same pair have swapped, so the parent walks on the roadway side and the child walks on the inner side away from the traffic. The same car passes closest to the parent. A short bold arrow points at the parent's position on the roadway side.

Shared setting: a narrow Japanese residential street with no footpath, a green belt road edge marking along the shoulder, a low boundary wall and hedges on the house side, and a school zone sign.

Style: Flat Japanese infographic design on a light neutral background, generous white space, clean geometric shapes, blue and green accent colours with one red prohibition bar, generic child and adult characters with simple non-photographic features, educational aesthetic
Avoid (negative prompt): photographic faces, identifiable real people, real brand logos, depiction of a collision or injury, garbled text, any readable lettering or signage wording
${QUALITY_SUFFIX}`,
        description: "子どもを連れて歩くときは保護者が車の通る側を歩く（教則 第2章第9節3）。左＝子どもが車道側でNG、右＝保護者が車道側でOK"
      },
      {
        id: "seen-but-not-seen-at-night",
        prompt: `Create a Japanese educational illustration, in a wide horizontal format, explaining that at night a child can see a car's headlights long before the driver can see the child, and that a lit place and reflective material close that gap.

Layout: three equal panels placed side by side in a single horizontal row, separated by thin gaps. The whole picture is wider than it is tall. Each panel carries a plain numbered circle in its top-left corner, containing only the numeral 1, 2 or 3. There are no words anywhere in the picture.

Panel with the numeral 1: a child in a yellow school cap and randoseru stands at the roadside on a dark winter evening. Two bright headlight beams reach the child, drawn as strong glowing cones, so it is obvious the child can see the car. A simple eye pictogram with a green check mark sits beside the child.

Panel with the numeral 2: the same moment seen from inside the car, almost entirely dark. The child is only a faint, barely visible silhouette outside the beam. A simple eye pictogram with an orange question mark sits beside the windscreen.

Panel with the numeral 3: the same roadside, but now the child stands under a lit street lamp, and reflective tape on the randoseru shoulder strap, on the side of the randoseru and on the shoe heels glows brightly where the headlight beam touches it. Three short bold arrows point to those three glowing spots. A simple eye pictogram with a green check mark sits beside the car.

Style: Flat Japanese infographic design, deep indigo night background with warm amber glow for light and reflective material, clean geometric shapes, generic child character with simple non-photographic features, educational and calm, not frightening
Avoid (negative prompt): any letters, any words, any captions, any headings, any labels, any signage wording, any writing of any kind in any language except the three numerals 1, 2 and 3 inside the corner circles; portrait or vertical composition; photographic faces; identifiable real people; real brand logos; depiction of a collision or injury; blood; distressing imagery
${QUALITY_SUFFIX}`,
        description: "夜は「ライトが見えている」と「運転者から見えている」が違う（教則 第2章第5節1）。明るい場所と反射材でその差を埋める"
      }
    ]
  },
  {
    articleId: "2026-11-21-bicycle-safety-education-guideline",
    articleSlug: "bicycle-safety-education-guideline",
    category: "policy-update",
    title: "自転車の交通安全教育ガイドライン 学年別の教え方",
    thumbnailPrompt: `Create a Japanese editorial illustration about a parent coaching a child on a bicycle in preparation for cycling to a new school, with the stages of growing up suggested behind them.

Foreground:
- A Japanese upper-elementary-age child rides a bicycle on a quiet residential street, wearing a correctly fitted bicycle helmet with the chin strap done up, keeping to the left edge of the roadway
- The child is turning their head to look back over the right shoulder to check behind, which is the main action of the picture
- A parent jogs alongside on the inner side, one arm raised in an encouraging gesture, also wearing a helmet and standing as a model of correct behaviour
- A randoseru backpack and a school bag rest together on a low wall at the roadside, suggesting the change from primary school to the next stage

Background, softly faded so it reads as a secondary layer:
- Three stepped silhouettes of the same rider at three ages, from a small child with a pedal-less balance bike, to an elementary child on a bicycle, to a taller middle or high school student on a commuter bicycle, arranged as an ascending staircase from left to right

Street elements (Japanese specific): a green belt road edge marking along the left shoulder, a guardrail, a school zone sign, low houses with tidy hedges, a zebra crosswalk in the middle distance, and a volunteer crossing guard in a high-visibility vest further away

Mood: Encouraging, forward looking, calm. It is a practice session, not an accident. No crash, no injury, no emergency vehicle.
Style: Japanese manga/anime inspired editorial illustration, bright morning light, clean lines, soft shading
Color palette: Fresh green and light blue for the street, with a purple accent to match the policy-update category colour
Avoid (negative prompt): photographic realistic faces, identifiable real people, recognisable real locations, reconstruction of a real crash site, depiction of a collision or injury, helmet worn unfastened or tipped back, riding on the right side of the road presented positively, real brand logos, text overlays, readable lettering on signage or bags
${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "grade-ladder-first-year-peak",
        prompt: `Create a clean Japanese educational infographic of two grouped bar charts placed side by side, showing that within each school stage the first-year students have the highest number of serious bicycle crashes.

Both charts sit on one shared horizontal baseline and use one shared vertical scale, so the right-hand group's bars are visibly much taller than the left-hand group's.

Left group: three vertical bars in light purple. The first bar is the tallest, the second noticeably shorter, the third slightly shorter again. Above each bar, printed as plain numerals only: 621 above the first, 491 above the second, 470 above the third. A thin ring highlight surrounds the top of the first, tallest bar.

Right group: three vertical bars in deeper purple, all clearly taller than every bar in the left group. The first bar is the tallest, the second shorter, the third much shorter. Above each bar, printed as plain numerals only: 1349 above the first, 1144 above the second, 845 above the third. A thin ring highlight surrounds the top of the first, tallest bar.

Above the left group sits a small, younger-looking Japanese junior-high-school student icon in a dark gakuran-style stand-collar uniform; above the right group sits a clearly taller, older-looking Japanese high-school student icon in a blazer with a tie. Both icons show the same gender-neutral short hairstyle, so the only difference the reader sees is age and school stage, never boy versus girl. These two icons are the only indication of which group is which, and they replace any written label.

Style: Flat Japanese infographic design on a light neutral background, generous white space, clean geometric bars, purple accent palette, educational aesthetic
Avoid (negative prompt): any letters, any words, any captions, any headings, any axis labels, any legend, any writing of any kind in any language except the six numerals 621, 491, 470, 1349, 1144 and 845; one icon looking female and the other male, long hair on only one icon, skirts; photographic faces; identifiable real people; real brand logos; garbled text
${QUALITY_SUFFIX}`,
        description: "学年別の自転車事故における死亡・重傷事故件数（2020〜2024年合計）。中学生は621・491・470件、高校生は1,349・1,144・845件で、どちらも1年生が最多"
      },
      {
        id: "age-13-changes-where-you-ride",
        prompt: `Create a clean Japanese educational illustration contrasting where a child may ride a bicycle before and after the age of thirteen, drawn as two panels of the same street placed side by side with a thin vertical divider between them. A plain circle containing only the numeral 13, followed by a right-pointing chevron, sits at the centre of the divider. There is no writing anywhere else in the picture, and every road sign in the scene is drawn as a pictogram with no lettering on it.

Left panel, before: the view looks along a wide paved pedestrian footpath of square paving tiles, which fills the lower half of the panel. A white guardrail runs along the right side of the footpath, and the road lies beyond that guardrail, empty. A shorter generic child wearing a correctly fastened bicycle helmet rides slowly along the paving tiles, inside the guardrail, with both wheels on the tiles. Two pedestrian silhouettes walk ahead on the same tiles, and the child keeps well away from them. A small tortoise pictogram in a rounded square sits in the lower left corner, with nothing next to it.

Right panel, after: the view looks along the grey asphalt roadway itself, which fills the lower half of the panel. The tiled footpath is visible only beyond a white guardrail on the left side, and it is empty. A taller generic student wearing a correctly fastened bicycle helmet rides on the asphalt, at the left edge of the roadway, with both wheels on the asphalt just inside the green edge strip, never on the paving tiles. A car on the same asphalt passes safely to the student's right with generous space. The student is turning their head to look back over the right shoulder, and a short bold arrow highlights that backward glance.

Shared setting: a Japanese residential street with a green edge strip along the carriageway shoulder, a guardrail, low houses and a lettering-free diamond school zone sign showing only a pictogram of two walking children.

Style: Flat Japanese infographic design on a light neutral background, clean geometric shapes, purple and green accent colours, generic characters with simple non-photographic features, educational aesthetic
Avoid (negative prompt): any letters, any words, any captions, any headings, any signage wording, any shop names, any writing of any kind in any language except the numeral 13 in the central circle; any caption or sentence next to the tortoise; any English words; in the right panel, the student riding on the footpath or on paving tiles; photographic faces; identifiable real people; real brand logos; helmet worn unfastened; riding on the right-hand side of the carriageway; in the left panel, the child riding on the carriageway or road shoulder; depiction of a collision or injury; garbled text
${QUALITY_SUFFIX}`,
        description: "13歳で走る場所が変わる。13歳未満は歩道を通行できる（歩行者優先）、13歳からは原則として車道の左側端。高学年のうちに後方確認を練習しておく"
      }
    ]
  },
  {
    articleId: "2026-11-14-year-end-traffic-safety-2026",
    articleSlug: "year-end-traffic-safety-2026",
    category: "policy-update",
    title: "年末の交通安全運動は県ごとに別日程",
    thumbnailPrompt: `Create a Japanese editorial illustration about a parent and child checking how to cross a road safely on an early-dark December evening, during the year-end traffic safety campaign season.

Scene elements (Japanese specific):
- A Japanese elementary school child wearing a yellow school cap and a randoseru backpack, standing well back from the kerb at a zebra crosswalk, one hand raised straight up
- A parent standing beside and slightly behind the child, one hand lightly on the child's shoulder, both looking right along the road
- Reflective tape on the randoseru shoulder strap and on the child's shoe heel is catching light and glowing softly
- A Japanese residential street just after sunset in December: deep blue evening sky with a thin warm band of afterglow near the horizon, bare winter trees, low houses with lit windows
- A car in the middle distance has stopped before the crosswalk with its headlights already switched on, beams visible in the cold air
- Street furniture: a green belt road edge marking, a guardrail, a school zone sign, a street lamp just coming on
- The child's breath is faintly visible in the cold

Mood: Calm, warm and reassuring despite the darkness. The hero elements are the glowing reflective material and the car that has stopped. Not frightening, no crash, no injury, no emergency vehicles.
Style: Japanese manga/anime inspired editorial illustration, soft shading, clean lines
Color palette: Deep winter blue and indigo for the sky, warm amber for the window and headlight glow, with a purple accent to match the policy-update category colour
Avoid (negative prompt): photographic realistic faces, identifiable real people, depiction of a crash or injury, real brand logos, snow-covered road (this is not a snow article), text overlays, readable signage lettering
${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "prefecture-dates-differ",
        prompt: `Create a clean Japanese educational infographic showing that four different areas run their year-end traffic safety campaign over four different date ranges within the same single month, drawn as a simple horizontal timeline.

Layout: one horizontal axis spanning the full width, representing one month from its first day at the left edge to its last day at the right edge. Four horizontal bars are stacked below the axis, each starting and ending at a different point along it, so the reader instantly sees that the bars do not line up. There is no title and no row label of any kind.

Top bar, strong purple, starting at the far left and short: it spans roughly the first third of the axis. A plain numeral 1 sits just before its left end and a plain numeral 10 just after its right end.
Second bar, medium purple, also starting at the far left and longer: it spans roughly the first half of the axis. A plain numeral 1 sits just before its left end and 15 just after its right end.
Third bar, light purple and the longest: it starts near the middle and runs to the far right edge. A plain numeral 11 sits just before its left end and 31 just after its right end.
Bottom bar, muted amber and short: it sits in the right half, starting just after the middle. A plain numeral 14 sits just before its left end and 23 just after its right end.

A small, simple calendar page pictogram sits at the top left as the only visual anchor. Each bar is identified only by its colour and position, never by writing.

Style: Flat Japanese infographic design on a light neutral background, generous white space, clean geometric shapes, purple and amber accent colours, educational aesthetic
Avoid (negative prompt): any letters, any words, any captions, any headings, any titles, any row labels, any month name, any place name, any writing of any kind in any language except the eight numerals 1, 10, 1, 15, 11, 31, 14 and 23; photographic faces; identifiable real people; real brand logos; garbled text
${QUALITY_SUFFIX}`,
        description: "年末の交通安全運動の期間は県ごとに違う（12月1日〜10日／1日〜15日／11日〜31日／14日〜23日の4パターン）"
      },
      {
        id: "crossing-at-dusk-steps",
        prompt: `Create a clear Japanese educational infographic with three numbered panels in a row, teaching how a child should cross a road at dusk in winter.

PANEL 1 (numbered 1) - STOP BACK FROM THE KERB: a child in a yellow school cap and randoseru has stopped a full step back from the kerb at a zebra crosswalk, feet together, not leaning forward. A bold arrow points to the gap between the child's toes and the kerb edge.
PANEL 2 (numbered 2) - CONFIRM THE CAR HAS ACTUALLY STOPPED: the same child looks at an approaching car whose wheels are shown stopped before the crosswalk with its headlights on; a bold check mark sits over the stopped car. Behind it, a faded ghost version shows the child stepping out while a car is still rolling, crossed out with a red diagonal prohibition bar.
PANEL 3 (numbered 3) - RAISE A HAND AND CROSS: the child walks across the zebra crossing with one hand raised straight up, and reflective tape on the randoseru strap and shoe heel glows brightly in the headlight beam.

All three panels share a dusk setting: deep blue evening sky, a street lamp, a guardrail and a green belt road edge marking.

Style: Flat Japanese infographic design on a light background, clear numbered circles 1, 2 and 3, deep blue and amber with a purple accent, generic child character with simple non-photographic features, educational aesthetic
Avoid (negative prompt): photographic faces, identifiable real people, real brand logos, depiction of a collision or injury, garbled text, any lettering other than the numerals 1, 2 and 3
${QUALITY_SUFFIX}`,
        description: "暗い時間の渡り方3ステップ（縁石から一歩下がって止まる／車が止まったのを目で確かめる／手を挙げて渡る）"
      }
    ]
  },
  {
    articleId: "2026-11-14-otta-mimamori-ogaki-seino",
    articleSlug: "otta-mimamori-ogaki-seino",
    category: "safety-tips",
    title: "IoT見守り端末 大垣市の3者協定",
    thumbnailPrompt: `Create a Japanese editorial illustration about an IoT school-route watch service that records when a child passes a small roadside receiver.

Scene elements (Japanese specific):
- A Japanese elementary school child wearing a yellow school cap and a randoseru backpack, walking cheerfully along a residential street on the way home from school
- A small charm-shaped tag hangs from the side of the randoseru; faint concentric signal ripples radiate from it
- Mounted on a utility pole at the edge of the street, and again on the wall beside a small neighbourhood shop front, are two small plain white box devices receiving those ripples - drawn as simple anonymous boxes with no lettering
- A parent in the foreground corner, seen from behind over the shoulder, holds a smartphone showing an abstract map with a few dots along a route - no readable text on the screen, just dots and a line
- Japanese residential street in late autumn: low houses, a green belt road edge marking, a guardrail, a school zone sign, a crosswalk further along, ginkgo leaves turning yellow
- Warm late afternoon light

Mood: Reassuring, modern and practical. The hero elements are the charm tag on the backpack and the small receivers on the street. Not surveillance-like, not frightening, no crash, no cameras pointing at the child's face.
Style: Japanese manga/anime inspired editorial illustration, soft shading, clean lines
Color palette: Warm late autumn amber and soft green, with a blue accent to match the safety-tips category colour
Avoid (negative prompt): photographic realistic faces, identifiable real people, real brand logos or product names, security camera imagery pointed at the child, depiction of a crash or injury, text overlays, readable signage or screen lettering
${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "three-party-roles",
        prompt: `Create a clean Japanese educational infographic showing three parties joining together around one child, as a simple triangle diagram.

Layout: three circular nodes arranged in a triangle, connected to each other by plain lines, with a small fourth circle at the centre of the triangle.

NODE 1 (top, blue): a simple pictogram of a Japanese city hall building, with a small pictogram of an envelope and a letter beside it to suggest notifying families
NODE 2 (bottom left, teal): a simple pictogram of a small plain box device with concentric signal ripples, mounted on a short pole, to suggest installing roadside receivers
NODE 3 (bottom right, amber): a simple pictogram of a generic delivery truck and a warehouse, with a small pictogram of a hand holding the same small box device, to suggest a local company helping install receivers
CENTRE circle (small, light blue): a simple pictogram of a child in a school cap with a randoseru and a charm-shaped tag

Style: Flat Japanese infographic design on a light neutral background, generous white space, clean geometric pictograms, blue, teal and amber accent colours, educational aesthetic
Avoid (negative prompt): photographic faces, identifiable real people, real brand logos or company names, garbled text, any lettering or numerals at all
${QUALITY_SUFFIX}`,
        description: "3者協定の役割（市は対象世帯への周知／事業者と地元企業が固定基地局の設置などの環境整備／対象は小学生）"
      },
      {
        id: "passage-record-not-tracking",
        prompt: `Create a clear Japanese educational infographic with two panels side by side, contrasting continuous location tracking with passage-point recording.

LEFT PANEL (marked with a red diagonal prohibition bar over it, drawn faded) - NOT CONTINUOUS TRACKING: a residential street map seen from above with one unbroken dense line following a child pictogram along every metre of the route, and a large radar-like pulsing circle constantly centred on the child.

RIGHT PANEL (marked with a bold green check mark, drawn bright and clear) - PASSAGE RECORDING: the same residential street map seen from above, but now only four small plain box receivers sit at specific points - beside a school gate, at a park, at a shop front, and at a fork in the route. The child pictogram's path is drawn as a faint dashed line, and only four solid dots appear, one at each receiver, each with a small clock pictogram beside it. One stretch of the route in the lower part of the map has no receiver at all and is drawn as a plain grey dashed line with a small question-mark pictogram, to show that this stretch leaves no record.

Style: Flat Japanese infographic design on a light background, simple top-down map style, blue and teal with a grey neutral for the unrecorded stretch, clean geometric pictograms, educational aesthetic
Avoid (negative prompt): photographic faces, identifiable real people, real brand logos, real map data or place names, garbled text, any lettering or numerals at all
${QUALITY_SUFFIX}`,
        description: "常時追跡ではなく「通過記録」（基地局を通った地点と時刻だけが残り、基地局のない区間は記録に残らない）"
      }
    ]
  },
  {
    articleId: "2026-11-07-bicycle-blue-ticket-six-month-report",
    articleSlug: "bicycle-blue-ticket-six-month-report",
    category: "policy-update",
    title: "自転車青切符 導入半年の運用状況",
    thumbnailPrompt: `Create a Japanese editorial illustration about a high school student checking their bicycle habits six months after the bicycle traffic ticket rules started.

Scene elements (Japanese specific):
- A Japanese high school student in a school uniform on a bicycle, both feet down on the ground at a painted stop line of a narrow residential intersection, wearing a properly fastened bicycle helmet
- The student's smartphone is clearly zipped away inside the school bag hanging on the handlebar, not in the hand - the hands are on the brakes
- The student turns their head to look right and left at the blind corner
- Japanese residential street in late autumn, a plain white stop line and an inverted white triangle marking painted on the road surface (lines and shapes only, never any painted characters or words), a green belt road edge marking, a guardrail, a diamond school zone sign further down the street showing only a pictogram of two walking children
- A small railway crossing with striped barriers visible in the far background
- Warm late autumn afternoon light, ginkgo leaves turning yellow

Mood: Calm, positive and instructive. The hero elements are the feet down on the ground and the put-away smartphone. Not frightening, no crash, no police officer writing a ticket.
Style: Japanese manga/anime inspired editorial illustration, soft shading, clean lines
Color palette: Late autumn amber and warm grey, with a purple accent to match the policy-update category colour
Avoid (negative prompt): any letters, any words, any kana or kanji, any painted characters on the road surface, any writing on signs, shopfronts or the bicycle, garbled text; photographic realistic faces, identifiable real people, depiction of a crash or injury, real brand logos, punitive police enforcement imagery, a phone held in the hand, text overlays
${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "violation-share-six-month",
        prompt: `Create a clean Japanese educational infographic of a horizontal bar chart with four rows, showing the share of four kinds of bicycle traffic violation, from most common at the top to least common at the bottom.

Each row consists of a small pictogram at the left, then a horizontal purple bar, then a percentage figure at the right. The pictogram is the only thing identifying each row: there is no written label anywhere.

Top row: a pictogram of a hand holding a smartphone beside a person riding a bicycle, with a small red prohibition circle over it. Its bar is the longest. The figure at its right reads 43%.
Second row: a pictogram of a bicycle crossing a stop line with a triangular road marking. Its bar is slightly shorter. The figure at its right reads 35%.
Third row: a pictogram of a traffic signal showing red beside a bicycle. Its bar is much shorter. The figure at its right reads 9%.
Bottom row: a pictogram of a railway crossing with a lowered barrier beside a bicycle. Its bar is the shortest. The figure at its right reads 7%.

Bars share one baseline at the left and one scale, so their lengths are directly comparable.

Style: Flat Japanese infographic design on a light neutral background, generous white space, clean geometric bars, purple accent palette with one red prohibition mark, educational aesthetic
Avoid (negative prompt): any letters, any words, any captions, any headings, any row labels, any legend, any writing of any kind in any language except the four figures 43%, 35%, 9% and 7%; photographic faces; identifiable real people; real brand logos; garbled text
${QUALITY_SUFFIX}`,
        description: "導入半年間の青切符の違反内訳（ながらスマホ43%・一時不停止35%・信号無視9%・踏切立入り7%／暫定値）"
      },
      {
        id: "stop-then-phone",
        prompt: `Create a clear Japanese educational infographic with two numbered panels side by side, teaching two bicycle habits for a student commuter.

PANEL 1 (numbered 1) - PHONE AFTER STOPPING: a student on a bicycle has pulled over to a safe spot at the edge of the road, both feet on the ground, and only then takes out a smartphone. Beside it, a faded "wrong" ghost version shows the same student riding while looking at a phone, crossed out with a red diagonal prohibition bar.
PANEL 2 (numbered 2) - FOOT DOWN AT THE STOP LINE: a side view of a bicycle at a painted stop line, with a bold arrow pointing to the rider's foot flat on the ground, and a faded "wrong" ghost version behind it showing the same bicycle rolling slowly through with both feet still on the pedals, crossed out with a red diagonal prohibition bar.

Style: Flat Japanese infographic design on a light background, clear numbered circles 1 and 2, purple and amber accent colours, generic student character with simple non-photographic features, educational aesthetic
Avoid (negative prompt): photographic faces, identifiable real people, real brand logos, garbled text, any lettering other than the numerals 1 and 2
${QUALITY_SUFFIX}`,
        description: "家庭で決める2つの習慣（スマホは止まってから／一時停止では足を着く）"
      }
    ]
  },
  {
    articleId: "2026-11-07-zone30plus-331-districts",
    articleSlug: "zone30plus-331-districts",
    category: "policy-update",
    title: "ゾーン30プラス 整備計画331地区",
    thumbnailPrompt: `Create a Japanese editorial illustration about a residential school route protected by area-wide speed control measures.

Scene elements (Japanese specific):
- A Japanese residential neighbourhood street with tile-roofed houses, seen from a slightly raised angle so the whole block reads as one area
- Japanese elementary school children wearing yellow safety caps and red and black randoseru backpacks, walking in a line on a green belt road edge marking
- A large numeral 30 painted on the road surface near the entrance of the zone, and a round red-bordered speed limit sign at the corner showing only the numeral 30 and nothing else (no panel or plate underneath it, no words)
- A raised hump across the road a little further on, drawn clearly as a gentle bump with the road surface rising
- A narrowing of the road made by planted kerb extensions, with a car slowing down as it approaches
- A guardrail along the footway, a crosswalk, and a diamond school zone sign showing only a pictogram of two walking children
- A crossing guard volunteer with an armband at the far corner
- Warm late autumn morning light

Mood: Reassuring and constructive - the street itself is doing the protecting. No crash, no injury, no danger depicted.
Style: Japanese manga/anime inspired editorial illustration, soft shading, clean lines, slightly illustrative map-like depth
Color palette: Warm autumn green and amber, with a purple accent to match the policy-update category colour
Avoid (negative prompt): any letters, any words, any kana or kanji, any supplementary plates or text panels under signs, any writing on signs, banners, vests or armbands, garbled text, any numerals other than 30; photographic realistic faces, identifiable real people, depiction of a crash or injury, real brand logos, text overlays
${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "zone30plus-devices",
        prompt: `Create a clean Japanese educational infographic of three panels placed side by side, each showing one physical measure used to slow cars in a residential neighbourhood. Each panel carries a plain numbered circle in its top-left corner containing only the numeral 1, 2 or 3. There is no writing anywhere else in the picture, and no caption under any panel.

Panel with the numeral 1, seen from the side: a car passes over a raised hump in the road surface, with a curved arrow showing the car rising and settling. The hump is drawn clearly as a gentle ridge across the carriageway.

Panel with the numeral 2, seen from above: a straight residential road is pinched in the middle by planted kerb build-outs on both sides, so the carriageway narrows. One car is drawn passing slowly through the narrowed point, with a thin arrow along its path.

Panel with the numeral 3, seen in perspective along the road: the entrance to the neighbourhood, where the road surface is coloured and the numeral 30 is painted large on it, with green edge strips along both sides and a plain round sign on a post.

Style: Flat Japanese infographic design on a light neutral background, clean geometric shapes, soft purple and green accent colours, generous white space, educational aesthetic
Avoid (negative prompt): any letters, any words, any captions, any headings, any panel titles, any writing of any kind in any language except the numerals 1, 2 and 3 inside the corner circles and the numeral 30 painted on the road; photographic faces; identifiable real people; real brand logos; garbled text
${QUALITY_SUFFIX}`,
        description: "ゾーン30プラスの物理的な装置（ハンプ／狭さく／カラー舗装と区域の入口）"
      },
      {
        id: "zone-vs-legal-speed",
        prompt: `Create a clean Japanese educational illustration contrasting two residential neighbourhoods seen as two simple isometric blocks placed side by side, with a thin vertical divider between them. There is no writing anywhere in the picture: the difference is shown entirely through what is drawn.

Left block, soft purple tint: round red-bordered speed limit signs showing the numeral 30 stand at two street entrances. The numeral 30 is also painted large on the road surface. The road has raised humps drawn as gentle ridges, and narrowed points where planted kerb build-outs pinch the carriageway. A magnifying glass pictogram in the upper left corner enlarges one of the round signs. Low Japanese houses, small trees and a few parked cars.

Right block, neutral grey tint: the same low Japanese houses, small trees, low walls and parked cars along one plain grey road with no markings, no humps, no narrowed points, no signposts and no signs.

Style: Flat Japanese infographic illustration, isometric view, clean lines, soft shading, purple on the left and neutral grey on the right, educational aesthetic. The upper part of both halves is empty background: no titles, no headings, no captions above or below either block.
Avoid (negative prompt): any letters, any words, any captions, any headings, any annotations, any leader-line notes, any signage wording, any writing of any kind in any language except the numeral 30 where it appears on the signs and the road surface; on the right block, any sign, signpost, red circle, diagonal stroke, prohibition or no-entry symbol; any titles or headings above the blocks; any English words; photographic faces; identifiable real people; real brand logos; garbled text
${QUALITY_SUFFIX}`,
        description: "ゾーン30プラス（区域規制・標識あり・装置あり）と生活道路の法定速度30km/h（全国一律・新しい標識は立たない）の違い"
      }
    ]
  },
  {
    articleId: "2026-09-11-autumn-campaign-bicycle-rules",
    articleSlug: "autumn-campaign-bicycle-rules",
    category: "policy-update",
    title: "秋の交通安全運動と自転車のルール",
    thumbnailPrompt: `Create a Japanese editorial illustration about bicycle safety during the autumn national traffic safety campaign.

Scene elements (Japanese specific):
- A Japanese junior high / high school student in a school uniform riding a bicycle to school, wearing a properly fitted bicycle helmet with the chin strap fastened
- The student has one foot down at a stop line, looking right and left at a blind residential intersection
- Japanese residential street in early autumn, a "とまれ" style stop marking painted on the road surface, a school zone sign and a green belt road edge marking
- A crossing guard volunteer with an armband standing at the corner in the background
- Warm early autumn morning light, ginkgo and maple leaves starting to turn

Mood: Calm, positive and instructive; the helmet and the foot-down stop are the hero elements. Not frightening, no crash depicted.
Style: Japanese manga/anime inspired editorial illustration, soft shading, clean lines
Color palette: Autumn amber and warm green, with a purple accent to match the policy-update category colour
Avoid (negative prompt): photographic realistic faces, identifiable real people, depiction of a crash or injury, real brand logos, police enforcement imagery that looks punitive, text overlays
${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "helmet-three-checks",
        prompt: `Create a clean Japanese educational infographic showing the three checkpoints for a child's bicycle helmet, as three numbered panels side by side.

PANEL 1 - FIT: a side view of a child's head wearing a helmet positioned correctly so the forehead is covered, with a small curved arrow showing that the helmet should not rock back and forth. A faded "wrong" ghost version tilted back on the head sits behind it for contrast.
PANEL 2 - CHIN STRAP: a close-up of the jaw and chin strap, with one or two fingers shown fitting in the gap between the strap and the chin, indicating the correct tightness.
PANEL 3 - DAMAGE AND AGE: a helmet shown at an angle with a small crack highlighted on the shell and a magnifying glass over an inner label area, indicating checking the manufacture date and expiry.

Style: Flat Japanese infographic design on a light neutral background, clear numbered circles 1, 2 and 3, purple and amber accent colours, educational aesthetic, generic child character with simple non-photographic features
Avoid (negative prompt): photographic faces, identifiable real people, real brand logos, garbled text, any lettering other than the numerals 1, 2 and 3
${QUALITY_SUFFIX}`,
        description: "ヘルメットの3点チェック（サイズ／あごひも／傷・使用年数）"
      },
      {
        id: "age-rule-tokutei-kogata",
        prompt: `Create a clear Japanese educational infographic explaining the age rule for 特定小型原動機付自転車 (a standing electric kick scooter class that needs no driving licence in Japan).

Layout: a single horizontal age axis split into two zones by a bold vertical divider labelled with the numeral 16.

LEFT ZONE (under 16): a standing electric kick scooter drawn inside a red prohibition circle with a diagonal bar. Beside it, a second small red prohibition symbol over a simple icon of an adult hand passing the scooter to a smaller child, to show that lending, buying or giving one to an under-16 is also prohibited.
RIGHT ZONE (16 and over): the same scooter drawn normally in a calm green-tinted zone, with a helmet icon beside it.

Style: Flat Japanese infographic design on a light background, bold red for the prohibited side and muted green for the permitted side, clean geometric shapes, educational aesthetic
Avoid (negative prompt): photographic faces, identifiable real people, real brand logos, garbled text, any lettering other than the numeral 16
${QUALITY_SUFFIX}`,
        description: "特定小型原動機付自転車の年齢ルール（16歳未満は運転禁止・提供も禁止）"
      }
    ]
  },
  {
    articleId: "2026-02-06-chikushino-accident",
    articleSlug: "chikushino-accident",
    category: "accident-news",
    title: "対策済み通学路でも事故発生",
    thumbnailPrompt: `Create an illustration depicting a Japanese elementary school commute scene with safety concerns.

Scene elements (Japanese specific):
- Japanese residential neighborhood (住宅街) with traditional tile-roofed houses
- Elementary school children wearing yellow safety caps (黄色い帽子) and carrying red/black randoseru backpacks (ランドセル)
- A marked crosswalk (横断歩道) on a narrow Japanese street
- Green safety fence/guardrail (ガードレール) along the sidewalk
- A "School Zone" warning sign (スクールゾーン標識) - yellow diamond shape
- Green belt road marking (グリーンベルト) on pavement edge
- A parked car suggesting the danger of blind spots

Mood: Slightly concerning atmosphere showing potential danger despite safety measures
Style: Japanese manga/anime inspired illustration with soft shading, suitable for educational content
Color palette: Warm earth tones, yellow safety accents, soft morning light
${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "hard-vs-soft",
        prompt: `Create a Japanese-style educational infographic comparing safety measures for school routes.

LEFT SIDE - ハード対策 (Physical Infrastructure):
- Guardrail/safety fence icon (ガードレール)
- Traffic signal with pedestrian light (信号機)
- Green belt pavement marking (グリーンベルト)
- Speed bump illustration
- Zone 30 speed limit sign
Background: Cool blue gradient

RIGHT SIDE - ソフト対策 (Human-based Solutions):
- Elderly volunteer with yellow flag (見守りボランティア)
- Crossing guard lady in green uniform (緑のおばさん)
- Parent walking with child carrying randoseru
- Community watch symbol (地域の目)
- Safety education illustration
Background: Warm green gradient

Style: Clean Japanese infographic design, friendly icons, educational aesthetic
Divided layout with clear comparison
${QUALITY_SUFFIX}`,
        description: "ハード対策とソフト対策の比較図"
      }
    ]
  },
  {
    articleId: "2026-02-06-school-route-safety-statistics",
    articleSlug: "school-route-safety-statistics",
    category: "danger-ranking",
    title: "小1の事故リスクは6年生の2.9倍",
    thumbnailPrompt: `Create an illustration showing Japanese first-grade elementary school student safety awareness.

Scene elements:
- A small Japanese first-grade student (小学1年生) wearing:
  - Yellow safety cap (黄色い帽子)
  - Red or black randoseru backpack (ランドセル)
  - Standing at a crosswalk looking uncertain
- Larger figure of a 6th grader (6年生) shown for size comparison
- Japanese street crossing scene with zebra crossing
- Visual indicator showing "2.9x risk" concept (small child = more vulnerable)
- Warm, protective mood with slight concern undertone

Style: Soft Japanese illustration style, anime-inspired but educational
Focus: Size difference between grades, vulnerability of young children
Color palette: Warm yellows, soft oranges for caution, protective green accents
${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "grade-comparison",
        prompt: `Create a Japanese educational illustration showing elementary school students by grade with risk indicators.

Visual layout:
- 6 Japanese elementary school children standing in a row
- Each child represents grades 1-6 (1年生〜6年生)
- Size progression from small (1st grade) to tall (6th grade)
- All wearing yellow safety caps and randoseru backpacks
- Color-coded risk indicators above each child:
  - 1st grade: Large red/orange warning circle
  - Gradually decreasing to small green circle for 6th grade
- Japanese labels: 1年生, 2年生, 3年生, 4年生, 5年生, 6年生

Style: Cute Japanese educational illustration, friendly and approachable
Background: Soft gradient, school-themed
Mood: Educational, highlighting age-related vulnerability
${QUALITY_SUFFIX}`,
        description: "学年別事故リスク比較チャート"
      },
      {
        id: "progress-circle",
        prompt: `Create a Japanese-style infographic showing 91% safety progress achievement.

Main elements:
- Large circular progress indicator (donut chart style)
- 91% segment in bright green (達成 - achieved)
- 9% segment in light gray (残り - remaining)
- Center area with a shield or checkmark symbol
- Small Japanese elementary school themed icons around (randoseru, yellow cap)
- Clean, professional Japanese infographic design

Visual style:
- Bold, clear progress ring
- Soft shadows for depth
- Celebratory but professional mood
- Suitable for Japanese government/education reports

Color palette: Green for success, gray for remaining, white background
${QUALITY_SUFFIX}`,
        description: "通学路安全対策91%完了の進捗表示"
      }
    ]
  },
  {
    articleId: "2026-02-06-nagara-mimamori-guide",
    articleSlug: "nagara-mimamori-guide",
    category: "volunteer-activity",
    title: "ながら見守りのすすめ",
    thumbnailPrompt: `Create a warm Japanese community scene showing "ながら見守り" (while-doing watching) activities.

Scene elements:
- Japanese residential neighborhood (日本の住宅街) with traditional houses
- Morning golden hour lighting
- Elementary school children walking to school with yellow caps and randoseru

Community members doing daily activities while watching children:
- Elderly Japanese woman (おばあちゃん) watering garden plants
- Man walking a Shiba Inu dog
- Person sweeping the front of their house
- Neighbor greeting children with a wave

Japanese specific elements:
- Narrow residential street typical of Japan
- Small gardens with potted plants
- Yellow school zone signs
- Warm, safe community atmosphere

Style: Warm Japanese slice-of-life illustration, soft watercolor-like aesthetic
Color palette: Warm earth tones, soft greens, morning sunlight gold
Mood: Community warmth, gentle protection, everyday kindness
${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "nagara-examples",
        prompt: `Create a Japanese illustration showing 4 examples of "ながら見守り" activities in a 2x2 grid.

Grid layout with 4 scenes:

TOP LEFT - 犬の散歩 (Dog Walking):
- Japanese person walking a Shiba Inu
- Morning neighborhood scene
- Soft green background

TOP RIGHT - 買い物帰り (Shopping):
- Person with エコバッグ shopping bags
- Passing by school children
- Warm orange background

BOTTOM LEFT - 庭の水やり (Gardening):
- Elderly person watering plants in garden
- Watching children walk by
- Pink/coral background

BOTTOM RIGHT - ジョギング (Jogging):
- Person jogging in the neighborhood
- Wearing reflective gear
- Light blue background

Each scene shows interaction with school children (yellow caps, randoseru)
Style: Cute Japanese illustration, warm and friendly
Consistent design language across all 4 panels
${QUALITY_SUFFIX}`,
        description: "ながら見守りの4つの例"
      },
      {
        id: "hachimitsu-jiman",
        prompt: `Create a Japanese children's safety education illustration for "はちみつじまん" mnemonic.

Visual layout - 7 icons with Japanese hiragana characters:

は - 話しかけてくる (Approaches to talk):
- Suspicious adult figure with speech bubble
- Child looking uncertain

ち - 近づいてくる (Comes too close):
- Figure stepping into personal space
- Warning indicator

み - 見つめてくる (Stares at you):
- Eyes watching symbol
- Uncomfortable feeling

つ - ついてくる (Follows you):
- Footsteps following
- Shadow behind child

じ - 車に乗せようとする (Tries to get in car):
- Car with open door
- Warning symbol

ま - 待っている (Waiting/lurking):
- Figure hiding behind object
- Suspicious behavior

ん - 逃げる！(Run away):
- Child running to safety
- Safe destination (こども110番の家)

Style: Bright, child-friendly Japanese educational illustration
Clear icons with Japanese text labels
Suitable for elementary school safety education
Color palette: Bright colors, red for danger, green for safety
${QUALITY_SUFFIX}`,
        description: "防犯合言葉「はちみつじまん」"
      }
    ]
  },
  {
    articleId: "2026-03-15-bicycle-blue-ticket",
    articleSlug: "bicycle-blue-ticket",
    category: "policy-update",
    title: "自転車青切符制度",
    thumbnailPrompt: `Create a Japanese educational illustration about bicycle traffic rules for middle and high school students.

Scene elements:
- Japanese middle/high school student (16+ years old) riding a bicycle on a school commute route
- Wearing school uniform (gakuran or blazer), school bag on back
- A police officer issuing a traffic violation ticket (青切符) - blue colored slip
- Japanese street scene with bicycle lane markings
- Warning signs visible: no smartphone while riding, stop signs, signal lights
- Other students watching and learning from the scene

Key visual elements:
- A blue ticket/slip (青切符) prominently displayed
- Bicycle with proper safety equipment (light, reflector)
- Japanese road markings and signs
- School route environment

Style: Clear Japanese editorial illustration, slightly serious but educational tone
Color palette: Blue accents (for 青切符), school uniform colors, Japanese street elements
Mood: Informational, slightly cautionary
${QUALITY_SUFFIX}`,
    contentImages: []
  },
  {
    articleId: "2026-03-15-30kmh-speed-limit",
    articleSlug: "30kmh-speed-limit",
    category: "policy-update",
    title: "生活道路30km/h制限",
    thumbnailPrompt: `Create a Japanese illustration showing a residential street with a new 30km/h speed limit sign.

Scene elements:
- Narrow Japanese residential street (生活道路) in a suburban neighborhood
- A prominent new speed limit sign showing "30" in a red circle
- Japanese elementary school children (yellow caps, randoseru) walking safely on the sidewalk
- Cars driving slowly past, respecting the new speed limit
- Traditional Japanese houses lining both sides of the street
- Green belt markings (グリーンベルト) on the road edge
- Before/after implication: safe walking environment

Visual contrast element:
- Show the "30" speed limit sign as the focal point
- Children feeling safe on the pavement
- Peaceful residential atmosphere

Style: Warm Japanese neighborhood illustration, slice-of-life aesthetic
Color palette: Warm residential tones, red speed limit sign, yellow safety accents
Mood: Safe, protective, community-oriented
${QUALITY_SUFFIX}`,
    contentImages: []
  },
  {
    articleId: "2026-03-15-ai-camera-kakogawa",
    articleSlug: "ai-camera-kakogawa",
    category: "safety-tips",
    title: "加古川市高度化見守りカメラ",
    thumbnailPrompt: `Create a Japanese illustration showing Kakogawa city's school-route safety camera program.

Scene elements:
- A neighborhood map or streetscape suggesting roughly 1,500 watch-over camera locations across the city
- One highlighted advanced safety camera mounted on a pole in a Japanese neighborhood
- The advanced camera has a glowing blue/cyan indicator light suggesting smart detection features
- Japanese elementary school children (yellow safety caps, randoseru) walking safely below
- Semi-transparent digital overlay showing AI detection:
  - Sound wave indicator (for audio detection)
  - Car proximity alert visual
- Japanese residential street in Kakogawa city style
- Community safety atmosphere

Technology visualization:
- Futuristic but approachable advanced camera design
- Small label suggesting "150台の高度化見守りカメラ"
- Warning speaker/rotating light system on the pole

Style: Japanese technology + safety illustration, clean tech aesthetic meets warm community feel
Color palette: Tech blue/cyan for AI elements, warm tones for neighborhood, yellow for children
Mood: Protected, technologically advanced, community safety
${QUALITY_SUFFIX}`,
    contentImages: []
  },
  {
    articleId: "2026-03-15-suspicious-person-statistics",
    articleSlug: "suspicious-person-statistics",
    category: "safety-tips",
    title: "声かけ事案の時間帯統計と対策",
    thumbnailPrompt: `Create a Japanese safety awareness illustration about suspicious-approach prevention during school commute hours.

Scene elements:
- Japanese elementary school children walking home in the afternoon around 3pm (warm light)
- Children walking in a group (group safety concept)
- A "子ども110番の家" (Child 110 emergency house) visible with its yellow triangle sign
- Statistical visualization overlay:
  - Clock showing 3PM with warning indicator
  - Shield symbol showing protection
- Defense action: children running toward safety/adult
- Bright prevention buzzer (防犯ブザー) on a randoseru strap

Key safety message visual elements:
- Group walking = safer
- 子ども110番の家 as a refuge
- Afternoon warning time (15時台)

Style: Clear Japanese safety education illustration, serious but not frightening
Color palette: Afternoon warm orange light, warning yellows, safe greens
Mood: Alert but empowering, children as active participants in their own safety
${QUALITY_SUFFIX}`,
    contentImages: []
  },
  {
    articleId: "2026-05-01-spring-traffic-safety-2026",
    articleSlug: "spring-traffic-safety-2026",
    category: "policy-update",
    title: "令和8年春の全国交通安全運動",
    thumbnailPrompt: `Create a Japanese illustration depicting the spring nationwide traffic safety campaign focused on protecting school-route pedestrians.

Scene elements:
- Spring morning Japanese residential street with cherry blossoms (桜) in soft bloom
- Group of Japanese elementary school children with yellow safety caps (黄色い帽子) and randoseru backpacks (ランドセル) walking in line
- A police officer (warm, friendly appearance) holding a traffic safety flag at a crosswalk
- A "横断中" (crossing in progress) flag/sign held by a school crossing guard
- Yellow campaign banner reading "春の全国交通安全運動" visible on a street pole
- Cars stopped politely at the crosswalk, drivers visibly attentive
- Sun rays through cherry blossom petals, gentle morning light
- Street zone signage suggesting school zone (スクールゾーン)

Key visual elements:
- Cherry blossoms = spring season
- Yellow safety hat = elementary student commute
- Police officer + guard = enforcement and community presence
- Stopped car = pedestrian-priority message

Style: Warm Japanese editorial illustration, hopeful and protective tone
Color palette: Soft pink (cherry blossoms), yellow safety accents, traffic safety green
Mood: Community-supported, safe new school year, springtime hope
${QUALITY_SUFFIX}`,
    contentImages: []
  },
  {
    articleId: "2026-05-01-zone30plus-model-areas",
    articleSlug: "zone30plus-model-areas",
    category: "policy-update",
    title: "ゾーン30プラス モデル地域65箇所",
    thumbnailPrompt: `Create a Japanese illustration showing the "Zone 30 Plus" school-route safety infrastructure on residential streets.

Scene elements:
- Japanese residential neighborhood centered around a small elementary school
- A clear "30" speed limit road sign (red circle) prominently displayed
- A speed hump (ハンプ) visible on the road surface as a slight rise
- Road narrowing structure (狭さく / chicane) with planters
- Colored pavement marking (カラー舗装) in green/red along pedestrian edges
- Large painted "30" number on the road surface
- Group of Japanese elementary school children (yellow caps, randoseru) walking safely on the colored sidewalk
- Slow-moving cars respecting the speed limit
- Faint overlay map or area boundary suggesting "面的対策エリア" (area-wide safety zone)
- Modern, well-maintained Japanese street design

Key visual elements:
- "30" speed sign and road marking = legal speed regulation
- Hump + chicane + colored pavement = physical speed enforcement
- Children walking safely = the goal of the program
- Area boundary overlay = "面" (area-wide) concept

Style: Modern Japanese infographic-style illustration with clear architectural detail
Color palette: Cool blue-green for safety infrastructure, warm yellow for children, red speed sign accent
Mood: Engineered safety, community-focused, forward-looking
${QUALITY_SUFFIX}`,
    contentImages: []
  },
  {
    articleId: "2026-05-03-first-grader-may-peak",
    articleSlug: "first-grader-may-peak",
    category: "safety-tips",
    title: "「魔の7歳」5月の事故ピーク——親子で点検したい通学路",
    thumbnailPrompt: `Create a warm, emotionally engaging Japanese illustration showing a parent and a first-grade child walking through their school route together for a safety check after Golden Week.

Scene elements (Japanese specific):
- A Japanese mother (or father) walking hand-in-hand with a small first-grade boy or girl
- The child wears the bright yellow safety cap (黄色い帽子) and a red randoseru backpack — a freshly-enrolled first-grader (新1年生)
- The parent points gently toward a marked crosswalk (横断歩道) with a school zone sign (スクールゾーン) in soft focus
- Late-spring residential neighborhood (5月 / May): fresh green leaves on cherry trees (the petals already fallen), bright clear sky, soft warm sunlight
- A "止まれ" (stop) sign visible on a side street
- A "子ども110番の家" (child safety help-house) yellow triangular sign visible on a nearby home
- A green belt road marking (グリーンベルト) along the pedestrian edge
- A friendly community atmosphere — perhaps a neighbor watering plants in the background
- The composition emphasizes the parent-child connection and the act of "checking together"

Key visual themes:
- Parent + child = "親子で点検" (checking together)
- Yellow cap + small randoseru = vulnerable first-grader, "魔の7歳"
- Bright fresh-green spring scene = May timing, post Golden Week
- Crosswalk + stop sign + safety markers = the 5 danger points being checked
- "Child 110-ban" sign = emergency safe haven awareness

Mood: Warm, caring, hopeful — a tender but purposeful moment between parent and child
Style: Soft Japanese editorial illustration with anime/manga inspired warmth, gentle shading, child-friendly aesthetic
Color palette: Bright spring greens, soft yellow safety accents, warm sunlight, soft pastel blues for sky
${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "may-peak-chart",
        prompt: `Create a clean, friendly Japanese-style infographic showing the seasonal peak of first-grade traffic accidents.

Layout:
- A horizontal bar chart titled "新1年生の歩行中事故 月別死者・重傷者数" (Monthly deaths/serious injuries of first-graders walking)
- Bars for: 4月 (April) showing 49人, 5月 (May) showing 63人 (highlighted in red as the peak)
- Annotation: "5月中旬〜下旬が第1のピーク" (Mid-to-late May is the first peak) with an arrow
- Subtitle: "出典: 警察庁分析資料" (Source: National Police Agency analysis)
- A small icon of a yellow-cap elementary first-grader walking with a randoseru in the corner
- A small caution triangle symbol next to the May bar

Visual emphasis:
- Use red/orange for the May (peak) bar to signal danger
- Use blue/teal for the April bar (lower)
- Clean grid background, white space, modern infographic style
- Japanese typography that is clearly readable

Style: Clean Japanese editorial infographic, educational and parent-friendly
Color palette: Red/orange peak accent, blue/teal baseline, soft cream background
Mood: Informative, slightly cautionary, easy to understand at a glance
${QUALITY_SUFFIX}`,
        description: "新1年生の月別事故ピーク（4月→5月）の比較グラフ"
      },
      {
        id: "five-checkpoints",
        prompt: `Create a Japanese-style educational infographic showing 5 dangerous points to check along a school route. NO title text in the image — captions are the only Japanese text.

Layout: A clean 2x3 grid of 6 tiles total. The TOP-LEFT tile is decorative only (no text), showing a parent and child silhouette walking together with a small magnifying glass icon. The other 5 tiles each show one numbered danger point.

Tile 1 (top-middle): Number "1" in a circle. Illustration of a Japanese residential corner blocked by a high wall and a parked white car. A small child in a yellow safety cap stands at the corner, hand raised, unable to see oncoming traffic. Caption below the illustration: "見通しの悪い交差点"

Tile 2 (top-right): Number "2" in a circle. Illustration of a quiet Japanese residential street WITHOUT a crosswalk. A child stands cautiously at the curb. Caption below: "横断歩道のない道路"

Tile 3 (bottom-left): Number "3" in a circle. Illustration of a child running excitedly out of a park gate or in front of a friend's house. Caption below: "飛び出し危険ゾーン"

Tile 4 (bottom-middle): Number "4" in a circle. Illustration of a narrow Japanese alleyway without sidewalks, with a large red X mark over it. Caption below: "抜け道・通学路外ルート"

Tile 5 (bottom-right): Number "5" in a circle. Illustration of a Japanese home with a clear bright-yellow triangular "子ども110番の家" plate mounted on the gate. Caption below: "子ども110番の家"

CRITICAL TEXT REQUIREMENTS:
- Render ONLY the 5 captions listed above, exactly as written, with NO title or extra Japanese text anywhere on the image.
- Numbers 1〜5 in small circles only — no other numerals.
- Do NOT add any banner text, headline text, or extra phrases. The grid should be clean.

Style: Clean, friendly Japanese infographic with simple flat illustrations, gentle outlines
Color palette: Soft pastel cream background with warm orange/red accents for danger points, green for safety, bright yellow for the help-house plate
Mood: Practical, parent-friendly, easy to understand at a glance
${QUALITY_SUFFIX}`,
        description: "通学路で親子で点検したい5つの危険ポイントの図解"
      }
    ]
  },
  {
    articleId: "2026-07-05-bicycle-blue-ticket-one-month-report",
    articleSlug: "bicycle-blue-ticket-one-month-report",
    category: "policy-update",
    title: "自転車青切符 施行1か月・暫定値（一時不停止40%・ながらスマホ33%）",
    thumbnailPrompt: `Create a Japanese editorial illustration continuing the visual world of the earlier 青切符 (blue traffic ticket) explainer article, showing a calm, reassuring one-month policy-update scene — NOT a violation or accident scene.

Scene elements:
- Two Japanese middle/high school students (16+ years old), wearing school uniforms (gakuran or blazer, same visual world as the previous article), riding bicycles on their school commute
- Both students wear properly fastened bicycle safety helmets (自転車用ヘルメット) — clearly visible, correctly worn
- They are stopped calmly with one foot down at a painted stop line (一時停止線) at a quiet residential intersection (住宅街の交差点), heads turned to look both ways before proceeding — a peaceful, rule-following, everyday moment
- A small "止まれ" (STOP) road sign and stop-line road marking are visible at the intersection corner
- Ordinary Japanese residential houses line both sides of the quiet street, soft morning light, no other vehicles nearby
- Bicycles have visible safety equipment (front light, reflector); no smartphone in either student's hand

Corner stamp badge (top-right corner of the frame):
- A small circular or rectangular ink-stamp-style badge overlaid in the corner, resembling an official Japanese hanko/rubber-stamp seal, textured like real stamp ink, slightly rotated as a genuine stamp would be
- Ink color: deep indigo-blue or vermillion-red
- The badge contains ONLY the Japanese text "施行1か月" on the first line and "暫定値" on the second line — exactly these two short lines, nothing else
- Do not render any other text, caption, or banner anywhere else in the image

Mood: calm, reassuring, educational — celebrating correct, compliant behavior, not fear-based messaging
Style: Clear Japanese editorial illustration, same art direction as the original 青切符 explainer (soft cel-shading, clean line work), slightly serious but approachable tone
Color palette: Blue accents referencing 青切符 (blue ticket), a soft violet/purple undertone for the policy-update category, warm neutral street tones, deep red or indigo for the stamp ink only

Strictly avoid (negative prompt): collision or near-miss imagery, a bicycle falling or a rider on the ground, scattered belongings, ambulance or police emergency lights, any frightening or violent imagery, realistic/identifiable human faces, real bicycle or phone brand logos, any recreation of a real accident scene, any text other than the two specified stamp lines, watermarks or signatures.
${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "violation-breakdown",
        prompt: `Create a clean Japanese-style editorial infographic showing a horizontal bar chart of bicycle blue-ticket violation categories during the first month after enforcement began.

Layout:
- Title text at top: "自転車青切符 施行1か月間の違反内訳"
- Subtitle directly below the title, smaller text: "暫定値（2026年5月14日公表・施行後1か月間）"
- A horizontal bar chart with exactly 6 bars, longest at top, ordered by size, each bar labeled with its Japanese category name, count, and percentage:
  1. "指定場所一時不停止" — 846件 — 40%
  2. "携帯電話使用等（ながらスマホ）" — 713件 — 33%
  3. "信号無視" — 298件 — 14%
  4. "しゃ断踏切立入" — 156件 — 7%
  5. "通行区分違反（右側通行）" — 63件 — 3%
  6. "その他" — 71件 — 3%
- Bars 1 and 2 (指定場所一時不停止 and ながらスマホ) rendered in a warm caution color (orange/amber) since together they exceed 70% of all cases; bars 3-6 rendered in a cooler neutral blue/gray tone
- Small footer text at the bottom: "出典: 警察庁交通局交通企画課"
- A small simple icon of a stop-line/crosswalk near bar 1, and a small simple smartphone icon near bar 2, both flat and minimal (no faces, no brand logos)

CRITICAL TEXT REQUIREMENTS:
- Render ONLY the Japanese text listed above (title, subtitle, 6 category labels with their exact counts and percentages, and the footer source line) — no additional text, no extra captions, no invented numbers
- Numbers and percentages must exactly match: 846件/40%, 713件/33%, 298件/14%, 156件/7%, 63件/3%, 71件/3%
- Do not omit the "暫定値" (provisional figure) subtitle — it must be clearly legible

Style: Clean modern Japanese flat-design infographic, professional and trustworthy, high contrast for readability, generous white space, grid-aligned bars
Color palette: Warm amber/orange for the top two caution categories, cool blue/gray for the remaining categories, soft violet accent for policy-update branding, white/cream background
Mood: Informative, neutral, trustworthy — a factual government-style data report, not alarming

Strictly avoid (negative prompt): realistic or identifiable human faces, real accident scene recreation, real brand logos (phone brands, bicycle brands, police insignia), watermarks or signatures, any numbers or labels other than the ones specified above, 3D photorealistic rendering (must stay flat infographic style).
${QUALITY_SUFFIX}`,
        description: "施行1か月間の違反内訳（暫定値）の割合グラフ"
      }
    ]
  },
  {
    articleId: "2026-07-05-sendai-suspicious-person-incident",
    articleSlug: "sendai-suspicious-person-incident",
    category: "accident-news",
    title: "仙台・下校中の声かけ事案から親子で備える",
    thumbnailPrompt: `Create a Japanese safety-awareness editorial illustration about children returning home safely from school.

Scene elements (abstract, no incident or physical contact):
- A quiet Japanese residential street in Sendai at late-afternoon, with gentle hills in the distance
- Two elementary school children in yellow safety caps and randoseru backpacks walking together, seen from behind
- A clearly visible child-safe refuge sign and a bright local shop ahead, suggesting where to seek help
- A small safety buzzer attached to one backpack and an adult community volunteer in the background
- Warm light and a calm, empowering mood that emphasizes preparation and getting to a safe place

Strict rules:
- Do not depict a suspect, physical contact, injury, or fear
- No legible text, letters, numbers, watermarks, or signatures

Style: Warm Japanese editorial illustration, suitable for a family safety magazine
Color palette: Soft late-afternoon amber, safe greens, and yellow safety accents
${QUALITY_SUFFIX}`,
    contentImages: []
  },
  {
    articleId: "2026-07-05-summer-break-safety-2026",
    articleSlug: "summer-break-safety-2026",
    category: "safety-tips",
    title: "夏休み前に守る、熱中症・転落・水難の3つの対策",
    thumbnailPrompt: `Create a bright, hopeful Japanese illustration of a family preparing for a safe summer break, set on a sunny elementary school commute route just before summer vacation begins.

Scene elements (Japanese specific):
- A Japanese elementary school child (低学年, first-to-third grade) wearing a bright yellow safety cap (黄色い通学帽) and carrying a red or black randoseru backpack (ランドセル)
- The child's parent (mother or father) walking beside them, smiling, helping adjust the child's water bottle strap (水筒) so it sits at an easy-to-reach angle
- A soft-sided tote or cooler bag near the parent, showing the top of a folded child-size life jacket (ライフジャケット) peeking out — packed and ready for a pool or beach trip
- A wide-brimmed sun hat or a cooling neck towel visible tucked in the child's bag pocket
- Bright blue summer sky (青空) with tall, puffy cumulonimbus clouds (入道雲) in the background
- A quiet Japanese residential school-route street with low tile-roofed houses, a marked crosswalk, and green roadside shrubs or a few sunflowers (ひまわり) in bloom
- Warm, clear midday sunlight without harsh shadows

Key visual themes:
- Preparation, not danger: parent and child are calmly getting ready together, not reacting to a hazard
- Water bottle + sun hat = heat-safety readiness
- Life jacket peeking from the bag = water-safety readiness
- Cumulonimbus clouds + bright blue sky + sunflowers = distinctly Japanese summer setting
- The mood should read as anticipation and excitement for summer, with safety folded in naturally

Mood: Bright, warm, encouraging, and forward-looking — a proactive "getting ready together" feeling, never frightening or alarming
Style: Soft Japanese anime/manga inspired editorial illustration, gentle shading, family-friendly and warm aesthetic
Color palette: Vivid summer blue sky, sunny yellow safety-cap accent, fresh green foliage, warm skin tones, soft white clouds

Avoid (negative prompt): realistic/photographic human faces, identifiable or real children, any real accident scene or depiction of a child falling/drowning/collapsing, frightening or alarming imagery, real brand logos or trademarks, visible text or signage other than generic shapes, blood or injury imagery
${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "three-risks-checklist",
        prompt: `Create a clean, friendly Japanese-style infographic table comparing three summer safety risks for elementary school children: heat stroke, falls, and water accidents. NO extra title text in the image — the captions listed below are the only Japanese text allowed.

Layout: A table-style grid with 3 rows and 2 labeled columns, plus a small icon on the left of each row. Use a soft cream or white background with generous spacing between rows so it reads clearly as a table, not a busy scene.

Row 1 — icon: a simple flat-illustration water bottle (水筒) in blue/white. Row color accent: warm orange.
- Column "起きやすい場所" (Where it happens): a small illustration of a sunny school-route street with a child walking under strong sunlight, no shade
- Column "今すぐできる行動" (What to do now): a small illustration of a water bottle placed in an easy-to-reach backpack side pocket, with a small shade/tree icon nearby
- Row label caption: "熱中症"

Row 2 — icon: a simple flat-illustration open window with a small safety lock (窓) in soft green/gray. Row color accent: soft teal.
- Column "起きやすい場所": a small illustration of a home balcony/veranda with a window, kept calm and non-alarming (no child depicted falling)
- Column "今すぐできる行動": a small illustration of a hand installing a window auxiliary lock, and moving a plant pot away from the window ledge
- Row label caption: "転落"

Row 3 — icon: a simple flat-illustration child-size life jacket (ライフジャケット) in orange/yellow. Row color accent: aqua blue.
- Column "起きやすい場所": a small illustration of a pool or river/beach setting, calm water, sunny day
- Column "今すぐできる行動": a small illustration of a child wearing a life jacket floating calmly on their back, smiling, arms out
- Row label caption: "水難"

Column headers (render exactly once at the top of the table, in Japanese): "起きやすい場所" and "今すぐできる行動". Row labels (render exactly once per row, in Japanese, in a small badge to the left of each row): "熱中症", "転落", "水難".

CRITICAL TEXT REQUIREMENTS:
- Render ONLY the 2 column headers and the 3 row labels listed above, exactly as written, with no other Japanese or English text anywhere on the image.
- Do not add extra captions, numbers, or banner text inside the illustration cells.
- Keep the table grid lines simple and thin so the layout reads clearly at a glance.

Style: Clean, warm Japanese flat-illustration infographic, soft rounded icons, gentle color blocking per row, reassuring and instructional tone — never frightening
Color palette: Soft cream background, warm orange for the heat-stroke row, soft teal/green for the falls row, aqua blue for the water-accident row, warm neutral grid lines
Mood: Calm, clear, practical — a family reference chart, not a warning poster

Avoid (negative prompt): realistic/photographic human faces, identifiable or real children, any depiction of a child mid-fall, drowning, or in visible distress, blood or injury imagery, real brand logos, frightening or alarming visual elements, extra or garbled text
${QUALITY_SUFFIX}`,
        description: "「熱中症・転落・水難」3つのリスクと対策の一覧表インフォグラフィック（起きやすい場所×今すぐできる行動、水筒・窓・ライフジャケットのアイコン付き）"
      },
      {
        id: "accident-prevention-week-calendar",
        prompt: `Create a clean, printable Japanese-style weekly calendar infographic for "こどもの事故防止週間" (Children's Accident Prevention Week), covering July 13–19, 2026, with one simple fall-prevention home-safety check assigned to each day. NO extra title text beyond what is specified below.

Layout: A 7-cell calendar grid (can be one row of 7 or two rows), one cell per day, Monday through Sunday, in chronological order. Each cell contains: the date and day-of-week label, a small flat-icon illustration representing that day's check, and one short caption line below the icon. Give each cell a soft checkbox-style corner so it reads as something a family could print and physically check off.

Day cells (render exactly as specified, in order):
1. "7/13 (月)" — icon: a balcony air-conditioner outdoor unit with an arrow pointing it away from the railing — caption: "室外機の位置を確認"
2. "7/14 (火)" — icon: a window with its lock highlighted at a high position — caption: "窓の鍵の高さを確認"
3. "7/15 (水)" — icon: a hand installing a small auxiliary window lock — caption: "補助錠を取り付ける"
4. "7/16 (木)" — icon: a window screen (網戸) with a small "do not lean" symbol — caption: "網戸に寄りかからない"
5. "7/17 (金)" — icon: a staircase handrail with a non-slip strip — caption: "階段の手すりを確認"
6. "7/18 (土)" — icon: a parent and child talking calmly near a balcony door — caption: "家族でルールを確認"
7. "7/19 (日)" — icon: a checklist with a checkmark and a small star — caption: "1週間の点検をふりかえる"

Header text (render exactly once, above the grid): "こどもの事故防止週間 7/13-7/19"

CRITICAL TEXT REQUIREMENTS:
- Render ONLY the header text, the 7 date/day labels, and the 7 captions listed above, exactly as written, with no additional Japanese or English text.
- Keep icons simple, flat, and calm — no depiction of a child mid-fall or in danger.
- Ensure all 7 day cells are visually equal in size, evenly spaced, and in correct chronological order (Mon→Sun, 7/13→7/19).

Style: Clean, friendly Japanese printable calendar design, soft pastel color blocking, gentle rounded icons, family-reference aesthetic suitable for printing and posting on a refrigerator
Color palette: Soft pastel cream/white background, warm coral or soft orange accent for checkboxes, calm blue-green for icons, no harsh red warning colors
Mood: Encouraging, practical, achievable — a gentle weekly habit tracker, not a warning poster

Avoid (negative prompt): realistic/photographic human faces, identifiable or real children, any depiction of a child falling or in danger, blood or injury imagery, real brand logos, frightening or alarming visual elements, extra or garbled text, incorrect date/day pairings
${QUALITY_SUFFIX}`,
        description: "「こどもの事故防止週間」（2026年7月13日〜19日）の1週間カレンダービジュアル。転落防止の点検項目を1日1つ配置し、保存・印刷して使える構成。"
      }
    ]
  },
  {
    articleId: "2026-07-14-gifu-mizuho-crosswalk-accident",
    articleSlug: "gifu-mizuho-crosswalk-accident",
    category: "accident-news",
    title: "信号のない横断歩道で登校中事故——自転車通学の見えない危険",
    thumbnailPrompt: `Create a calm, instructional Japanese editorial illustration showing correct, safe behavior at an unsignaled crosswalk — NOT a collision or accident scene.

Scene elements (Japanese specific):
- A Japanese middle-school student (中学生, roughly 12-13 years old) on a bicycle, wearing a properly fastened bicycle helmet (自転車用ヘルメット) and a school uniform
- The student has come to a complete stop with one foot down at a marked crosswalk that has NO traffic signal (信号機のない横断歩道), turning their head to look both left and right before proceeding
- A white stop-line road marking (停止線) is visible on the pavement at the crosswalk
- A small "横断歩道" (crosswalk) diamond-shaped road sign is visible nearby, but no traffic signal light is present anywhere in the scene
- Quiet Japanese residential street lined with low tile-roofed houses, soft early morning light suggesting a school-commute hour
- No other vehicles are dangerously close; if a car is shown, it is stopped calmly and courteously well before the crosswalk
- This is a single full-bleed illustrated scene only — NOT a magazine page, book spread, or app screen layout

Mood: calm, careful, instructional — modeling correct safety behavior, not fear-based messaging
Style: Same soft Japanese editorial illustration style used across the SAFE MAGAZINE series (gentle cel-shading, clean line work), slightly serious but reassuring tone
Color palette: Warm morning light, red accent for the accident-news category used sparingly (e.g. a small warning-triangle icon), soft neutral street tones

CRITICAL TEXT REQUIREMENTS: Do NOT render any Japanese or English text anywhere in the image — no speech bubbles, no callout labels, no sidebar text, no page numbers, no category chips, no UI chrome, no signage text except the plain visual shape of a small blue "crosswalk ahead" pictogram sign (no legible words on it) and a plain white stop-line road marking with no text. The image must be a single clean illustrated scene with zero legible text of any kind.

Strictly avoid (negative prompt): any text, labels, captions, speech bubbles, sidebar panels, page numbers, or UI chrome of any kind; any collision, near-miss, or impact imagery, a bicycle falling or a rider on the ground, scattered belongings, ambulance or emergency lights, blood or injury imagery, realistic/identifiable human faces, real brand logos, any recreation of a real accident scene, watermarks or signatures.
${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "no-signal-crossing-steps",
        prompt: `Create a clean Japanese-style educational infographic showing 3 numbered steps for safely crossing an unsignaled crosswalk on a bicycle. NO extra title text beyond what is specified below.

Layout: 3 horizontal panels in sequence, left to right, each with a large numbered circle (1, 2, 3) and a short caption beneath the illustration.

Panel 1: Number "1" in a circle. Illustration of a student stopping the bicycle completely at a white stop-line, one foot on the ground. Caption: "止まる"

Panel 2: Number "2" in a circle. Illustration of the same student turning their head to look left and right, small motion-arc lines indicating the head turn. Caption: "左右を確認する"

Panel 3: Number "3" in a circle. Illustration of the student walking the bicycle across the crosswalk on foot (pushing it by the handlebars) rather than riding. Caption: "押して渡る"

Header text (render exactly once, above the 3 panels): "信号のない横断歩道の渡り方"

CRITICAL TEXT REQUIREMENTS:
- Render ONLY the header text and the 3 numbered captions listed above, exactly as written, with no additional Japanese or English text.
- Keep the illustrations simple, flat, and calm.

Style: Clean, friendly Japanese infographic, soft rounded icons, gentle color blocking, instructional and reassuring tone
Color palette: Soft cream background, warm orange accents for the numbered circles, calm blue-green for the bicycle and figures

Avoid (negative prompt): realistic/photographic human faces, identifiable children, any depiction of collision or falling, blood or injury imagery, real brand logos, extra or garbled text.
${QUALITY_SUFFIX}`,
        description: "信号のない横断歩道の渡り方3ステップ（止まる・左右確認・押して渡る）"
      }
    ]
  },
  {
    articleId: "2026-07-14-otta-iot-mimamori-kawachinagano",
    articleSlug: "otta-iot-mimamori-kawachinagano",
    category: "safety-tips",
    title: "IoT見守り端末を全13校に無償配布——通過記録の仕組み",
    thumbnailPrompt: `Create a warm, reassuring Japanese community illustration showing an IoT watch-over tag system for elementary school children — a passage-log style system, NOT a real-time GPS tracking map.

Scene elements (Japanese specific):
- A small IoT tag/device clipped to the strap of a Japanese elementary school child's randoseru backpack, shown as a small friendly rounded device with a soft glowing indicator (no visible text or logo on the device itself)
- A neighborhood utility pole or small standalone post fitted with a beacon unit (a simple rounded box with a soft blue glow), installed along a quiet Japanese residential school-route street (no visible text or logo on the beacon itself)
- A parent figure (silhouette or non-identifiable) holding a smartphone that shows a simple list-style history screen with a few plain checkmark icons and short blank-looking line placeholders — explicitly a log/list shape, not a live moving dot on a map, and without needing to render legible Japanese words on the screen
- Japanese elementary school children (yellow safety caps, randoseru) walking past the watch-over spot on their way to school
- Warm morning light, low tile-roofed houses, a friendly community atmosphere
- This is a single full-bleed illustrated scene only — NOT a magazine page, book spread, or app screen mockup with UI chrome

Key visual themes:
- Small wearable tag + fixed beacon post = passage-detection technology (not continuous GPS tracking)
- Smartphone showing a checklist/history shape, not a live tracking dot = accurately represents "passage record" not "real-time location"
- Warm, community-oriented mood, technology quietly supporting existing "ながら見守り" style community watching

Style: Soft Japanese editorial illustration, same warm family-friendly aesthetic as the rest of the SAFE MAGAZINE series, clean tech elements blended into a cozy neighborhood scene
Color palette: Soft blue/cyan for the tech elements (tag, beacon, app), warm neighborhood tones, yellow safety-cap accent, blue accent for the safety-tips category

CRITICAL TEXT REQUIREMENTS: Do NOT render any legible Japanese or English text, labels, or logos anywhere in the image — no callout labels pointing at the tag or beacon, no captions, no sidebar text, no page numbers, no brand names. Represent the tag, beacon, and phone screen purely through shape, color, and icon symbols with zero legible words.

Strictly avoid (negative prompt): any text, labels, captions, callouts, or logos of any kind; realistic/identifiable human faces, a live real-time GPS dot moving on a map, real brand logos, frightening or alarming imagery, watermarks or signatures.
${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "mimamori-tag-how-it-works",
        prompt: `Create a clean Japanese-style educational infographic showing 3 numbered steps explaining how an IoT watch-over tag passage-record system works. NO extra title text beyond what is specified below.

Layout: 3 horizontal panels in sequence, left to right, each with a large numbered circle (1, 2, 3) and a short caption beneath the illustration.

Panel 1: Number "1" in a circle. Illustration of a small IoT tag device clipped to a randoseru backpack strap. Caption: "端末を携帯する"

Panel 2: Number "2" in a circle. Illustration of the child walking past a neighborhood "見守りスポット" beacon post, with a small radio-wave icon showing proximity detection (short-range, not a wide GPS beam). Caption: "見守りスポットの近くを通過"

Panel 3: Number "3" in a circle. Illustration of a parent's smartphone showing a simple list-style passage history screen with checkmarks. Caption: "保護者のスマホに通過記録が届く"

Header text (render exactly once, above the 3 panels): "IoT見守り端末の仕組み"

CRITICAL TEXT REQUIREMENTS:
- Render ONLY the header text and the 3 numbered captions listed above, exactly as written, with no additional Japanese or English text.
- The smartphone in panel 3 must show a list/checkmark style history, not a live map with a moving dot, to accurately represent a passage-record system rather than real-time GPS tracking.

Style: Clean, friendly Japanese infographic, soft rounded icons, gentle blue/cyan color blocking, instructional and reassuring tone
Color palette: Soft cream background, blue/cyan accents for the technology elements, warm neutral tones for the family and neighborhood elements

Avoid (negative prompt): realistic/photographic human faces, identifiable children, a live real-time GPS dot on a moving map, real brand logos, extra or garbled text.
${QUALITY_SUFFIX}`,
        description: "IoT見守り端末が通過記録を残す仕組み（携帯→通過→保護者へ通知）の3ステップ図解"
      }
    ]
  },
  {
    articleId: "2026-09-04-30kmh-speed-limit-enforced",
    articleSlug: "30kmh-speed-limit-enforced",
    category: "policy-update",
    title: "生活道路30km/h 9月1日施行",
    thumbnailPrompt: `Create a Japanese editorial illustration announcing that residential streets are now limited to 30 km/h.

Scene elements (Japanese specific):
- A narrow Japanese residential street (生活道路) with NO white center line painted on the road surface
- Traditional tile-roofed houses and a low block wall along the street
- A green-painted pedestrian strip along the pavement edge
- Elementary school children in yellow safety caps with red and black school backpacks walking single file
- A small car driving slowly and calmly in the background
- A large stylized round speed-limit graphic showing the number 30 floating as a design element (red ring, white field, bold numerals only)
- Completely blank asphalt: absolutely no painted words, no kanji, no lettering anywhere on the road surface

Mood: Calm, reassuring, "the street just got safer but stay careful"
Style: Japanese manga/anime inspired editorial illustration with soft shading
Color palette: Soft morning light, warm neutrals, red accent only on the speed sign

CRITICAL: The image must contain NO written language at all. No Japanese characters, no labels, no captions, no corner badges or banners, no callout tags. The only characters permitted in the entire image are the two numerals 3 and 0 inside the round sign.
Avoid (negative prompt): photographic realistic faces, identifiable real people, real brand logos, garbled or invented characters, any painted text or kanji on the road surface, any text anywhere other than the numerals 30 inside the round sign
${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "center-line-check",
        prompt: `Create a clean Japanese educational infographic that teaches how to tell which roads are now limited to 30 km/h, using a simple two-panel comparison.

LEFT PANEL:
- A narrow street with NO white center line on the road surface
- A round speed-limit graphic showing 30 (red ring, white field, bold numerals)
- A child in a yellow cap with randoseru walking at the edge on a green belt marking
Background: soft green gradient

RIGHT PANEL:
- A wider street WITH a clear white dashed center line down the middle
- A round speed-limit graphic showing 60 (red ring, white field, bold numerals)
- Two cars passing in opposite directions
Background: soft blue-grey gradient

Between the panels: a simple vertical divider with a magnifying glass icon focusing on the road surface.

Style: Clean flat Japanese infographic design, friendly rounded icons, high contrast, educational aesthetic
Avoid (negative prompt): photographic faces, real brand logos, garbled or duplicated text, any characters other than the numerals 30 and 60
${QUALITY_SUFFIX}`,
        description: "中央線の有無で見分ける30km/h対象道路の比較図"
      }
    ]
  },
  {
    articleId: "2026-09-04-autumn-twilight-reflective-gear",
    articleSlug: "autumn-twilight-reflective-gear",
    category: "safety-tips",
    title: "秋の薄暮と反射材",
    thumbnailPrompt: `Create a Japanese editorial illustration about autumn twilight safety on the way home from school.

Scene elements (Japanese specific):
- Japanese residential neighborhood at dusk in autumn, sun low on the horizon, long shadows
- Warm orange and deep blue twilight sky gradient
- Two elementary school children with randoseru backpacks (ランドセル) and yellow safety caps walking home
- Bright reflective strips and reflector charms glowing on their backpacks, shoes and sleeves, catching car headlights
- A car in the middle distance with headlights already switched on, beams reaching the children
- A marked crosswalk (横断歩道) and a street lamp just turning on
- A few fallen autumn leaves and a ginkgo tree to signal the season

Mood: Warm and protective, not frightening; the reflectors are the hero element
Style: Japanese manga/anime inspired editorial illustration, soft shading, cinematic dusk lighting
Color palette: Sunset orange, indigo blue, with bright yellow-green highlights on the reflective material
Avoid (negative prompt): photographic realistic faces, identifiable real people, depiction of a crash or injury, real brand logos, text overlays
${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "reflector-visibility-distance",
        prompt: `Create a clean Japanese educational infographic comparing how far away a driver can spot a pedestrian at night, as three stacked horizontal distance bars.

Layout: three horizontal lanes, each showing a car with headlights on the left and a walking pedestrian silhouette at a different distance to the right. A ruler-like scale runs along the bottom.

LANE 1 (shortest): pedestrian in dark clothing, silhouette barely visible, dim grey tone, marker at roughly 26 metres
LANE 2 (medium): pedestrian in light coloured clothing, pale but visible, marker at roughly 38 metres
LANE 3 (longest): pedestrian wearing glowing reflective bands on arms, ankles and backpack, brilliantly lit by the headlight beam, marker at roughly 57 metres

Include a dashed vertical reference line partway along, representing the stopping distance of a car, so the viewer can compare.

Style: Flat Japanese infographic design on a dark navy night background, bright yellow-green highlight for the reflective figure, clean geometric bars, educational aesthetic
Avoid (negative prompt): photographic faces, real brand logos, garbled text, any lettering other than the numerals 26, 38 and 57
${QUALITY_SUFFIX}`,
        description: "服装別の夜間視認距離比較（約26m／約38m／約57m以上）"
      },
      {
        id: "reflector-three-spots",
        prompt: `Create a friendly Japanese educational illustration showing the three best places to attach reflective material on an elementary school child.

Center: a single elementary school child seen from a three-quarter back view, wearing a randoseru backpack (ランドセル) and a yellow safety cap, holding a clear umbrella.

Three glowing highlight callouts with simple circular markers numbered 1, 2 and 3 pointing to:
1. The side and back of the randoseru backpack, with a reflective cover and a charm
2. The shoes and shoelaces, with reflective strips
3. The umbrella rim and the cuff of the jacket sleeve, with reflective tape

Each highlighted reflective element glows bright yellow-green as if catching headlights. Soft dusk background so the glow reads clearly.

Style: Warm Japanese manga/anime inspired educational illustration with clean flat callout markers
Avoid (negative prompt): photographic realistic faces, identifiable real children, real brand logos, garbled text, any lettering other than the numerals 1, 2 and 3
${QUALITY_SUFFIX}`,
        description: "反射材をつける3か所（ランドセル／靴／傘・袖口）"
      }
    ]
  },
  {
    articleId: "2026-10-24-30kmh-road-identification",
    articleSlug: "30kmh-road-identification",
    category: "policy-update",
    title: "生活道路30km/hの対象道路を見分ける3条件",
    thumbnailPrompt: `Create a Japanese editorial illustration about a parent and child checking whether their school route road is covered by the new 30km/h default speed limit.

Scene elements (Japanese specific):
- A parent and an elementary school child, seen mostly from behind and from the side, standing safely on the edge of a narrow Japanese residential street
- The child wears a yellow school cap and a randoseru backpack; the parent points down at the road surface
- The road clearly has NO centre line painted down the middle and no lane markings - the empty middle of the asphalt is the focal point of the composition
- A green belt edge marking along the side of the road, a diamond-shaped school-zone sign on a pole showing only a pictogram of two children (the sign has no sub-panel and no writing at all), low garden walls and Japanese two-storey houses
- In the far background, a wider road where a faint white centre line IS visible, to contrast the two road types
- A small car approaching slowly in the distance, well separated from the pair (no driver visible, windows plain dark glass)

Mood: Calm, instructive, reassuring; this is about learning to read the road, not about danger. No crash, no injury, no near-miss.
Style: Japanese manga/anime inspired editorial illustration, soft shading, clean lines, warm late-October afternoon light
Color palette: Warm autumn amber and soft grey asphalt, with a purple accent to match the policy-update category colour
CRITICAL TEXT REQUIREMENTS: Draw absolutely no text of any kind (no letters, no numbers, no numerals, no labels, no captions, no pseudo-characters, no signage writing, no title bars). Use only shapes and pictograms. Road surfaces carry only plain white stripes and lines.
Avoid (negative prompt): photographic realistic faces, identifiable real people, any letters, kanji, katakana, numerals, captions, labels, speech-bubble text, signage lettering, UI chrome, watermarks, depiction of a crash or injury, real brand logos, threatening strangers, silhouettes of strangers or glowing eyes
${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "three-conditions-check",
        prompt: `Create a clean Japanese educational infographic showing the three structural conditions that decide whether a road is covered by the new default 30km/h limit, as three panels side by side. Each panel is a simple bird's-eye-view diagram of a short stretch of road. Panels are numbered only by dots: the first panel has one small filled dot in its top-left corner, the second panel two dots, the third panel three dots (dots, not numerals).

PANEL 1: a plain grey road strip with the middle completely empty, and beside it a faded ghost version of the same road WITH a white dashed centre line, marked with a small red cross to show that version is NOT covered.
PANEL 2: a plain road strip with no lane-dividing lines, beside a faded ghost version divided into two marked lanes with a small red cross.
PANEL 3: a plain road strip, beside a faded ghost version with a raised concrete and planted median separating the two directions, marked with a small red cross.

A single green check mark circle sits at the end of the row, indicating that all three must apply together. No title, no header and no caption area: every panel is filled by its diagram only.

Style: Flat Japanese infographic design on a light neutral background, purple and amber accent colours, educational aesthetic, no vehicles and no people
CRITICAL TEXT REQUIREMENTS: Draw absolutely no text of any kind (no letters, no numbers, no numerals, no labels, no captions, no pseudo-characters, no signage writing, no title bars). Use only shapes and pictograms. Road surfaces carry only plain white stripes and lines.
Avoid (negative prompt): photographic realistic faces, identifiable real people, any letters, kanji, katakana, numerals, captions, labels, speech-bubble text, signage lettering, UI chrome, watermarks, depiction of a crash or injury, real brand logos, threatening strangers, silhouettes of strangers or glowing eyes
${QUALITY_SUFFIX}`,
        description: "対象道路を見分ける3条件（中央線なし／車両通行帯なし／中央分離帯なし）"
      },
      {
        id: "sign-priority-exception",
        prompt: `Create a clear Japanese educational infographic explaining that a posted speed limit sign overrides the new default limit.

Layout: a single narrow Japanese residential road drawn in perspective with no centre line, filling the lower half of the image. A round speed-limit-style sign on a slim pole stands at the roadside, drawn completely blank: a plain white face with a red rim and nothing written on it. A bold upward arrow runs from the sign, and a simple balance-scale icon beside it tips toward the sign, indicating that the sign wins over the default rule. Nothing else: no badges, no panels, no captions, no title.

Style: Flat Japanese infographic design on a light background, purple and amber accents, clean geometric shapes, educational aesthetic, no people and no vehicles
CRITICAL TEXT REQUIREMENTS: Draw absolutely no text of any kind (no letters, no numbers, no numerals, no labels, no captions, no pseudo-characters, no signage writing, no title bars). Use only shapes and pictograms. Road surfaces carry only plain white stripes and lines.
Avoid (negative prompt): photographic realistic faces, identifiable real people, any letters, kanji, katakana, numerals, captions, labels, speech-bubble text, signage lettering, UI chrome, watermarks, depiction of a crash or injury, real brand logos, threatening strangers, silhouettes of strangers or glowing eyes
${QUALITY_SUFFIX}`,
        description: "標識優先の例外（標識があるときは標識の速度が優先される）"
      }
    ]
  },
  {
    articleId: "2026-10-24-bicycle-commute-accident-ranking-2025",
    articleSlug: "bicycle-commute-accident-ranking-2025",
    category: "danger-ranking",
    title: "通学時の自転車事故・都道府県別統計（2025年）",
    thumbnailPrompt: `Create a Japanese editorial illustration about bicycle commuting safety for junior high and high school students, paired with a data theme.

Scene elements (Japanese specific):
- Two students in Japanese school uniforms riding bicycles to school, seen from behind and the side so no faces are prominent; both wear properly fastened bicycle helmets
- The nearer student has one foot down on the ground at a stop line at a residential intersection, looking right and left
- A Japanese suburban commuting road at dusk: a green belt edge marking, a guardrail, a school zone sign, a stop marking suggested only as an abstract painted shape on the asphalt
- Bicycle front lights switched on, rear reflectors catching the light, early sunset sky in late October
- On one side of the composition, a soft abstract bar-chart motif rising in the background haze, suggesting statistics without any numerals

Mood: Serious but constructive; the stopped foot, the helmet and the lit front lamp are the hero elements. No crash, no injury.
Style: Japanese manga/anime inspired editorial illustration, soft shading, clean lines
Color palette: Dusk indigo and amber, with an orange accent to match the danger-ranking category colour
Avoid (negative prompt): photographic realistic faces, identifiable real people, depiction of a crash or injury, real brand logos, text overlays, any numerals or lettering
${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "junior-to-high-jump",
        prompt: `Create a clean Japanese educational infographic contrasting the scale of bicycle commuting accidents between junior high school students and high school students, using only bar heights and silhouettes.

Layout: two solid vertical bars side by side on a light background, standing on one shared thin baseline, with generous empty margins. The shorter bar on the left is solid soft orange, with one small bicycle pictogram centred on top of it and a junior high school student silhouette in a sailor-style uniform beside it. The taller bar on the right is exactly 4.2 times as tall as the shorter one, solid deeper orange, with one bicycle pictogram of the same size centred on top and a high school student silhouette in a blazer-style uniform beside it. Between the bars, a wide upward curving arrow accompanied by a small stylised cherry blossom icon. The bars are plain solid fills with nothing drawn inside or in front of them, and the background behind the bars is one plain flat colour with no road, crosswalk, stripes or ground pattern.

Style: Flat Japanese infographic design, orange and indigo accent colours, clean geometric shapes, silhouettes only for people
CRITICAL TEXT REQUIREMENTS: Draw absolutely no text of any kind (no letters, no numbers, no numerals, no labels, no captions, no pseudo-characters, no signage writing, no title bars). Use only shapes and pictograms. Road surfaces carry only plain white stripes and lines.
Avoid (negative prompt): photographic realistic faces, identifiable real people, any letters, kanji, katakana, numerals, captions, labels, speech-bubble text, signage lettering, UI chrome, watermarks, depiction of a crash or injury, real brand logos, threatening strangers, silhouettes of strangers or glowing eyes
${QUALITY_SUFFIX}`,
        description: "中学生と高校生の通学時自転車事故件数の規模比較（高校生は約4.2倍）"
      },
      {
        id: "first-party-one-in-five",
        prompt: `Create a simple Japanese educational infographic showing that roughly one in five bicycle commuting accidents has the student on the at-fault side.

Layout: a single horizontal row of five identical rounded cards. Four cards show a plain bicycle silhouette in calm blue-grey. The fifth card, visually emphasised with an orange fill and a slightly raised shadow, shows the same bicycle silhouette together with a small shield-and-handshake icon representing liability insurance.

Below the row, a wide flat band with three simple icons in a line: a document with a seal, a house, and an umbrella, representing the places a family can check whether they already hold personal liability coverage.

Style: Flat Japanese infographic design on a light neutral background, orange and blue-grey palette, clean geometric shapes, no people
Avoid (negative prompt): photographic textures, real brand logos, garbled text, any numerals or lettering, depiction of a crash or injury
${QUALITY_SUFFIX}`,
        description: "通学時自転車事故の約5件に1件は生徒側が第1当事者（賠償への備えの確認先）"
      }
    ]
  },
  {
    articleId: "2026-10-28-autumn-campaign-2026-night-pedestrians",
    articleSlug: "autumn-campaign-2026-night-pedestrians",
    category: "danger-ranking",
    title: "令和8年秋の運動の結果と夜の歩行者",
    thumbnailPrompt: `Create a Japanese editorial illustration for an article about walking safely at dusk after the autumn traffic safety campaign.

Scene elements (Japanese specific):
- A quiet Japanese residential street at dusk, a deep orange sky turning to indigo, street lamps just switching on, a guardrail and a green belt road edge marking
- A parent and a child (yellow cap, randoseru backpack), both seen from behind, walk along the road edge holding hands
- Small reflective bands on the child's backpack shoulder strap and on the parent's bag glint softly in the light
- A compact car approaches slowly far in the distance with its headlights already on, keeping a wide gap (no driver visible, windows plain dark glass)

Mood: Calm and protective, the feeling of being clearly seen. No crash, no injury, no threatening figure.
Style: Japanese manga/anime inspired editorial illustration, soft shading, clean lines
Color palette: Dusk orange and indigo with a warm amber highlight on the reflective bands
CRITICAL TEXT REQUIREMENTS: Draw absolutely no text of any kind (no letters, no numbers, no labels, no captions, no pseudo-characters, no signage writing). Use only shapes and pictograms. Road surfaces carry only plain white stripes and lines.
Avoid (negative prompt): photographic realistic faces, identifiable real people, any letters, kanji, katakana, numerals, captions, labels, speech-bubble text, signage lettering, UI chrome, watermarks, depiction of a crash or injury, threatening strangers, silhouettes of strangers or glowing eyes${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "night-walkers-share",
        prompt: `Create a clean Japanese educational infographic comparing two quantities as two solid vertical bars, using plain shapes only.

Layout: a plain light neutral background, the composition centred with generous empty margins and no decorative corner shapes. LEFT BAR: short, solid warm yellow, a small sun pictogram above it. RIGHT BAR: exactly 2.7 times as tall as the left bar, solid deep indigo, a small crescent-moon pictogram above it. Both bars stand on one shared thin baseline. Do NOT draw any people, pedestrian icons or patterns inside the bars: the bars are plain solid fills.

Style: Flat Japanese infographic design, orange and indigo palette, clean geometric shapes
CRITICAL TEXT REQUIREMENTS: Draw absolutely no text of any kind (no letters, no numbers, no labels, no captions, no pseudo-characters, no signage writing). Use only shapes and pictograms. Road surfaces carry only plain white stripes and lines.
Avoid (negative prompt): photographic realistic faces, identifiable real people, any letters, kanji, katakana, numerals, captions, labels, speech-bubble text, signage lettering, UI chrome, watermarks, depiction of a crash or injury, threatening strangers, silhouettes of strangers or glowing eyes${QUALITY_SUFFIX}`,
        description: "運動期間中の歩行中の死者は、昼より夜が圧倒的に多い（昼7人・夜19人）"
      },
      {
        id: "reflector-placement",
        prompt: `Create a clean Japanese educational infographic showing where to put reflective bands on a schoolchild so that a car's headlights make them glow.

Layout: in the centre a simple schoolchild silhouette (yellow cap, randoseru backpack) seen from the side, on a deep indigo dusk background. Three bright orange circular highlight markers glow on the backpack shoulder strap, on the side of the backpack, and near the ankle. From the left edge, a soft cone of warm headlight beam (no car body visible, only the beam) reaches these three spots, making them shine.

Style: Flat Japanese infographic design, orange, amber and indigo palette, clean geometric shapes, silhouette only for the child
CRITICAL TEXT REQUIREMENTS: Draw absolutely no text of any kind (no letters, no numbers, no labels, no captions, no pseudo-characters, no signage writing). Use only shapes and pictograms. Road surfaces carry only plain white stripes and lines.
Avoid (negative prompt): photographic realistic faces, identifiable real people, any letters, kanji, katakana, numerals, captions, labels, speech-bubble text, signage lettering, UI chrome, watermarks, depiction of a crash or injury, threatening strangers, silhouettes of strangers or glowing eyes${QUALITY_SUFFIX}`,
        description: "反射材をつける位置（ランドセルの肩ひも・側面・足元）に車のライトが当たって光る"
      }
    ]
  },
  {
    articleId: "2026-10-28-pedestrian-deaths-age5-9-sep2026",
    articleSlug: "pedestrian-deaths-age5-9-sep2026",
    category: "danger-ranking",
    title: "5〜9歳の歩行中の死者と数字の読み方",
    thumbnailPrompt: `Create a Japanese editorial illustration about children learning to stop and check before crossing the road.

Scene elements (Japanese specific):
- A bright daytime crosswalk near a Japanese elementary school, a school zone sign shape (pictogram only), a guardrail and a green belt edge marking
- A schoolchild in a yellow cap and randoseru backpack, seen from behind, stands one step back from the kerb with one hand raised; a car has stopped well before the crosswalk (no driver visible, windows plain dark glass)
- A parent crouches beside the child, pointing gently left and right, both seen from behind or in profile without detailed faces

Mood: Calm, practising a habit together, hopeful. No crash, no injury, no threatening figure.
Style: Japanese manga/anime inspired editorial illustration, soft shading, clean lines
Color palette: Clear daylight blue and green with an orange accent matching the danger-ranking category
CRITICAL TEXT REQUIREMENTS: Draw absolutely no text of any kind (no letters, no numbers, no labels, no captions, no pseudo-characters, no signage writing). Use only shapes and pictograms. Road surfaces carry only plain white stripes and lines.
Avoid (negative prompt): photographic realistic faces, identifiable real people, any letters, kanji, katakana, numerals, captions, labels, speech-bubble text, signage lettering, UI chrome, watermarks, depiction of a crash or injury, threatening strangers, silhouettes of strangers or glowing eyes${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "numbers-wave",
        prompt: `Create a clean Japanese educational infographic of a gentle wavy line chart across eleven evenly spaced points, suggesting year-to-year ups and downs of a small number.

Layout: a plain light background; a wavy line in indigo with small round markers; the last (rightmost) marker is larger and orange and sits inside the upper part of the faint horizontal band; the band behind the line marks the usual range and contains every marker, including the last one. The axes are plain thin lines without ticks or any numerals. A small schoolchild silhouette icon wearing a yellow cap and a randoseru backpack (a primary-school child, clearly not a baby or toddler) sits in the top-left corner.

Style: Flat Japanese infographic design, orange and indigo palette, clean geometric shapes
CRITICAL TEXT REQUIREMENTS: Draw absolutely no text of any kind (no letters, no numbers, no labels, no captions, no pseudo-characters, no signage writing). Use only shapes and pictograms. Road surfaces carry only plain white stripes and lines.
Avoid (negative prompt): photographic realistic faces, identifiable real people, any letters, kanji, katakana, numerals, captions, labels, speech-bubble text, signage lettering, UI chrome, watermarks, depiction of a crash or injury, threatening strangers, silhouettes of strangers or glowing eyes${QUALITY_SUFFIX}`,
        description: "5〜9歳の歩行中の死者は年によって上下する（2026年は例年の範囲の上のほうにある）"
      },
      {
        id: "three-habits-routes",
        prompt: `Create a clean Japanese educational infographic with three simple panels arranged left to right, connected by orange arrows.

Panel 1: a schoolchild silhouette (yellow cap, randoseru) standing still at a kerb with one hand raised.
Panel 2: a parent silhouette and a child silhouette walking along a path drawn on a very simple map made of plain lines, with one orange map pin marking a stopping place.
Panel 3: a sunset sky with the sun low over rooftops and a parent silhouette waiting at a street corner.

Style: Flat Japanese infographic design, orange, blue and warm yellow palette, clean geometric shapes, silhouettes only for people
CRITICAL TEXT REQUIREMENTS: Draw absolutely no text of any kind (no letters, no numbers, no labels, no captions, no pseudo-characters, no signage writing). Use only shapes and pictograms. Road surfaces carry only plain white stripes and lines.
Avoid (negative prompt): photographic realistic faces, identifiable real people, any letters, kanji, katakana, numerals, captions, labels, speech-bubble text, signage lettering, UI chrome, watermarks, depiction of a crash or injury, threatening strangers, silhouettes of strangers or glowing eyes${QUALITY_SUFFIX}`,
        description: "止まって手を挙げる・通学路以外の道を親子で歩く・夕方以降の一人歩きを曜日で決める"
      }
    ]
  },
  {
    articleId: "2026-10-28-winter-snow-ice-school-route",
    articleSlug: "winter-snow-ice-school-route",
    category: "safety-tips",
    title: "冬の通学路：雪山と見通し",
    thumbnailPrompt: `Create a Japanese editorial illustration about a winter school route with a snow bank at an intersection.

Scene elements (Japanese specific):
- A snowy Japanese residential intersection in soft morning light after snowfall; snow piled high at the corner partly blocking the view of the side street; a pedestrian signal glowing a plain green
- A schoolchild in a yellow cap with randoseru backpack, wearing mittens and snow boots, seen from behind, waiting one step back from the kerb; two more children wait behind, all seen from behind
- A car far away on the snowy road with its headlights on, slowing down (no driver visible, windows plain dark glass)

Mood: Calm and attentive, a quiet cold morning. No crash, no skid marks, no injury, no threatening figure.
Style: Japanese manga/anime inspired editorial illustration, soft shading, clean lines
Color palette: Snow white and pale blue with warm yellow caps and a soft blue accent matching the safety-tips category
CRITICAL TEXT REQUIREMENTS: Draw absolutely no text of any kind (no letters, no numbers, no labels, no captions, no pseudo-characters, no signage writing). Use only shapes and pictograms. Road surfaces carry only plain white stripes and lines.
Avoid (negative prompt): photographic realistic faces, identifiable real people, any letters, kanji, katakana, numerals, captions, labels, speech-bubble text, signage lettering, UI chrome, watermarks, depiction of a crash or injury, threatening strangers, silhouettes of strangers or glowing eyes${QUALITY_SUFFIX}`,
    contentImages: [
      {
        id: "step-back-from-kerb",
        prompt: `Create a clean Japanese educational infographic with two panels side by side comparing where a child waits at a pedestrian signal next to a snow bank.

LEFT PANEL: a schoolchild silhouette (yellow cap, randoseru) standing right at the very edge of the kerb beside a tall snow bank; a soft orange caution ring around the kerb edge.
RIGHT PANEL: the same child silhouette standing one clear step back from the kerb, with a soft green ring around the child; a small footprint pictogram showing the one step backwards.
A curved arrow from the left panel to the right panel.

Style: Flat Japanese infographic design, snow white, pale blue, orange and green accents, clean geometric shapes, silhouettes only for people
CRITICAL TEXT REQUIREMENTS: Draw absolutely no text of any kind (no letters, no numbers, no labels, no captions, no pseudo-characters, no signage writing). Use only shapes and pictograms. Road surfaces carry only plain white stripes and lines.
Avoid (negative prompt): photographic realistic faces, identifiable real people, any letters, kanji, katakana, numerals, captions, labels, speech-bubble text, signage lettering, UI chrome, watermarks, depiction of a crash or injury, threatening strangers, silhouettes of strangers or glowing eyes${QUALITY_SUFFIX}`,
        description: "信号待ちは縁石から一歩下がる（雪山のある交差点では車道寄りに立たない）"
      },
      {
        id: "hand-sign-before-crossing",
        prompt: `Create a clean Japanese educational infographic with three simple panels arranged left to right, connected by orange arrows, showing how a child crosses next to a snow bank.

Panel 1: a schoolchild silhouette (yellow cap, randoseru) standing still, one step back from a kerb, a snow bank at the corner.
Panel 2: the same child silhouette turning the head, with two small eye-shaped pictograms and two small arrows pointing left and right.
Panel 3: the same child silhouette with one hand raised high, crossing a crosswalk while a plain light-coloured car stands stopped before the stop line; the car windows are plain dark glass and nobody is visible inside.

The illustration has no title bars, headers, footers or caption strips: every panel is filled edge to edge by its picture and no space is reserved for words.

Style: Flat Japanese infographic design, snow white, pale blue, warm yellow and orange accents, clean geometric shapes, silhouettes only for people
CRITICAL TEXT REQUIREMENTS: Draw absolutely no text of any kind (no letters, no numbers, no labels, no captions, no pseudo-characters, no signage writing). Use only shapes and pictograms. Road surfaces carry only plain white stripes and lines.
Avoid (negative prompt): photographic realistic faces, identifiable real people, any letters, kanji, katakana, numerals, captions, labels, speech-bubble text, signage lettering, UI chrome, watermarks, depiction of a crash or injury, threatening strangers, silhouettes of strangers or glowing eyes${QUALITY_SUFFIX}`,
        description: "渡る前に止まる・左右を見る・手を挙げる（ハンドサイン）"
      }
    ]
  }
]

async function generateImage(prompt: string, outputPath: string): Promise<boolean> {
  if (!GEMINI_API_KEY && !USE_PROXY_CREDENTIALS) {
    console.error("GEMINI_API_KEY is not set")
    return false
  }

  try {
    console.log(`Generating image: ${path.basename(outputPath)}`)

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(GEMINI_API_KEY ? { "x-goog-api-key": GEMINI_API_KEY } : {})
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: prompt
                }
              ]
            }
          ],
          generationConfig: {
            responseModalities: ["image", "text"],
          }
        })
      }
    )

    if (!response.ok) {
      const errorData = await response.json()
      console.error(`API Error: ${errorData.error?.message || response.statusText}`)
      return false
    }

    const data = await response.json()
    const candidates = data.candidates

    if (!candidates || candidates.length === 0) {
      console.error("No response from API")
      return false
    }

    const parts = candidates[0].content?.parts
    if (!parts) {
      console.error("No content parts in response")
      return false
    }

    // Find image data in response
    const imagePart = parts.find((part: { inlineData?: { data: string; mimeType: string } }) => part.inlineData)
    if (!imagePart || !imagePart.inlineData) {
      console.error("No image data in response")
      console.log("Response parts:", JSON.stringify(parts, null, 2))
      return false
    }

    if (imagePart.inlineData.mimeType !== "image/jpeg") {
      console.error(`Expected image/jpeg but received ${imagePart.inlineData.mimeType}`)
      return false
    }

    // Save image to file
    const imageData = imagePart.inlineData.data
    const buffer = Buffer.from(imageData, "base64")

    // Create directory if it doesn't exist
    const dir = path.dirname(outputPath)
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true })
    }

    fs.writeFileSync(outputPath, buffer)
    console.log(`✓ Saved: ${outputPath}`)
    return true
  } catch (error) {
    console.error(`Error generating image:`, error)
    return false
  }
}

async function generateAllImages() {
  console.log("=== SAFE MAGAZINE 日本向け高品質画像生成 ===\n")

  const basePath = path.join(process.cwd(), "public", "images", "safe-magazine")
  const forceRegenerate = process.argv.includes("--force")

  for (const config of ARTICLE_IMAGES) {
    console.log(`\n--- Article: ${config.title} ---`)

    // Generate thumbnail (skip if exists unless --force)
    const thumbnailPath = path.join(basePath, "thumbnails", `${config.articleSlug}.jpg`)
    // 地図の図版と表紙は実際の画面から作成する。--force でも生成画像に置き換えない。
    if ("source" in config) {
      console.log(`⊘ Skipped (map): ${config.articleSlug}`)
      continue
    }
    if (!forceRegenerate && fs.existsSync(thumbnailPath)) {
      console.log(`⊘ Skipped (exists): ${path.basename(thumbnailPath)}`)
    } else {
      await generateImage(config.thumbnailPrompt, thumbnailPath)
      await new Promise(resolve => setTimeout(resolve, 3000))
    }

    // Generate content images (skip if exists unless --force)
    for (const contentImage of config.contentImages) {
      const imagePath = path.join(basePath, "articles", config.articleSlug, `${contentImage.id}.jpg`)
      if (!forceRegenerate && fs.existsSync(imagePath)) {
        console.log(`⊘ Skipped (exists): ${path.basename(imagePath)}`)
        continue
      }
      await generateImage(contentImage.prompt, imagePath)
      await new Promise(resolve => setTimeout(resolve, 3000))
    }
  }

  console.log("\n=== Generation Complete ===")
}

// Run the script
generateAllImages().catch(console.error)
