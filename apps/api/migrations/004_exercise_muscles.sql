-- Primary / secondary muscle targets for body-map highlighting (body-highlighter ids).
ALTER TABLE exercises
  ADD COLUMN IF NOT EXISTS primary_muscles jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS secondary_muscles jsonb NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN exercises.primary_muscles IS 'Body-highlighter muscle ids highlighted as primary (strong red)';
COMMENT ON COLUMN exercises.secondary_muscles IS 'Body-highlighter muscle ids highlighted as secondary (light red)';
