#!/usr/bin/env bash
# Run from project root after npm run offline. Chromium, FFmpeg and Noto Sans CJK are required.
set -euo pipefail
python3 scripts/record_driving.py
python3 scripts/capture_turn1.py
ffmpeg -y -v error -threads 1 -i media/Baku-40-Hadjar.mp4 -loop 1 -framerate 18 -i captures/hud-lock-broadcast.jpg \
  -filter_complex_threads 1 -filter_complex "[0:v]setsar=1,split=2[l][r];[l]trim=end_frame=25,setpts=PTS-STARTPTS[a];[r]trim=start_frame=25,setpts=PTS-STARTPTS[b];[1:v]trim=end_frame=36,setpts=PTS-STARTPTS,scale=960:540:flags=lanczos,setsar=1,format=yuv420p,drawbox=x=22:y=21:w=208:h=39:color=0x121520@0.96:t=fill,drawbox=x=22:y=21:w=7:h=39:color=0xeb1805:t=fill,drawtext=fontfile=/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc:text='模拟回放    L40    T1':fontcolor=white:fontsize=20:x=43:y=30,drawbox=x=22:y=429:w=328:h=90:color=0x111420@0.94:t=fill,drawbox=x=22:y=429:w=7:h=90:color=0xff8000:t=fill,drawtext=fontfile=/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc:text='皮亚斯特里双前轮锁死':fontcolor=white:fontsize=26:x=44:y=443,drawtext=fontfile=/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc:text='哈贾尔在外线跟进  ·  走线为估算':fontcolor=0xd6dbe3:fontsize=17:x=45:y=484[pause];[a][pause][b]concat=n=3:v=1:a=0,fps=18[v]" \
  -map '[v]' -an -c:v libx264 -pix_fmt yuv420p -threads 2 -movflags +faststart -crf 16 media/Baku-T1.mp4
