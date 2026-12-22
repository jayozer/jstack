---
name: blown-away
description: Keep improving a working game, 3D scene, or visual build through repeated passes until its look is genuinely impressive in its intended style, whether photoreal, pixel art, 8-bit, stylized, or something else. Use after a first version runs and the user wants the visuals pushed much further, or says "blown away", "make it 10x", or "don't settle".
---

# Blown Away

Based on Matthew Berman's prompt (X, Dec 14, 2026):

> Continue until I am blown away by the photo realism and detail. Spin up as many agents as you want. The only limit is your imagination. Don't settle for anything less than the best graphics the world has ever seen. It should feel 5 years ahead of anything else. It should convince people they are in a simulation its so good.

The prompt asks for photorealism, but the same loop works for any visual style. A repaint that stays 8-bit or pixel art can be just as impressive as a photoreal scene.

## When to use

- A first version already runs (a game, a 3D scene, a visual demo, a restyle or repaint).
- The user asks to push the visuals, detail, or art direction far beyond the current state.

Do not use it to start a build from nothing. Get a working first pass first.

## Target style

Before the first pass, decide what "impressive" means for this build:

- If the user names a style (for example "keep it 8-bit"), that is the target. Push quality inside that style; do not drift toward realism.
- If the build already has a clear style, keep it unless the user asks for a change.
- Otherwise, aim for the photorealism and detail in the original prompt.

Judge every pass against that target, not against photorealism by default.

If the user gives a reference image or clip to beat, use it as the bar for the target style and compare captures against it each pass. If they don't, judge against the target style alone.

Turn the target into a short checklist the loop can check itself. For photoreal work, for example: render several fixed views, then look for floating or clipping parts, harsh or missing shadows, flat or plastic materials, and blurry textures. For pixel art or 8-bit, for example: check palette consistency, clean pixel edges, readable silhouettes, and smooth animation frames. Adjust the checklist to the build.

## Budget and checkpoints

- Before starting, agree a budget with the user (time, cost, tokens, or number of passes). If they don't set one, ask, or propose one and say what you assumed.
- Save the best version so far at each checkpoint (a commit on the working branch is enough), with its captures.
- If a pass makes things worse, go back to the saved best version instead of continuing from the worse one.
- Track spend against the budget and report it at the end.

## Loop

1. **Baseline.** Run the current build and capture screenshots (and a short clip if motion matters). Write down what looks weak for the target style: lighting, materials, shadows, textures, palette, sprite and tile detail, scale, animation, camera, particles, UI.
2. **Plan the pass.** Pick the 2–4 changes that would most improve the look within the target style. Prefer real improvements in rendering and art over decoration.
3. **Parallelize.** If the host supports subagents, split independent areas (for example lighting, materials, sprites, environment, animation, performance) across as many agents as help. Keep one owner for integration and style consistency.
4. **Build, then verify.** Run the build. Capture the same views as the baseline. Compare side by side. Keep changes that clearly improve it; revert ones that don't, drift from the target style, or break gameplay or performance.
5. **Check and judge.** Go through the checklist on the new captures, and against the reference if there is one. Then ask: would someone seeing this for the first time be surprised by how good it looks in its style? If not, list what still falls short and go back to step 2. If this pass is the best so far, save it as the checkpoint.
6. **Stop** when one of these is true:
   - The user says they are blown away or asks to stop.
   - Two passes in a row produce no visible improvement.
   - The budget (time, cost, tokens, or passes) is reached.

## Rules

- Work on a branch. Don't merge, deploy, or publish without the user's OK.
- Keep gameplay, controls, and performance working. Note any frame-rate cost.
- Keep the target style consistent across every asset you touch.
- No paid asset or generation services without the user's approval.
- Respect licenses for any third-party models, textures, sprites, or sounds.

## Report

At the end, show before and after captures, name the target style, list what changed per pass, and say plainly what still falls short.
