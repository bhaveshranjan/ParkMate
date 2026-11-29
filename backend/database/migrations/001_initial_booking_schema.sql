CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE space_type AS ENUM ('APARTMENT', 'OFFICE', 'DRIVEWAY', 'GARAGE', 'OTHER');
CREATE TYPE listing_status AS ENUM ('DRAFT', 'PUBLISHED', 'SUSPENDED', 'ARCHIVED');
CREATE TYPE reservation_status AS ENUM (
  'HOLD',
  'CONFIRMED',
  'ACTIVE',
  'COMPLETED',
  'CANCELLED',
  'EXPIRED',
  'PAYMENT_FAILED',
  'DISPUTED'
);

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  display_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE parking_spaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id),
  name text NOT NULL,
  description text,
  space_type space_type NOT NULL,
  status listing_status NOT NULL DEFAULT 'DRAFT',
  address_line1 text NOT NULL,
  city text NOT NULL,
  postal_code text NOT NULL,
  country_code char(2) NOT NULL,
  timezone text NOT NULL,
  location geography(Point, 4326) NOT NULL,
  hourly_rate_minor integer NOT NULL CHECK (hourly_rate_minor >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX parking_spaces_location_gix
  ON parking_spaces USING gist (location);
CREATE INDEX parking_spaces_search_idx
  ON parking_spaces (status, space_type, city);

CREATE TABLE availability_windows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parking_space_id uuid NOT NULL REFERENCES parking_spaces(id) ON DELETE CASCADE,
  weekday smallint NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  start_local time NOT NULL,
  end_local time NOT NULL,
  CHECK (start_local < end_local),
  UNIQUE (parking_space_id, weekday, start_local, end_local)
);

CREATE TABLE availability_exceptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parking_space_id uuid NOT NULL REFERENCES parking_spaces(id) ON DELETE CASCADE,
  exception_date date NOT NULL,
  is_available boolean NOT NULL,
  start_local time,
  end_local time,
  CHECK (
    (is_available = false AND start_local IS NULL AND end_local IS NULL)
    OR
    (is_available = true AND start_local IS NOT NULL AND end_local IS NOT NULL AND start_local < end_local)
  ),
  UNIQUE (parking_space_id, exception_date, start_local, end_local)
);

CREATE TABLE reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parking_space_id uuid NOT NULL REFERENCES parking_spaces(id),
  driver_id uuid NOT NULL REFERENCES users(id),
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  reserved_range tstzrange NOT NULL,
  status reservation_status NOT NULL DEFAULT 'HOLD',
  hold_expires_at timestamptz,
  price_minor integer NOT NULL CHECK (price_minor >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (start_at < end_at),
  CHECK (lower(reserved_range) = start_at),
  CHECK (upper(reserved_range) = end_at),
  CHECK (NOT isempty(reserved_range))
);

CREATE INDEX reservations_space_time_idx
  ON reservations USING gist (parking_space_id, reserved_range);
CREATE INDEX reservations_driver_idx
  ON reservations (driver_id, start_at DESC);

ALTER TABLE reservations
  ADD CONSTRAINT reservations_no_overlap
  EXCLUDE USING gist (parking_space_id WITH =, reserved_range WITH &&)
  WHERE (status IN ('HOLD', 'CONFIRMED', 'ACTIVE'));
