"""Make one live Saaras request using a WAV audio file."""
import os
import sys
from pathlib import Path

from dotenv import load_dotenv
from sarvamai import SarvamAI

load_dotenv(Path(__file__).parent / ".env")
client = SarvamAI(api_subscription_key=os.environ["SARVAM_API_KEY"])

with open(sys.argv[1], "rb") as audio:
    response = client.speech_to_text.transcribe(
        file=audio, model="saaras:v4", mode="verbatim", language_code="unknown"
    )

print(response.transcript)
print("Sarvam request ID:", response.request_id)
