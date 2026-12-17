# Joins the Edge TTS clips at their cue times and muxes them onto the silent animation.
import json, os, subprocess, imageio_ffmpeg
here = os.path.dirname(os.path.abspath(__file__))
tl = json.load(open(os.path.join(here, "timeline.json"), encoding="utf-8"))
ff = imageio_ffmpeg.get_ffmpeg_exe()
args = [ff, "-y", "-i", os.path.join(here, "video-silent.mp4")]
parts = []
for i, sid in enumerate(tl["order"]):
    args += ["-i", os.path.join(here, "audio-" + tl.get("voice","ar-SA-HamedNeural"), sid + ".mp3")]
    ms = int(tl["C"][sid] * 1000)
    parts.append(f"[{i+1}:a]aresample=44100,adelay={ms}|{ms}[s{i}]")
n = len(tl["order"])
fc = ";".join(parts) + ";" + "".join(f"[s{i}]" for i in range(n)) + f"amix=inputs={n}:normalize=0,loudnorm=I=-16:TP=-1.5[a]"
out = os.path.join(here, "الدرس 1 - أساس المحاسبة.mp4")
args += ["-filter_complex", fc, "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-ar", "44100", out]
subprocess.run(args, check=True)
print("done", out, os.path.getsize(out))
