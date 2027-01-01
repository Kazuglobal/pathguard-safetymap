-- 公開していた報告が最後に非公開に戻った時刻。保持期間をこの時刻から数える(lib/db/repos/retention.repo.ts)。
-- 後方互換の追加だけで、表の作り直しは無い。古いコードはこの列を読まないので、マージより先に適用する。
-- 新しいコードは danger_reports を読み書きするたびにこの列も使うため、適用が後になると報告の表示も投稿もできない。
--> statement-breakpoint
ALTER TABLE `danger_reports` ADD `unpublished_at` text;
