import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

export function PushPreferencesUnavailable({ retry, unsubscribe }: {
  retry: () => void
  unsubscribe?: () => Promise<void>
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>お知らせの設定</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p role="alert" className="text-sm leading-6 text-amber-900">
          通知設定を読み込めませんでした。保存済みの条件を確認できるまで、変更はできません。
        </p>
        <Button type="button" className="w-full" onClick={retry}>通知設定を再読み込み</Button>
        {unsubscribe && (
          <Button type="button" className="w-full" variant="outline" onClick={unsubscribe}>通知を解除する</Button>
        )}
      </CardContent>
    </Card>
  )
}
