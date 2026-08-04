# Pitch Deck Parsing Stuck at 40% Investigation

## Issue
The pitch deck parsing progress was getting stuck at 40% in the UI, despite the backend logs showing that processing had completed successfully.

## Root Causes
1. **Browser Caching**: The polling requests made by the frontend to fetch the deck progress (`getPitchDeckById` in `api.ts`) were being cached by the browser. This caused the frontend to repeatedly receive the cached 40% (`extract_text` stage) response, even after the backend had progressed and saved newer states to the database.
2. **Unhandled Exceptions in Polling Loop**: The `normalizeMLInput` function in `NewDeal.tsx` was throwing exceptions if the returned machine learning JSON data didn't match the expected structure. Since these exceptions were thrown directly inside the polling loop without a `try-catch` block, they would silently kill the background polling process, leaving the UI permanently stuck on whichever step it last rendered.
3. **UI Progress Fluctuation (10% -> 0% -> 10%)**: Whenever parsing started, the frontend would correctly initialize progress at 10% but the first polling responses (or the transition to `uploadProgress`) could briefly show `0%`.
4. **Data Overwrite Race Condition**: `mlend` was using `os.getpid()` for temporary file paths. Concurrent requests from different users could collide on the same filename, causing one deck's extraction to be overwritten by another (e.g., getting "Aida" data when "Kingo" was uploaded).
5. **Google Drive Permission Collision (400 Error)**: Sharing datum folders with non-Google emails (e.g., `test6@founder.com`) was failing because `sendNotificationEmail` was set to `false`. Google's API requires this to be `true` when inviting users who do not have a pre-existing Google identity link.
6. **Google Drive Backup Failure (404 Error)**: The backup mirror process was failing because `NEXIS_BACKUP_DROOMS_ROOT_FOLDER_ID` pointed to a non-existent or inaccessible folder.

## Resolution
1. **Cache Busting**: Added `cache: 'no-store'` to the base `fetch` options inside `frontend/src/services/api.ts` and added `@Header('Cache-Control', 'no-store')` to the backend's `pitch-deck/:id` endpoint.
2. **Error Handling**: Wrapped all invocations of `normalizeMLInput` inside `NewDeal.tsx` with `try-catch` blocks to prevent silent polling crashes.
3. **UX Progress Stability**: 
    - Updated `visibleProgress` in `NewDeal.tsx` to clamp at `10%` minimum while `isParsing` is true.
    - Changed `setParseProgress(percent)` to `setParseProgress(prev => Math.max(prev, percent))` across all polling loops to ensure the progress bar never moves backwards.
    - Ensured that any success state (`status === 'unverified'` or `stage === 'done'`) explicitly triggers `setStep(2)` to move the user to the verification tab immediately.
    - Added `?_t=${Date.now()}` cache-busting timestamp to progress polling requests in `pitchDeckService.ts`.
4. **Concurrency Safety**: Updated `mlend/main.py` to use `uuid.uuid4()` for temporary extraction files, ensuring that parallel parsing jobs never interfere with each other.
5. **Drive Permission Fix**: Changed `sendNotificationEmail` from `false` to `true` in `DealRoomService` when applying permissions. This allows successful invitations for non-Google account emails.
6. **Backup Hardening**: Added explicit logging of folder IDs in `DealRoomService` during the backup phase to help verify environment variable configuration on the VM.
