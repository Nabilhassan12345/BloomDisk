# Recording the BloomDisk demo

The README uses an optimized GIF plus a full MP4 in this folder.

| File | Purpose |
|------|---------|
| `bloomdisk-demo.gif` | Autoplays on the GitHub repo homepage (~7 MB) |
| `bloomdisk-demo.mp4` | Full-quality H.264 video (~3 MB) |

## What to show (45–60 seconds)

1. **Launch** — `npm start` or double-click `Launch BloomDisk.command`
2. **Sunburst** — Click segments to drill into folders; click center to go up
3. **Storage map** — Open storage zones (System Data, Users, Applications)
4. **Views** — Switch between list, grid, or treemap
5. **Optional** — Largest files or Smart Cleanup (preview only)

## Record on macOS

- **CapCut**, **QuickTime** (⌘⇧5), **Kap**, or **OBS**
- Export **1080p**, **30fps**, **H.264 MP4**, no audio (unless narrating)

## Add / update demo assets

```bash
# From your exported MP4 (replace path)
ffmpeg -y -i ~/Documents/your-demo.mp4 \
  -c:v libx264 -preset slow -crf 23 -pix_fmt yuv420p -movflags +faststart -an \
  docs/demo/bloomdisk-demo.mp4

ffmpeg -y -i ~/Documents/your-demo.mp4 \
  -filter_complex "[0:v]fps=8,scale=960:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128:stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=5" \
  -loop 0 docs/demo/bloomdisk-demo.gif

git add docs/demo/bloomdisk-demo.gif docs/demo/bloomdisk-demo.mp4
git commit -m "Update README demo"
git push
```

Keep the GIF under ~10 MB for fast GitHub README loads.
