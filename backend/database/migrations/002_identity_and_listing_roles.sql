CREATE TYPE user_role AS ENUM ('DRIVER', 'HOST', 'ADMIN');
CREATE TYPE account_status AS ENUM ('ACTIVE', 'SUSPENDED', 'DELETED');

ALTER TABLE users
  ADD COLUMN role user_role NOT NULL DEFAULT 'DRIVER',
  ADD COLUMN account_status account_status NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN password_hash text;

CREATE INDEX users_role_status_idx
  ON users (role, account_status);
