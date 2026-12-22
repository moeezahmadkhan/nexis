import sys
import os
import json
from unittest.mock import MagicMock

# Mock OpenAI and constants before importing deal_scoring
sys.modules["openai"] = MagicMock()
sys.modules["constants"] = MagicMock()
sys.modules["main"] = MagicMock()

# Mock ml_service
mock_ml_service = MagicMock()
sys.modules["main"].ml_service = mock_ml_service

# Mock response for LLM calls
mock_ml_service.call_llm.return_value = (json.dumps({"score": 85, "reason": "Test reason", "standout_insight": "Test insight"}), {})

# Now import the module under test
try:
    import deal_scoring
    print("Successfully imported deal_scoring")
except ImportError as e:
    print(f"Failed to import deal_scoring: {e}")
    sys.exit(1)
except Exception as e:
    print(f"Error during import: {e}")
    sys.exit(1)

# Test data
dummy_verified_json = {
    "startup_info": {
        "company_info": {
            "startup_name": {"value": "TestStartup"},
            "one_liner": {"value": "AI for X"},
            "startup_stage": {"value": "Seed"}
        }
    }
}

print("Running evaluate_pitch_deck...")
try:
    # We expect this to fail deeper if we don't mock everything, but we just want to see if it starts
    # and calls the new functions.
    
    # Mocking stage 1-3 results to avoid complex logic failures if strictly dependent on previous outputs
    # But evaluate_pitch_deck calls them in order.
    # Let's hope the mocks hold.
    
    result = deal_scoring.evaluate_pitch_deck(
        pitch_deck_text="We are a great AI company.",
        verified_json=dummy_verified_json,
        use_web=False
    )
    
    print("Evaluation completed successfully!")
    print(json.dumps(result, indent=2))

    # Assertions
    if "peer_matching" not in str(result):
        print("FAIL: Peer matching not found in result")
    else:
        print("PASS: Peer matching found")
        
    if "standout_insight" not in str(result):
         print("FAIL: standout_insight not found")
    else:
         print("PASS: standout_insight found")

except Exception as e:
    print(f"Runtime error during evaluation: {e}")
    # Print traceback
    import traceback
    traceback.print_exc()
