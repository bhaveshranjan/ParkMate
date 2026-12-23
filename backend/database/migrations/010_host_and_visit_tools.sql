-- Existing descriptions and exact coordinates remain private. Explicitly public fields start blank.
ALTER TABLE parking_spaces
 ADD COLUMN paused boolean NOT NULL DEFAULT false,
 ADD COLUMN buffer_minutes smallint NOT NULL DEFAULT 0 CHECK(buffer_minutes BETWEEN 0 AND 60),
 ADD COLUMN vehicle_fit text NOT NULL DEFAULT 'Ask host' CHECK(vehicle_fit IN ('Bike','Compact','Sedan','SUV','Ask host')),
 ADD COLUMN public_area text NOT NULL DEFAULT '',
 ADD COLUMN photo text CHECK(length(photo) <= 85000),
 ADD COLUMN calendar_version integer NOT NULL DEFAULT 0;
CREATE TABLE parking_visits (
 reservation_id uuid PRIMARY KEY REFERENCES reservations(id),
 plate text, code_hash text, code_until timestamptz, attempts smallint NOT NULL DEFAULT 0,
 entered_at timestamptz, departed_at timestamptz,
 stars smallint CHECK(stars BETWEEN 1 AND 5), review text CHECK(length(review)<=320),
 CHECK(departed_at IS NULL OR entered_at IS NOT NULL)
);
CREATE TABLE parking_cases (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), reservation_id uuid NOT NULL REFERENCES reservations(id),
 opened_by uuid NOT NULL REFERENCES users(id), category text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 resolved_at timestamptz, escalated boolean NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX one_open_case ON parking_cases (reservation_id,opened_by) WHERE resolved_at IS NULL;
CREATE INDEX cases_for_stay ON parking_cases(reservation_id);
CREATE TABLE parking_messages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), case_id uuid NOT NULL REFERENCES parking_cases(id),
 author_id uuid NOT NULL REFERENCES users(id), body text NOT NULL CHECK(length(body) BETWEEN 1 AND 600), sent_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX messages_for_case ON parking_messages(case_id,sent_at);
ALTER TABLE parking_visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE parking_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE parking_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON parking_visits, parking_cases, parking_messages FROM PUBLIC;
