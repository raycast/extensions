# After Effects Render Changelog

## [Initial Version] - {PR_MERGE_DATE}

- Render one comp, or the project's saved render queue, with aerender in the background. Closing Raycast doesn't stop it.
- Comps are read straight from the .aep, without opening After Effects: top-level comps first, then precomps by bin, each with its size, frame rate and length. It starts on the longest top-level comp, the likely final render.
- Finds every After Effects install with aerender, including the Beta, and remembers the one you used last.
- Won't start a render on an After Effects older than the one that saved the project.
- Never saves over your project: aerender closes it without saving.
- Catches renders that fail even when aerender reports success, and shows why, like missing footage.
- Tells you when a render finishes or fails, even with Raycast closed.
- Manage Renders shows live progress, frame counts and output paths, and can stop a render.
