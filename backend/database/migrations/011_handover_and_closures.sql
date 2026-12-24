ALTER TABLE parking_spaces ADD COLUMN partial_closures jsonb NOT NULL DEFAULT '[]'::jsonb
 CHECK (jsonb_typeof(partial_closures)='array' AND jsonb_array_length(partial_closures)<=180);
ALTER TABLE parking_visits ADD COLUMN gate_delegate uuid REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX gate_delegate_visits ON parking_visits(gate_delegate) WHERE gate_delegate IS NOT NULL;
