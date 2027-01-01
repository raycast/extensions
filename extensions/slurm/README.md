# Slurm for Raycast

Watch and manage [Slurm](https://slurm.schedmd.com/) jobs on one or more HPC clusters from [Raycast](https://www.raycast.com/): where your jobs stand in the queue, how busy their GPUs are, and which nodes are free.

[Install from the Raycast Store](https://www.raycast.com/p-koenig/slurm)

Nothing is installed on the cluster. The extension runs stock Slurm commands (`squeue`, `scontrol`, `sstat`, `sshare`, `sprio`, `scancel`) over SSH, using the hosts already in your `~/.ssh/config`.

## Features

- **Your jobs and everyone's**, across all active clusters, with live GPU utilization and GPU memory for running jobs, time left, and time to start for pending ones
- **Queue insight**: your place in line, Slurm's estimated start, which of your other jobs are ahead, fairshare + QoS priority of everyone in the same line, and unfinished dependencies
- **One-screen job detail** with a per-GPU utilization chart, plus CPU and RAM for your own jobs
- **Node utilization**: GPU availability per node, a per-cluster overview chart, and a drill-down into who is running what on a node
- **Hardware overview** grouped by node type, with per-node allocation
- **Menu bar** with running and pending counts and the time left on each job
- Everything refreshes quietly in the background

## Requirements

- SSH access to one or more Slurm clusters
- Each cluster defined as a `Host` entry in `~/.ssh/config`

## Getting Started

1. Install **Slurm** from the Raycast Store.
2. Open **Select Clusters** and press `↵` on each cluster you want to follow. If a password or 2FA prompt is needed, a Terminal window opens: log in there, then return to Raycast.
3. Use any other command; it covers all active clusters.

## Commands

| Command             | What it shows                                                                      |
| ------------------- | ---------------------------------------------------------------------------------- |
| **My Slurm Jobs**   | Your jobs: queue position, estimated start, live GPU usage, time left, cancel      |
| **All Slurm Jobs**  | Every job on the active clusters, with the same details                            |
| **HPC Util**        | GPU availability and utilization per node, a cluster overview, and node drill-down |
| **HPC Info**        | Node types (CPUs, memory, GPUs) and how much of each is allocated                  |
| **Slurm Menu Bar**  | Running and pending job counts in the macOS menu bar                               |
| **Select Clusters** | Choose clusters and manage their SSH connections                                   |

## Preferences

| Preference          | Default | Description                                                                              |
| ------------------- | ------- | ---------------------------------------------------------------------------------------- |
| **Session Timeout** | `12h`   | How long the SSH connection stays open after the last command (OpenSSH `ControlPersist`) |

## Good to Know

- **One SSH connection per cluster.** It is opened once and reused, so every view after the first loads instantly. `⌘⇧X` in **Select Clusters** disconnects.
- **GPU usage** is shown for your own running jobs. If your cluster runs a GPU monitoring dashboard on the login node, you also see it for everyone's jobs.
- **Live CPU and RAM** in the job detail are available for your own running jobs.
- **When your cluster restricts something**, such as hiding other users' jobs or fairshare, or not publishing start estimates, the view says so instead of staying empty.

## Compatibility

Works with Slurm 20.11 or newer, including clusters where Slurm is loaded with `module load slurm`.

Not supported:

- Federated multi-cluster setups (`sbatch -M`): only the login node's own cluster is shown. Add one SSH host per cluster instead.
- GPUs configured as shards, MPS or a GRES not named `gpu`: these show no GPU figures.

## License

[MIT](LICENSE)
