-- Run in a disposable PostgreSQL database with psql -X -f tests/retention.sql.
\set ON_ERROR_STOP on
BEGIN;
CREATE TABLE public.users (
    id integer PRIMARY KEY,
    subscription_status integer NOT NULL,
    subscription_expires_at timestamptz
);
CREATE TABLE public.readings (
    id uuid PRIMARY KEY,
    user_id integer REFERENCES public.users,
    created_at timestamptz NOT NULL,
    question text NOT NULL,
    ai_interpretation text,
    ai_model text
);
INSERT INTO public.users VALUES
    (1, 1, now() + interval '1 day'), (2, 1, now() + interval '2 days'),
    (3, 1, now() - interval '1 day'), (4, 0, NULL),
    (5, 3, now() + interval '1 day'), (6, 1, NULL);

-- User 1 has 52 questions, user 2 has exactly 50. The other owners and
-- guests each have 52. Questions 2 and 3 tie in time at the retention boundary.
INSERT INTO public.readings
SELECT lpad((owner * 100 + seq)::text, 32, '0')::uuid, nullif(owner, 0),
       timestamptz '2026-01-01 UTC' + greatest(seq, 3) * interval '1 minute',
       format('question %s/%s', owner, seq),
       CASE WHEN owner = 1 AND seq = 52 THEN NULL ELSE format('answer %s/%s', owner, seq) END,
       'test-model'
FROM generate_series(0, 6) AS owner
CROSS JOIN LATERAL generate_series(1, CASE owner WHEN 2 THEN 50 ELSE 52 END) AS seq;

CREATE TEMP TABLE expected AS TABLE public.readings;
UPDATE expected SET ai_interpretation = NULL WHERE question IN ('question 1/1', 'question 1/2');
CREATE FUNCTION pg_temp.assert_expected() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT * FROM expected EXCEPT SELECT * FROM public.readings)
       OR EXISTS (SELECT * FROM public.readings EXCEPT SELECT * FROM expected) THEN
        RAISE EXCEPTION 'Stored questions, protected answers or metadata differ from expected';
    END IF;
END;
$$;

\ir ../cleanup.sql
SELECT pg_temp.assert_expected();
\ir ../cleanup.sql
SELECT pg_temp.assert_expected();

INSERT INTO public.readings VALUES ('ffffffff-ffff-ffff-ffff-ffffffffffff', 2, now(), 'new question', 'new answer', 'test-model');
INSERT INTO expected SELECT * FROM public.readings WHERE question = 'new question';
UPDATE expected SET ai_interpretation = NULL WHERE question = 'question 2/1';
\ir ../cleanup.sql
SELECT pg_temp.assert_expected();
ROLLBACK;
