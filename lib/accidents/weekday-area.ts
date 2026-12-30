// 旧北区の事故を再編後の区へ分けられないため、今の3区の集計には浜松市全体を使う。
export function weekdayAreaCode(code: string) {
  return code === '22138' || code === '22139' || code === '22140' ? '22130' : code
}

// 件数のデータが未取得でも通学路ガイドから該当箇所を開けるよう、集計本体とは分ける。
export function weekdayAreaId(municipality: string) {
  return municipality ? 'weekday-' + weekdayAreaCode(municipality) : 'weekday'
}
