# 🚀 Local Startup Commands - Copy & Paste Ready

**Date**: January 19, 2026  
**Project**: Silmaril AI (investor_flow branch)  
**Status**: Ready to Start

---

## ✅ Prerequisites Check

- ✓ PostgreSQL: Running
- ✓ Conda: Available
- ✓ Ports: 5000, 8000, 8080 available
- ✓ .env files: All created with credentials
- ⚠️ Node.js v23: Need to verify and activate in each terminal

---

## 🎯 Setup Before Running

**Important**: Each terminal needs its own environment setup. Copy the commands exactly as shown below.

---

## 📍 Terminal 1: ML Engine (MLend)

**Command** (Copy and paste this entire block):

```bash
cd /home/moeez/Documents/Nexis/Nexis-Investor/nexis-ai/mlend && \
conda activate mlend_env && \
echo "Installing dependencies..." && \
pip install -r requirements.txt && \
echo "Starting MLend on port 5000..." && \
uvicorn api:app --reload --port 5000
```

**What to expect**:
```
INFO:     Uvicorn running on http://127.0.0.1:5000
INFO:     Application startup complete
```

**Check if working**:
- Open in browser: http://localhost:5000/docs
- Should see Swagger UI with API endpoints

---

## 📍 Terminal 2: Backend Service

**Wait**: Start this AFTER Terminal 1 MLend is running

**Command** (Copy and paste this entire block):

```bash
cd /home/moeez/Documents/Nexis/Nexis-Investor/nexis-ai/backend && \
nvm use 23 && \
echo "Installing npm packages..." && \
npm install && \
echo "Running database migrations..." && \
npm run migration:run && \
echo "Seeding sectors..." && \
npm run seed:sectors && \
echo "Starting backend on port 8000..." && \
npm run start:dev
```

**What to expect**:
```
[Nest] 12345  - 01/19/2026, 3:30:00 PM     LOG [NestFactory] Starting Nest application...
🚀 Server is running on http://0.0.0.0:8000
📘 Swagger UI: /api
```

**Check if working**:
- Open in browser: http://localhost:8000/api
- Should see Swagger documentation

---

## 📍 Terminal 3: Frontend Service

**Wait**: Start this AFTER Terminal 2 Backend is running

**Command** (Copy and paste this entire block):

```bash
cd /home/moeez/Documents/Nexis/Nexis-Investor/nexis-ai/frontend && \
nvm use 23 && \
echo "Installing npm packages..." && \
npm install && \
echo "Starting frontend on port 8080..." && \
npm run dev
```

**What to expect**:
```
  ➜  Local:   http://127.0.0.1:8080/
  ➜  press h to show help
```

**Check if working**:
- Open in browser: http://localhost:8080
- Should see the frontend UI

---

## 🔄 Quick Restart (After Initial Setup)

Once everything is installed, you can use faster commands:

**Terminal 1** (MLend):
```bash
cd mlend && conda activate mlend_env && uvicorn api:app --reload --port 5000
```

**Terminal 2** (Backend):
```bash
cd backend && nvm use 23 && npm run start:dev
```

**Terminal 3** (Frontend):
```bash
cd frontend && nvm use 23 && npm run dev
```

---

## ✅ Verification Checklist

After all three terminals show "running" messages:

- [ ] MLend: http://localhost:5000/docs → Shows API docs
- [ ] Backend: http://localhost:8000/api → Shows Swagger UI
- [ ] Frontend: http://localhost:8080 → Shows web interface

All three should load without errors.

---

## 🧪 Test Features

### Test Google OAuth Login
1. Go to http://localhost:8080
2. Click login
3. Should offer Google OAuth option
4. Try logging in with your Google account

### Test AI Features
1. Login to the application
2. Upload a deal document (PDF/PPTX)
3. Should parse with OpenAI API
4. Should generate summary and scoring

### Test API Endpoints
```bash
# Get available endpoints
curl http://localhost:8000/api

# Get MLend health
curl http://localhost:5000/docs
```

---

## 🐛 Troubleshooting

### Port Already in Use
If you see "Port 8000 already in use":
```bash
# Find what's using the port
lsof -i :8000

# Kill the process
kill -9 <PID>
```

### Module Not Found
If you see "Cannot find module":
```bash
# Terminal 1 (MLend)
pip install -r requirements.txt

# Terminal 2 (Backend)
npm install

# Terminal 3 (Frontend)
npm install
```

### Database Connection Error
If backend can't connect to database:
```bash
# Check PostgreSQL is running
ps aux | grep postgres

# Check if database exists
psql -h localhost -U postgres -l
```

### Node Version Wrong
```bash
# Check current version
nvm current

# Switch to v23
nvm use 23

# If not installed
nvm install 23
```

---

## 🛑 Stopping Services

To stop all services gracefully:

1. **Terminal 1**: Press `Ctrl+C`
2. **Terminal 2**: Press `Ctrl+C`
3. **Terminal 3**: Press `Ctrl+C`

---

## 📊 Service Status

Check if services are running:

```bash
# All services
netstat -tlnp 2>/dev/null | grep -E ':(5000|8000|8080)'

# Or individual checks
curl -s http://localhost:5000/docs > /dev/null && echo "✓ MLend running" || echo "✗ MLend down"
curl -s http://localhost:8000/api > /dev/null && echo "✓ Backend running" || echo "✗ Backend down"
curl -s http://localhost:8080 > /dev/null && echo "✓ Frontend running" || echo "✗ Frontend down"
```

---

## 📝 Logs

Each terminal will show logs in real-time:

- **Terminal 1**: MLend logs (API calls, errors)
- **Terminal 2**: Backend logs (requests, migrations, errors)
- **Terminal 3**: Frontend logs (Vite build info, HMR updates)

Watch for:
- ✓ "Server running" messages
- ✗ Error messages (red text)
- ⚠️ Warning messages (yellow text)

---

## 🎯 Next Steps

1. Open 3 new terminals
2. Copy commands from Terminal 1, 2, 3 sections above
3. Paste into each terminal (one command per terminal)
4. Wait for "running" messages in each
5. Open http://localhost:8080 in browser
6. Test login and features

---

## 💡 Pro Tips

- **Keep terminals open** to see logs while testing
- **Watch for errors** in the terminal where service is running
- **Restart individual services** without restarting others
- **Use Ctrl+C** to stop a service
- **Auto-reload enabled** - changes to code apply immediately

---

## 🆘 Getting Help

For issues:
- Check QUICK_REFERENCE.md for common problems
- Check RUN_PLAN.md for detailed setup
- Watch terminal logs for error messages
- Review .env files are configured correctly

---

**Ready to Start**: YES  
**All Services**: Ready  
**Credentials**: Configured  
**Database**: Connected
