# ✅ Environment Setup Complete

## Summary of Changes

### Created Files (All Backed Up)
```
✓ backend/.env          (655 bytes)  → Backup: .backups/env-20260119-151942/backend.env.backup
✓ frontend/.env         (306 bytes)  → Backup: .backups/env-20260119-151942/frontend.env.backup
✓ mlend/.env            (577 bytes)  → Backup: .backups/env-20260119-151942/mlend.env.backup
```

### Documentation Created
```
✓ RUN_PLAN.md                   - Complete startup guide
✓ ENV_SETUP_SUMMARY.md          - Detailed environment configuration
✓ QUICK_REFERENCE.md            - This file
```

---

## 🔧 Required Actions Before Running

### 1️⃣ Add Your OpenAI API Key
Edit: `mlend/.env`
```bash
OPENAI_API_KEY=sk-your-actual-api-key-here
```

### 2️⃣ Verify PostgreSQL Database
Check if `nexis_db_dev` database exists. If not, create it:
```bash
# Option A: Using psql (if postgresql-client installed)
psql -h localhost -U postgres -c "CREATE DATABASE nexis_db_dev;"

# Option B: If that fails, the migration will attempt to create tables
cd backend/ && npm run migration:run
```

### 3️⃣ Node.js Version Check
```bash
nvm use 23  # Required for backend/frontend
node --version  # Should show v23.x.x
```

---

## 🚀 Quick Start Commands

### Terminal 1: ML Engine
```bash
cd mlend/
conda activate mlend_env
pip install -r requirements.txt
uvicorn api:app --reload --port 5000
```

### Terminal 2: Backend
```bash
cd backend/
nvm use 23
npm install
npm run migration:run        # First time only
npm run seed:sectors         # First time only
npm run start:dev
```

### Terminal 3: Frontend
```bash
cd frontend/
nvm use 23
npm install
npm run dev
```

---

## 📋 Verification Checklist

After all three services start, verify:

- [ ] MLend API running: http://localhost:5000/docs
- [ ] Backend running: http://localhost:8000/api
- [ ] Frontend running: http://localhost:8080
- [ ] Database connected (check backend console for connection success)
- [ ] No CORS errors in browser console

---

## 📁 File Structure Overview
```
nexis-ai/
├── backend/
│   ├── .env                    ← Added with DATABASE_URL, etc
│   ├── src/
│   └── package.json
├── frontend/
│   ├── .env                    ← Added with API URLs
│   ├── src/
│   └── package.json
├── mlend/
│   ├── .env                    ← Added with OpenAI API key placeholder
│   ├── api.py
│   ├── requirements.txt
│   └── ...
├── .backups/
│   └── env-20260119-151942/   ← All backups stored here
│       ├── backend.env.backup
│       ├── frontend.env.backup
│       └── mlend.env.backup
├── RUN_PLAN.md                 ← Detailed setup instructions
├── ENV_SETUP_SUMMARY.md        ← Environment configuration details
└── QUICK_REFERENCE.md          ← This file
```

---

## 🔐 Important Notes

### Security
- ⚠️ Do NOT commit `.env` files to git
- ✅ `.env` is already in `.gitignore` (if properly configured)
- Update `OPENAI_API_KEY` before running
- Change `JWT_SECRET` in production

### Backups
- All created files are backed up in `.backups/env-20260119-151942/`
- Keep this directory as reference
- Create new backup timestamps for future changes: `.backups/env-YYYYMMDD-HHMMSS/`

### Database
- PostgreSQL is running on default port (5432)
- Default credentials in `.env`: postgres:postgres
- Change these for production!

---

## 🆘 Troubleshooting

### Port Already in Use
```bash
# Find what's using the port
lsof -i :8000  # or :5000, :8080

# Kill if needed
kill -9 <PID>
```

### Database Connection Failed
```bash
# Check PostgreSQL is running
ps aux | grep postgres

# Test connection manually
psql -h localhost -U postgres -c "SELECT version();"
```

### Node Version Mismatch
```bash
nvm list          # See installed versions
nvm install 23    # Install v23 if missing
nvm use 23        # Switch to v23
```

### CORS or API Connection Issues
1. Verify all three services are running
2. Check URLs in `.env` files match actual service URLs
3. Review browser console for specific errors
4. Check CORS configuration in backend/src/main.ts

---

## 📞 Service Status Command
```bash
# Check if all ports are listening
netstat -tlnp | grep -E ':(5000|8000|8080)'

# Or using lsof
lsof -i -P -n | grep -E '(5000|8000|8080)'
```

---

**Setup Date**: January 19, 2026  
**Status**: Ready to run  
**Branch**: `investor_flow`
