-- Optional: clear existing data
-- Windows: if you see "BIG5" / "UTF8" errors, use UTF-8 for psql before -f:
--   set PGCLIENTENCODING=UTF8
--   chcp 65001
SET client_encoding = 'UTF8';

TRUNCATE TABLE transactions CASCADE;
TRUNCATE TABLE borrow_records CASCADE;
TRUNCATE TABLE users CASCADE;
TRUNCATE TABLE resources CASCADE;

-- Reset sequences
ALTER SEQUENCE users_user_id_seq RESTART WITH 1;
ALTER SEQUENCE resources_resource_id_seq RESTART WITH 1;
ALTER SEQUENCE borrow_records_borrow_id_seq RESTART WITH 1;
ALTER SEQUENCE transactions_transaction_id_seq RESTART WITH 1;

-- Insert regular users (role=0), password is 123456 - login with email
-- id_card_number: same format as registration (1 letter + 6 digits + (1 check char)), demo values only
INSERT INTO users (username, last_name, first_name, phone, password_hash, email, id_card_number, role, status, created_at, last_login) VALUES
('Zhang San', 'Zhang', 'San', '98010001', '$2a$10$530qfqaUOPRAn5LzTSYvEuB8j2lyB5kzvxTmlEJZ8BsBQnRpd9fgG', 'zhangsan@example.com', 'A100001(1)', 0, 1, NOW(), NULL),
('Li Si', 'Li', 'Si', '98010002', '$2a$10$530qfqaUOPRAn5LzTSYvEuB8j2lyB5kzvxTmlEJZ8BsBQnRpd9fgG', 'lisi@example.com', 'A100002(2)', 0, 1, NOW(), NULL),
('Wang Wu', 'Wang', 'Wu', '98010003', '$2a$10$530qfqaUOPRAn5LzTSYvEuB8j2lyB5kzvxTmlEJZ8BsBQnRpd9fgG', 'wangwu@example.com', 'A100003(3)', 0, 1, NOW(), NULL),
('Zhao Liu', 'Zhao', 'Liu', '98010004', '$2a$10$530qfqaUOPRAn5LzTSYvEuB8j2lyB5kzvxTmlEJZ8BsBQnRpd9fgG', 'zhaoliu@example.com', 'A100004(4)', 0, 0, NOW(), NULL),
('Xiao Ming', 'Xiao', 'Ming', '98010005', '$2a$10$530qfqaUOPRAn5LzTSYvEuB8j2lyB5kzvxTmlEJZ8BsBQnRpd9fgG', 'xiaoming@example.com', 'A100005(5)', 0, 1, NOW(), NULL),
('Xiao Hong', 'Xiao', 'Hong', '98010006', '$2a$10$530qfqaUOPRAn5LzTSYvEuB8j2lyB5kzvxTmlEJZ8BsBQnRpd9fgG', 'xiaohong@example.com', 'A100006(6)', 0, 1, NOW(), NULL),
('David Chen', 'Chen', 'David', '98010007', '$2a$10$530qfqaUOPRAn5LzTSYvEuB8j2lyB5kzvxTmlEJZ8BsBQnRpd9fgG', 'david.chen@example.com', 'A100007(7)', 0, 1, NOW(), NULL);

-- Insert staff members (role=1), password is 123456
INSERT INTO users (username, last_name, first_name, phone, password_hash, email, id_card_number, role, status, created_at, last_login) VALUES
('John Staff', 'Staff', 'John', '98020001', '$2a$10$530qfqaUOPRAn5LzTSYvEuB8j2lyB5kzvxTmlEJZ8BsBQnRpd9fgG', 'john.staff@library.com', 'B200001(8)', 1, 1, NOW(), NULL),
('Mary Staff', 'Staff', 'Mary', '98020002', '$2a$10$530qfqaUOPRAn5LzTSYvEuB8j2lyB5kzvxTmlEJZ8BsBQnRpd9fgG', 'mary.staff@library.com', 'B200002(9)', 1, 1, NOW(), NULL),
('Peter Staff', 'Staff', 'Peter', '98020003', '$2a$10$530qfqaUOPRAn5LzTSYvEuB8j2lyB5kzvxTmlEJZ8BsBQnRpd9fgG', 'peter.staff@library.com', 'B200003(0)', 1, 1, NOW(), NULL);

-- Insert administrators (role=2), password is 123456 - e.g. admin@library.com
INSERT INTO users (username, last_name, first_name, phone, password_hash, email, id_card_number, role, status, created_at, last_login) VALUES
('Admin Master', 'Admin', 'Master', '98030001', '$2a$10$530qfqaUOPRAn5LzTSYvEuB8j2lyB5kzvxTmlEJZ8BsBQnRpd9fgG', 'admin@library.com', 'C300001(1)', 2, 1, NOW(), NULL),
('Super Admin', 'Admin', 'Super', '98030002', '$2a$10$530qfqaUOPRAn5LzTSYvEuB8j2lyB5kzvxTmlEJZ8BsBQnRpd9fgG', 'super.admin@library.com', 'C300002(2)', 2, 1, NOW(), NULL);

-- Sample resources: cover art stored under public/covers/ (JPG/PNG, downloaded from Open Library by ISBN where noted).
-- Full text: Project Gutenberg - https://www.gutenberg.org/files/{id}/{id}-0.txt
-- PDF: Mozilla pdf.js sample, arXiv (open access).
INSERT INTO resources (title, author, cover_url,isbn, description, type, file_url, file_format, total_copies, status, created_at) VALUES
(U&'The Little Prince\FF08\5C0F\738B\5B50\FF09', U&'Antoine de Saint-Exup\00E9ry\FF08\8056\4FEE\4F2F\91CC\FF09', '/covers/the-little-prince.png','9780486282120', 'English full text (Project Gutenberg). Local cover image.(ISBN 9780486282120)', 1, 'https://www.gutenberg.org/files/65199/65199-0.txt', 'TXT', 4, 1, NOW()),
('Pride and Prejudice', 'Jane Austen', '/covers/pride-and-prejudice.jpg','9780141439518', 'Public domain novel (Gutenberg). Cover from Open Library (ISBN 9780141439518).', 1, 'https://www.gutenberg.org/files/1342/1342-0.txt', 'TXT', 3, 1, NOW()),
('Frankenstein', 'Mary Shelley', '/covers/frankenstein.jpg','9780486282114', 'Public domain (Gutenberg). Cover from Open Library (ISBN 9780486282114).', 1, 'https://www.gutenberg.org/files/84/84-0.txt', 'TXT', 2, 1, NOW()),
('Moby-Dick', 'Herman Melville', '/covers/moby-dick.jpg','9780142437247', 'Public domain (Gutenberg). Cover from Open Library (ISBN 9780142437247).', 1, 'https://www.gutenberg.org/files/2701/2701-0.txt', 'TXT', 5, 1, NOW()),
('PLDI 2009 Sample (pdf.js)', 'Mozilla / Adobe Systems', '/covers/pldi-2009.jpg','9780596517748', 'Mozilla pdf.js sample PDF. Cover: Open Library (ISBN 9780596517748, JS-related).', 2, 'https://mozilla.github.io/pdf.js/web/compressed.tracemonkey-pldi-09.pdf', 'PDF', 1, 1, NOW()),
('Attention Is All You Need', 'Vaswani et al.', '/covers/attention-transformer.jpg','9780262035613', 'arXiv paper. Cover: Open Library (ISBN 9780262035613), deep learning).', 2, 'https://arxiv.org/pdf/1706.03762.pdf', 'PDF', 2, 1, NOW());

-- Insert sample borrow records (resource_id 1 = The Little Prince after seed order above)
INSERT INTO borrow_records (user_id, resource_id, borrow_time, due_time, return_time, status, fine, created_at) VALUES
(1, 1, '2026-03-01 10:00:00', '2026-03-15 10:00:00', '2026-03-14 09:00:00', 2, 0.00, NOW()),
(2, 2, '2026-03-05 14:30:00', '2026-03-19 14:30:00', NULL, 1, 0.00, NOW()),
(3, 3, '2026-02-20 09:00:00', '2026-03-06 09:00:00', '2026-03-10 10:00:00', 2, 5.00, NOW()),
(1, 4, '2026-03-10 11:00:00', '2026-03-24 11:00:00', NULL, 1, 0.00, NOW()),
(5, 5, '2026-03-08 15:00:00', '2026-03-22 15:00:00', '2026-03-20 14:00:00', 2, 0.00, NOW()),
(6, 1, '2026-03-12 10:00:00', '2026-03-26 10:00:00', NULL, 1, 0.00, NOW());

-- Insert sample transactions
INSERT INTO transactions (user_id, type, amount, payment_method, trade_no, status, remark, created_at) VALUES
(1, 1, 50.00, 1, 'TRX202603010001', 2, 'Deposit', NOW()),
(1, 2, 5.00, 1, 'TRX202603100002', 2, 'Late fee payment', NOW()),
(2, 1, 100.00, 2, 'TRX202603050003', 2, 'Deposit', NOW()),
(3, 2, 10.00, 1, 'TRX202603080004', 2, 'Late fee payment', NOW()),
(5, 1, 30.00, 2, 'TRX202603120005', 1, 'Pending deposit', NOW());

-- Verify seed data
SELECT user_id, username, last_name, first_name, email, phone, id_card_number, role, status FROM users;