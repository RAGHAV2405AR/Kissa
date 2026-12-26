"""Translate approved comic text using Mayura and Sarvam Translate."""
import os
from sarvamai import SarvamAI
from .chat import language_hint

LANGUAGES = {
    "en-IN": "English", "hi-IN": "हिंदी (Hindi)", "as-IN": "অসমীয়া (Assamese)",
    "bn-IN": "বাংলা (Bengali)", "brx-IN": "बड़ो (Bodo)", "doi-IN": "डोगरी (Dogri)",
    "gu-IN": "ગુજરાતી (Gujarati)", "kn-IN": "ಕನ್ನಡ (Kannada)", "ks-IN": "کٲشُر (Kashmiri)",
    "kok-IN": "कोंकणी (Konkani)", "mai-IN": "मैथिली (Maithili)", "ml-IN": "മലയാളം (Malayalam)",
    "mni-IN": "ꯃꯤꯇꯩꯂꯣꯟ (Manipuri)", "mr-IN": "मराठी (Marathi)",
    "ne-IN": "नेपाली (Nepali)", "od-IN": "ଓଡ଼ିଆ (Odia)", "pa-IN": "ਪੰਜਾਬੀ (Punjabi)",
    "sa-IN": "संस्कृतम् (Sanskrit)", "sat-IN": "ᱥᱟᱱᱛᱟᱲᱤ (Santali)",
    "sd-IN": "سنڌي (Sindhi)", "ta-IN": "தமிழ் (Tamil)", "te-IN": "తెలుగు (Telugu)",
    "ur-IN": "اردو (Urdu)",
}
MAYURA_LANGUAGES = {
    "en-IN", "hi-IN", "bn-IN", "gu-IN", "kn-IN", "ml-IN", "mr-IN",
    "od-IN", "pa-IN", "ta-IN", "te-IN",
}


def configured() -> bool:
    return bool(os.getenv("SARVAM_API_KEY", "").strip())


def translate_text(text: str, language: str) -> str:
    if language not in LANGUAGES or not 0 < len(text) <= 2000:
        raise ValueError("Invalid comic translation input")
    client = SarvamAI(api_subscription_key=os.environ["SARVAM_API_KEY"], timeout=45)
    # An explicit English source gives the broad model better context for short titles.
    # Use Mayura detection for other common languages, including mixed and Roman Hindi.
    hint = language_hint({"clips": [{"text": text}]})
    if hint == "en" and all(not char.isalpha() or char.isascii() for char in text):
        source_language = "en-IN"
        model = "sarvam-translate:v1"
    elif language in MAYURA_LANGUAGES:
        source_language = "auto"
        model = "mayura:v1"
    else:
        detected = client.text.identify_language(input=text, request_options={"max_retries": 0})
        source_language = detected.language_code
        if source_language not in LANGUAGES:
            raise ValueError("Could not identify source language")
        model = "sarvam-translate:v1"
    if source_language == language:
        return text
    result = client.text.translate(
        input=text,
        source_language_code=source_language,
        target_language_code=language,
        model=model,
        request_options={"max_retries": 0},
    )
    output = result.translated_text
    if not isinstance(output, str) or not output.strip() or len(output) > 2000:
        raise ValueError("Invalid comic translation response")
    return output.strip()
