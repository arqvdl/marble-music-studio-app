# Marble Music Studio

Marble Music Studio is a browser-based music editor and 3D marble-video studio. Create or import a melody, edit its notes, and preview it alongside a marble run synchronized to the music.

## Features

- Start with a built-in melody, a blank project, an imported MIDI file, or an uploaded audio file. Audio-to-melody extraction is approximate.
- Edit notes in a piano roll, adjust tempo and trim points, and use note editing tools with undo and redo.
- Preview notes and melodies with built-in instruments and audio effects, including reverb, echo, EQ, and compression.
- Customize the 3D marble track, camera, colors, overlays, and playback look.
- Create single-song, comparison, guessing, race, and countdown videos.
- Capture a PNG frame or record a 60 fps WebM video in portrait (1080 × 1920), landscape (1920 × 1080), or square (1080 × 1080) format. Export and import project JSON; projects are also autosaved in browser storage.
- Generate publishing text for the selected video mode.

## Tech stack

- React 19 and TypeScript
- Vite for local development and production builds
- Three.js for the 3D marble stage
- Browser Web Audio APIs for synthesized playback and effects
- Tailwind CSS for styling

## Run locally

Install the dependencies and start the Vite development server:

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (the development server is configured for port `3000`).

Available package scripts:

```bash
npm run lint    # TypeScript check (tsc --noEmit)
npm run build   # Production build
npm run preview # Preview the production build
```

## Project structure

```text
.
├── public/                 # Static public assets
├── src/
│   ├── components/         # Editor, audio, 3D stage, mode, look, and export UI
│   ├── engine/             # Audio, MIDI, note editing, track, and project logic
│   ├── types/              # Shared studio and project types
│   ├── App.tsx             # Main application shell
│   ├── index.css           # Global styles
│   └── main.tsx            # Browser entry point
├── index.html              # HTML document
├── package.json            # Dependencies and npm scripts
├── tsconfig.json           # TypeScript configuration
└── vite.config.ts          # Vite configuration
```
