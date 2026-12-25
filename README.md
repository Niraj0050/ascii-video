# ASCII Video Studio

Convert videos, images, and your webcam into sharp, real-time ASCII art — both as a **Python desktop player** (`ascii.py`) and as an **interactive website** (`index.html`, `style.css`, `app.js`).

## Features

- **Crisp vector-rendered Zoom & Pan** (`1×` to `16×` on web, `1×` to `14×` in Python): zoom right into any area with your scroll wheel and read every individual ASCII character clearly (with optional cell grid overlay).
- **Live Character Inspector**: hover over any cell to see the exact character, ASCII code, row/col, brightness %, and ramp index.
- **Density-sorted glyph ramps**: characters are automatically ordered by actual rendered pixel coverage for smooth, band-free gradients.
- **Scatter-to-image intro animation** (replayable anytime).
- **Web Studio extras**: runs 100% client-side with a built-in live animated Demo, local video/image upload, drag & drop (nothing is uploaded to any server), live webcam mode, resolution presets (`Classic`, `Fine`, `Ultra-Fine`), color themes (`White`, `Green`, `Amber`, `Cyan`, `Original RGB`), CRT scanlines & glow, theater mode, and export to clipboard / `.txt` / `.png`.

## Deploy / Run the Website

You can deploy straight to **Vercel** or **GitHub Pages** — no video file is required. Users can watch the built-in live Demo, enable their webcam, or drop any local video/image right into the browser.

To run locally **with YouTube, Instagram, X & Reddit link support**:

```powershell
.\.venv\Scripts\pip install yt-dlp
.\.venv\Scripts\python server.py
```

Then open [http://127.0.0.1:8765](http://127.0.0.1:8765) and paste any YouTube, Instagram Reel, or direct video link in the **Source** URL box. (Downloaded clips are cached in your OS temp folder — never in this repo.)

## Run the Python App

Put your own video file named `eyes.mp4` in this folder (ignored by `.gitignore` so it is never pushed to GitHub), then run:

```powershell
python -m venv .venv
.\.venv\Scripts\pip install opencv-python numpy pygame
.\.venv\Scripts\python ascii.py
```

## Use as a Windows Wallpaper

Use [wallpaper.py](wallpaper.py) with your local video (e.g. `eyes.mp4`):

```powershell
# Live animated wallpaper behind your desktop icons (Ctrl+C to stop)
.\.venv\Scripts\python wallpaper.py

# Export looping MP4 for Lively Wallpaper / Wallpaper Engine / phone
.\.venv\Scripts\python wallpaper.py --export

# Fill entire screen & tint phosphor green
.\.venv\Scripts\python wallpaper.py --fit cover --color "#4ade80"

# Set a single ASCII frame as your static Windows wallpaper
.\.venv\Scripts\python wallpaper.py --static
```

On the website, you can also click **Record Wallpaper Video (.webm)** to capture any animation directly in your browser.

## Controls & Shortcuts

| Input | Action |
| --- | --- |
| `Scroll Wheel` / `+` / `-` | Zoom in / out around cursor |
| `Drag` | Pan when zoomed in |
| `0` | Reset zoom |
| `G` | Toggle cell grid overlay (when zoomed) |
| `Space` | Play / Pause |
| `R` | Replay intro animation (web) |
| `F` | Toggle theater mode (web) |
| `Esc` | Exit theater mode (web) / Quit (Python) |
