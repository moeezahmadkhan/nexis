# Start Silmaril on 3090 (or m_390)


## Start

From the repo root on 3090:
cd Desktop/Silmaril/
```bash
./start.sh
```

Services run in background; logs:

- `tail -f backend/backend.log`
- `tail -f frontend/frontend.log`
- `tail -f mlend/mlend.log`

**URLs:** Frontend `http://localhost:8080` (or `http://<server-ip>:8080`), Backend `:8000`, API docs `:8000/api`, MLend `:5000/health`.

## Stop

```bash
./stop.sh
```

Or: `pkill -f "nest start"`; `pkill -f "uvicorn"`; `pkill -f "vite"`.

