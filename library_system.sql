\c postgres


SELECT pg_terminate_backend(pid)
FROM pg_stat_activity
WHERE datname = 'library_system' AND pid <> pg_backend_pid();


DROP DATABASE IF EXISTS library_system;


CREATE DATABASE library_system
    WITH ENCODING 'UTF8'
    LC_COLLATE 'C'
    LC_CTYPE 'C'
    TEMPLATE template0;


\c library_system;


CREATE TABLE users (
    user_id SERIAL PRIMARY KEY,
    username VARCHAR(50) NOT NULL,
    last_name VARCHAR(50) NOT NULL DEFAULT '',
    first_name VARCHAR(50) NOT NULL DEFAULT '',
    phone VARCHAR(20),
    password_hash VARCHAR(255) NOT NULL,
    email VARCHAR(100) NOT NULL,
    role SMALLINT DEFAULT 0,
    status SMALLINT DEFAULT 1,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    last_login TIMESTAMPTZ,
    avatar_url VARCHAR(500),
    mobile_phone VARCHAR(20),
    residential_address VARCHAR(500),
    id_card_number VARCHAR(30),
    
    CONSTRAINT uk_users_phone UNIQUE (phone),
    CONSTRAINT uk_users_email UNIQUE (email),
    CONSTRAINT uk_users_id_card_number UNIQUE (id_card_number),
    CONSTRAINT ck_users_role CHECK (role IN (0, 1, 2)),
    CONSTRAINT ck_users_status CHECK (status IN (0, 1))
);


CREATE TABLE resources (
    resource_id SERIAL PRIMARY KEY,
    title VARCHAR(200) NOT NULL,
    author VARCHAR(100),
    cover_url VARCHAR(500),
    isbn VARCHAR(20) UNIQUE,
    description TEXT,
    type SMALLINT NOT NULL,
    file_url VARCHAR(500),
    file_format VARCHAR(20),
    total_copies INTEGER DEFAULT 1,
    status SMALLINT DEFAULT 1,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    
    CONSTRAINT ck_resources_type CHECK (type IN (1, 2, 3)),
    CONSTRAINT ck_resources_status CHECK (status IN (0, 1))
);


CREATE TABLE borrow_records (
    borrow_id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL,
    resource_id INTEGER NOT NULL,
    borrow_time TIMESTAMPTZ NOT NULL,
    due_time TIMESTAMPTZ NOT NULL,
    return_time TIMESTAMPTZ,
    status SMALLINT DEFAULT 1,
    fine DECIMAL(10,2) DEFAULT 0.00,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    
    CONSTRAINT fk_borrow_records_users FOREIGN KEY (user_id) REFERENCES users(user_id),
    CONSTRAINT fk_borrow_records_resources FOREIGN KEY (resource_id) REFERENCES resources(resource_id),
    CONSTRAINT ck_borrow_records_status CHECK (status IN (1, 2, 3)),
    CONSTRAINT ck_borrow_records_fine CHECK (fine >= 0),
    CONSTRAINT ck_borrow_records_due_time CHECK (due_time > borrow_time)
);


CREATE TABLE transactions (
    transaction_id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL,
    type SMALLINT NOT NULL,
    amount DECIMAL(10,2) NOT NULL,
    payment_method SMALLINT,
    trade_no VARCHAR(64),
    status SMALLINT DEFAULT 1,
    remark VARCHAR(255),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    
    CONSTRAINT fk_transactions_users FOREIGN KEY (user_id) REFERENCES users(user_id),
    CONSTRAINT ck_transactions_type CHECK (type IN (1, 2, 3, 4)),
    CONSTRAINT ck_transactions_payment_method CHECK (payment_method IN (1, 2)),
    CONSTRAINT ck_transactions_amount CHECK (amount > 0),
    CONSTRAINT ck_transactions_status CHECK (status IN (1, 2))
);

\echo 'Database library_system created successfully!'
