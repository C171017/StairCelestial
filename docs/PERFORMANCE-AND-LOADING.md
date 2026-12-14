# Sanctuary performance and loading brief

Status: implemented and locally validated, October 6, 2026. The owner selected **Keep the current balance of detail and smoothness** after opening the preview. Physical low-end-device coverage remains unverified. See [implementation evidence](validation/performance-2026-10-06/README.md).

## December 13 startup

An uncached desktop visit could decode and upload all three 4K marble maps while the control was moving. A traced live visit on an M4 Max recorded 215, 90 and 178 ms inside the three WebGL uploads. First draws also compiled extra shadow, transmission and question mark programs. The old clock slowed toward a stop when the ribbon was late.

The homepage now preloads the matching texture set, decodes via ImageBitmap when available, spreads uploads across loading frames and issues a real draw behind the eye. The eye can stay up longer on a slow connection. Once the handoff begins, asset timing no longer adjusts the speed of the rise. Texture resolutions, glass and shadow quality are unchanged.

With Playwright available to Node and Chrome installed, run `node scripts/check-startup.cjs https://c171017.com/ desktop 2` for first and repeat visits. Use `wide`, `phone`, `late` (3.5-second door delay) or `reduced` for other profiles. Compare the handoff time, worst frame interval and count of gaps over 34 ms. The timing window starts at the eye handoff and includes the first two seconds after the rise. Loading tasks are measured separately. Frame callbacks reflect browser scheduling, not physical display presentation.

## November 18 mobile tuning (historical)

The eye hands off when the core sky, its reflection, and the control shaders are ready. The ribbon and the six door models prepare in parallel. A ready scene takes 2.4 seconds to complete the rise, including the 0.42-second eye dissolve. If the ribbon is late, the control eases toward its formed pose and completes its rise and the world reveal after compilation. Reduced motion goes directly to the settled pose.

High-density touch screens start at a foreground pixel ratio of up to 1.25 and can recover to 1.5 with sustained headroom. Touch mode uses 2K marble maps, a sky composite capped at one pixel per CSS pixel, 256-pixel cube reflection faces, and 12 soft-shadow samples. Desktop keeps the 4K maps. Both paths draw the opaque marble in 18 half-turn sections and use a bounds tree for sightlines against the original triangles.

Each refresh picks a new arrangement. Neighboring door centers are separated by **0.25–0.417 turns** along the helix. Yaw varies by **±58°** from the starting camera sightline, with either finished face forward. Side tilt is **±8°** and forward/backward tilt is **±4°**. These poses stay fixed in the world as the camera orbits. The lowest point of the tilted base retains the scaled 0.3-unit hover clearance. The ranges are set in `src/lib/doorPlacement.ts`.

In a local production export, Chrome at 390 × 844 with touch and DPR 3 reached interaction in 3.34 seconds on the first visit and 3.34 seconds on a repeat. The same seed and swipe sequence before these changes took 11.16 and 11.00 seconds. Chrome averaged 16.67 ms per frame during the revised swipe sequence. Delaying all six door files by 6.5 seconds moved the eye handoff to 0.78 seconds and full interaction to 8.48 seconds. The visible frame, hit testing, and project opening shared one parsed model per shape.

On iOS 27.0 Safari in the iPhone 18 Pro simulator, the revised scene reached interaction in 4.38 seconds. During 12 seconds of idle orbit it averaged 16.76 ms per frame, with a 17 ms 95th percentile. These are local Mac-hosted measurements. Physical-device frame rates and sustained thermal performance remain unmeasured.

## Objective

Deliver the best visual experience each visitor's browser can sustain. Judge success by the combined experience of smooth motion, responsive interaction, coherent loading, and visual quality. Optimize from evidence rather than pursuing scores or reducing effects indiscriminately.

Preserve the complete authored presentation on capable devices. Remove unnecessary work for everyone; reduce visible quality only when sustained performance indicates a need. Device model names and the mobile/desktop distinction must not determine graphics quality by themselves.

## Experience requirements

- Keep the white marble ribbon, black and gold frames, tinted glass, composition, and project interactions intact.
- Preserve continuous independent cloud, mist, and lighting motion. Downward travel advances Daylight → pink sunset → night → golden sunrise; atmospheric wind remains independent of scrolling.
- Adapt layout and input to viewport and input capabilities separately from graphics quality. Touch, mouse, keyboard, resizing, and orientation changes must remain usable.
- Prefer smooth, stable motion over intermittent peaks in detail. Aim near 60 fps where sustainable; tolerate a modestly lower stable cadence on constrained devices before sacrificing the identity of the scene.
- Treat frame targets as engineering budgets, not a claim about every device. Provisional review bands: near 60 fps preferred, sustained 40–50 fps potentially acceptable after interaction and visual review, and persistent sub-30 fps or repeated long stalls requiring investigation.
- Do not force a 60 fps interpretation onto higher-refresh displays or mistake hidden-tab throttling, loading, or reduced-motion behavior for weak hardware.
- Honor reduced-motion preferences independently of performance. Audio must remain controlled by user consent.

## Loading as part of the design

The eye communicates preparation; it is not an arbitrary delay or a simulated percentage bar.

1. **Immediate eye:** show the lightweight eye as early as practical, independently of the 3D bundle. While essential content prepares, blink from the same detailed open pose used for the handoff. With reduced motion, use a calm static state.
2. **Readiness-driven handoff:** once essential visible assets, the control, core sky, and shaders are usable, let the current blink finish and begin the transition from the open eye. Do not wait for optional enhancements or another blink cycle.
3. **Control handoff:** use the eye-to-central-control transition to prepare secondary effects without interrupting the handoff or changing the audio interaction.
4. **Travel and background reveal:** use the central object's movement and gradual background appearance as further preparation time. Newly ready enhancements must blend into the existing scene without flashes, missing objects, replacement skies, or sudden lighting changes.
5. **Usable scene:** allow normal interaction when the entrance finishes. Failures must provide readable project access and a recovery path rather than an indefinite animation.

The entrance duration should follow actual work. Fast visits should not be deliberately stretched; slow visits should retain visible feedback and a bounded path to useful content. Avoid competing CPU/GPU tasks during the most visually sensitive transitions.

## Optimization policy

- Establish a reproducible baseline before changing expensive paths.
- Separate network, CPU, GPU, and memory bottlenecks. A smaller download is not necessarily cheaper rendering.
- Prioritize high cost with low perceptual benefit: repeated allocations, redundant asset requests, excess pixel work, unchanged render passes, and unnecessary per-frame calculations.
- Keep changes whose measured or demonstrable benefit justifies their complexity. Avoid speculative rewrites and micro-optimizations without practical impact.
- Use browser capability hints only as optional starting information. Missing hints mean unknown capability.
- Adapt from sustained observed performance with warmup, multiple-frame windows, cooldowns, and slower recovery than degradation. Avoid visible oscillation and repeated failed quality upgrades.
- Prefer reversible resolution and rendering-budget adjustments before removing authored effects or changing materials. Preserve full quality when sufficient headroom exists.
- Keep diagnostics out of ordinary product UI. Development tools may expose readiness, quality, and workload measurements for validation.

## Validation and acceptance

Use the same scene seed, viewport, travel path, and rendering mode for comparisons. Distinguish production measurements from development overhead. Record both warm and cold entry, scroll/drag, selection and return, sustained atmosphere motion, and failure/recovery behavior.

Review desktop and compact layouts, available browser engines, reduced motion, constrained CPU/network conditions, and quality recovery. Inspect actual screenshots and interact with the scene; passing unit tests or a build does not establish visual acceptance.

Use the iOS Simulator when available to check Safari, viewport, touch behavior, and orientation. Emulation and Simulator results do not certify physical-phone graphics performance, battery consumption, or thermal stability. Record the exact tested environments and unresolved coverage gaps.

Acceptance requires:

- No regressions in the authored high-quality presentation or interaction contract.
- A visible, readiness-driven loading sequence without indefinite stalls.
- Bounded adaptation that improves constrained rendering without unnecessary detail loss on capable systems.
- Meaningful tests for readiness and quality-policy edge cases, plus lint and production build.
- Browser evidence for perceived motion, responsiveness, continuity, and appearance; honest disclosure of untested physical devices.

## Working method

The lead frontend SWE owns integration and the user experience. Delegate bounded entrance, rendering, and verification tasks where useful, using capable models and careful reasoning. Preserve unrelated work and existing assets. Document measured outcomes separately from these durable requirements.
