# PetOS

Leo, Sora and Pepper live in a rainy pixel-art loft. A fresh home starts with Leo, a ginger tabby with upright ears, green eyes and a fondness for chasing toys. The room, pets and their animations are drawn in code. The simulation runs offline; existing saves keep their own pets.

## Start here

- Double-click **PetOS.html** for the offline room preview. Each browser or app keeps its own saves. Use the backup controls in Settings to move a world between them.
- Double-click **PetOS-Workshop.html** to try the eight kitten looks, slow down a walk or step through a pose. **Free roam** is a separate playground and keeps your saved world untouched.
- On Windows, **PetOS.exe** starts in the room on a fresh save. Choose **Desktop pets** for a transparent, click-through overlay above the real taskbar. The loft keeps its furniture and layout; desktop bowls and toys stay in that session. The tray icon can open the room, move the pets to the next display, mute, hide, or quit. **Interact for 30 seconds** lets you pet and move them; **Done** or **Esc** releases clicks immediately.
- A fresh home starts with a one-step welcome. **Just look around** skips it. **Settings → Room guide** brings it back.
- In **My pets**, choose a portrait or use the arrows. Stroke a relaxed kitten once for a wave or twice in quick succession to see it knead. Try **Nap** near a spare bed, then **Wake** for a yawn and stretch. Use **Edit pet** to preview individual animation clips and change looks or temperament without replacing the pet. **Undo edit** restores the last edit in this session. The room keeps the latest little moment of care for the day, never a streak or a penalty. **Fish chase** gives playful cats a running target and gentler ones a chance to sit and swat.
- In **Habitat**, switch between **Loft**, **Rooftop**, **Sunset** and **Moonlight**. Choose clear skies, rain or snow. Place and drag furniture, roll a ball of yarn into play or start a laser game. Right-click a pet to see care options.
- In **Settings**, choose Small, Classic or Large. The app limits pet size on crowded screens. A minimized window reopens from the taskbar.
- **Photos** follows one pet or frames the whole scene. Download a PNG or keep up to six snapshots on this device. The camera only draws PetOS artwork.
- **Focus timer** supports work and break lengths, pause and resume. The remaining time stays visible in the taskbar.

## What is implemented

- Creature-first cognition with utility scoring and behavior inertia
- Cats, dogs, rabbits, and birds with different traits and locomotion
- Drives: fatigue, hunger, thirst, play, social need, curiosity, comfort
- Continuous affect: valence, arousal, stress
- Episodic memory, learned surface/app/toy preferences, rich social relationships (familiarity, trust, affection, irritation, rivalry)
- Keeper focus logic that reduces interruptions in fullscreen/gaming contexts, plus idle/battery/lock awareness
- Desktop topology from monitors, work areas, taskbar edges, and visible windows
- Cursor sensing: stalk at medium range, chase and pounce up close
- Gravity, jumping, falling, landing, walking, running and target following
- Window riding; violent window snaps startle pets off instead of teleporting them
- **Window-side climbing** with hang → peek → pull-up traversal to higher ledges
- Bird flight between surfaces; rabbit hop locomotion
- Multi-step search chains for remembered objects (travel → miss → search nearby → frustration → give up)
- Personality drift from lived experience; sleep-time memory consolidation; favorite toys/places/apps
- Multi-pet life: cuddling, play fighting, bed sharing vs. bed contests, newcomer curiosity, rival avoidance
- Daily routines and seasonal events, with animated rain on the PetOS desktop
- **Focus companion (Pomodoro)**: pets settle while you work and come visit during breaks
- Adoption days are remembered: diary celebration, all-day mood boost and a party hat
- Optional Cortex layer: local Ollama provider suggests high-level intentions shown as thought bubbles; fully functional without it
- Habitat objects: beds, balls, boxes, food/water bowls, scratchers — each advertising affordances to the brain
- Circadian weighting, so time of day subtly changes rest/play tendencies
- In-app diary (achievements) and life log sourced from episodic memory
- Persistent pets — memory, appearance, diary, routines and habits survive restarts — plus export/import backups
- **SQLite backend** when running natively: full state restore plus a normalized append-only `events` table (indexed by pet and time) for long-term memory analysis; JSON store remains as instant fallback
- Single-instance guard, panic logging and lifecycle breadcrumbs (`%TEMP%\petos-logs\petos.log`) for painless runtime debugging
- Built-in pet packs plus JSON community pack import with detailed validation, version compatibility and SHA-256 trust fingerprints
- **Sprite-sheet pipeline**: packs can ship real art (`appearance.sheet`: strip image, frame size, per-behavior rows) with behavior alias resolution and graceful fallback to procedural art until sheets load
- Real-pet recreation: photo import extracts coat/accent/eye palette **and classifies markings** (tuxedo / tabby / patched / uniform) rendered on the procedural pet
- Live pet preview in the creator; local photo gallery of desktop snapshots
- Cats, puppies, rabbits and birds share their hand-coded pixel poses with their live portraits. Imported packs can supply their own artwork.
- Pose-based pixel renderer: species-specific skeletons, walk/run cycles, tails, blinking, gaze tracking, squash & stretch, sleep Z's, startle marks, dust and speed lines
- Interaction mode: pet, feed, brush, wake, call (personality decides if they bother), drag/toss, right-click menu, laser pointer (`Ctrl+Shift+L`)
- Procedural sound engine with species vocals, cooldowns, volume control and quiet hours (auto during gaming)
- Debug mind overlay showing behavior and drives
- Transparent always-on-top Tauri overlay with tray controls
- Windows uses one monitor work area, optionally the pointer on that display, and the foreground window rectangle for full-screen suppression and optional ledges. It does not read window contents, app names, titles or mouse buttons.
- Optional real window minimize demo, off by default and limited to a blank window PetOS creates. No external window selection. Browser play stays simulated.
- Launch-at-login toggle (Tauri autostart plugin)
- Optional Cortex providers: Ollama (local), OpenAI, OpenRouter, Google Gemini and Anthropic — keys stay local; everything works with Cortex off
- Browser/mock desktop mode for development without Windows
- Manage pets and create custom companions from the launcher
- No GitHub Actions requirement

## Architecture

```text
Win32 desktop sensors ─┐
Browser mock sensors ──┼─> World Model ─> Pet Brain ─> Decision
                      │                    │
                      │          Memory / Drives / Affect
                      │                    │
                      └────────────> Physics / Body
                                         │
                                   Pixel Renderer
```

The simulation core does not know about Tauri or Windows. That means cognition can be tested headlessly and the same pet can later inhabit macOS/Linux adapters.

## Development

Use Node.js 22 or newer and pnpm. The build uses the platform-specific esbuild binary.

```powershell
pnpm install --frozen-lockfile --ignore-scripts
npm test
npm run dev:web
```

The web server defaults to http://127.0.0.1:4173/. Open the [cat workshop](http://127.0.0.1:4173/cat-lab.html) to slow a walk, step through a pose, or try free roam. Set PETOS_PORT to use a different port. The browser simulation treats the PetOS window and the rooftop as real surfaces. Run `npm run offline` to regenerate PetOS.html and PetOS-Workshop.html, or `npm run demo` to run the headless simulation.

For optional UI smoke coverage, run `npm run offline`, install Playwright and Chromium separately if needed, then run `node scripts/smoke-browser.mjs`. It tests the real browser UI and injects a simulated Windows bridge; native behavior needs the hand test below.

### Save protection

An existing home keeps its pet IDs, care, memories, objects and looks when upgrading. If the primary file is damaged and a valid local backup is available, PetOS restores the backup and keeps the damaged bytes separately. A save from a newer format, or an unreadable home without a safe backup, is never overwritten: the room works in a clearly marked temporary session.

### Windows

Use stable Rust with the MSVC toolchain, Visual Studio C++ Build Tools, and WebView2. Run `npm run tauri:dev` for development with the default web port. For an installer, use `npm run tauri:build`. To build the standalone executable with the latest web assets, run these commands from the repository root.

```powershell
npm run build
$env:CARGO_INCREMENTAL = '0'
cargo +stable-x86_64-pc-windows-msvc build --release -j 1 --locked --features custom-protocol --manifest-path src-tauri/Cargo.toml
Copy-Item src-tauri/target/release/petos.exe PetOS.exe
```

Keep `WebView2Loader.dll` beside the GNU-cross-compiled executable if it is a PE import. The system also needs the Microsoft Edge WebView2 Runtime. See [Windows hand test](docs/WINDOWS-HAND-TEST.md) for checks that a Linux cross-build cannot establish.

## Pet packs

A JSON pack describes appearance, personality, markings and optional sprite sheets.

```json
{
  "id": "my-cat",
  "name": "My Cat",
  "version": "1.0.0",
  "species": "cat",
  "author": "you",
  "description": "A custom PetOS cat",
  "appearance": {
    "coat": "#22252c",
    "accent": "#f2f0e9",
    "eye": "#8dd7a1",
    "scale": 1,
    "markings": "tuxedo",
    "sheet": {
      "src": "sheets/my-cat.png",
      "frameWidth": 32,
      "frameHeight": 32,
      "fps": 6,
      "default": { "row": 0, "frames": 4 },
      "animations": {
        "idle": { "row": 0, "frames": 4 },
        "walk": { "row": 1, "frames": 6 },
        "sleep": { "row": 2, "frames": 2, "fps": 2 },
        "run": { "row": 3, "frames": 6 }
      }
    }
  },
  "personality": { "curiosity": 0.9, "playfulness": 0.75 },
  "tags": ["custom"]
}
```

### Bringing your own art

Each row of a sheet contains one animation. The renderer first looks for a matching behavior, then tries an alias and finally the default row. Place the exported PNG under `web/sheets/`, rebuild the app, then import the matching JSON in **Pet packs**. Packs without a sheet use the live pixel renderer. See [the art guide](docs/CAT-ART-PIPELINE.md) for the workshop and preview commands.

The pack format is intentionally data-driven so sounds, accessories and custom behaviors can be added without contaminating the simulation core.

## Privacy model

Choose how much desktop context pets receive in Settings.

- **Blind (0)** — geometry only. App names are stripped, window titles scrubbed, and no activity inference reaches the brain. Pets see floors, ledges and your cursor; nothing else.
- **Ambient (1, default)** — adds foreground app identity and broad activity categories (gaming / media / fullscreen).
- **Context (2) / Vision (3)** — capability boundaries reserved for future local classification and explicit opt-in perception.

No level captures screen pixels, keystrokes, clipboard or microphone audio. Cortex prompts contain only ambient context categories — never content.

## Project principle

> PetOS simulates an animal first and renders a desktop companion second.

The success metric is not animation count. It is whether a pet surprises you in a way that makes sense.

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the engine design and [`docs/STATUS.md`](docs/STATUS.md) for what is verified versus what still requires a Windows build machine.
