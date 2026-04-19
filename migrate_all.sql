-- =============================================================================
-- 單一遷移腳本：在「已存在的」library 資料庫上執行一次即可（可重複執行者已用 IF NOT EXISTS / IF EXISTS）。
-- 全新建庫請以 library_system.sql + library_data.sql 為主；本檔用於舊庫升級。
-- 使用：psql -U ... -d library_system -f migrate_all.sql
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) 姓名欄位、電話可為 NULL、從 username 回填姓氏／名字
-- -----------------------------------------------------------------------------
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_name VARCHAR(50) NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS first_name VARCHAR(50) NOT NULL DEFAULT '';
ALTER TABLE users ALTER COLUMN phone DROP NOT NULL;

UPDATE users u
SET last_name = split_part(u.username, ' ', 1)
WHERE trim(u.last_name) = '' AND u.username IS NOT NULL AND position(' ' IN u.username) > 0;

UPDATE users u
SET first_name = split_part(u.username, ' ', 2)
WHERE trim(u.first_name) = '' AND position(' ' IN u.username) > 0;

UPDATE users SET last_name = COALESCE(NULLIF(trim(last_name), ''), username, 'User') WHERE trim(last_name) = '';
UPDATE users SET first_name = COALESCE(NULLIF(trim(first_name), ''), '-') WHERE trim(first_name) = '';

-- -----------------------------------------------------------------------------
-- 2) 個人資料欄位（手機、地址、身分證）
-- -----------------------------------------------------------------------------
ALTER TABLE users ADD COLUMN IF NOT EXISTS mobile_phone VARCHAR(20);
ALTER TABLE users ADD COLUMN IF NOT EXISTS residential_address VARCHAR(500);
ALTER TABLE users ADD COLUMN IF NOT EXISTS id_card_number VARCHAR(30);

-- -----------------------------------------------------------------------------
-- 3) 身分證唯一（多筆 NULL 仍允許）
-- -----------------------------------------------------------------------------
ALTER TABLE users DROP CONSTRAINT IF EXISTS uk_users_id_card_number;
ALTER TABLE users ADD CONSTRAINT uk_users_id_card_number UNIQUE (id_card_number);

-- -----------------------------------------------------------------------------
-- 4) 示範帳號：依 email 補上 id_card_number（可重跑；值相同則無影響）
-- -----------------------------------------------------------------------------
UPDATE users SET id_card_number = 'A100001(1)' WHERE email = 'zhangsan@example.com';
UPDATE users SET id_card_number = 'A100002(2)' WHERE email = 'lisi@example.com';
UPDATE users SET id_card_number = 'A100003(3)' WHERE email = 'wangwu@example.com';
UPDATE users SET id_card_number = 'A100004(4)' WHERE email = 'zhaoliu@example.com';
UPDATE users SET id_card_number = 'A100005(5)' WHERE email = 'xiaoming@example.com';
UPDATE users SET id_card_number = 'A100006(6)' WHERE email = 'xiaohong@example.com';
UPDATE users SET id_card_number = 'A100007(7)' WHERE email = 'david.chen@example.com';
UPDATE users SET id_card_number = 'B200001(8)' WHERE email = 'john.staff@library.com';
UPDATE users SET id_card_number = 'B200002(9)' WHERE email = 'mary.staff@library.com';
UPDATE users SET id_card_number = 'B200003(0)' WHERE email = 'peter.staff@library.com';
UPDATE users SET id_card_number = 'C300001(1)' WHERE email = 'admin@library.com';
UPDATE users SET id_card_number = 'C300002(2)' WHERE email = 'super.admin@library.com';

-- -----------------------------------------------------------------------------
-- 5) 帳號狀態僅 0／1（舊 status=2 改為 1，並更新檢查條件）
-- -----------------------------------------------------------------------------
UPDATE users SET status = 1 WHERE status = 2;

ALTER TABLE users DROP CONSTRAINT IF EXISTS ck_users_status;
ALTER TABLE users ADD CONSTRAINT ck_users_status CHECK (status IN (0, 1));
