# Recording the BloomDisk demo

Add a short screen recording to the README so visitors see the app in action.

## What to show (60–90 seconds)

1. **Launch** — `npm start` or double-click `Launch BloomDisk.command`
2. **Sunburst** — Click segments to drill into folders; click center to go up
3. **Storage map** — Open the storage zones view
4. **Largest files** — Show the top space hogs list
5. **Smart cleanup** — Open dev cleanup (Xcode/npm caches) — *don't delete unless you want to*
6. **Views** — Switch between treemap, list, and grid

## Record on macOS

### Option A — QuickTime (easiest)

1. Open **QuickTime Player → File → New Screen Recording**
2. Select the BloomDisk browser window
3. Record your walkthrough (~60s)
4. **File → Export As → 1080p**

### Option B — Screenshot toolbar

1. Press **⌘⇧5** → Record Selected Portion
2. Frame the browser window and record

## Convert to GIF for GitHub

GitHub READMEs work best with a GIF under ~10 MB.

```bash
# Install ffmpeg if needed: brew install ffmpeg

# Convert MP4 → optimized GIF (replace input path)
ffmpeg -i ~/Desktop/bloomdisk-demo.mp4 -vf "fps=12,scale=1280:-1:flags=lanczos" \
  -loop 0 docs/demo/bloomdisk-demo.gif
```

Or use [ezgif.com](https://ezgif.com/video-to-gif) for a no-install option.

## Add to the repo

```bash
git add docs/demo/bloomdisk-demo.gif
git commit -m "Add README demo GIF"
git push
```

The README already references `docs/demo/bloomdisk-demo.gif` — once you add the file, it appears on the repo homepage.
