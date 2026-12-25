import sys
import cv2
import numpy as np
import pygame

# Configuration
VIDEO_PATH = "eyes.mp4"  # Replace with your video file path
# Presets (fits cleanly on 1536x864 screen):
#   Ultra-fine: COLS=219, CELL_W=2, CELL_H=3, FONT_SIZE=5  (~57k chars)
#   Fine ASCII: COLS=146, CELL_W=3, CELL_H=5, FONT_SIZE=6  (~23k chars)
#   Classic:    COLS=109, CELL_W=4, CELL_H=6, FONT_SIZE=7  (~14k chars)
COLS = 146  # Number of ASCII columns (higher = more detail)
CELL_W = 3  # Width of each character cell (pixels)
CELL_H = 5  # Height of each character cell (pixels)
FONT_SIZE = 6  # Font size used to render each glyph
FPS = 30  # Playback frame rate
INTRO_DURATION = 2.5  # Seconds for the scatter-to-eyes intro animation
USE_BRIGHTNESS_SHADING = True  # Scale glyph brightness for clearer gradients
MIN_ZOOM = 1.0
MAX_ZOOM = 14.0
ASCII_CHARS = (
    " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$"
)


def build_glyph_atlas(chars, cell_w, cell_h, font_size):
    """Renders glyphs, sorts them by true visual density, and returns (atlas, chars)."""
    font = pygame.font.SysFont("consolas", font_size)
    glyphs = []

    for ch in chars:
        surf = font.render(ch, True, (255, 255, 255), (0, 0, 0))
        arr = pygame.surfarray.array3d(surf)[:, :, 0].T.astype(np.float32) / 255.0
        if arr.shape != (cell_h, cell_w):
            arr = cv2.resize(arr, (cell_w, cell_h), interpolation=cv2.INTER_AREA)
        glyphs.append((float(arr.mean()), ch, arr))

    # Sort from darkest to brightest based on actual rendered pixel coverage
    glyphs.sort(key=lambda g: g[0])

    atlas = np.stack([g[2] for g in glyphs], axis=0)
    # Normalize each non-empty glyph's peak brightness so shading stays crisp
    peaks = atlas.max(axis=(1, 2), keepdims=True)
    atlas = np.where(peaks > 1e-4, atlas / np.maximum(peaks, 1e-4), 0.0)
    atlas_u8 = np.clip(atlas * 245.0, 0, 255).astype(np.uint8)
    sorted_chars = "".join(g[1] for g in glyphs)
    return atlas_u8, sorted_chars


def find_content_bounds(cap, threshold=15, sample_step=15):
    """Samples frames to detect top/bottom black letterbox bars."""
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    top, bot = None, None
    h = None

    for idx in range(0, max(total_frames, 1), sample_step):
        cap.set(cv2.CAP_PROP_POS_FRAMES, idx)
        ret, frame = cap.read()
        if not ret:
            break

        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        if h is None:
            h = gray.shape[0]

        nz = np.where(gray.max(axis=1) > threshold)[0]
        if len(nz):
            f_top, f_bot = int(nz[0]), int(nz[-1]) + 1
            top = f_top if top is None else min(top, f_top)
            bot = f_bot if bot is None else max(bot, f_bot)

    cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
    if h is None or top is None or bot is None or bot <= top:
        return None
    return max(0, top - 2), min(h, bot + 2)


def load_video_frames(path, cols, num_chars):
    """Loads video frames, applies global contrast, and maps to glyph indices."""
    cap = cv2.VideoCapture(path)
    if not cap.isOpened():
        print(f"Error: Could not open video '{path}'")
        sys.exit(1)

    bounds = find_content_bounds(cap)
    raw_frames = []
    rows = None

    while True:
        ret, frame = cap.read()
        if not ret:
            break

        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        if bounds:
            gray = gray[bounds[0] : bounds[1], :]

        if rows is None:
            h, w = gray.shape
            aspect_ratio = h / w
            rows = max(1, int(cols * aspect_ratio * (CELL_W / CELL_H)))

        small = cv2.resize(gray, (cols, rows), interpolation=cv2.INTER_AREA)
        raw_frames.append(small.astype(np.float32))

    cap.release()

    if not raw_frames:
        print("Error: No frames found in video.")
        sys.exit(1)

    # Fixed contrast range for the whole video (prevents flickering)
    stack = np.stack(raw_frames, axis=0)
    lo, hi = np.percentile(stack, 2), np.percentile(stack, 98)
    if hi - lo < 1e-5:
        hi = lo + 1.0

    index_frames = []
    shade_frames = []
    max_idx = num_chars - 1

    for frame in raw_frames:
        normalized = np.clip((frame - lo) / (hi - lo), 0.0, 1.0)
        index_frames.append((normalized * max_idx).astype(np.uint8))
        shade_frames.append((normalized * 255.0).astype(np.uint8))

    return index_frames, shade_frames, rows


def render_ascii_frame(atlas, idx_frame, shade_frame, rows, cols):
    """Composes an entire ASCII frame in NumPy and returns a (win_w, win_h, 3) array."""
    cells = atlas[idx_frame]  # (rows, cols, CELL_H, CELL_W)
    if USE_BRIGHTNESS_SHADING:
        cells = ((cells.astype(np.uint16) * shade_frame[:, :, None, None]) >> 8).astype(
            np.uint8
        )
    gray_img = cells.transpose(0, 2, 1, 3).reshape(rows * CELL_H, cols * CELL_W)
    return np.repeat(gray_img.T[:, :, None], 3, axis=2)


def clamp_camera(cam_x, cam_y, zoom, cols, rows):
    """Keeps the zoomed viewport inside the ASCII grid bounds."""
    vis_cols = cols / zoom
    vis_rows = rows / zoom
    half_c = vis_cols / 2.0
    half_r = vis_rows / 2.0
    cam_x = max(half_c, min(cols - half_c, cam_x))
    cam_y = max(half_r, min(rows - half_r, cam_y))
    return cam_x, cam_y


def render_zoomed_frame(
    screen,
    sorted_chars,
    idx_frame,
    shade_frame,
    rows,
    cols,
    win_w,
    win_h,
    zoom,
    cam_x,
    cam_y,
    glyph_cache,
    show_grid,
):
    """Renders visible cells using crisp re-rendered Consolas glyphs for zooming."""
    cell_w_z = CELL_W * zoom
    cell_h_z = CELL_H * zoom
    font_px = max(6, int(round(cell_h_z * 1.1)))

    if font_px not in glyph_cache:
        font = pygame.font.SysFont("consolas", font_px)
        glyph_cache.clear()
        glyph_cache[font_px] = {
            i: font.render(ch, True, (245, 245, 245))
            for i, ch in enumerate(sorted_chars)
        }
    glyphs = glyph_cache[font_px]

    vis_cols = cols / zoom
    vis_rows = rows / zoom
    left = cam_x - vis_cols / 2.0
    top = cam_y - vis_rows / 2.0

    c0 = max(0, int(np.floor(left)))
    c1 = min(cols, int(np.ceil(left + vis_cols)) + 1)
    r0 = max(0, int(np.floor(top)))
    r1 = min(rows, int(np.ceil(top + vis_rows)) + 1)

    screen.fill((0, 0, 0))

    draw_grid = show_grid and zoom >= 3.0
    for r in range(r0, r1):
        py = int(round((r - top) * cell_h_z))
        for c in range(c0, c1):
            px = int(round((c - left) * cell_w_z))
            idx = int(idx_frame[r, c])
            if draw_grid:
                pygame.draw.rect(
                    screen,
                    (28, 32, 36),
                    (px, py, int(np.ceil(cell_w_z)), int(np.ceil(cell_h_z))),
                    1,
                )
            if idx == 0:
                continue
            surf = glyphs[idx]
            if USE_BRIGHTNESS_SHADING:
                b = max(45, int(shade_frame[r, c]))
                surf.set_alpha(b)
            else:
                surf.set_alpha(255)
            # Center glyph inside its cell so characters align accurately
            gx = px + (int(round(cell_w_z)) - surf.get_width()) // 2
            gy = py + (int(round(cell_h_z)) - surf.get_height()) // 2
            screen.blit(surf, (gx, gy))


def main():
    pygame.init()
    print("Building glyph atlas...")
    atlas, sorted_chars = build_glyph_atlas(ASCII_CHARS, CELL_W, CELL_H, FONT_SIZE)

    print("Loading and processing video frames...")
    index_frames, shade_frames, rows = load_video_frames(
        VIDEO_PATH, COLS, len(sorted_chars)
    )

    win_w = COLS * CELL_W
    win_h = rows * CELL_H
    print(f"Grid: {COLS}x{rows} ({COLS * rows:,} chars) | Window: {win_w}x{win_h}px")
    print("Controls: Wheel/+/- Zoom | Drag Pan | Space Pause | G Grid | 0 Reset | Esc Quit")

    screen = pygame.display.set_mode((win_w, win_h))
    pygame.display.set_caption("ASCII Eyes - 1.0x (Scroll to zoom)")
    hud_font = pygame.font.SysFont("consolas", 13)
    clock = pygame.time.Clock()

    # Prepare vectorized arrays for the scatter-to-eyes intro animation
    first_idx = index_frames[0]
    first_shade = shade_frames[0]
    rr, cc = np.nonzero(first_idx > 0)
    target_x = (cc * CELL_W).astype(np.float32)
    target_y = (rr * CELL_H).astype(np.float32)
    rng = np.random.default_rng()
    start_x = rng.uniform(-50, win_w + 50, size=len(rr)).astype(np.float32)
    start_y = rng.uniform(-50, win_h + 50, size=len(rr)).astype(np.float32)
    particle_glyphs = atlas[first_idx[rr, cc]]
    if USE_BRIGHTNESS_SHADING:
        particle_glyphs = (
            (particle_glyphs.astype(np.uint16) * first_shade[rr, cc, None, None]) >> 8
        ).astype(np.uint8)

    intro_buf = np.zeros((win_h, win_w), dtype=np.uint8)
    glyph_cache = {}
    zoom = 1.0
    cam_x, cam_y = COLS / 2.0, rows / 2.0
    dragging = False
    drag_last = (0, 0)
    paused = False
    show_grid = True
    running = True
    frame_idx = 0
    elapsed = 0.0

    def apply_zoom(new_zoom, anchor_px=None):
        nonlocal zoom, cam_x, cam_y
        new_zoom = max(MIN_ZOOM, min(MAX_ZOOM, new_zoom))
        if anchor_px is not None:
            mx, my = anchor_px
            old_vis_c = COLS / zoom
            old_vis_r = rows / zoom
            left = cam_x - old_vis_c / 2.0
            top = cam_y - old_vis_r / 2.0
            grid_x = left + (mx / win_w) * old_vis_c
            grid_y = top + (my / win_h) * old_vis_r

            new_vis_c = COLS / new_zoom
            new_vis_r = rows / new_zoom
            cam_x = grid_x - (mx / win_w - 0.5) * new_vis_c
            cam_y = grid_y - (my / win_h - 0.5) * new_vis_r
        zoom = new_zoom
        cam_x, cam_y = clamp_camera(cam_x, cam_y, zoom, COLS, rows)

    while running:
        dt = clock.tick(FPS) / 1000.0
        if not paused:
            elapsed += dt

        for event in pygame.event.get():
            if event.type == pygame.QUIT:
                running = False
            elif event.type == pygame.KEYDOWN:
                if event.key == pygame.K_ESCAPE:
                    running = False
                elif event.key == pygame.K_SPACE:
                    paused = not paused
                elif event.key in (pygame.K_EQUALS, pygame.K_PLUS, pygame.K_KP_PLUS):
                    apply_zoom(zoom * 1.25, pygame.mouse.get_pos())
                elif event.key in (pygame.K_MINUS, pygame.K_KP_MINUS):
                    apply_zoom(zoom / 1.25, pygame.mouse.get_pos())
                elif event.key in (pygame.K_0, pygame.K_KP0):
                    zoom = 1.0
                    cam_x, cam_y = COLS / 2.0, rows / 2.0
                elif event.key == pygame.K_g:
                    show_grid = not show_grid
            elif event.type == pygame.MOUSEWHEEL:
                factor = 1.2 ** event.y
                apply_zoom(zoom * factor, pygame.mouse.get_pos())
            elif event.type == pygame.MOUSEBUTTONDOWN and event.button == 1:
                if zoom > 1.0:
                    dragging = True
                    drag_last = event.pos
            elif event.type == pygame.MOUSEBUTTONUP and event.button == 1:
                dragging = False
            elif event.type == pygame.MOUSEMOTION and dragging:
                dx = event.pos[0] - drag_last[0]
                dy = event.pos[1] - drag_last[1]
                drag_last = event.pos
                cam_x -= dx / (CELL_W * zoom)
                cam_y -= dy / (CELL_H * zoom)
                cam_x, cam_y = clamp_camera(cam_x, cam_y, zoom, COLS, rows)

        cur_idx = index_frames[frame_idx]
        cur_shade = shade_frames[frame_idx]

        if elapsed < INTRO_DURATION:
            t = min(elapsed / INTRO_DURATION, 1.0)
            ease = 1.0 - (1.0 - t) ** 3
            intro_buf.fill(0)
            px = np.rint(start_x + (target_x - start_x) * ease).astype(np.int32)
            py = np.rint(start_y + (target_y - start_y) * ease).astype(np.int32)
            valid = (px >= 0) & (px + CELL_W <= win_w) & (py >= 0) & (py + CELL_H <= win_h)
            vx, vy, vg = px[valid], py[valid], particle_glyphs[valid]
            for dy in range(CELL_H):
                for dx in range(CELL_W):
                    np.maximum.at(intro_buf, (vy + dy, vx + dx), vg[:, dy, dx])
            rgb = np.repeat(intro_buf.T[:, :, None], 3, axis=2)
            pygame.surfarray.blit_array(screen, rgb)
        elif zoom <= 1.02:
            rgb = render_ascii_frame(atlas, cur_idx, cur_shade, rows, COLS)
            pygame.surfarray.blit_array(screen, rgb)
            if not paused:
                frame_idx = (frame_idx + 1) % len(index_frames)
        else:
            render_zoomed_frame(
                screen,
                sorted_chars,
                cur_idx,
                cur_shade,
                rows,
                COLS,
                win_w,
                win_h,
                zoom,
                cam_x,
                cam_y,
                glyph_cache,
                show_grid,
            )
            if not paused:
                frame_idx = (frame_idx + 1) % len(index_frames)

        # Hover character inspector HUD (works at any zoom level!)
        mx, my = pygame.mouse.get_pos()
        if 0 <= mx < win_w and 0 <= my < win_h and elapsed >= INTRO_DURATION:
            vis_c = COLS / zoom
            vis_r = rows / zoom
            hc = int(np.clip((cam_x - vis_c / 2.0) + (mx / win_w) * vis_c, 0, COLS - 1))
            hr = int(np.clip((cam_y - vis_r / 2.0) + (my / win_h) * vis_r, 0, rows - 1))
            c_idx = int(cur_idx[hr, hc])
            ch = sorted_chars[c_idx]
            ch_label = "SPACE" if ch == " " else repr(ch)
            lum = int(cur_shade[hr, hc] * 100 / 255)
            status = f"{zoom:.1f}x | ({hr},{hc}) char={ch_label} idx={c_idx}/{len(sorted_chars)-1} lum={lum}%"
            if paused:
                status += " [PAUSED]"
            hud_bg = pygame.Surface((win_w, 22), pygame.SRCALPHA)
            hud_bg.fill((10, 12, 16, 200))
            screen.blit(hud_bg, (0, win_h - 22))
            hud_text = hud_font.render(status, True, (220, 235, 225))
            screen.blit(hud_text, (8, win_h - 19))
            pygame.display.set_caption(f"ASCII Eyes - {status}")

        pygame.display.flip()

    pygame.quit()


if __name__ == "__main__":
    main()
