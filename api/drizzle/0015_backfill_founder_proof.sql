-- Data backfill. IDEMPOTENT: only touches rows where proof_key IS NULL.
-- Bug: a self-serve founder (new_society) uploads a residence proof on the request,
-- but newSocietyPlan didn't copy it onto their membership, so the Members tab showed
-- "No proof uploaded." Copy it from the admin_request for every existing founder.
UPDATE memberships m
SET proof_key = ar.residence_proof_key
FROM admin_requests ar
WHERE ar.requester_id = m.user_id
  AND ar.society_id = m.society_id
  AND ar.kind = 'new_society'
  AND ar.residence_proof_key IS NOT NULL
  AND m.proof_key IS NULL;
