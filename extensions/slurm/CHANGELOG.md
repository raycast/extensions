# Slurm Changelog

## [Queue Insight, Live GPU Usage & Redesign] - {PR_MERGE_DATE}

- **Where am I in the queue?** Pending jobs show their place in line and Slurm's estimated start. The job detail draws the line as tiles (your other jobs marked, estimated start under each), compares fairshare + QoS priority with everyone in the same line, and lists unfinished dependencies
- **Live GPU usage in every job list**: GPU utilization and GPU memory for running jobs, as compact icons, from `sstat` or a cluster-side GPU dashboard when one is available
- **Time left / time to start** instead of elapsed time in the job lists and the menu bar
- **One-screen job detail**: no tabs and no scrolling; running jobs show a per-GPU utilization chart (plus CPU / RAM)
- **Cluster and node charts**: HPC Util gains a per-cluster Overview with a chart of every node; HPC Info shows per-node allocation for each node type
- Node rows color GPUs by availability (all / some / none allocated)
- Every screen now refreshes silently in the background
- Leaner rows, menu bar and cluster list: less text, no repeated facts, consistent date and duration formats
- Works on cloud-provisioned clusters that hide nodes from `scontrol show node` or reject `squeue -w`
- **Works on more clusters**: Slurm provided via `module load`, any login shell, user-set `SLURM_TIME_FORMAT` / `SQUEUE_*` variables, chatty shell startup files, and job names containing `|` or spaces
- Features a cluster doesn't support now say why (hidden jobs, no fairshare, no start estimates, live metrics unavailable) instead of staying blank
- Fixed live metrics leaving a monitoring step running in the job after closing its detail view
- Copy actions use the standard copy shortcut `⌘⇧C`
- Removed the built-in log reader

## [Live Job View & Utilization] - 2026-06-16

- New **Live Job View**: press `↵` on any job to open a detail view with live per-job **GPU, CPU, and memory utilization** (sampled once per second via a persistent `srun --overlap` step) alongside run and trailing-window averages
- Job detail is organized into navigable sections — Info (GPUs / VRAM / CPUs allocation), Schedule, Utilization, Output (stdout), and Error (stderr)
- **Built-in log reader**: stream a job's stdout/stderr `tail` directly in Raycast, with copy actions for the file path and buffered output
- **Improved usability**:
  - Full search across **My Slurm Jobs**, **All Slurm Jobs**, and **HPC Util** (search now matches every loaded row, not just the visible page)
  - Pagination in the job lists so large, cluster-wide job sets render smoothly
  - Cluster filter dropdown to focus a view on a single active cluster
  - Clearer GPU display: typed GPU models (e.g. `Rtx Pro 6000`) and VRAM resolved from `AllocTRES`/`ReqTRES`

## [Initial Version] - 2026-06-11

- First public release of the Slurm extension for Raycast
- Manage Slurm jobs across multiple clusters via SSH
- Commands: My Slurm Jobs, All Slurm Jobs, HPC Info, HPC Util, Slurm Menu Bar, Select Clusters
- macOS menu bar shows running and pending job counts across active clusters
- Multi-cluster support with persistent SSH connections (configurable `ControlPersist`)
