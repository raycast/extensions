# RunPool Changelog

## [Runner Pools widget] - {PR_MERGE_DATE}

- Add a Runner Pools widget for root search, showing jobs waiting for a runner first, then busy and idle runners, with paused pools left out of the busy fraction
- Fade the waiting count, or show it as unknown, when GitHub cannot be asked, rather than reporting that nothing is waiting
- Update to Raycast API 2.16, which widgets require

## [Show what is waiting for a runner] - 2026-09-05

- Pin runs with a job nothing has picked up to the top of Show Recent Workflow Runs, with how long each has waited and the runner labels it is asking for
- Read job status rather than run status, so a run whose jobs are already running no longer reads as waiting

## [Stop a paused pool's slots counting toward the busy fraction] - 2026-09-04

- Exclude paused pools from the menu bar icon, its tooltip, and the root subtitle's busy/slot totals, so a fully busy pool no longer reads as partial because a sibling pool is paused

## [Fix a resize that could act on the wrong count] - 2026-09-02

- Record every size a resize confirmation was shown, so two questions open at once cannot swap starting counts and turn approved growth into a shrink
- Refuse the change when those questions disagree about the pool's size, or when a shrink cannot be tied to a confirmation at all

## [Initial Version] - 2026-09-01

- List every runner pool against its owner's GitHub avatar, showing jobs running out of total runner slots
- Start, stop, pause and resume pools, one at a time or globally, with a confirmation before anything destructive
- Change how many runners a pool has, a step at a time or set directly, and refuse the change if the count moved since it was confirmed
- Drill into a pool to see the repositories it serves, and open them on GitHub
- Browse recent workflow runs with when they ran and a compact runner summary, then drill into individual job duration and location
- A live summary in the root search subtitle, plus an optional menu bar item, off by default, whose icon fills with the work in flight
- AI tools for reading pool state and changing capacity, behind the same confirmations
- Say when the GitHub CLI is missing or signed out, with the command that fixes it, and when GitHub holds more runner registrations than a pool expects
