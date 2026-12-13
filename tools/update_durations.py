"""يحدّث مدة كل حلقة في catalog.json من ملفات الصوت (محتاج ffprobe).
الاستخدام: python3 tools/update_durations.py
"""
import json, os, subprocess
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
path = os.path.join(root, "catalog.json")
cat = json.load(open(path, encoding="utf-8"))
for c in cat["courses"]:
    for t in c["tracks"]:
        for m in t["modules"]:
            for e in m["episodes"]:
                f = os.path.join(root, e["audio"])
                out = subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f])
                e["duration"] = round(float(out))
json.dump(cat, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("done")
