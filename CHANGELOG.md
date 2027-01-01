# Changelog

## Upcoming

### 🚀 Enhancement

- Gave partial successes, which failed but kept their spike sorting output, their own label, count and `status:partial` search. ([#NNN](https://github.com/dandi-compute/dandi-compute-page/pull/NNN))
- Sped up sorting, filtering and refreshing the job list by building a card's sections, and their report iframes, only when they are opened. ([#249](https://github.com/dandi-compute/dandi-compute-page/pull/249))
- Added a "Hide queued" checkbox beside the dashboard's Refresh button. It is on by default and kept in the URL as `hideQueued`. ([#245](https://github.com/dandi-compute/dandi-compute-page/pull/245))
- Removed the Attempt sort option, which ordered nothing since jobs stopped carrying attempt numbers, and listed the newest jobs first by default. ([#245](https://github.com/dandi-compute/dandi-compute-page/pull/245))
- Removed the Testing Status page and its tab, now that the system tests itself. The old `?view=tests` address shows the landing page. ([#246](https://github.com/dandi-compute/dandi-compute-page/pull/246))
- Made Ctrl+A (Cmd+A on macOS) in an open log modal select the modal's content instead of the whole page behind it. ([#247](https://github.com/dandi-compute/dandi-compute-page/pull/247))
- Added a Checksum Coverage section to the Status page. It shows how much of the S3 backup's blob mirror has a checksum verified in the last 90 days, in total and per blob head, with what is left never read or overdue and the heads with no recent run, so the dc-Verify-Checksums tasks in the live queue can be read against it. ([#242](https://github.com/dandi-compute/dandi-compute-page/pull/242))
- Listed the cluster's reservations, such as upcoming maintenance, in the Status page's scheduling panel when the squeue snapshot records them. ([#241](https://github.com/dandi-compute/dandi-compute-page/pull/241))
- Added a Blob Evictions section to the Status page. It shows each partition's blobs planned for eviction, never copied and already evicted, the next blobs to evict by score, and the latest evictions, from the S3 backup's `evictions` branch of the global logs. ([#240](https://github.com/dandi-compute/dandi-compute-page/pull/240))
- Added a plain-language explanation of the fair-share factor beside the Status page's sprio table, computed from the live sshare and sprio numbers, with our percentile among other users and the runner job's queue rank when the snapshot records them. ([#238](https://github.com/dandi-compute/dandi-compute-page/pull/238))
- Marked the dashboard summary as provisional, with a count of runs still confirming, while successful runs await their trace. ([#235](https://github.com/dandi-compute/dandi-compute-page/pull/235))
- Showed a failed job's common issue in its card's Logs section when other failed jobs ended with the same error, using the Common Issues page's summary card and linking to that page opened at the group with a new `issue` parameter. ([#233](https://github.com/dandi-compute/dandi-compute-page/pull/233))
- Added an out-of-memory failure category for jobs whose last attempt at a step ran out of memory, and a tag counting the steps a successful job retried for memory. ([#232](https://github.com/dandi-compute/dandi-compute-page/pull/232))
- Added a "rerun" tag to failed jobs that links to a later job for the same recording that is still queued or running. ([#232](https://github.com/dandi-compute/dandi-compute-page/pull/232))
- Added a Queue History section to the Status page that charts pending jobs per reason, memory held against each QOS's per-user cap, the fair-share factor and the median pending priority over 24 hours, 7 days or 30 days, from the runner's hourly history. ([#231](https://github.com/dandi-compute/dandi-compute-page/pull/231))
- Added a scheduling panel under the Status page's SLURM queue that counts pending jobs per reason, meters running jobs against each QOS's per-user caps, and shows each pending job's priority breakdown, the fair-share factor and the partition and QOS limits. ([#230](https://github.com/dandi-compute/dandi-compute-page/pull/230))
- Added a tag naming each job's pipeline to its card, which filters the dashboard to that pipeline when clicked. ([#223](https://github.com/dandi-compute/dandi-compute-page/pull/223))
- Replaced the dashboard's filter inputs with a single search bar of `key:value` terms and free text that filters as you type, whose suggestions only offer values that jobs in view have. ([#223](https://github.com/dandi-compute/dandi-compute-page/pull/223))
- Added version ranges to the search's `version:` and `codebase:` keys, such as `version:<1.5` or `version:>=1.3 version:<1.5`. ([#223](https://github.com/dandi-compute/dandi-compute-page/pull/223))
- Moved the Queue priorities card from the top of the dashboard to the Status page. ([#223](https://github.com/dandi-compute/dandi-compute-page/pull/223))
- Made the flat view the default and listed it before the tree view. ([#223](https://github.com/dandi-compute/dandi-compute-page/pull/223))
- Showed the Status page's disk snapshot as meters, one per DANDI filesystem and two per quota (space and number of files). ([#224](https://github.com/dandi-compute/dandi-compute-page/pull/224))
- Dropped the unused SCRATCH and POOL quotas from the Status page's disk meters, leaving only the home directory's. ([#225](https://github.com/dandi-compute/dandi-compute-page/pull/225))
- Added a files meter and chip for each DANDI filesystem to the Status page, showing its inode use against its limit when the disk snapshot records them. ([#227](https://github.com/dandi-compute/dandi-compute-page/pull/227))
- Added a Blob heads section to the Status page that shows the usage each partition should have, from simple-s3-backup's partition spec and each head's size in the bucket, and flags heads whose directories are missing or misplaced. Selecting a head projects the partitions with it moved, to plan a change. ([#228](https://github.com/dandi-compute/dandi-compute-page/pull/228))
- Renamed the Status page's headings to SLURM Queue and Disk Usage, dropped the notes under them, and removed the DANDI Archive backup partitions, which the disk snapshot already covers. ([#224](https://github.com/dandi-compute/dandi-compute-page/pull/224))
- Gave every job a persistent URL. The job ID on a card links to that job alone, `job:` finds it in the search, and the dashboard points to the Archived Runs page for a job it no longer has. ([#248](https://github.com/dandi-compute/dandi-compute-page/pull/248))

### 🐛 Bug Fix

- Fixed quality control plots and cards missing for jobs that keep them directly under `derivatives/`, where capsules now write them, instead of under `derivatives/visualization/`. ([#244](https://github.com/dandi-compute/dandi-compute-page/pull/244))
- Fixed squeue snapshots failing to parse when a pending reason contains spaces, such as `(ReqNodeNotAvail, Reserved for maintenance)`. ([#241](https://github.com/dandi-compute/dandi-compute-page/pull/241))
- Matched the squeue monitor's always-on submitter job by its new `dc-man` name so the dashboard keeps hiding it and keeps the pending-runner highlight after DANDI Compute's SLURM jobs are renamed to a `dc-` prefix. The former `DANDI-Compute-Submitter` name is still matched so the monitor stays correct while old-named jobs drain. ([#239](https://github.com/dandi-compute/dandi-compute-page/pull/239))
- Grouped visualization plots by their full folder, so each probe's quality control plots stay apart and each QC card shows its own probe's plot. QC plots now also stay in the Visualizations gallery, which no longer empties and vanishes once a run's QC loads. ([#229](https://github.com/dandi-compute/dandi-compute-page/pull/229))
- Read the Blob heads section's sizes from the backup dashboard on the global logs' `backup-status` branch, where the runner now publishes it, instead of dandi/backup-status. ([#237](https://github.com/dandi-compute/dandi-compute-page/pull/237))
- Read the Blob heads section's partition spec from dandi-compute-core, where the S3 backup moved, instead of the archived simple-s3-backup. ([#236](https://github.com/dandi-compute/dandi-compute-page/pull/236))
- Fixed job cards reading "Running" when their claimed array task had left the SLURM queue without uploading logs. They now read "Lost", which the summary counts and `status:lost` filters, and only a job whose task the live squeue snapshot still lists reads "Running". ([#234](https://github.com/dandi-compute/dandi-compute-page/pull/234))
- Fixed the dashboard summary changing after load by taking each job's status and failure step from a trace-aware `jobs.tsv` at first render. ([#235](https://github.com/dandi-compute/dandi-compute-page/pull/235))
- Fixed resumed job capsules showing as stalled and memory-retried steps counting as failures, by settling each pipeline step on its last attempt. ([#232](https://github.com/dandi-compute/dandi-compute-page/pull/232))
- Fixed the home directory's quota report showing as raw text instead of being read, because of its "Last updated" line. ([#224](https://github.com/dandi-compute/dandi-compute-page/pull/224))
