-- 既存の自由記述コメントは NULL。報告本体の公開状態は変更しない。
ALTER TABLE report_comments ADD COLUMN field_check TEXT
  CONSTRAINT comment_field_check CHECK (field_check IN ('ongoing', 'cleared', 'request'));
