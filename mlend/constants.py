import os
import env  # loads the shared repo-root .env


UNKNOWN_STR = "unknown"
QA_MODEL = "gpt-4.1"       
SCORING_MODEL = "gpt-4o-mini"
EXPLAIN_MODEL = "gpt-4o-mini"

BACKEND_URL = os.environ.get("BACKEND_URL","")
OPENAI_API_KEY = os.environ.get("OPENAI_API_KEY","")
LLAMA_CLOUD_API_KEY= os.environ.get("LLAMA_CLOUD_API_KEY","")
ML_CALLBACK_SECRET  = os.environ.get("ML_CALLBACK_SECRET","")