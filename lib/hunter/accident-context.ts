// =============================================
// きけんハンター 事故統計 → コンテキスト変換 (純粋ロジック)
// 事故統計を ①UI「気をつけるカード」サマリ ②Gemini注入用プロンプト文字列
// ③(将来用) 出題テーマ に変換する。React/IO/副作用なし。イミュータブル。
// =============================================

// 重要: traffic-accident-data は "use client" のため、runtime値はimportせず型のみimportする。
import type { AccidentStats } from "@/lib/traffic-accident-data";
import type { HunterAccidentCoverage, HunterAccidentSummary, HunterPin } from "@/lib/hunter/types";
import { accidentStatsIntegrityError, assertAccidentStatsResponse } from "@/lib/traffic-accident/stats-integrity";
import { ACCIDENT_DATA_MAX_YEAR, ACCIDENT_DATA_MIN_YEAR, ACCIDENT_IMAGE_CONTEXT_PARAMS } from "@/lib/accident-stats-year-window";
import { hotspotPromptLine } from "@/lib/traffic-accident/hotspot-presentation";

/** リスクレベルの表示メタ情報 (本モジュール内で自前定義)。 */
interface RiskLevelMeta {
  readonly level: string;
  readonly label: string;
  readonly emoji: string;
}

const SAFE_RISK_LEVEL: RiskLevelMeta = {
  level: "safe",
  label: "安全",
  emoji: "🟢",
};

/** risk_score (0-100) からリスクレベルのメタ情報を導く。 */
function resolveRiskLevel(score: number): RiskLevelMeta {
  if (score >= 80) return { level: "critical", label: "非常に危険", emoji: "🔴" };
  if (score >= 50) return { level: "high", label: "危険", emoji: "🟠" };
  if (score >= 30) return { level: "moderate", label: "やや危険", emoji: "🟡" };
  if (score >= 10) return { level: "low", label: "注意", emoji: "🔵" };
  return SAFE_RISK_LEVEL;
}

/** 件数降順に並べた事故タイプ名の配列を返す (0件キーやデータ無しは []）。 */
function sortAccidentTypesByCount(
  byAccidentType: Record<string, number>,
): readonly string[] {
  return Object.entries(byAccidentType)
    .filter(([, count]) => count > 0)
    .sort(([, a], [, b]) => b - a)
    .map(([type]) => type);
}

/** peak_hour を子ども向けの時間帯ラベルに変換する。null は null。 */
function resolvePeakTimeSlot(peakHour: number | null): string | null {
  if (peakHour === null) return null;
  if (peakHour >= 7 && peakHour <= 9) return "朝の通学時間 (7-9時)";
  if (peakHour >= 14 && peakHour <= 17) return "下校時間 (14-17時)";
  if (peakHour >= 17 && peakHour <= 19) return "夕方 (17-19時)";
  return `${peakHour}時ごろ`;
}

/**
 * 警察庁の事故類型ラベル（例「車両相互正面衝突」「出会い頭衝突」）を
 * 小学生にも わかる やさしい言い回しへ変換する（表示用）。
 * 未知の専門ラベルは技術用語を見せないよう汎用「交通事故」にフォールバック。
 * 注: マッチング(pickChoiceTemplate)やAI注入には元の専門ラベルを使う。
 */
// export: furigana.test.ts が全エントリの読み(誤読・辞書もれ)を回帰検証するために使う。
export const KID_ACCIDENT_LABELS: ReadonlyArray<readonly [string, string]> = [
  ["正面衝突", "正面からの衝突"],
  ["追突", "うしろからの追突"],
  ["出会い頭", "角での出会い頭"],
  ["出合い頭", "角での出会い頭"],
  ["右折", "右に曲がる車との事故"],
  ["左折", "左に曲がる車との事故"],
  ["すれ違い", "すれ違いの事故"],
  ["追越", "追い越しの事故"],
  ["追抜", "追い抜きの事故"],
  ["進路変更", "進路を変える事故"],
  ["横断中", "道路を渡っているときの事故"],
  ["横断", "道路を渡るときの事故"],
  ["対面通行", "向かい合って歩くときの事故"],
  ["背面通行", "背を向けて歩くときの事故"],
  ["歩行者", "歩いている人の事故"],
  ["工作物", "壁やポールにぶつかる事故"],
  ["路外逸脱", "道から外れる事故"],
  ["転落", "落ちる事故"],
  ["転倒", "転ぶ事故"],
  ["駐車車両", "止まっている車にぶつかる事故"],
  ["自転車", "自転車の事故"],
  ["列車", "踏切の事故"],
];

export function kidAccidentLabel(raw: string | null | undefined): string {
  if (!raw) return "交通事故";
  const hit = KID_ACCIDENT_LABELS.find(([key]) => raw.includes(key));
  return hit ? hit[1] : "交通事故";
}

/**
 * 子ども向けの非断定・行動志向のヒント文を返す。
 * 「非常に危険」等の断定語や件数は使わず、「どうするか」に寄せる(北極星: こわがらせない)。
 * 件数・リスクレベルの詳細は保護者向け面(care-card 折りたたみ)に分離する。
 */
export function childRiskHint(riskScore: number): string {
  if (riskScore >= 50) {
    return "道を わたる まえに、止まって 左右を 見る れんしゅうを しよう。";
  }
  if (riskScore >= 30) {
    return "道の かげに 気をつけて、まわりを よく 見よう。";
  }
  return "ゆっくり あるいて、まわりを よく 見て あんぜんに いこう。";
}

/** データ無し (null / 0件) を表す共通サマリ。 */
const EMPTY_SUMMARY: HunterAccidentSummary = {
  hasData: false,
  riskScore: 0,
  riskLevel: SAFE_RISK_LEVEL.level,
  riskLabel: SAFE_RISK_LEVEL.label,
  riskEmoji: SAFE_RISK_LEVEL.emoji,
  totalAccidents: 0,
  childInvolved: 0,
  topAccidentType: null,
  topAccidentTypes: [],
  peakTimeSlot: null,
  kidMessage: "このあたりの 記録を たしかめられなかったよ。ゆだんせず、まわりを よく 見よう。",
};

function hasAccidentData(stats: AccidentStats | null): stats is AccidentStats {
  return stats !== null && stats.total_accidents > 0;
}

/** 子ども向けのやさしい一文を生成する (安全を断定しない)。 */
function buildKidMessage(
  childInvolved: number,
  riskLabel: string,
): string {
  if (childInvolved > 0) {
    return `このあたりでは、子どもが かかわる 事故が ${childInvolved}けん あったよ。${riskLabel}だから 気をつけて 練習しよう！`;
  }
  return "ここを 歩く ときは、まわりを よく 見て、気をつけよう！";
}

/**
 * D1 が返した実際の集計範囲だけを渡す。現在年やアプリの既定値での補完はしない。
 * 明細の上限と集計の上限は別。年別合計と全件数の一致も確認する。
 */
function verifiedCoverage(stats: AccidentStats | null, expectedPin?: HunterPin): HunterAccidentCoverage | undefined {
  if (!stats) return;
  if (expectedPin) {
    try {
      assertAccidentStatsResponse(stats, { ...expectedPin, ...ACCIDENT_IMAGE_CONTEXT_PARAMS });
    } catch {
      return;
    }
  } else if (accidentStatsIntegrityError(stats)) return;
  const { min_year: minYear, max_year: maxYear, radius_meters: radiusMeters, years } = stats.search_params;
  if (
    minYear == null || maxYear == null ||
    !Number.isSafeInteger(minYear) || !Number.isSafeInteger(maxYear) ||
    minYear < ACCIDENT_DATA_MIN_YEAR || maxYear > ACCIDENT_DATA_MAX_YEAR ||
    maxYear - minYear + 1 !== years || !stats.by_year ||
    !stats.by_accident_type || !stats.time_analysis
  ) return;
  let total = 0;
  for (const [year, count] of Object.entries(stats.by_year)) {
    if (!/^\d{4}$/.test(year) || +year < minYear || +year > maxYear ||
        !Number.isSafeInteger(count) || count < 0) return;
    total += count;
  }
  if (total !== stats.total_accidents) return;
  return { radiusMeters, minYear, maxYear };
}

/**
 * 事故統計を UI「気をつけるカード」用のサマリへ変換する。
 * データ無し (null / 0件) のときは安全側のデフォルトサマリを返す。
 */
export function buildAccidentSummary(
  stats: AccidentStats | null,
  expectedPin?: HunterPin,
): HunterAccidentSummary {
  const coverage = verifiedCoverage(stats, expectedPin);
  // 認証済みの解析経路は必ずピンを渡す。範囲違い・不完全な統計は AI にも使わせない。
  if (expectedPin && !coverage) {
    return EMPTY_SUMMARY;
  }
  if (!hasAccidentData(stats)) {
    return coverage ? {
      ...EMPTY_SUMMARY, coverage,
      kidMessage: "このはんいに 事故の 記録は なかったよ。でも 安全とは かぎらないよ。",
    } : EMPTY_SUMMARY;
  }

  const riskScore = stats.risk_score;
  const riskMeta = resolveRiskLevel(riskScore);
  const sortedTypes = sortAccidentTypesByCount(stats.by_accident_type);
  const topAccidentType = sortedTypes.length > 0 ? sortedTypes[0] : null;
  const peakTimeSlot = resolvePeakTimeSlot(stats.time_analysis.peak_hour);
  const childInvolved = stats.child_data_available === false ? 0 : stats.child_involved;
  // 原付自転車を自転車と取り違えない。上位の内訳にない場合は推測しない。
  const bicycleReported = coverage && ["軽車両－自転車", "軽車両－駆動補助機付自転車"]
    .some((label) => Number.isSafeInteger(stats.by_party_type?.[label]) && stats.by_party_type[label] > 0);

  return {
    hasData: true,
    ...(coverage ? { coverage } : {}),
    ...(bicycleReported ? { bicycleReported: true } : {}),
    ...(stats.child_data_available === false ? { childDataAvailable: false } : {}),
    riskScore,
    riskLevel: riskMeta.level,
    riskLabel: riskMeta.label,
    riskEmoji: riskMeta.emoji,
    totalAccidents: stats.total_accidents,
    childInvolved,
    topAccidentType,
    topAccidentTypes: sortedTypes.slice(0, 3),
    peakTimeSlot,
    kidMessage: buildKidMessage(childInvolved, riskMeta.label),
  };
}

/**
 * Gemini 注入用の日本語コンテキストブロックを生成する。
 * データ無し (null / 0件) のときは空文字を返す。
 */
export function buildAccidentPromptContext(stats: AccidentStats | null): string {
  if (!hasAccidentData(stats)) {
    return "";
  }

  const topTypes = sortAccidentTypesByCount(stats.by_accident_type).slice(0, 3);
  const peakTimeSlot = resolvePeakTimeSlot(stats.time_analysis.peak_hour);

  const lines: string[] = ["【この地点の過去の事故傾向】"];
  const children = stats.child_data_available === false ? "" : `（うち子ども関与${stats.child_involved}件）`;
  lines.push(`この付近では過去に事故が${stats.total_accidents}件${children}記録されています。`);
  if (topTypes.length > 0) {
    lines.push(`多い事故タイプ: ${topTypes.join("、")}。`);
  }
  if (peakTimeSlot !== null) {
    lines.push(`事故が多い時間帯: ${peakTimeSlot}。`);
  }
  const hotspotLine = hotspotPromptLine(stats.hotspots, stats.search_params.radius_meters, stats.hotspot_count);
  if (hotspotLine !== null) {
    lines.push(`${hotspotLine}。`);
  }
  lines.push(
    "写真の中で、この傾向に関連する危険（出会い頭→見通しの悪い角、飛び出し→物かげからの飛び出し地点 など）を優先的に、正確なbboxで検出してください。",
  );

  return lines.join("");
}

/**
 * (将来用) 出題テーマの素となる事故タイプ名を件数降順で上位 max 件返す。
 * データ無しは []。
 */
export function extractAccidentThemes(
  stats: AccidentStats | null,
  max = 3,
): string[] {
  if (!hasAccidentData(stats)) {
    return [];
  }
  return sortAccidentTypesByCount(stats.by_accident_type).slice(0, max);
}
