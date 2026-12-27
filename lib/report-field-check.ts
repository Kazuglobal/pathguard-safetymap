/** 現地の様子は利用者の記録。審査状況や公開を変更しない。 */
export const FIELD_CHECKS = {
  ongoing: { label: "継続", content: "今日、危険な状況が続いているのを確認しました。" },
  cleared: { label: "解消", content: "今日、報告された状況が解消しているのを確認しました。" },
  request: { label: "再確認を依頼", content: "最近の様子をご存じの方は、状況の再確認をお願いします。確認のために現地へ向かう必要はありません。" },
} as const

export type FieldCheck = keyof typeof FIELD_CHECKS

export function isFieldCheck(value: unknown): value is FieldCheck {
  return typeof value === "string" && Object.hasOwn(FIELD_CHECKS, value)
}

interface CheckRecord {
  field_check?: FieldCheck | null
  created_at: string
}

const day = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", dateStyle: "medium" })

export function summarizeFieldChecks(comments: CheckRecord[]) {
  let checkedAt = -Infinity
  let requestedAt = -Infinity
  let status = "未確認"
  for (const { field_check, created_at } of comments) {
    if (!isFieldCheck(field_check)) continue
    const time = Date.parse(created_at)
    if (!Number.isFinite(time)) continue
    if (field_check === "request") {
      requestedAt = Math.max(requestedAt, time)
    } else if (time > checkedAt) {
      status = FIELD_CHECKS[field_check].label
      checkedAt = time
    }
  }
  return {
    status,
    checkedOn: Number.isFinite(checkedAt) ? day.format(checkedAt) : null,
    requestedOn: requestedAt > checkedAt ? day.format(requestedAt) : null,
  }
}
