# Development

The dashboard is a static page in `src/` with no build step. It fetches all of its data in the browser, mostly from the DANDI Archive's S3 bucket and GitHub.

## Setup and tests

```bash
npm ci
npm run test:run
pre-commit run --all-files
```

The tests run in jsdom, not in a real browser. Check changes to layout, scrolling, iframes or speed in a browser too.

## Running the page locally

```bash
python3 -m http.server 8123 -d src
```

Then open <http://localhost:8123/?view=dashboard>. It shows the live data, which takes some seconds to fill in after the first paint.

The dashboard is at `?view=dashboard`. An unknown view, such as `?view=main`, opens the landing page without an error.

## Using fake data

Replace the responses at the network level, for example with Playwright's `page.route`, rather than changing the code. The data comes from these hosts.

- `dandiarchive.s3.amazonaws.com`
- `raw.githubusercontent.com`
- `api.github.com`

The list of jobs takes two requests. The page first reads `dandisets/001697/draft/assets.jsonld` (`001873` for Archived Runs). There it looks up `derivatives/jobs.tsv` and `derivatives/paths.tsv`, and then fetches each from its `contentUrl`. The columns of both tables are defined in [dandi-compute-core](https://github.com/dandi-compute/dandi-compute-core).

Some details are easy to get wrong.

- **Paths of a job.** A job's directory is the one holding its `dataset_description.json` in `paths.tsv`. Its other files must be under the same directory, or the page does not find them. Without that row, the job has no directory at all.
- **Status of a job.** If `jobs.tsv` has a `failure_step` column, the page shows the table's `status` as it is. Without the column, the page works out the status itself and corrects it from each job's `trace.txt`.
- **Running or lost.** A claimed job without logs is called lost only if its `claim` is missing from a squeue snapshot that is under 15 minutes old and was taken after the job's `job_submission_time`.
- **Queued jobs.** The dashboard hides them by default. Add `hideQueued=false` to the URL to list them.
- **ETags.** A faked response from another host needs the header `Access-Control-Expose-Headers: ETag`, or the page cannot read its ETag.

## Driving the page in a browser test

- Wait for `#summary .summary-stats`. In the default flat layout, the job cards (`.run-entry`) are there from the first paint.
- A card's sections, such as Logs and Reports, hold only their heading until they are opened. Click the section's `summary` before looking for its content.
- In the tree layout (`?layout=tree`), cards do not exist until the groups around them are opened. Wait for `details.dandiset-group` instead.
- If all jobs belong to one Dandiset, its group starts open in the tree layout, so a click closes it.
- `?view=dashboard&job=<job ID>&log=<file name>` opens that log file once the jobs are loaded. The name is that of the file in the job's `logs/` directory.
- On `?view=issues`, the scan of the logs is finished when `.stat-scanning` is gone.
