# Procedural cats

All built-in cats and the custom creator use the same drawing code. Older saved pets with the retired built-in sample sheet migrate to the orange tabby. Explicitly imported third-party packs can still supply their own artwork.

- `src/app/catDrawing.ts` draws each part onto a 64 × 48 grid. The floor is at row 44. A tapered curve joins the hip, knee and hock to the paw. The painter shades overlapping limbs separately and adds the outer contour after combining the parts. It closes single-pixel gaps where paws cross or a tail curls.
- `src/app/pixelCat.ts` tracks each pet's stride, pose, gaze and direction. Each grounded step advances with actual horizontal travel. Joints ease into their targets. A turn passes through a front view before the body faces the opposite side.
- `src/app/companionDrawing.ts` supplies puppy, rabbit and bird anatomy and palettes. `src/app/renderer.ts` draws solid colour runs at integer physical pixel scale. The small portrait uses the same pixel data as the last desktop frame.
- `src/app/harbor.ts` draws the island, water, pier, clouds and blossom trees for Sunset and Moonlight. `src/app/sky.ts` caches the base layer and animates small details independently.
- `src/app/catStudio.ts` provides a pose inspector and optional export at `/cat-lab.html`. Exported sheets are for external use. The desktop never reads them to draw built-in pets.

For a visual check, walk, stop, turn, groom, settle and wake up. Watch for sliding feet, changing markings and missing silhouettes. Run `npm test` to verify motion, persistence and packaging.

After a web build, run `node scripts/preview-cats.mjs` with FFmpeg installed to refresh `PetOS-cats.gif`. The preview uses scripted movement and the desktop cat painter. It shows a pounce and landing, the greeting after a stroke, cheek washing and a curled nap. Run `node scripts/preview-cats.mjs --friends` for the sunset pier sequence in `PetOS-friends.gif`. Run `node scripts/pet-icons.mjs` after compiling to regenerate the app icons, then rebuild to include them.

In the workshop, select **Walk** and **¼ speed**. Watch the planks underneath each planted paw. Select a thumbnail to pause, then step through the loop in both directions. **Flip** mirrors the pose. **Wave** shows the toe pads. **Free roam** uses an isolated simulation. Click the pier to call the kitten or click the kitten to pet it. This preview has no access to the saved roster.
