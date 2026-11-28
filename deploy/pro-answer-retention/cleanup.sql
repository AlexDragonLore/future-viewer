-- Match the signed-in history order, including questions with a pending answer.
WITH ranked AS (
    SELECT r.id, r.user_id, row_number() OVER (
        PARTITION BY r.user_id ORDER BY r.created_at DESC, r.id DESC
    ) AS question_number
    FROM public.readings AS r
    JOIN public.users AS u ON u.id = r.user_id
    WHERE u.subscription_status = 1 AND u.subscription_expires_at > statement_timestamp()
)
UPDATE public.readings AS r
SET ai_interpretation = NULL
FROM ranked
WHERE ranked.question_number > 50
  AND r.id = ranked.id AND r.user_id = ranked.user_id
  AND r.ai_interpretation IS NOT NULL;
