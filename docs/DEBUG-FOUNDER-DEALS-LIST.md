# Debug: Deals list empty but upload blocked ("only one founder deal")

If a founder sees "0 Deals" but gets "Only one founder deal can be active at a time" on upload, the backend considers them linked to a deal that the list query was not returning. The code now forces the list to include every deal returned by the same "founder deal" logic used for the block.

## 1. Deploy the fix

On the VM:

```bash
cd /opt/silmaril
git pull
docker compose build backend && docker compose up -d backend
```

Then hard-refresh the app (or clear cache) and open **Deals** again. The deal that triggers the block should appear.

---

## 2. If the list is still empty: check the DB

Run these on the VM to see how the user is linked to deals (replace the email with the one you use, e.g. `bscs21040@itu.edu.pk`):

```bash
# Replace with your user email
EMAIL="bscs21040@itu.edu.pk"

docker compose exec db psql -U nexis_user -d nexis_db_dev -c "
-- User id for this email
SELECT id, email, first_name, last_name FROM users WHERE LOWER(email) = LOWER('$EMAIL');

-- Deals where user is startup founder (startups.founder_user_id = user.id)
SELECT d.id AS deal_id, s.name AS startup_name, s.founder_user_id
FROM deals d
JOIN startups s ON s.id = d.startup_id
JOIN users u ON u.id = s.founder_user_id
WHERE LOWER(u.email) = LOWER('$EMAIL');

-- Deals where user appears as deal_referrer (by user id or email)
SELECT d.id AS deal_id, dr.founder_email, dr.founder_user_id
FROM deals d
JOIN deal_referrers dr ON dr.deal_id = d.id
WHERE dr.founder_user_id IN (SELECT id FROM users WHERE LOWER(email) = LOWER('$EMAIL'))
   OR LOWER(dr.founder_email) = LOWER('$EMAIL');

-- Deals where user is in startup_contacts as founder
SELECT d.id AS deal_id, sc.email AS contact_email
FROM deals d
JOIN startups s ON s.id = d.startup_id
JOIN startup_contacts sc ON sc.startup_id = s.id AND sc.founder = TRUE
WHERE LOWER(sc.email) = LOWER('$EMAIL');
"
```

Any deal_id that appears in one of these result sets is one the backend treats as "your deal" and should now also appear in the Deals list after the fix.
