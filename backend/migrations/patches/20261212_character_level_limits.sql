-- MariaDB用。開発・本番共通。対象DBを選択し、バックアップ後に実行する。
-- アプリ更新前に適用。片方だけ追加済み・再実行にも対応する。
-- 既存の値は保持し、新規カラムのみNULLで追加する。
-- 既存SMALLINTも要求仕様のINTへ拡張する。
ALTER TABLE characters
    ADD COLUMN IF NOT EXISTS max_level INT NULL DEFAULT NULL COMMENT '通常レベル上限（NULLはレアリティ既定値）',
    ADD COLUMN IF NOT EXISTS max_plus INT NULL DEFAULT NULL COMMENT 'プラス値上限（0はプラス値なし、NULLはレアリティ既定値）',
    MODIFY COLUMN max_level INT NULL DEFAULT NULL COMMENT '通常レベル上限（NULLはレアリティ既定値）',
    MODIFY COLUMN max_plus INT NULL DEFAULT NULL COMMENT 'プラス値上限（0はプラス値なし、NULLはレアリティ既定値）';
