# پرامپت ساخت در Google AI Studio — Marble Music Studio

کل متن داخل کادر را یکجا در Google AI Studio (حالت Build) پیست کن.
خروجی AI Studio یک وب‌اپ React است؛ همان را می‌توانی بعداً دانلود کنی و در VS Code هم باز کنی — هر دو مسیر یکی‌اند.

---

```
Build a complete web app called "Marble Music Studio": a studio that turns a melody into a vertical (9:16) marble-music video — a glossy marble travels down a 3D track, strikes note blocks one by one, each strike plays exactly one note at exactly the right time, and the struck block flashes. The centrepiece of the app is a professional piano-roll note editor giving the user TOTAL freedom over the music: dragging notes up/down in pitch and left/right in time, plus deep audio controls (reverb, depth/echo, per-note and global). Everything else serves that editor.

TECH: React + Vite + Tailwind (project defaults). 3D: three.js. Physics: a lightweight custom physics layer inside the app (do NOT add cannon-es unless you truly need it — the track is guided, see SYNC). Audio: Web Audio API only, all instruments synthesized, no samples. Recording: canvas.captureStream(60) + MediaRecorder with audio mixed via MediaStreamDestination. Projects: localStorage autosave + JSON export/import. No backend, no API keys.

=== 1. MUSIC INPUT (four routes) ===
A) MIDI import (exact): load .mid, list its tracks, user picks the melody track → notes {pitch, startSec, durSec, velocity}.
B) Built-in library (exact): at least 12 melodies as note data (public-domain/folk/nursery + 4 original loops) with titles.
C) Piano-roll editor (exact, manual): the main editor — Section 2.
D) MP3/WAV upload + melody extraction (APPROXIMATE — ⚠ badge in the UI at all times): pitch detection (autocorrelation/YIN-style) + onset detection proposes notes with per-note confidence colours, then opens them in the editor for fixing. The uploaded file is kept as the export soundtrack. Never claim this route is exact.
Trim: waveform with start/end handles (10–60 s excerpt); note times shift with the trim. BPM shown and editable.

=== 2. THE PIANO-ROLL EDITOR (the heart — total freedom) ===
Grid: pitch rows (MIDI 36–96, labelled with note names AND scale-degree numbers for the chosen key) × time columns; horizontal zoom and vertical zoom; playhead synced to preview audio.
Direct manipulation, all with mouse AND touch:
- Drag a note UP/DOWN = change its pitch (the note's sound previews while dragging).
- Drag a note LEFT/RIGHT = move it in time.
- Drag a note's right edge = change its duration.
- Drag a note's bottom handle (or Alt+drag) = velocity.
- Click empty cell = add note. Right-click or Delete key = remove note.
- Marquee multi-select; move/resize a whole selection together; copy / cut / paste (Ctrl+C/X/V); duplicate (Ctrl+D).
- Snap toggle: quantize to 1/4, 1/8, 1/16, 1/32 or OFF (free placement, 1 ms resolution) — snapping must never be forced.
- Select-all per pitch row ("select every C#4") and per time range.
- Bulk tools on the selection or the whole melody: transpose ±1 / ±12 semitones, invert pitches (mirror around a chosen note), reverse the melody in time, stretch/compress time (0.5×–2×), humanize (tiny random timing/velocity offsets, amount slider), quantize (strength slider 0–100%, not just on/off).
- Key/scale helper (toggleable, never blocking): highlight rows in the chosen scale; "snap pitch to scale" button applies to selection only when pressed.
- Per-note properties panel (for the current selection): exact numeric fields for pitch, start (sec and beat), duration, velocity — typing precise values must always be possible.
- Undo/redo (Ctrl+Z / Ctrl+Shift+Z) covering every editor action.
Every edit instantly updates: the note list, the generated 3D track, and the sync report (Section 4).

=== 3. AUDIO ENGINE — DEPTH, REVERB, SPACE (full user control) ===
Instruments (synthesized, selectable globally, per song in comparison mode, and per note-track): music-box, piano-ish, marimba, synth-pluck, glass bell.
Effects chain per project AND per note-track, every parameter a slider + numeric input:
- REVERB: wet/dry mix (0–100%), decay time (0.1–8 s), pre-delay (0–200 ms), room size, damping/brightness. Implement with a generated impulse response (exponentially decaying noise) through a ConvolverNode; regenerate the IR when parameters change.
- DEPTH / ECHO: delay time (sync to BPM: 1/4, 1/8, dotted, or free ms), feedback (0–90%), echo wet mix, ping-pong toggle.
- SPACE & TONE: stereo width, lowpass/highpass filters, a simple 3-band EQ (low/mid/high gain), compressor toggle, master volume, note brightness.
- Per-note send: each note (or selection) has a reverb-send and echo-send amount, so the user can make ONE note drown in reverb while others stay dry — show sends as small sliders in the per-note panel and as a colour intensity on the note block in the roll.
- Presets for the whole chain: Dry Studio, Small Room, Cathedral, Underwater (heavy lowpass + long reverb), Lo-Fi, Arena — plus user-saved chain presets in the project.
- The effects apply identically in preview and in the recorded export (route the recorder through the same master chain).

=== 4. TRACK GENERATOR & SYNC SOLVER (mandatory, non-negotiable) ===
Layouts: Staircase (alternating descent, like the references), Straight Slope, Zigzag, Spiral Down, Rail Run, Mixed. One block per note; block size/height maps to pitch (invertible); block label = scale number or note name or none; chords = side-by-side double block or second marble (user picks); rests = rail gap.
Sync contract: (1) Design pass — place blocks from note times using a constant-acceleration descent model (spacing grows with Δt under gravity; per-segment slope as speed control). (2) Verification pass — fast headless run measuring every hit time vs note time; show a sync report (max error, mean error, per-note list). (3) If max error > 40 ms, auto-adjust block positions/slopes and re-verify (max 5 iterations, progress shown). (4) Assisted playback — audio notes are scheduled from the note timeline on the Web Audio clock with lookahead; collisions fire the visual flash; sub-40 ms discrepancies flash on the audio time; invisible micro speed corrections on rails keep the marble on schedule. The marble's motion must always look smooth and physical.

=== 5. LOOK (match the reference Shorts) ===
Three.js scene: soft key light + soft shadows, gradient background (default pale blue-grey, editable), matte near-black blocks, emissive flash on hit (per-song colour; intensity + decay sliders), glossy marble (teal or red defaults, editable; glow + trail options). Rails as thin metal wires; floor plane with soft shadows (hideable). Look presets: "Marvin" (pale bg, yellow flash, teal marble), "Shark" (slate floor, neon per-song flash, red marble), + 3 originals. Seeded "Randomize look".
Text overlays (editable, draggable): main title (bold white, black outline, top third), song label ("N - Title"), watermark (corner overlay or in-scene floor print), all with font size/outline/opacity controls. Shorts safe-zone guides toggle (never recorded).

=== 6. GAMIFICATION MODES ===
1) Single Song (title = user's bait sentence/question; optional scale-number labels).
2) Comparison (2–4 songs back-to-back on one continuous track; numbered labels, per-song flash colour + instrument, equal-length auto-trim option, auto question title like "Which Hit Hits Harder?", 0.5 s end frame repeating the numbers for comment voting).
3) Guess the Song (label blurred/hidden, reveal at end or never; pinned-comment answer generated).
4) Race (two marbles, two melodies, two colours; optional progress dots).
5) Countdown (blocks labelled with a number sequence independent of pitch).
Switching modes never deletes notes, look or audio settings.

=== 7. CAMERA, PREVIEW, EXPORT ===
Camera: Follow (smooth chase + look-ahead), Follow+Orbit (slow drift), Top-Angle (scrolling angled view) — distance/height/smoothing/FOV sliders. Preview with soundtrack (uploaded audio or synth through the Section 3 chain). Note-list sidebar: click a note to jump preview just before its hit.
Record: exactly 1080×1920 (9:16 default; 16:9 and 1:1 selectable), 60 fps captureStream, WebM (vp9→vp8). Audio self-check line before recording ("Audio: original + synth through FX chain" / "synth only" / "⚠ no audio path"); auto-stop at excerpt end; auto-download "marble-[mode]-[title].webm". PNG frame capture. Publishing helper: mode-aware title, description with numbered song list, hashtags, pinned-comment draft (vote prompt or quiz answer) — one-click copy.

=== 8. ACCEPTANCE TESTS (run ALL, report measured numbers) ===
T1 Editor freedom: drag a note up a full octave and 0.5 s later, disable snap, place a note at an off-grid time — all reflected exactly in the note data, track and preview.
T2 Sync: 20-note library melody at 120 BPM → solver report max error ≤ 40 ms within ≤ 5 iterations (show numbers).
T3 Flash timing: ≥ 95% of flashes within one frame (16 ms) of scheduled note times in an instrumented run.
T4 Reverb/echo: set reverb wet 80%, decay 6 s on ONE selected note only — preview clearly shows that note ringing while others stay dry; same result audible in the exported file.
T5 Comparison: 3 library songs → labels 1/2/3, 3 flash colours, question title; runtime = sum of excerpts ±0.5 s.
T6 Export: 9:16 WebM at exactly 1080×1920, duration = excerpt ±0.3 s, audio stream present and audible (state how verified).
T7 Route D honesty: mp3 upload → editor opens with confidence colours + ⚠ visible; no "exact" wording anywhere.
T8 Round-trip: save project (incl. FX chain + per-note sends), reload, load → everything restored; missing audio → re-pick prompt, no crash.
T9 Undo/redo across 10 mixed editor actions returns the melody to its exact prior state.
T10 Zero console errors; first-run helper (Library → Generate → green sync → Record) completable end-to-end.

=== 9. YOUR REPLY TO ME ===
Code organised in commented components matching Sections 1–8. Your reply: (1) how to run the app, (2) a start-to-finish guide for one Single Song Short and one Comparison Short, (3) Section 8 test results, one line per test with measured numbers, (4) a plain complete list of anything approximated, limited or not implemented — marked ⚠ in the UI as well. No silent omissions.
```

---

## پرامپت‌های ادامه

**کنترل بیشتر روی نت‌ها:**
```
Extend the piano-roll editor in Marble Music Studio: add [feature, e.g. velocity lanes under the roll / pitch-bend per note / note probability]. It must work with multi-select, undo/redo and numeric fields, and update the track + sync report live. Ship the complete updated project and re-run T1 and T9.
```

**افکت صوتی جدید:**
```
Add a new audio effect to Marble Music Studio's chain: [e.g. chorus / bitcrush / sidechain pump on hits]. Full parameter sliders + numeric inputs, per-track and per-note sends, one preset using it, and it must be heard identically in preview and export. Ship the complete updated project and re-run T4 and T6.
```
