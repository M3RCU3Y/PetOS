# PetOS release readiness

The recovered source is a private candidate, not a signed/distributed Windows release. The manifest version alone does not identify an approved artifact; use the exact local source revision. No qualifying Windows installer or native pass has been produced from this recovered head in the cloud.

## Cloud evidence versus native contract

| Area | Source/cloud evidence | Not established without Windows |
|---|---|---|
| Room, Studio and accessibility | Chromium exercised clean/restore startup, original cats at actual size, keyboard/touch and reduced motion, draft Cancel/Save/Undo, and Photos focus with the Chromium accessibility tree. | Physical assistive technology, installed WebView2 behavior, and Windows shell focus. |
| Window mode, recovery and DPI | Chromium fake Tauri bridge verifies positive/unsupported/pending/unknown modes, late completion fenced by owned Hide before the newer room request, mismatched DPR/geometry, and suspend/visibility-driven rendering and recovery. | Actual tray registration and native event loop; pass-through/foreground routing; native deadline under a stalled webview; real work-area/topology changes, fullscreen/lock/sleep/wake. |
| Saves and rollback | Browser fixtures exercise validated imports, protected future/degraded stores, reset fences/backup, and selection persistence. SQLite tests execute the canonical conditional write and inject failure on Linux; the native-write queue is covered with mocks. | Installed Tauri SQL/WebView profile paths and permissions; atomic recovery, upgrade/rollback and independent fallback on the actual Windows host. |
| Owned demo / distribution | Source scope is a fixed non-editable PetOS demo; application and fake bridge reject unsafe/disabled paths. | Native minimize/restore affecting only that owned demo; the approved artifact, trust policy, WebView2 prerequisite and packaging. |

## Ship gate

- [ ] Identify an approved artifact from the candidate source, then pass the [disposable Windows hand test](WINDOWS-HAND-TEST.md).
- [ ] Resolve or explicitly accept every blocked native test before treating it as a release; no claim that cloud evidence is equivalent to OS behavior.
- [ ] Obtain separate authorization for signing, distribution, or touching a real user profile. The old unsigned portable archive is an old preview, not evidence for this candidate.
