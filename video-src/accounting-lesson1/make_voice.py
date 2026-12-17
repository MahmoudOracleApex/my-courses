# Generates one MP3 per line of segments.txt with free Microsoft Edge TTS, then writes durations.json.
# Usage: python make_voice.py [voice]   (default ar-SA-HamedNeural)
import asyncio, os, sys, json, edge_tts
from mutagen.mp3 import MP3
voice = sys.argv[1] if len(sys.argv) > 1 else "ar-SA-HamedNeural"
here = os.path.dirname(os.path.abspath(__file__))
out = os.path.join(here, "audio-" + voice); os.makedirs(out, exist_ok=True)
async def main():
    durs = {}
    for line in open(os.path.join(here, "segments.txt"), encoding="utf-8"):
        line = line.strip()
        if not line: continue
        sid, text = line.split("|", 1)
        path = os.path.join(out, sid + ".mp3")
        await edge_tts.Communicate(text, voice).save(path)
        durs[sid] = round(MP3(path).info.length, 3)
        print("ok", sid)
    json.dump(durs, open(os.path.join(here, "durations-" + voice + ".json"), "w"))
    print(json.dumps(durs))
asyncio.run(main())
