# Generates one MP3 per line of segments.txt with free Microsoft Edge TTS.
import asyncio, os, sys, edge_tts
here = os.path.dirname(os.path.abspath(__file__))
out = os.path.join(here, "audio"); os.makedirs(out, exist_ok=True)
async def main():
    for line in open(os.path.join(here, "segments.txt"), encoding="utf-8"):
        line = line.strip()
        if not line: continue
        sid, text = line.split("|", 1)
        path = os.path.join(out, sid + ".mp3")
        if os.path.exists(path) and os.path.getsize(path) > 0: continue
        await edge_tts.Communicate(text, "ar-EG-ShakirNeural", rate="-5%").save(path)
        print("ok", sid)
asyncio.run(main())
