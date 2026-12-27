"""Speaks the eval messages with Piper, as stand-in voices for load tests.

  ~/repos/voice/.venv/bin/python serve/multiuser/make_audio.py

Writes audio/<case id>.wav (16 kHz mono). Real recordings with the same names
replace these for the accuracy test: synthetic speech is easier than a phone mic.
"""
import json, pathlib, subprocess, tempfile, wave
from piper import PiperVoice

HERE = pathlib.Path(__file__).parent
MODELS = pathlib.Path.home() / "repos/voice/models"
# Romanized Hindi, written in Devanagari so the Hindi voice can read it.
SPOKEN = {
    "yoga-kal": "कल सुबह सात बजे योगा करना है",
    "auto-fare": "आज ऑटो में डेढ़ सौ रुपये गए",
    "birthday-fact": "अर्जुन का बर्थडे चौदह फ़रवरी को है, याद रखना",
    "badminton-parso": "परसों शाम को नेहा कपूर के साथ बैडमिंटन",
    "gym-done": "जिम हो गया आज",
    "shift-dsa": "डी एस ए प्रैक्टिस को कल शिफ्ट कर दो",
}
voices = {"en": PiperVoice.load(str(MODELS / "en_US-lessac-medium.onnx")),
          "hi": PiperVoice.load(str(MODELS / "hi_IN-priyamvada-medium.onnx"))}
for c in json.loads((HERE / "../../worker/eval/cases.json").read_text())["cases"]:
    with tempfile.NamedTemporaryFile(suffix=".wav") as t:
        with wave.open(t.name, "wb") as w:
            voices[c["lang"]].synthesize_wav(SPOKEN.get(c["id"], c["text"]), w)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", t.name, "-ar", "16000", "-ac", "1", str(HERE / f"audio/{c['id']}.wav")], check=True)
