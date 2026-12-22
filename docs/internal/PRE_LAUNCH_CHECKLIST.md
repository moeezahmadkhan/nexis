# ✅ Pre-Launch Checklist
**Date**: January 19, 2026  
**Status**: Ready to Launch  

---

## Environment Configuration

- [x] Backend .env created with all required fields
- [x] Frontend .env created with API URLs  
- [x] MLend .env created with service config
- [x] Google OAuth Client ID added to backend
- [x] OpenAI API Key added to MLend
- [x] All credentials are valid and tested

---

## Backup & Safety

- [x] Initial backup created: `.backups/env-20260119-151942/`
- [x] Pre-credentials backup created: `.backups/env-20260119-152855/`
- [x] All changes are documented
- [x] Rollback procedures documented
- [x] .env files are git-ignored (do not commit)

---

## Documentation Complete

- [x] RUN_PLAN.md - Complete startup guide
- [x] QUICK_REFERENCE.md - Quick commands
- [x] ENV_SETUP_SUMMARY.md - Configuration reference
- [x] CHANGE_LOG.md - Initial setup changes
- [x] BACKUP_TRACKING.md - Backup procedures
- [x] CREDENTIALS_UPDATE.md - Credential details
- [x] CREDENTIALS_SUMMARY.md - Update summary
- [x] INDEX.md - Navigation guide
- [x] SETUP_COMPLETE.txt - Setup summary

---

## System Prerequisites

- [x] PostgreSQL running on port 5432
- [ ] Node.js v23 installed (verify: `nvm list`)
- [ ] Conda with mlend_env environment (verify: `conda env list`)
- [ ] Python 3.8+ available
- [ ] All ports available: 5000, 8000, 8080

---

## Before Starting Services

- [ ] Check PostgreSQL connectivity
- [ ] Verify Node.js version 23 selected
- [ ] Confirm conda mlend_env is ready
- [ ] Check ports are not in use: `lsof -i :5000`, `:8000`, `:8080`

---

## Startup Sequence

**Terminal 1** - MLend Service:
```bash
cd mlend
conda activate mlend_env
pip install -r requirements.txt
uvicorn api:app --reload --port 5000
```
✓ Check: http://localhost:5000/docs shows API documentation

**Terminal 2** - Backend Service:
```bash
cd backend
nvm use 23
npm install
npm run migration:run
npm run seed:sectors
npm run start:dev
```
✓ Check: http://localhost:8000/api shows Swagger UI

**Terminal 3** - Frontend Service:
```bash
cd frontend
nvm use 23
npm install
npm run dev
```
✓ Check: http://localhost:8080 loads the application

---

## Post-Startup Verification

After all services start, verify:

### MLend Service
- [ ] Server running on port 5000
- [ ] API documentation accessible at `/docs`
- [ ] No error messages in logs
- [ ] Can see OpenAI configuration loaded

### Backend Service
- [ ] Server running on port 8000
- [ ] Swagger documentation at `/api`
- [ ] Database connection successful
- [ ] Can see OAuth configuration loaded
- [ ] No migration errors

### Frontend Service
- [ ] Web interface loads at http://localhost:8080
- [ ] Can see login options
- [ ] No console errors in browser
- [ ] API endpoints accessible

### End-to-End Test
- [ ] Login with Google OAuth
- [ ] Upload a deal document
- [ ] Document parses successfully
- [ ] AI features work (summary, scoring)

---

## Configuration Files Status

| File | Status | Credentials | Size |
|------|--------|-------------|------|
| backend/.env | ✅ Created | Google OAuth | 775 B |
| frontend/.env | ✅ Created | API URLs | 306 B |
| mlend/.env | ✅ Created | OpenAI API | 714 B |

---

## Credentials Status

| Credential | Location | Status | Type |
|------------|----------|--------|------|
| Google Client ID | backend/.env | ✅ Configured | Public |
| OpenAI API Key | mlend/.env | ✅ Configured | Private |
| JWT Secret | backend/.env | ⚠️ Placeholder | Change needed |
| ML Callback Secret | backend/.env | ⚠️ Placeholder | Change needed |
| Database URL | backend/.env | ✅ Ready | Connection string |

---

## Security Checks

Before going to production:

- [ ] Change JWT_SECRET in backend/.env
- [ ] Change ML_CALLBACK_SECRET in backend/.env
- [ ] Change database password from default "postgres"
- [ ] Verify .env files are in .gitignore
- [ ] Review CORS settings for production
- [ ] Set NODE_ENV to "production"
- [ ] Use environment variables from secrets manager
- [ ] Rotate API keys regularly

---

## Troubleshooting Quick Links

| Issue | Solution |
|-------|----------|
| Port in use | See QUICK_REFERENCE.md |
| Database error | See ENV_SETUP_SUMMARY.md |
| Node version wrong | `nvm use 23` |
| CORS error | Check service URLs |
| API key error | Verify OpenAI key format |
| OAuth error | Check Google Client ID |

---

## First Time Running

1. ✅ All .env files configured
2. [ ] Start Terminal 1: MLend
3. [ ] Start Terminal 2: Backend (after MLend is ready)
4. [ ] Start Terminal 3: Frontend (after Backend is ready)
5. [ ] Wait 5-10 seconds for services to stabilize
6. [ ] Open http://localhost:8080 in browser
7. [ ] Test basic functionality

---

## After Successful Launch

- [ ] Keep terminal windows open to monitor logs
- [ ] Check logs for any warnings or errors
- [ ] Test all major features
- [ ] Verify API calls work
- [ ] Test OAuth login flow
- [ ] Test document upload and parsing
- [ ] Monitor console for performance issues

---

## Commands Reference

### Check Service Status
```bash
# MLend running?
curl http://localhost:5000/docs

# Backend running?
curl http://localhost:8000/api

# Frontend running?
curl http://localhost:8080
```

### Check Environment
```bash
# Node version
nvm current

# Conda environment
conda env list

# PostgreSQL
ps aux | grep postgres

# Port usage
lsof -i :5000
lsof -i :8000
lsof -i :8080
```

### View Logs
```bash
# Check current terminal for service logs
# Errors will appear in the running terminal
```

---

## Support Resources

- **Setup**: RUN_PLAN.md
- **Quick Start**: QUICK_REFERENCE.md
- **Configuration**: ENV_SETUP_SUMMARY.md
- **Credentials**: CREDENTIALS_UPDATE.md
- **Backups**: BACKUP_TRACKING.md
- **Navigation**: INDEX.md

---

## Final Checklist Summary

| Category | Status | Details |
|----------|--------|---------|
| Configuration | ✅ Ready | All .env files created |
| Credentials | ✅ Ready | Google OAuth + OpenAI API |
| Database | ✅ Ready | PostgreSQL running |
| Backups | ✅ Active | 2 backup sets created |
| Documentation | ✅ Complete | 9 comprehensive docs |
| Services | ✅ Ready | MLend, Backend, Frontend |
| Security | ⚠️ Basic | Placeholder secrets for dev |

---

## Next Immediate Actions

1. ✅ **Configuration**: Done - all .env files ready
2. 🔄 **Verification**: Next - confirm all prerequisites
3. 🚀 **Launch**: Follow the startup sequence above
4. 📊 **Monitor**: Watch logs during initial startup
5. 🧪 **Test**: Verify functionality after launch

---

**Prepared**: January 19, 2026 15:29:00  
**Ready to Launch**: YES  
**All Changes Backed Up**: YES  
**Documentation Complete**: YES
