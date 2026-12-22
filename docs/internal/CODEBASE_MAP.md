# DealX Codebase: File-by-File Reference

This document provides a detailed breakdown of every significant file in the DealX project.

---

## 1. Project Root

- `start.sh`: Shell script to start all services (Backend, Frontend, ML) concurrently.
- `stop.sh`: Shell script to stop all running project services.
- `README.md`: General project overview and setup instructions.
- `.env` (Various): Environment variables (Database URLs, API keys, GCS bucket names).
- `CODEBASE_MAP.md`: This file (Project structure reference).
- `CREDENTIALS_UPDATE.md`: Documentation on how to update service credentials.

---

## 2. Backend (`/backend`)

### Core & Config

- `Dockerfile`: Instructions for containerizing the NestJS backend.
- `package.json`: Backend dependencies and scripts (`npm run dev`, `npm run build`).
- `tsconfig.json`: TypeScript compiler configuration.
- `nest-cli.json`: Configuration for the NestJS CLI.
- `cors.json`: (Optional) CORS policy configuration for production.
- `run-migrations.ts`: Script to manually trigger TypeORM database migrations.

### Source Code (`/backend/src`)

- `main.ts`: Application entry point. Sets up the NestJS app, Swagger docs, and port.
- `app.module.ts`: Root module; imports and connects all other feature modules.
- `app.controller.ts` / `app.service.ts`: Basic "Heartbeat" endpoints to check if server is alive.
- `data-source.ts`: Database connection configuration for TypeORM.

#### Feature Modules (Domain Logic)

Each folder typically contains a `Module`, `Controller`, `Service`, `Entities`, and `DTOs`.

- **`auth/`**:
  - `auth.service.ts`: Implements login, signup, JWT logic, and password hashing.
  - `jwt.strategy.ts`: Validates JWT tokens for protected routes.
  - `gaurds/`: Contains `jwt-auth.gaurd.ts` (requires login) and `jwt-optional.gaurd.ts`.
- **`deal/`**:
  - `deal.service.ts`: The heaviest file; manages deal CRUD, filtering, and permissions.
  - `investor-deal.service.ts`: Logic specifically for the "Investor Pipeline" (adding to "My Deals").
  - `entities/`: Database models for `Deal`, `InvestorDeal`, `DealScore`, etc.
- **`pitch-deck/`**:
  - `pitch-deck.service.ts`: Manages GCS file uploads and coordinates with the ML service.
  - `pitch-file-downloader.service.ts`: Helper to download decks for analysis.
- **`user/`**:
  - `user.service.ts`: Manages the `User` table, user profiles, and role assignments.
- **`startup/`**:
  - `startup.service.ts`: Manages company-specific metadata (website, linkedin, tags).
- **`sector/`**:
  - `sector.service.ts`: Manages the list of industry sectors (SaaS, AI, BioTech, etc.).
- **`common/`**:
  - `enum.ts`: Global system enumerations (User roles, Pipeline stages).
  - `normalize.ts`: Data cleaning utilities for strings and numbers.

---

## 3. Frontend (`/frontend`)

### Config & Environment

- `vite.config.ts`: Configuration for the Vite build tool.
- `tailwind.config.ts`: Configuration for Tailwind CSS styling.
- `tsconfig.json`: Frontend TypeScript rules.
- `index.html`: The main HTML shell of the application.

### Source Code (`/frontend/src`)

- `main.tsx`: React entry point; mounts the App to the browser.
- `App.tsx`: Routing engine; maps URLs to specific Page components.
- `index.css`: Global styles (Shadcn + Tailwind).

#### Directories

- **`pages/`**: (Full Views)
  - `Deals.tsx`: The main marketplace list for investors.
  - `DealDetail.tsx`: Detailed view of a single deal.
  - `Login.tsx` / `Signup.tsx`: Auth pages.
  - `Onboarding.tsx`: Profile setup flow after signup.
- **`components/`**: (UI Blocks)
  - `AppSidebar.tsx`: The primary navigation bar.
  - `DealHeaderSection.tsx`: Action buttons at the top of a deal page.
  - `ui/`: Reusable primitive components (Button, Card, Input).
- **`services/`**: (Data Layer)
  - `api.ts`: Central Axios instance with token management.
  - `dealService.ts`: Communicates with backend Deal endpoints.
  - `authService.ts`: Communicates with backend Auth endpoints.
- **`contexts/`**:
  - `AuthContext.tsx`: Provides current user data globally to the UI.
- **`lib/`**:
  - `country_codes.ts`: Mapping for ISO country codes.
  - `sectorMaps.ts`: Helpers for industry classification.

---

## 4. ML Service (`/mlend`)

### Core Service

- `main.py`: Entry point for the FastAPI server (defines endpoints).
- `ml_service.py`: High-level orchestration of deck analysis.
- `processor.py`: Uses LangChain and LLMs to extract data from raw text.
- `deal_scoring.py`: Takes extracted data and applies a proprietary scoring algorithm.

### Specialized Logic

- `pdf_utils.py`: Logic for reading PDF layers and OCR.
- `web_enrich.py`: Logic for searching the web to enrich startup data.
- `prompts.py`: The template library for all LLM prompts.
- `post_extraction_processing.py`: Cleans and validates data extracted by the LLM.
- `utils.py` / `helpers.py`: Common Python utilities (logging, regex, etc.).

### Assets & Deployment

- `Dockerfile`: Instructions for containerizing the Python service.
- `requirements.txt`: Python library dependencies.
- `files/`: Contains reference CSVs for sector and industry mapping.
