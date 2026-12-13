# كورساتي

تطبيق ويب بيتثبت على الموبايل (PWA) لسماع الكورسات الصوتية: «مدير بجد» و«اقتصاد على الماشي».
متاستضاف ببلاش على GitHub Pages.

## إضافة موديول جديد
1. حوّل الصوت لـ 64kbps mono عشان المساحة:
   `ffmpeg -i input.mp3 -ac 1 -b:a 64k audio/mgmt/M1.2/ep01.mp3`
2. حط الملخص في `content/mgmt/M1.2/summary.md` وملاحظات كل حلقة (اختياري) في `content/mgmt/M1.2/ep01.md`.
3. في `catalog.json` لاقي الموديول (`"id": "M1.2"`) وضيف له `"summary"` و `"episodes"`:
   ```json
   {"id": "M1.2-01", "title": "عنوان الحلقة", "audio": "audio/mgmt/M1.2/ep01.mp3", "notes": "content/mgmt/M1.2/ep01.md"}
   ```
4. شغّل `python3 tools/update_durations.py` واعمل commit و push.

الموديول اللي ملوش حلقات بيظهر في التطبيق «قريبًا».
