-- Rankings and comments that visitors chose to send. visitor_id is a random
-- number their browser makes on the first send. It appears nowhere in
-- session_batches, so an opinion cannot be matched to anonymous gameplay.
--
-- The unique keys make a second send replace the first, so one browser counts
-- once however often someone changes their mind. Dates have no time of day
-- because the team only needs to know which answers are new.
CREATE TABLE feedback_rankings (
  id INTEGER PRIMARY KEY,
  visitor_id TEXT NOT NULL UNIQUE,
  nickname TEXT NOT NULL,
  ranking TEXT NOT NULL CHECK (json_valid(ranking)),
  updated_on TEXT NOT NULL
) STRICT;

CREATE TABLE feedback_comments (
  id INTEGER PRIMARY KEY,
  visitor_id TEXT NOT NULL,
  prototype TEXT NOT NULL,
  nickname TEXT NOT NULL,
  best TEXT NOT NULL,
  worst TEXT NOT NULL,
  fix TEXT NOT NULL,
  updated_on TEXT NOT NULL,
  UNIQUE (visitor_id, prototype)
) STRICT;
