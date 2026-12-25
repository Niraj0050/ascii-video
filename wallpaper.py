"""Use your ASCII video as a Windows desktop wallpaper.

Modes:
  Live desktop wallpaper (behind icons, Ctrl+C or close to stop):
      python wallpaper.py

  Export looping MP4 (for Lively Wallpaper / Wallpaper Engine / phone):
      python wallpaper.py --export

  Render a frame & set it as a static Windows wallpaper:
      python wallpaper.py --static

Options:
  --video PATH      Input video file (default: eyes.mp4)
  --fit contain     Keep full video centered on black (default) or 'cover' to fill screen
  --cell-w N        Character cell width in pixels (default: 4)
  --cell-h N        Character cell height in pixels (default: 6)
  --font-size N     Consolas font size (default: 7)
  --fps N           Playback/export FPS (default: 30)
  --color HEX       Text color hex, e.g. #e6edf3, #4ade80, #fbbf24 (default: #e6edf3)
  --frame N         Frame index for --static mode (default: middle frame)
  --out PATH        Output path for --export / --static
"""

import argparse
import ctypes
import ctypes.wintypes as wintypes
import os
import sys
import cv2
import numpy as np
import pygame

import ascii as ascii_engine

# Windows API constants
SM_CXSCREEN = 0
SM_CYSCREEN = 1
SMTO_NORMAL = 0x0000
SPI_SETDESKWALLPAPER = 20
SPIF_UPDATEINIFILE = 0x01
SPIF_SENDCHANGE = 0x02
WM_SPAWN_WORKERW = 0x052C


def parse_hex_color(hex_str):
    s = hex_str.strip().lstrip("#")
    if len(s) != 6:
        raise ValueError(f"Invalid hex color: {hex_str}")
    return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16))


def get_screen_size():
    if sys.platform == "win32":
        user32 = ctypes.windll.user32
        try:
            user32.SetProcessDPIAware()
        except Exception:
            pass
        return int(user32.GetSystemMetrics(SM_CXSCREEN)), int(
            user32.GetSystemMetrics(SM_CYSCREEN)
        )
    pygame.init()
    info = pygame.display.Info()
    return info.current_w, info.current_h


def find_wallpaper_host():
    """Returns the Windows WorkerW HWND positioned behind desktop icons, or None."""
    user32 = ctypes.windll.user32
    progman = user32.FindWindowW("Progman", None)
    if not progman:
        return None

    result = wintypes.DWORD(0)
    user32.SendMessageTimeoutW(
        progman, WM_SPAWN_WORKERW, 0xD, 0x1, SMTO_NORMAL, 1000, ctypes.byref(result)
    )

    workerw = wintypes.HWND(0)
    EnumWindowsProc = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

    def enum_cb(hwnd, _lparam):
        defview = user32.FindWindowExW(hwnd, None, "SHELLDLL_DefView", None)
        if defview:
            # The wallpaper WorkerW sits directly after the icon WorkerW
            target = user32.FindWindowExW(None, hwnd, "WorkerW", None)
            if target:
                workerw.value = target
                return False
        return True

    user32.EnumWindows(EnumWindowsProc(enum_cb), 0)
    if workerw.value:
        return workerw.value

    # Fallback for Windows 11 24H2+ where WorkerW can be a child of Progman
    child_worker = user32.FindWindowExW(progman, None, "WorkerW", None)
    return child_worker or None


def compute_grid(video_path, screen_w, screen_h, cell_w, cell_h, fit_mode):
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        raise FileNotFoundError(f"Could not open video '{video_path}'")
    bounds = ascii_engine.find_content_bounds(cap)
    ret, frame = cap.read()
    cap.release()
    if not ret:
        raise ValueError(f"Could not read frames from '{video_path}'")

    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    if bounds:
        gray = gray[bounds[0] : bounds[1], :]
    vh, vw = gray.shape
    video_ratio = vw / vh
    screen_ratio = screen_w / screen_h

    if fit_mode == "cover":
        if video_ratio > screen_ratio:
            draw_h = screen_h
            draw_w = int(round(draw_h * video_ratio))
        else:
            draw_w = screen_w
            draw_h = int(round(draw_w / video_ratio))
    else:
        if video_ratio > screen_ratio:
            draw_w = screen_w
            draw_h = int(round(draw_w / video_ratio))
        else:
            draw_h = screen_h
            draw_w = int(round(draw_h * video_ratio))

    cols = max(20, draw_w // cell_w)
    rows = max(12, draw_h // cell_h)
    return cols, rows, bounds, vw, vh


def parse_time(val):
    if val is None:
        return None
    s = str(val).strip()
    parts = [float(p) for p in s.split(":")]
    if len(parts) == 1:
        return parts[0]
    if len(parts) == 2:
        return parts[0] * 60 + parts[1]
    if len(parts) == 3:
        return parts[0] * 3600 + parts[1] * 60 + parts[2]
    raise ValueError(f"Invalid time format: {val}")


def load_ascii_frames_exact(video_path, cols, rows, bounds, num_chars, start_sec=None, end_sec=None):
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        raise FileNotFoundError(f"Could not open video '{video_path}'")

    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    start_frame = int(round(start_sec * fps)) if start_sec is not None else 0
    end_frame = int(round(end_sec * fps)) if end_sec is not None else total_frames
    start_frame = max(0, start_frame)
    if end_sec is not None and end_frame <= start_frame:
        cap.release()
        raise ValueError(f"--end ({end_sec}s) must be greater than --start ({start_sec}s)")

    if start_frame > 0:
        cap.set(cv2.CAP_PROP_POS_FRAMES, start_frame)

    raw_frames = []
    frame_no = start_frame
    while frame_no < end_frame:
        ret, frame = cap.read()
        if not ret:
            break
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        if bounds:
            gray = gray[bounds[0] : bounds[1], :]
        small = cv2.resize(gray, (cols, rows), interpolation=cv2.INTER_AREA)
        raw_frames.append(small.astype(np.float32))
        frame_no += 1
    cap.release()
    if not raw_frames:
        raise ValueError("No frames found in the selected time range.")

    stack = np.stack(raw_frames, axis=0)
    lo, hi = np.percentile(stack, 2), np.percentile(stack, 98)
    if hi - lo < 1e-5:
        hi = lo + 1.0

    idx_frames = []
    shade_frames = []
    max_idx = num_chars - 1
    for frame in raw_frames:
        norm = np.clip((frame - lo) / (hi - lo), 0.0, 1.0)
        idx_frames.append((norm * max_idx).astype(np.uint8))
        shade_frames.append((norm * 255.0).astype(np.uint8))
    return idx_frames, shade_frames


def render_canvas_rgb(atlas, idx_frame, shade_frame, rows, cols, cell_w, cell_h, screen_w, screen_h, color_rgb):
    """Returns a (screen_h, screen_w, 3) uint8 RGB frame centered/cropped cleanly."""
    cells = atlas[idx_frame]
    cells = ((cells.astype(np.uint16) * shade_frame[:, :, None, None]) >> 8).astype(
        np.uint8
    )
    gray = cells.transpose(0, 2, 1, 3).reshape(rows * cell_h, cols * cell_w)
    gh, gw = gray.shape

    canvas = np.zeros((screen_h, screen_w), dtype=np.uint8)
    # Center-crop if cover mode exceeded screen, or center-pad if contain mode
    sy0 = max(0, (gh - screen_h) // 2)
    sx0 = max(0, (gw - screen_w) // 2)
    dy0 = max(0, (screen_h - gh) // 2)
    dx0 = max(0, (screen_w - gw) // 2)
    copy_h = min(gh - sy0, screen_h - dy0)
    copy_w = min(gw - sx0, screen_w - dx0)
    canvas[dy0 : dy0 + copy_h, dx0 : dx0 + copy_w] = gray[sy0 : sy0 + copy_h, sx0 : sx0 + copy_w]

    if color_rgb == (255, 255, 255):
        return np.repeat(canvas[:, :, None], 3, axis=2)
    rgb = np.empty((screen_h, screen_w, 3), dtype=np.uint8)
    rgb[:, :, 0] = ((canvas.astype(np.uint16) * color_rgb[0]) >> 8).astype(np.uint8)
    rgb[:, :, 1] = ((canvas.astype(np.uint16) * color_rgb[1]) >> 8).astype(np.uint8)
    rgb[:, :, 2] = ((canvas.astype(np.uint16) * color_rgb[2]) >> 8).astype(np.uint8)
    return rgb


def refresh_desktop():
    if sys.platform == "win32":
        ctypes.windll.user32.SystemParametersInfoW(
            SPI_SETDESKWALLPAPER, 0, None, SPIF_SENDCHANGE
        )


def run_live(args, atlas, idx_frames, shade_frames, rows, cols, screen_w, screen_h, color_rgb):
    os.environ["SDL_VIDEO_WINDOW_POS"] = "0,0"
    pygame.init()
    screen = pygame.display.set_mode((screen_w, screen_h), pygame.NOFRAME)
    pygame.display.set_caption("ASCII Live Wallpaper")

    embedded = False
    if sys.platform == "win32":
        wm_info = pygame.display.get_wm_info()
        hwnd = wm_info.get("window")
        host = find_wallpaper_host()
        if hwnd and host:
            user32 = ctypes.windll.user32
            user32.SetParent(hwnd, host)
            user32.SetWindowPos(hwnd, 0, 0, 0, screen_w, screen_h, 0x0040)
            embedded = True
            print(f"Embedded behind desktop icons ({screen_w}x{screen_h}). Press Ctrl+C in terminal to stop.")
        else:
            print("Could not locate Windows WorkerW wallpaper layer; running borderless instead.")
            print("Tip: Run `python wallpaper.py --export` and open ascii_wallpaper.mp4 in Lively Wallpaper (free).")

    clock = pygame.time.Clock()
    frame_idx = 0
    running = True

    try:
        while running:
            clock.tick(args.fps)
            for event in pygame.event.get():
                if event.type == pygame.QUIT:
                    running = False
                elif event.type == pygame.KEYDOWN and event.key == pygame.K_ESCAPE:
                    running = False

            rgb = render_canvas_rgb(
                atlas,
                idx_frames[frame_idx],
                shade_frames[frame_idx],
                rows,
                cols,
                args.cell_w,
                args.cell_h,
                screen_w,
                screen_h,
                color_rgb,
            )
            # surfarray expects (width, height, 3)
            pygame.surfarray.blit_array(screen, rgb.transpose(1, 0, 2))
            pygame.display.flip()
            frame_idx = (frame_idx + 1) % len(idx_frames)
    except KeyboardInterrupt:
        pass
    finally:
        pygame.quit()
        if embedded:
            refresh_desktop()
            print("Wallpaper stopped and desktop refreshed.")


def run_export(args, atlas, idx_frames, shade_frames, rows, cols, screen_w, screen_h, color_rgb):
    out_path = args.out or "ascii_wallpaper.mp4"
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    writer = cv2.VideoWriter(out_path, fourcc, args.fps, (screen_w, screen_h))
    if not writer.isOpened():
        raise RuntimeError(f"Could not open video writer for '{out_path}'")

    total = len(idx_frames)
    print(f"Exporting {total} frames ({screen_w}x{screen_h} @ {args.fps} FPS) -> {out_path}")
    for i in range(total):
        rgb = render_canvas_rgb(
            atlas,
            idx_frames[i],
            shade_frames[i],
            rows,
            cols,
            args.cell_w,
            args.cell_h,
            screen_w,
            screen_h,
            color_rgb,
        )
        writer.write(cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR))
        if (i + 1) % 60 == 0 or i + 1 == total:
            print(f"  {i + 1}/{total} frames ({(i + 1) * 100 // total}%)")

    writer.release()
    print(f"Saved: {os.path.abspath(out_path)}")
    print("Tip: Set it as a looping live wallpaper with Lively Wallpaper (free on Microsoft Store) or Wallpaper Engine.")


def run_static(args, atlas, idx_frames, shade_frames, rows, cols, screen_w, screen_h, color_rgb):
    out_path = os.path.abspath(args.out or "ascii_wallpaper.png")
    idx = len(idx_frames) // 2 if args.frame is None else max(0, min(len(idx_frames) - 1, args.frame))
    rgb = render_canvas_rgb(
        atlas,
        idx_frames[idx],
        shade_frames[idx],
        rows,
        cols,
        args.cell_w,
        args.cell_h,
        screen_w,
        screen_h,
        color_rgb,
    )
    cv2.imwrite(out_path, cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR))
    print(f"Saved static wallpaper: {out_path} (frame {idx})")
    if sys.platform == "win32":
        ok = ctypes.windll.user32.SystemParametersInfoW(
            SPI_SETDESKWALLPAPER, 0, out_path, SPIF_UPDATEINIFILE | SPIF_SENDCHANGE
        )
        print("Windows wallpaper updated!" if ok else "Could not update Windows wallpaper automatically.")


def main():
    parser = argparse.ArgumentParser(description="ASCII Video Windows Wallpaper tool")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--export", action="store_true", help="Export looping MP4 wallpaper")
    mode.add_argument("--static", action="store_true", help="Save & set static PNG wallpaper")
    parser.add_argument("--video", default="eyes.mp4", help="Input video file")
    parser.add_argument("--fit", choices=["contain", "cover"], default="contain", help="contain (full video) or cover (fill screen)")
    parser.add_argument("--cell-w", type=int, default=4, help="Character cell width (px)")
    parser.add_argument("--cell-h", type=int, default=6, help="Character cell height (px)")
    parser.add_argument("--font-size", type=int, default=7, help="Consolas font size")
    parser.add_argument("--fps", type=int, default=30, help="Frame rate")
    parser.add_argument("--color", default="#e6edf3", help="Hex text color (e.g. #4ade80)")
    parser.add_argument("--start", default=None, help="Clip start time (seconds or mm:ss)")
    parser.add_argument("--end", default=None, help="Clip end time (seconds or mm:ss)")
    parser.add_argument("--frame", type=int, default=None, help="Frame index for --static")
    parser.add_argument("--out", default=None, help="Output file path")
    args = parser.parse_args()

    start_sec = parse_time(args.start)
    end_sec = parse_time(args.end)
    color_rgb = parse_hex_color(args.color)
    screen_w, screen_h = get_screen_size()
    # Keep even dimensions for MP4 encoding
    screen_w -= screen_w % 2
    screen_h -= screen_h % 2

    pygame.init()
    print("Building glyph atlas...")
    atlas, sorted_chars = ascii_engine.build_glyph_atlas(
        ascii_engine.ASCII_CHARS, args.cell_w, args.cell_h, args.font_size
    )
    cols, rows, bounds, _, _ = compute_grid(
        args.video, screen_w, screen_h, args.cell_w, args.cell_h, args.fit
    )
    range_msg = f" [{args.start or '0:00'} -> {args.end or 'end'}]" if (args.start or args.end) else ""
    print(f"Processing '{args.video}'{range_msg} -> ASCII grid {cols}x{rows} ({cols * rows:,} chars) for {screen_w}x{screen_h} ({args.fit})")
    idx_frames, shade_frames = load_ascii_frames_exact(
        args.video, cols, rows, bounds, len(sorted_chars), start_sec, end_sec
    )

    if args.export:
        pygame.quit()
        run_export(args, atlas, idx_frames, shade_frames, rows, cols, screen_w, screen_h, color_rgb)
    elif args.static:
        pygame.quit()
        run_static(args, atlas, idx_frames, shade_frames, rows, cols, screen_w, screen_h, color_rgb)
    else:
        run_live(args, atlas, idx_frames, shade_frames, rows, cols, screen_w, screen_h, color_rgb)


if __name__ == "__main__":
    main()
