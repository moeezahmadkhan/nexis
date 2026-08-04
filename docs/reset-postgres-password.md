# Reset PostgreSQL `postgres` User Password (when you don't remember it)

Use these steps on the machine where PostgreSQL is installed (e.g. m_390's Ubuntu desktop).

## 1. Find PostgreSQL config directory

```bash
sudo -u postgres psql -t -c "SHOW hba_file;"
```

If that fails (e.g. asks for postgres password), try:

```bash
sudo find /etc/postgresql -name pg_hba.conf 2>/dev/null
```

Typical path: `/etc/postgresql/14/main/pg_hba.conf` (version number may differ: 12, 14, 16, etc.).

## 2. Backup and edit `pg_hba.conf`

```bash
# Replace 14 with your version if different
sudo cp /etc/postgresql/14/main/pg_hba.conf /etc/postgresql/14/main/pg_hba.conf.bak
sudo nano /etc/postgresql/14/main/pg_hba.conf
```

Find the lines for **local** and **IPv4 local** that look like:

```
local   all   all   md5
host    all   all   127.0.0.1/32   md5
```

(or `scram-sha-256` instead of `md5`). **Temporarily** change `md5` (or `scram-sha-256`) to **trust** for local only:

```
local   all   all   trust
host    all   all   127.0.0.1/32   md5
```

So: only the first column’s auth method is changed to `trust`. Save and exit.

## 3. Restart PostgreSQL

```bash
sudo systemctl restart postgresql
```

(or `sudo service postgresql restart` on some systems).

## 4. Set new password (no password needed this time)

```bash
sudo -u postgres psql -c "ALTER USER postgres WITH PASSWORD 'YourNewPassword';"
```

Use a real password; you’ll need it for `psql -U postgres` and for creating `nexis_user` in the next step.

## 5. Restore `pg_hba.conf` (re-enable password auth)

```bash
sudo nano /etc/postgresql/14/main/pg_hba.conf
```

Change `trust` back to **md5** (or **scram-sha-256**):

```
local   all   all   md5
```

Save, then restart again:

```bash
sudo systemctl restart postgresql
```

## 6. Create Silmaril user and database

```bash
export PGPASSWORD='YourNewPassword'
psql -h localhost -U postgres -c "CREATE USER nexis_user WITH PASSWORD 'nexis_password';"
psql -h localhost -U postgres -c "CREATE DATABASE nexis_db_dev OWNER nexis_user;"
psql -h localhost -U postgres -c "GRANT ALL PRIVILEGES ON DATABASE nexis_db_dev TO nexis_user;"
psql -h localhost -U postgres -d nexis_db_dev -c "GRANT ALL ON SCHEMA public TO nexis_user;"
unset PGPASSWORD
```

If `nexis_user` or `nexis_db_dev` already exist, you can skip those lines or reset the user password:

```bash
psql -h localhost -U postgres -c "ALTER USER nexis_user WITH PASSWORD 'nexis_password';"
```

After this, the backend’s `DATABASE_URL=postgresql://nexis_user:nexis_password@localhost:5432/nexis_db_dev` should work.
