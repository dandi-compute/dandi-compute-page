/* ─── Configuration ─────────────────────────────────────────── */
/* Keep in sync with the "version" field in package.json.
   TODO: once this project migrates to TS + Vite, source this from
   package.json directly (e.g. via Vite's `define`) instead of duplicating
   it here. */
const APP_VERSION = "1.24.1";
const OWNER = "dandi-compute";
const REPO = "001697";
const BRANCH = "draft";
const DERIVATIVES_DANDISET_ID = "001697";
const CDN_BASE = `https://raw.githubusercontent.com/${OWNER}/${REPO}/${BRANCH}`;

/* Queue state is published as two plain-text tables inside the Dandiset it
   describes: `derivatives/jobs.tsv` (one row per job capsule) and its sibling
   `derivatives/paths.tsv` (one row per asset path of a capsule, keyed by
   job_id, carrying that asset's S3 blob id). Both are written by
   dandi_compute_code.queue.PipelineQueue. The job-capsules Dandiset (001697,
   same as CDN_BASE) carries the main queue state; archived failing runs live
   in the same-shaped tables inside a dedicated archive Dandiset, surfaced on
   the Archive page (?view=archive) to keep them out of the main queue.
   The 001697/001873 GitHub mirrors are retired for asset content (see the S3
   blob helpers below), so the tables can't be fetched by a predictable raw.
   githubusercontent.com URL. Unlike a run's output artifacts, they also
   aren't referenced by any content-id the app already knows -- so their
   current S3 blobs have to be looked up by path against the Dandiset's own
   `assets.jsonld` manifest (the same one
   dandi_compute_code.dandiset.load_assets_jsonld_metadata reads on the
   backend) before they can be fetched. See resolveAssetBlobUrls below. */
const ARCHIVE_DANDISET_ID = "001873";
const JOBS_TSV_RELATIVE_PATH = "derivatives/jobs.tsv";
const PATHS_TSV_RELATIVE_PATH = "derivatives/paths.tsv";
/* Pipeline scheduling config, packaged with dandi-compute/dandi-compute-core (formerly a
   queue_config.json living only in the now-retired dandi-compute/queue repo). */
const PIPELINE_CONFIGS_URL =
    "https://raw.githubusercontent.com/dandi-compute/dandi-compute-core/main/src/dandi_compute_code/queue/pipeline_configs.json";
const PIPELINE_CONFIGS_SOURCE_URL =
    "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/queue/pipeline_configs.json";

const GITHUB_API_BASE = `https://api.github.com/repos/${OWNER}/${REPO}`;

/* Content sources for the landing page's qualification conditions, linked as
   the authoritative references. */
const QUALIFYING_LFP_README_URL = "https://github.com/dandi-cache/qualifying-lfp-content-ids#readme";
const QUALIFYING_AIND_README_URL =
    "https://github.com/dandi-cache/qualifying-aind-content-ids#aind-ephys-qualification-conditions";

const PIPELINE_REPO_URL = "https://github.com/AllenNeuralDynamics/aind-ephys-pipeline";
const PIPELINE_API_BASE = "https://api.github.com/repos/AllenNeuralDynamics/aind-ephys-pipeline";
const CODE_REPO_URL = "https://github.com/dandi-compute/dandi-compute-core";
const HELP_DESK_URL = "https://github.com/dandi/helpdesk/discussions";
const AIND_EPHYS_PIPELINE_CODE_URL =
    "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline";
const PARAMS_SCHEMA_URL =
    "https://raw.githubusercontent.com/AllenNeuralDynamics/aind-ephys-pipeline/main/pipeline/default_params_schema.json";
const PARAMS_PLACEHOLDER_URL =
    "https://raw.githubusercontent.com/AllenNeuralDynamics/aind-ephys-pipeline/main/pipeline/default_params.json";
const REGISTRY_FALLBACK_ALIAS_PRIORITY = 1;
const MIN_SHORT_COMMIT_HASH_LENGTH = 6;
const FULL_COMMIT_HASH_LENGTH = 40;
/* Matches both the current dandi-compute/dandi-compute-core repo and its former
   dandi-compute/code name, which is still baked into the provenance of runs
   already published to the archive. */
const DANDI_CODE_REPO_PATTERN = /github\.com\/dandi-compute\/(?:dandi-compute-core|code)(?:\/|$)/;
const COMMIT_HASH_PATTERN = new RegExp(`^[0-9a-f]{${MIN_SHORT_COMMIT_HASH_LENGTH},${FULL_COMMIT_HASH_LENGTH}}$`, "i");
const REGISTERED_PARAMS_PATH = "src/dandi_compute_code/aind_ephys_pipeline/registries/registered_params.json";
const REGISTERED_CONFIGS_PATH = "src/dandi_compute_code/aind_ephys_pipeline/registries/registered_configs.json";
let PARAMS_REGISTRY = [];
let CONFIG_REGISTRY = [];
/* Dandisets used for internal testing – hidden from the dashboard. */
const TEST_DANDISETS = new Set(["001849"]);
/* Per-dandiset fallback subject used when a queue entry carries a null subject */
const DANDISET_SUBJECT_DEFAULTS = new Map([["001849", "test"]]);

/* Module-level view mode ("dashboard" | "compare" | "params" | "curation" |
   "archive" | "status" | null), set during init */
let _viewMode = null;

/* Module-level layout mode ("flat" | "tree"), toggled by the layout bar */
let _layoutMode = "flat";
/* The sort modes the layout bar offers, each with its label there */
const SORT_MODE_LABELS = { created_at: "Created", dandiset_id: "Dandiset ID" };
const SORT_MODES = Object.keys(SORT_MODE_LABELS);
const DEFAULT_SORT_MODE = "created_at";
/* Module-level sort mode (one of SORT_MODES), toggled by the layout bar */
let _sortMode = DEFAULT_SORT_MODE;
/* Module-level sort direction ("desc" | "asc"), toggled by the layout bar */
let _sortDirection = "desc";
/* Cached filtered runs for re-rendering on layout toggle */
let _filteredRuns = [];
/* All view-scoped runs for the current load (superset of _filteredRuns).
   Hydration mutates these run objects in place, so _filteredRuns and the
   hydration queue share them and re-renders always show the latest data. */
let _runsInScope = [];
// The array tasks of the newest squeue snapshot, { takenAt, tasks: Map of
// "{array job}_{task}" → state code }, or null until one is read.
let _liveQueue = null;
/* data-group-key values of tree groups the user has open. Group bodies render
   lazily (only for open groups), so this drives what re-renders materialize. */
let _openGroupKeys = new Set();
/* How many flat-layout cards are currently materialized ("Show more" grows it) */
const FLAT_RENDER_CHUNK = 200;
let _flatRenderLimit = FLAT_RENDER_CHUNK;

const ALLOWED_VIEW_MODES = new Set(["dashboard", "params", "curation", "archive", "issues", "status"]);
/* Views that render the shared filter banner over queue-state runs, so filter
   links and the filter form must carry their `view` param along. */
const QUEUE_VIEW_MODES = new Set(["dashboard", "archive", "issues"]);

function parseViewMode(search = window.location.search) {
    const rawView = new URLSearchParams(search).get("view");
    return ALLOWED_VIEW_MODES.has(rawView) ? rawView : null;
}

function syncTopNav(viewMode = parseViewMode()) {
    const navLinks = [
        { selector: '.site-view-toggle-link[href="./"]', mode: null },
        { selector: '.site-view-toggle-link[href="?view=dashboard"]', mode: "dashboard" },
        { selector: '.site-view-toggle-link[href="?view=params"]', mode: "params" },
        { selector: '.site-view-toggle-link[href="?view=curation"]', mode: "curation" },
        { selector: '.site-view-toggle-link[href="?view=archive"]', mode: "archive" },
        { selector: '.site-view-toggle-link[href="?view=issues"]', mode: "issues" },
        { selector: '.site-view-toggle-link[href="?view=status"]', mode: "status" },
    ];
    navLinks.forEach(({ selector, mode }) => {
        const link = document.querySelector(selector);
        if (!link) return;
        const active = viewMode === mode;
        link.classList.toggle("active", active);
        if (active) link.setAttribute("aria-current", "page");
        else link.removeAttribute("aria-current");
    });
}

function parseLayoutMode() {
    const layout = new URLSearchParams(window.location.search).get("layout");
    if (layout === "flat" || layout === "tree") return layout;
    return localStorage.getItem("layoutMode") === "tree" ? "tree" : "flat";
}

// A value that is not a sort mode, such as the removed "attempt" in an old link
// or stored preference, is skipped.
function parseSortMode() {
    const sort = new URLSearchParams(window.location.search).get("sort");
    if (SORT_MODES.includes(sort)) return sort;
    const storedSortMode = localStorage.getItem("sortMode");
    return SORT_MODES.includes(storedSortMode) ? storedSortMode : DEFAULT_SORT_MODE;
}

function parseSortDirection() {
    const sortDir = new URLSearchParams(window.location.search).get("sortDir");
    if (sortDir === "asc" || sortDir === "desc") return sortDir;
    return localStorage.getItem("sortDirection") === "asc" ? "asc" : "desc";
}

// Whether the dashboard leaves out queued jobs. On unless the URL or the stored
// preference says otherwise.
function parseHideQueued(search = window.location.search) {
    const hideQueued = new URLSearchParams(search).get("hideQueued");
    if (hideQueued === "true" || hideQueued === "false") return hideQueued === "true";
    return localStorage.getItem("hideQueued") !== "false";
}

function updateHideQueuedUrl(hideQueued) {
    const params = new URLSearchParams(window.location.search);
    params.set("hideQueued", String(hideQueued));
    window.history.replaceState(null, "", `${window.location.pathname}?${params}${window.location.hash}`);
}

function updateLayoutModeUrl(mode) {
    if (mode !== "flat" && mode !== "tree") return;
    const params = new URLSearchParams(window.location.search);
    params.set("layout", mode);
    const qs = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`);
}

function updateSortModeUrl(mode) {
    if (!SORT_MODES.includes(mode)) return;
    const params = new URLSearchParams(window.location.search);
    params.set("sort", mode);
    const qs = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`);
}

function updateSortDirectionUrl(direction) {
    if (direction !== "asc" && direction !== "desc") return;
    const params = new URLSearchParams(window.location.search);
    params.set("sortDir", direction);
    const qs = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`);
}

function codeRepoBlobUrl(path) {
    return `${CODE_REPO_URL}/blob/main/${path.split("/").map(encodeURIComponent).join("/")}`;
}

function codeRepoRawUrl(path) {
    return `https://raw.githubusercontent.com/dandi-compute/dandi-compute-core/main/${path.split("/").map(encodeURIComponent).join("/")}`;
}

function dandiBaseUrl(_dandisetId) {
    return "https://dandiarchive.org";
}

/* ─── URL-based filtering ───────────────────────────────────── */
// The filter set lives in the URL, one param per filter (the search bar's
// key:value terms map onto these, see SEARCH_FILTERS), with the search's free
// text in `q`. Reads the current URL unless given another query string.
function parseFilter(search = window.location.search) {
    const params = new URLSearchParams(search);
    return {
        dandisetId: params.get("dandiset") ?? null,
        subject: params.get("subject") ?? null,
        session: params.get("session") ?? null,
        pipeline: params.get("pipeline") ?? null,
        pipelineVersion: params.get("version") ?? null,
        paramsType: params.get("params") ?? null,
        configType: params.get("config") ?? null,
        dandiCodebaseHash: params.get("codebaseHash") ?? null,
        dandiCodebaseVersion: params.get("codebaseVersion") ?? null,
        assetSize: params.get("assetSize") ?? null,
        failureStep: params.get("failureStep") ?? null,
        status: params.get("status") ?? null,
        jobId: params.get("job") ?? null,
        // Common Issues page only: which queue state the failed jobs come from
        // ("main" | "archive"; null = both).
        source: params.get("source") ?? null,
        // The search's free text: words (or "quoted phrases") every one of
        // which must appear in a job's identifying fields (see runSearchText).
        text: params.get("q") ?? null,
        // The dashboard's "Hide queued" checkbox. A display preference rather
        // than a search, so isFilterActive and the summary leave it out.
        hideQueued: parseViewMode(search) === "dashboard" && parseHideQueued(search),
    };
}

// Pipelines are named with "+" standing in for "-" (path entities can't hold
// a hyphen), e.g. "aind+ephys"; they are shown, and filtered by, as "aind-ephys".
function pipelineDisplayName(pipelineName) {
    return String(pipelineName ?? "").replace(/\+/g, "-");
}

// What the search's free text is matched against: the identifying fields of a
// job, lowercased. Status is left out (status: filters it) as it changes while
// the page hydrates.
function runSearchText(run) {
    return [
        run.jobId,
        run.dandisetId,
        run.dandiPath,
        run.subject,
        run.session,
        run.pipelineName ? pipelineDisplayName(run.pipelineName) : null,
        run.pipelineVersion,
        runParamsType(run),
        run.paramsProfile,
        runConfigType(run),
        run.configHash,
        run.codebase,
    ]
        .filter((value) => value !== null && value !== undefined && value !== "")
        .join(" ")
        .toLowerCase();
}

function matchesSearchText(run, text) {
    const words = parseSearchTerms(text)
        .map((term) => term.raw.replace(/"/g, "").trim().toLowerCase())
        .filter(Boolean);
    if (words.length === 0) return true;
    const haystack = runSearchText(run);
    return words.every((word) => haystack.includes(word));
}

// Extract a stable hash-like identifier for the dandi-compute/dandi-compute-core source
// backing a run. Prefer explicit commit-looking versions, then commit-like
// `+hash` segments, and finally fall back to the raw version text.
function runDandiCodebaseHash(run) {
    const generatedByEntries = Array.isArray(run.generatedBy) ? run.generatedBy : [];
    for (const entry of generatedByEntries) {
        if (!DANDI_CODE_REPO_PATTERN.test(String(entry.CodeURL ?? ""))) continue;
        const version = String(entry.Version ?? "").trim();
        if (!version) continue;
        if (COMMIT_HASH_PATTERN.test(version)) return version;
        const refCandidate = pipelineCompareRefCandidates(version)[0];
        if (refCandidate) return refCandidate;
        return version;
    }
    return null;
}

// Resolve a run params identifier to a registered alias when available;
// otherwise preserve the raw params value for matching and display.
function runParamsType(run) {
    const alias = resolveRegistryAlias(run.paramsProfile, PARAMS_REGISTRY)?.alias;
    return alias ?? run.paramsProfile ?? null;
}

// Resolve a run config identifier to a registered alias when available;
// otherwise preserve the raw config value for matching and display.
function runConfigType(run) {
    const alias = resolveRegistryAlias(run.configHash, CONFIG_REGISTRY)?.alias;
    return alias ?? run.configHash ?? null;
}

function matchesResolvedOrRawValue(filterValue, resolvedValue, rawValue) {
    if (!filterValue) return true;
    return resolvedValue === filterValue || rawValue === filterValue;
}

// A failure category rather than a step: the step's last attempt ran out of memory.
const OUT_OF_MEMORY_FAILURE_STEP = "out-of-memory";

function classifyFailedTaskStep(taskName = "") {
    const normalized = String(taskName).toLowerCase();
    if (/dispatch/.test(normalized)) return "job-dispatch";
    if (/pre[\s_-]*process/.test(normalized)) return "pre-processing";
    if (/post[\s_-]*process/.test(normalized)) return "post-processing";
    return "other";
}

// Whether a run with this status ended without succeeding. A partial success did
// too, so it keeps its failed step and error details, but it is labeled and
// counted apart from the failures that left nothing usable behind.
function isFailedStatus(status) {
    return ["failed", "partial"].includes(String(status).toLowerCase());
}

// The failure category of a run whose failed steps are *taskNames*.
function failureStepOfTaskNames(taskNames) {
    const failedSteps = taskNames.map((name) => classifyFailedTaskStep(name));
    if (failedSteps.includes("pre-processing")) return "pre-processing";
    if (failedSteps.includes("post-processing")) return "post-processing";
    if (failedSteps.includes("job-dispatch")) return "job-dispatch";
    return "other";
}

function runFailureStep(run) {
    if (!isFailedStatus(run.status)) return null;
    const failedTasks = (run.tasks ?? []).filter((task) => isFailedStatus(task.status) && !task.retried);
    if (failedTasks.length === 0) return "other";
    if (failedTasks.some((task) => task.outOfMemory)) return OUT_OF_MEMORY_FAILURE_STEP;
    const failureStep = failureStepOfTaskNames(failedTasks.map((task) => task.name));
    return failureStep;
}

// Whether any user-facing filter parameter is active (shared by the filter
// banner, the queue loader, and hydration flushes).
function isFilterActive(filter) {
    return !!(
        filter.dandisetId ||
        filter.subject ||
        filter.session ||
        filter.pipeline ||
        filter.pipelineVersion ||
        filter.paramsType ||
        filter.configType ||
        filter.dandiCodebaseVersion ||
        filter.assetSize ||
        filter.failureStep ||
        filter.status ||
        filter.jobId ||
        filter.source ||
        filter.text?.trim()
    );
}

// Flag-only status: what we can know before any blob fetch. Prefers an
// explicit upstream status when the state entry carries one.
function deriveFlagStatus(run) {
    if (run.stateStatus) return run.stateStatus;
    return run.hasOutput
        ? "success"
        : run.hasBeenSubmitted && !run.hasLogs
          ? "running"
          : !run.hasLogs && run.hasCode
            ? "queued"
            : "failed";
}

// Skeleton run for the immediate first render: flag-derived status plus
// everything derivable synchronously from the entry's output_paths map
// (visualization images, log-file listing). The trace-refined status,
// failureStep, tasks, provenance, QC, and viz links arrive later via the
// hydration passes. A trace-aware table already settled its failed jobs, so one
// it names no failed step for counts as "other" at once. Without such a table
// failureStep stays null (= "not yet known"), so failure-step filters never
// transiently over-match before hydration.
//
// statusProvisional marks runs whose displayed status glyph could still change
// once the trace lands: a run with output counts as "success" from flags alone,
// but its trace may reveal failed tasks. Runs without output (or with an
// authoritative upstream status) can only gain detail, never flip — their
// badges are trustworthy immediately.
function buildInitialRun(run) {
    const isSettledFailure = isFailedStatus(run.stateStatus);
    return {
        ...run,
        status: deriveFlagStatus(run),
        failureStep: run.stateFailureStep ?? (isSettledFailure ? "other" : null),
        memoryRetriedSteps: 0,
        statusProvisional: !run.stateStatus && !!(run.hasOutput && run.hasLogs),
        tasks: [],
        generatedBy: [],
        datasetDescription: null,
        vizData: run.hasOutput ? fetchVisualizationData(run) : null,
        vizLinks: null,
        qualityControl: null,
        logFiles: runLogFiles(run),
        traceLoaded: !run.hasLogs, // nothing to fetch for runs without logs
        // Whether a trace has confirmed status/failureStep at least once.
        // Unlike traceLoaded this survives the filter-change soft reset, so a
        // released run's badges stay truthful without a background refetch.
        statusSettled: !run.hasLogs,
        detailsLoaded: false,
        detailQueued: false,
        qcLoaded: false,
        qcQueued: false,
    };
}

const isPendingStatus = (status) => status === "queued" || status === "running";

// Points each job at the newest later job for the same recording and pipeline
// that is still queued or running, so a failed card can say it will be rerun.
// Statuses here are the flag-derived ones, which pending jobs keep (they have
// no trace to refine them).
function markPendingReruns(runs) {
    const pendingByRecording = new Map();
    const recordingKey = (run) => [run.dandisetId, run.dandiPath, run.pipelineName].join("\u0000");
    for (const run of runs) {
        if (!run.jobId || !run.dandiPath || !isPendingStatus(run.status) || isLost(run)) continue;
        const key = recordingKey(run);
        if (!pendingByRecording.has(key)) pendingByRecording.set(key, []);
        pendingByRecording.get(key).push(run);
    }
    for (const run of runs) {
        const later = (pendingByRecording.get(recordingKey(run)) ?? []).filter(
            (candidate) => candidate !== run && String(candidate.createdAt ?? "") > String(run.createdAt ?? "")
        );
        const newest = later.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
        run.pendingRerun = newest ? { jobId: newest.jobId, stalled: isStalled(newest) } : null;
    }
    return runs;
}

// Job capsules are identified by their job id. Runs from before job ids were
// introduced carry an attempt number instead. The id links to the job alone,
// dropping the current search, so its address can be shared.
function runIdentityLabel(run) {
    if (run.jobId) {
        const href = narrowUrl({ job: run.jobId });
        return `<a class="run-job-link" href="${e(href)}" title="Link to this job">Job&nbsp;${e(String(run.jobId))}</a>`;
    }
    return `Attempt&nbsp;${e(String(run.attempt))}`;
}

function normalizeStatus(status) {
    return status ? String(status).toLowerCase() : null;
}

// A capsule claimed by an array task that has not uploaded logs yet. Only
// such a capsule's task can still be in the SLURM queue.
const isAwaitingLogs = (run) => run.status === "running" && !!run.hasBeenSubmitted && !run.hasLogs && !run.hasOutput;

// What the newest squeue snapshot says of the array task that claimed `run`:
// its state code ("R", "PD", ...) while the task is listed, "absent" when a
// fresh snapshot taken after the claim no longer lists it, or null when that
// cannot be told (no claim ID, no snapshot, or a stale one).
function liveTaskState(run, now = Date.now()) {
    if (!_liveQueue || !run.claim || !isAwaitingLogs(run)) return null;
    if (!(now - _liveQueue.takenAt <= LIVE_QUEUE_STALE_AFTER_MS)) return null;
    const state = _liveQueue.tasks.get(run.claim);
    if (state) return state;
    const claimedAt = Date.parse(run.submittedAt ?? "");
    if (!Number.isFinite(claimedAt) || _liveQueue.takenAt <= claimedAt) return null;
    return "absent";
}

// Claimed, but its task has left the queue without uploading any logs.
const isLost = (run) => liveTaskState(run) === "absent";

// Running for over a day by its creation time, unless the live queue still
// lists its task (a capsule can wait days to be claimed) or shows it lost.
function isStalled(run) {
    if (run.status !== "running" || !run.createdAt) return false;
    if (liveTaskState(run) !== null) return false;
    return Date.now() - new Date(run.createdAt).getTime() > 24 * 60 * 60 * 1000;
}

const isRunningNow = (run) => run.status === "running" && !isStalled(run) && !isLost(run);

function applyFilter(runs, filter) {
    const normalizedFilterStatus = normalizeStatus(filter.status);
    // Asking for queued jobs, or for one job by its ID, outranks hiding them.
    const hideQueued = filter.hideQueued && normalizedFilterStatus !== "queued" && !filter.jobId;
    return runs.filter((r) => {
        if (hideQueued && r.status === "queued") return false;
        if (filter.dandisetId && r.dandisetId !== filter.dandisetId) return false;
        if (filter.subject && r.subject !== filter.subject) return false;
        if (filter.session && r.session !== filter.session) return false;
        if (filter.jobId && r.jobId !== filter.jobId) return false;
        if (filter.pipeline && pipelineDisplayName(r.pipelineName) !== pipelineDisplayName(filter.pipeline))
            return false;
        if (filter.pipelineVersion && !matchesVersionFilter(r.pipelineVersion, filter.pipelineVersion)) return false;
        if (filter.text && !matchesSearchText(r, filter.text)) return false;
        // Only Common Issues runs carry a source (the queue they were read from).
        if (filter.source && r.source && r.source !== filter.source) return false;
        // Registry alias lookups are skipped unless filtered on: suggestion
        // counts run this over every job on each keystroke.
        if (filter.paramsType && !matchesResolvedOrRawValue(filter.paramsType, runParamsType(r), r.paramsProfile))
            return false;
        if (filter.configType && !matchesResolvedOrRawValue(filter.configType, runConfigType(r), r.configHash))
            return false;
        if (filter.dandiCodebaseHash && runDandiCodebaseHash(r) !== filter.dandiCodebaseHash) return false;
        if (filter.dandiCodebaseVersion && !matchesVersionFilter(r.codebase, filter.dandiCodebaseVersion)) return false;
        if (filter.assetSize && !matchesAssetSizeExpr(r, filter.assetSize)) return false;
        if (normalizedFilterStatus === "stalled") {
            if (!isStalled(r)) return false;
        } else if (normalizedFilterStatus === "lost") {
            if (!isLost(r)) return false;
        } else if (normalizedFilterStatus === "running") {
            if (!isRunningNow(r)) return false;
        } else if (normalizedFilterStatus && String(r.status).toLowerCase() !== normalizedFilterStatus) return false;
        if (filter.failureStep) {
            if (!isFailedStatus(r.status)) return false;
            const failedStep = r.failureStep;
            if (filter.failureStep === "exclude-job-dispatch") return failedStep !== "job-dispatch";
            return failedStep === filter.failureStep;
        }
        return true;
    });
}

// The jobs in view that match the search, including any "Hide queued" leaves out.
const searchedRuns = (filter = parseFilter()) => applyFilter(_runsInScope, { ...filter, hideQueued: false });

/* Build a page URL with the given filter parameters.
   When on a named dashboard page (dashboard, archive, or issues), the matching
   view param is automatically preserved so navigation stays within that scope;
   pass `view` to link into a queue view from elsewhere (e.g. the Status page). */
function narrowUrl(params, view = _viewMode) {
    const sp = new URLSearchParams();
    sp.set("layout", parseLayoutMode());
    sp.set("sort", parseSortMode());
    sp.set("sortDir", parseSortDirection());
    if (view === "dashboard") sp.set("hideQueued", String(parseHideQueued()));
    if (QUEUE_VIEW_MODES.has(view)) sp.set("view", view);
    if (params.dandiset) sp.set("dandiset", params.dandiset);
    if (params.subject) sp.set("subject", params.subject);
    if (params.session) sp.set("session", params.session);
    if (params.pipeline) sp.set("pipeline", params.pipeline);
    if (params.pipelineVersion) sp.set("version", params.pipelineVersion);
    if (params.paramsType) sp.set("params", params.paramsType);
    if (params.configType) sp.set("config", params.configType);
    if (params.dandiCodebaseVersion) sp.set("codebaseVersion", params.dandiCodebaseVersion);
    if (params.assetSize) sp.set("assetSize", params.assetSize);
    if (params.failureStep) sp.set("failureStep", params.failureStep);
    if (params.status) sp.set("status", params.status);
    if (params.source) sp.set("source", params.source);
    if (params.job) sp.set("job", params.job);
    if (params.text?.trim()) sp.set("q", params.text.trim());
    const qs = sp.toString();
    return qs ? `?${qs}` : "./";
}

const FILTER_VALUE_COLLATOR = new Intl.Collator();
const uniqueSortedValues = (items) => [...new Set(items.filter(Boolean))].sort(FILTER_VALUE_COLLATOR.compare);
const FAILURE_STEP_FILTER_OPTIONS = [
    "exclude-job-dispatch",
    "pre-processing",
    "post-processing",
    OUT_OF_MEMORY_FAILURE_STEP,
];
const STATUS_LABELS = {
    success: "Successful",
    partial: "Partial",
    failed: "Failed",
    queued: "Queued",
    running: "Running",

    stalled: "Stalled",
    lost: "Lost",
};
const DECIMAL_DATA_SIZE_UNITS = ["B", "KB", "MB", "GB", "TB", "PB", "EB"];
const DATA_SIZE_FORMATTER = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });

function normalizeByteCount(value) {
    if (value === null || value === undefined || value === "") return null;
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue) || numericValue < 0) return null;
    return Math.round(numericValue);
}

function runByteCount(run) {
    return normalizeByteCount(run?.assetSizeBytes);
}

// Asset-size filter expression. The user types one or more comparison clauses
// (combined with AND), comma-separated, with values in GB (decimal, 1 GB = 1e9
// bytes). The "GB" unit and surrounding whitespace are optional, so all of
// "> 10", ">10 GB", and ">50 GB, <100 GB" are accepted. Operators: > >= < <= =.
const ASSET_SIZE_GB = 1e9;
const ASSET_SIZE_SUGGESTIONS = [">10", ">50", ">=100", "<10", "<100"];
const ASSET_SIZE_CLAUSE_PATTERN = /^(>=|<=|==|=|>|<)\s*([0-9]*\.?[0-9]+)\s*(?:gb?)?$/i;

// Parse an expression into [{ op, bytes }] clauses, or null when empty/invalid
// (any malformed clause invalidates the whole expression).
function parseAssetSizeExpr(expr) {
    if (!expr) return null;
    const clauses = String(expr)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    if (clauses.length === 0) return null;
    const parsed = [];
    for (const clause of clauses) {
        const m = clause.match(ASSET_SIZE_CLAUSE_PATTERN);
        if (!m) return null;
        const gb = parseFloat(m[2]);
        if (!Number.isFinite(gb)) return null;
        parsed.push({ op: m[1] === "==" ? "=" : m[1], bytes: gb * ASSET_SIZE_GB });
    }
    return parsed;
}

// Whether a run's asset size satisfies the expression. An empty/invalid
// expression imposes no constraint; a run with unknown size never matches a
// (valid) size filter.
function matchesAssetSizeExpr(run, expr) {
    const clauses = parseAssetSizeExpr(expr);
    if (!clauses) return true;
    const bytes = runByteCount(run);
    if (bytes === null) return false;
    return clauses.every(({ op, bytes: threshold }) => {
        switch (op) {
            case ">":
                return bytes > threshold;
            case ">=":
                return bytes >= threshold;
            case "<":
                return bytes < threshold;
            case "<=":
                return bytes <= threshold;
            case "=":
                return Math.round(bytes / ASSET_SIZE_GB) === Math.round(threshold / ASSET_SIZE_GB);
            default:
                return true;
        }
    });
}

// Build the params object for narrowUrl from the full current filter, omitting
// the given filter keys. Used for each filter input's "clear" link so it drops
// only its own dimension (with the dandiset→subject→session cascade) while
// preserving every other active filter.
function filterNarrowParams(filter, omit = []) {
    const all = {
        dandiset: filter.dandisetId,
        subject: filter.subject,
        session: filter.session,
        pipeline: filter.pipeline,
        pipelineVersion: filter.pipelineVersion,
        paramsType: filter.paramsType,
        configType: filter.configType,
        dandiCodebaseVersion: filter.dandiCodebaseVersion,
        assetSize: filter.assetSize,
        failureStep: filter.failureStep,
        status: filter.status,
        source: filter.source,
        job: filter.jobId,
        text: filter.text,
    };
    for (const key of omit) delete all[key];
    return all;
}

function sumRunByteCounts(runs) {
    return runs.reduce((sum, run) => {
        const bytes = runByteCount(run);
        return bytes === null ? sum : sum + bytes;
    }, 0);
}

function formatByteCount(value) {
    if (!Number.isFinite(value) || value < 0) return "0 B";
    let scaledValue = value;
    let unitIndex = 0;
    while (scaledValue >= 1000 && unitIndex < DECIMAL_DATA_SIZE_UNITS.length - 1) {
        scaledValue /= 1000;
        unitIndex += 1;
    }
    return `${DATA_SIZE_FORMATTER.format(scaledValue)} ${DECIMAL_DATA_SIZE_UNITS[unitIndex]}`;
}

/* ─── Search bar ────────────────────────────────────────────── */
// One search bar filters the queue views, after the record search on
// CodyCBakerPhD/website (itself after DANDI's): free text plus key:value terms
// such as pipeline:lfp or status:failed, every one of which must match, with a
// dropdown suggesting the filter keys and the values jobs in view actually have
// (each with how many jobs have it, given the search's other terms). The terms
// map onto the URL params the dashboard has always used (see parseFilter), so
// narrow links, summary stats, and shared URLs keep working.
//
// The search applies as you type, once typing pauses (see liveSearchText for
// which terms count while unfinished), and at once on Enter, on picking a
// value, or on clearing it. The Common Issues page, which reloads to re-scan
// logs, applies only on Enter.

const SEARCH_MAX_VALUE_SUGGESTIONS = 10;
const SEARCH_LIVE_DELAY_MS = 250;

// "1.5.0", "v1.2.4", "v1", "2.0.0-rc.1", "v1.0.1+20abeb6" (missing parts read as 0).
const VERSION_PATTERN = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9a-z.-]+))?(?:\+[0-9a-z.-]+)?$/i;

function parseVersion(text) {
    const match = VERSION_PATTERN.exec(String(text ?? "").trim());
    if (!match) return null;
    const [, major, minor = "0", patch = "0", prerelease] = match;
    return { core: [major, minor, patch].map(Number), prerelease: prerelease ? prerelease.split(".") : [] };
}

// Semantic version precedence of two pre-release tags, ascending.
function comparePrereleases(a, b) {
    if (a.length === 0 || b.length === 0) return b.length - a.length;
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
        const [x, y] = [a[i], b[i]];
        if (x === y) continue;
        const [xNumeric, yNumeric] = [/^\d+$/.test(x), /^\d+$/.test(y)];
        if (xNumeric && yNumeric) return Number(x) - Number(y);
        if (xNumeric !== yNumeric) return xNumeric ? -1 : 1;
        return x < y ? -1 : 1;
    }
    return a.length - b.length;
}

// Newest first by semantic version precedence; values that aren't versions
// follow, alphabetically. Equal precedence (e.g. "v1.2.4" and "1.2.4") is a tie.
function compareVersionsDescending(a, b) {
    const [left, right] = [parseVersion(a), parseVersion(b)];
    if (!left || !right) {
        if (left || right) return left ? -1 : 1;
        return FILTER_VALUE_COLLATOR.compare(String(a), String(b));
    }
    for (let i = 0; i < 3; i++) {
        if (left.core[i] !== right.core[i]) return right.core[i] - left.core[i];
    }
    return comparePrereleases(right.prerelease, left.prerelease);
}

const VERSION_COMPARISON_PATTERN = /^(>=|<=|==|=|>|<)\s*(\S+)$/;

// A version comparison such as "<1.5" or ">=v1.3.0", or null for anything else.
function parseVersionComparison(text) {
    const match = VERSION_COMPARISON_PATTERN.exec(String(text ?? "").trim());
    if (!match || !parseVersion(match[2])) return null;
    return { op: match[1] === "==" ? "=" : match[1], version: match[2] };
}

function isVersionFilterValue(value) {
    return !/^[<>=]/.test(value) || parseVersionComparison(value) !== null;
}

// Whether a version satisfies a filter value: comma-separated clauses, each an
// exact version or a comparison, all of which must hold. Values that aren't
// versions never satisfy a comparison.
function matchesVersionFilter(version, filterValue) {
    return String(filterValue)
        .split(",")
        .map((clause) => clause.trim())
        .filter(Boolean)
        .every((clause) => {
            const comparison = parseVersionComparison(clause);
            if (!comparison) return version === clause;
            if (!parseVersion(version)) return false;
            // Negative when `version` is the newer of the two.
            const order = compareVersionsDescending(version, comparison.version);
            switch (comparison.op) {
                case ">":
                    return order < 0;
                case ">=":
                    return order <= 0;
                case "<":
                    return order > 0;
                case "<=":
                    return order >= 0;
                default:
                    return order === 0;
            }
        });
}

// The comparisons to suggest for a version key: the operator typed against each
// version the jobs have (newest first), with how many jobs each one leaves.
function searchComparisonCounts(def, runs, operator, typedVersion) {
    const counts = [];
    let previous = null;
    for (const { value } of searchValueCounts(def, runs)) {
        if (!parseVersion(value) || !normalizeSearchText(value).includes(typedVersion)) continue;
        // "v1.2.4" and "1.2.4" make the same comparison.
        if (previous !== null && compareVersionsDescending(previous, value) === 0) continue;
        previous = value;
        const expression = `${operator}${value}`;
        const count = applyFilter(runs, { [def.field]: expression }).length;
        if (count > 0) counts.push({ value: expression, count });
    }
    return counts;
}

const SEARCH_SUGGESTIONS_ID = "run-search-suggestions";

// The search's filter keys, in the order the search bar writes them. `field` is
// the parseFilter() field a key reads and `param` the narrowUrl() param it
// writes. A key reads its values off each job (`values`) or offers a fixed set
// of `options` whose job counts come from applyFilter. Values are listed most
// common first, or by the key's own `order`. A `multiple` key ANDs
// its terms together (size:>10 size:<100); any other keeps only its last term.
// A key with a `comparison` takes ranges (version:<1.5), which add up, though
// of several exact values only the last counts.
// `views` limits a key to those views and `excludeViews` keeps it off those.
// Options are functions as some read constants declared further down the file.
const SEARCH_FILTERS = [
    {
        key: "dandiset",
        field: "dandisetId",
        param: "dandiset",
        description: "Dandiset ID",
        values: (run) => [run.dandisetId],
    },
    { key: "subject", field: "subject", param: "subject", description: "Subject", values: (run) => [run.subject] },
    { key: "session", field: "session", param: "session", description: "Session", values: (run) => [run.session] },
    {
        key: "job",
        field: "jobId",
        param: "job",
        description: "Job ID",
        values: (run) => [run.jobId],
        // IDs start with a date (job-YYMMDD…), so this lists the newest first.
        order: (a, b) => FILTER_VALUE_COLLATOR.compare(b, a),
    },
    {
        key: "pipeline",
        field: "pipeline",
        param: "pipeline",
        description: "Pipeline",
        values: (run) => [run.pipelineName ? pipelineDisplayName(run.pipelineName) : null],
        canonical: pipelineDisplayName,
        swatch: (value) => `run-tag-pipeline ${pipelineTagClass(value)}`,
    },
    {
        key: "version",
        field: "pipelineVersion",
        param: "pipelineVersion",
        description: "Pipeline version, or a range such as version:<1.5",
        values: (run) => [run.pipelineVersion],
        order: compareVersionsDescending,
        multiple: true,
        comparison: parseVersionComparison,
        validate: isVersionFilterValue,
        invalid: "Write version ranges like version:<1.5 or version:>=1.3.0.",
    },
    {
        key: "params",
        field: "paramsType",
        param: "paramsType",
        description: "Params type",
        values: (run) => [runParamsType(run)],
    },
    {
        key: "config",
        field: "configType",
        param: "configType",
        description: "Config type",
        values: (run) => [runConfigType(run)],
    },
    {
        key: "codebase",
        field: "dandiCodebaseVersion",
        param: "dandiCodebaseVersion",
        description: "DANDI Compute codebase version, or a range such as codebase:>=0.4",
        values: (run) => [run.codebase],
        order: compareVersionsDescending,
        multiple: true,
        comparison: parseVersionComparison,
        validate: isVersionFilterValue,
        invalid: "Write codebase ranges like codebase:>=0.4 or codebase:<1.0.0.",
    },
    {
        key: "size",
        field: "assetSize",
        param: "assetSize",
        description: "Asset size in GB, such as size:>10",
        options: () => ASSET_SIZE_SUGGESTIONS,
        multiple: true,
        comparison: parseAssetSizeExpr,
        validate: (value) => parseAssetSizeExpr(value) !== null,
        invalid: "Write sizes in GB, like size:>10 or size:<=100.",
    },
    {
        key: "status",
        field: "status",
        param: "status",
        description: "Job status",
        options: () => Object.keys(STATUS_LABELS),
        // Every job on the Common Issues page failed.
        excludeViews: ["issues"],
    },
    {
        key: "failure",
        field: "failureStep",
        param: "failureStep",
        description: "Step a failed job failed in",
        options: (runs) =>
            uniqueSortedValues([
                ...FAILURE_STEP_FILTER_OPTIONS,
                ...runs
                    .filter((run) => isFailedStatus(run.status))
                    .map((run) => run.failureStep)
                    .filter((step) => step !== "other"),
            ]),
    },
    {
        key: "source",
        field: "source",
        param: "source",
        description: "Queue a failed job is kept in",
        options: () => Object.keys(ISSUE_SOURCE_LABELS),
        // A source:… search only loads that queue, so the other one is offered
        // without a count (it isn't loaded to count).
        offerAll: true,
        hint: (value) => ISSUE_SOURCE_LABELS[value] ?? value,
        views: ["issues"],
    },
];

// Other names a key answers to: the old filter labels and URL param names.
const SEARCH_KEY_ALIASES = {
    sub: "subject",
    ses: "session",
    ver: "version",
    codebaseversion: "codebase",
    failurestep: "failure",
    assetsize: "size",
};

function searchFiltersForView(viewMode = _viewMode) {
    return SEARCH_FILTERS.filter(
        (def) => (!def.views || def.views.includes(viewMode)) && !def.excludeViews?.includes(viewMode)
    );
}

function resolveSearchFilter(key, viewMode = _viewMode) {
    if (key === null || key === undefined) return undefined;
    const canonical = SEARCH_KEY_ALIASES[key] ?? key;
    return searchFiltersForView(viewMode).find((def) => def.key === canonical);
}

function normalizeSearchText(text) {
    return String(text ?? "")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim();
}

// Splits a search into terms at whitespace outside double quotes (quotes keep a
// phrase or value together). A key:value term carries its key, lowercased; a
// term opening with a quote is literal text even if it holds a colon.
function parseSearchTerms(query) {
    const text = String(query ?? "");
    const terms = [];
    let position = 0;
    while (position < text.length) {
        if (/\s/.test(text[position])) {
            position++;
            continue;
        }
        const start = position;
        let quoted = false;
        while (position < text.length && (quoted || !/\s/.test(text[position]))) {
            quoted = text[position] === '"' ? !quoted : quoted;
            position++;
        }
        const raw = text.slice(start, position);
        const filter = /^([a-z][\w-]*):(.*)$/is.exec(raw);
        terms.push({
            start,
            end: position,
            raw,
            key: filter ? filter[1].toLowerCase() : null,
            value: (filter ? filter[2] : raw).replace(/"/g, ""),
        });
    }
    return terms;
}

function formatSearchTerm(key, value) {
    const text = String(value);
    return `${key}:${/[\s"]/.test(text) ? `"${text.replace(/"/g, "")}"` : text}`;
}

function editDistance(a, b) {
    let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
    for (let i = 1; i <= a.length; i++) {
        const current = [i];
        for (let j = 1; j <= b.length; j++) {
            current[j] = Math.min(
                previous[j] + 1,
                current[j - 1] + 1,
                previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
            );
        }
        previous = current;
    }
    return previous[b.length];
}

// The key a mistyped one most likely meant, if any is close. Two edits would
// turn many unrelated words (doi, nwb) into a three-letter key, so those get one.
function closestSearchFilter(key, viewMode = _viewMode) {
    const ranked = searchFiltersForView(viewMode)
        .map((def) => ({ def, distance: editDistance(key, def.key) }))
        .filter(({ def, distance }) => distance <= Math.min(2, def.key.length - 2))
        .sort((a, b) => a.distance - b.distance);
    return ranked[0]?.def;
}

// The narrowUrl() params a search's terms stand for, and descriptions of any
// terms that could not be used as typed. A term whose key is no filter is
// searched as text, like the reference search does.
function searchTermsToParams(terms, viewMode = _viewMode) {
    const params = {};
    const text = [];
    const problems = new Set();
    const collected = new Map();
    for (const term of terms) {
        const def = resolveSearchFilter(term.key, viewMode);
        if (term.key !== null && !def) {
            const suggestion = closestSearchFilter(term.key, viewMode);
            problems.add(
                `There is no ${term.key}: filter, so it was searched as text.${suggestion ? ` Did you mean ${suggestion.key}:?` : ""}`
            );
        }
        const value = term.value.trim();
        if (!value) continue;
        if (!def) {
            text.push(term.raw);
            continue;
        }
        if (def.validate && !def.validate(value)) {
            problems.add(def.invalid);
            continue;
        }
        const entry = collected.get(def) ?? { exact: null, clauses: [] };
        collected.set(def, entry);
        if (def.multiple && (!def.comparison || def.comparison(value))) {
            entry.clauses.push(value);
        } else {
            if (entry.exact !== null) {
                problems.add(
                    def.multiple
                        ? `Of several exact ${def.key}: values, only the last is used.`
                        : `Only the last ${def.key}: term is used.`
                );
            }
            entry.exact = value;
        }
    }
    for (const [def, { exact, clauses }] of collected) {
        params[def.param] = [...(exact === null ? [] : [exact]), ...clauses].join(", ");
    }
    if (text.length > 0) params.text = text.join(" ");
    return { params, problems: [...problems] };
}

// The parseFilter()-shaped filter a search's terms stand for.
function searchTermsToFilter(terms, viewMode = _viewMode) {
    const { params } = searchTermsToParams(terms, viewMode);
    const filter = {};
    for (const def of SEARCH_FILTERS) filter[def.field] = params[def.param] ?? null;
    filter.text = params.text ?? null;
    return filter;
}

// The search text a filter set reads as: its terms in SEARCH_FILTERS order,
// then its free text.
function filterToSearchText(filter, viewMode = _viewMode) {
    const terms = [];
    for (const def of searchFiltersForView(viewMode)) {
        const value = filter?.[def.field];
        if (value === null || value === undefined || String(value).trim() === "") continue;
        const values = def.multiple
            ? String(value)
                  .split(",")
                  .map((part) => part.replace(/\s+/g, ""))
                  .filter(Boolean)
            : [String(value)];
        for (const item of values) terms.push(formatSearchTerm(def.key, item));
    }
    const text = filter?.text?.trim();
    if (text) terms.push(text);
    return terms.join(" ");
}

// The URL a search applies: its filters on the page's view, layout, and sort.
function searchTextToUrl(text) {
    return narrowUrl(searchTermsToParams(parseSearchTerms(text)).params);
}

// Apply a search: in place when the loaded queue can be re-scoped (see
// initInPageFilterNavigation), by navigating otherwise. A `live` search (typed,
// not yet entered) applies only in place, and keeps the page's scroll position
// and open groups. `replace` updates the current history entry rather than
// adding one. Returns whether the filter set changed.
function commitSearch(text, { live = false, replace = false } = {}) {
    const url = new URL(searchTextToUrl(text), window.location.href);
    if (filterStateKey(parseFilter(url.search)) === filterStateKey(parseFilter())) return false;
    const inPage = _activeFilterKey !== null && isInPageFilterUrl(url);
    if (live && !inPage) return false;
    if (inPage) {
        window.history[replace ? "replaceState" : "pushState"](null, "", `${url.pathname}${url.search}`);
        handleInPageFilterUrlChange({ live });
    } else {
        window.location.assign(url.href);
    }
    return true;
}

function searchAppliesLive() {
    return _viewMode !== "issues";
}

// Whether a key's value is finished: a valid comparison, or a value some job
// has (keys match exactly, so a partial value would match nothing).
function isCompleteSearchValue(def, value, runs) {
    if (!value) return false;
    if (def.validate && !def.validate(value)) return false;
    if (def.comparison?.(value)) return true;
    if (def.options) return def.options(runs).some((option) => option.toLowerCase() === value.toLowerCase());
    const canonical = def.canonical ?? String;
    const wanted = canonical(value);
    return runs.some((run) =>
        def.values(run).some((candidate) => candidate != null && canonical(candidate) === wanted)
    );
}

// The part of a search being typed that applies while typing pauses: free text,
// and keyed terms whose value is finished. A word at the caret that could still
// become a key (e.g. "pipe") waits, rather than briefly matching nothing.
function liveSearchText(text, caret, runs) {
    const keyNames = [...searchFiltersForView().map((def) => def.key), ...Object.keys(SEARCH_KEY_ALIASES)];
    return parseSearchTerms(text)
        .filter((term) => {
            const def = resolveSearchFilter(term.key);
            if (def) return isCompleteSearchValue(def, term.value.trim(), runs);
            const atCaret = term.key === null && term.start <= caret && caret <= term.end;
            return !atCaret || !keyNames.some((key) => key.startsWith(term.value.toLowerCase()));
        })
        .map((term) => term.raw)
        .join(" ");
}

/* The jobs and applied filter the search bar reflects (see renderFilterBanner). */
let _searchRuns = [];
let _searchFilter = {};
/* Set while a live search applies, so the banner keeps the text being typed. */
let _searchApplyingLive = false;

// Whether the search typed differs from the one applied (both read through
// the search, so the order of terms and spelling of keys don't count).
function isSearchPending(text) {
    const draft = searchTermsToFilter(parseSearchTerms(text));
    const applied = searchTermsToFilter(parseSearchTerms(filterToSearchText(_searchFilter)));
    return filterStateKey(draft) !== filterStateKey(applied);
}

// Each value of a key among `runs`, with how many of them have it, most
// common first (or in the key's `order`). Option keys list only the options
// some job matches.
function searchValueCounts(def, runs) {
    const counts = new Map();
    if (def.values) {
        for (const run of runs) {
            for (const value of new Set(def.values(run))) {
                if (value === null || value === undefined || value === "") continue;
                counts.set(String(value), (counts.get(String(value)) ?? 0) + 1);
            }
        }
    } else {
        for (const option of def.options(runs)) {
            const count = applyFilter(runs, { [def.field]: option }).length;
            if (count > 0 || def.offerAll) counts.set(option, count);
        }
    }
    return [...counts]
        .map(([value, count]) => ({ value, count }))
        .sort(
            (a, b) =>
                def.order?.(a.value, b.value) || b.count - a.count || FILTER_VALUE_COLLATOR.compare(a.value, b.value)
        );
}

function searchFilterHasValues(def, runs) {
    if (def.offerAll) return true;
    if (def.values) {
        return runs.some((run) =>
            def.values(run).some((value) => value !== null && value !== undefined && value !== "")
        );
    }
    return def.options(runs).some((option) => runs.some((run) => applyFilter([run], { [def.field]: option }).length));
}

// The term the caret is in, or an empty one where a new term would start.
function searchTermAt(text, caret) {
    return (
        parseSearchTerms(text).find((term) => term.start <= caret && caret <= term.end) ?? {
            start: caret,
            end: caret,
            raw: "",
            key: null,
            value: "",
        }
    );
}

// The suggestions for the term at the caret, in labeled groups: a known key's
// values among the jobs its other terms leave (so a version: term only offers
// versions some job in view ran), a near miss for an unknown key, or else the
// filter keys, led by any values matching the text typed so far.
function searchSuggestionGroups(text, caret, runs, viewMode = _viewMode) {
    const term = searchTermAt(text, caret);
    const others = parseSearchTerms(text).filter((other) => other.start !== term.start);
    const otherFilter = searchTermsToFilter(others, viewMode);
    // A new exact value replaces a key's old one, so that doesn't narrow the
    // key's own suggestions. Its other terms (size:>10, version:<1.5) do.
    const baseFilter = (def) => {
        if (!def.multiple) return { ...otherFilter, [def.field]: null };
        if (!def.comparison) return otherFilter;
        const ranges = String(otherFilter[def.field] ?? "")
            .split(",")
            .map((clause) => clause.trim())
            .filter((clause) => clause && def.comparison(clause));
        return { ...otherFilter, [def.field]: ranges.join(", ") || null };
    };
    const valueSuggestions = (def, typed) => {
        const base = applyFilter(runs, baseFilter(def));
        const operator = def.comparison && def.values ? /^(>=|<=|==|=|>|<)/.exec(typed)?.[0] : null;
        const counts = operator
            ? searchComparisonCounts(def, base, operator, typed.slice(operator.length).trim())
            : searchValueCounts(def, base).filter(({ value }) => normalizeSearchText(value).includes(typed));
        return counts.slice(0, SEARCH_MAX_VALUE_SUGGESTIONS).map(({ value, count }) => ({
            text: formatSearchTerm(def.key, value),
            key: def.key,
            value,
            hint: def.hint ? def.hint(value) : String(count),
            count,
            counted: !def.hint,
            complete: true,
            swatch: def.swatch?.(value) ?? null,
        }));
    };
    const filterSuggestion = (def) => ({
        text: `${def.key}:`,
        key: def.key,
        value: "",
        hint: def.description,
        complete: false,
    });

    if (term.key !== null) {
        const def = resolveSearchFilter(term.key, viewMode);
        if (def)
            return {
                term,
                groups: [
                    { label: def.description, suggestions: valueSuggestions(def, normalizeSearchText(term.value)) },
                ],
            };
        const suggestion = closestSearchFilter(term.key, viewMode);
        return {
            term,
            groups: suggestion ? [{ label: "Did you mean", suggestions: [filterSuggestion(suggestion)] }] : [],
        };
    }
    const typed = normalizeSearchText(term.value);
    // Only keys some job in view has a value for.
    const available = searchFiltersForView(viewMode).filter((def) => searchFilterHasValues(def, runs));
    const groups = [
        {
            label: "Filters",
            suggestions: available
                .filter((def) => def.key.startsWith(typed) || def.description.toLowerCase().includes(typed))
                .map(filterSuggestion),
        },
    ];
    if (typed.length >= 2) {
        const values = available
            .flatMap((def) => valueSuggestions(def, typed))
            .sort((a, b) => b.count - a.count)
            .slice(0, SEARCH_MAX_VALUE_SUGGESTIONS);
        groups.unshift({ label: "Matching values", suggestions: values });
    }
    return { term, groups };
}

function renderScopedPageBanner() {
    const scopedPageBanners = {
        issues: {
            label: "🧩 Common Issues",
            desc: "Most frequent errors across failed jobs, from the main queue and the failed-runs archive",
        },
    };
    const scopedBanner = scopedPageBanners[_viewMode];
    return scopedBanner
        ? `<div class="tests-page-banner">
    <span class="tests-page-label">${scopedBanner.label}</span>
    <span class="tests-page-desc">${scopedBanner.desc}</span>
    <a class="tests-back-link" href="?view=dashboard">← Back to dashboard</a>
</div>`
        : "";
}

const SEARCH_ICON_HTML = `<svg class="run-search-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M11.5 7a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0Zm-.82 4.74a6 6 0 1 1 1.06-1.06l3.04 3.04a.75.75 0 1 1-1.06 1.06l-3.04-3.04Z"/></svg>`;

function searchNoun() {
    return _viewMode === "issues" ? "failed jobs" : "jobs";
}

function renderSearchForm() {
    const placeholder =
        _viewMode === "issues"
            ? "Search failed jobs, e.g. source:archive failure:pre-processing"
            : "Search jobs, e.g. pipeline:aind-ephys status:failed";
    return `<form class="run-search" role="search" data-view="${e(String(_viewMode))}">
    <div class="run-search-field">
        ${SEARCH_ICON_HTML}
        <input type="search" class="run-search-input" name="q" placeholder="${e(placeholder)}" aria-label="Search ${searchNoun()}" autocomplete="off" spellcheck="false" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${SEARCH_SUGGESTIONS_ID}">
        <ul class="run-search-suggestions" id="${SEARCH_SUGGESTIONS_ID}" role="listbox" aria-label="Suggestions" tabindex="-1" hidden></ul>
    </div>
    <p class="run-search-status" role="status" hidden></p>
</form>`;
}

// The line under the search, shown only while there is something to say about
// the search typed: terms it could not use, or (where it doesn't apply as you
// type) that it is yet to be applied.
function updateSearchStatus(form) {
    const input = form.querySelector(".run-search-input");
    const status = form.querySelector(".run-search-status");
    if (!input || !status) return;
    const { problems } = searchTermsToParams(parseSearchTerms(input.value));
    const pending = !searchAppliesLive() && isSearchPending(input.value) ? ["Press Enter to apply."] : [];
    status.textContent = [...pending, ...problems].join(" ");
    status.hidden = !status.textContent;
}

// Wire up a freshly rendered search form: the suggestion dropdown (a listbox
// driven from the input, as a combobox) and applying the search.
function initSearchForm(form) {
    const input = form.querySelector(".run-search-input");
    const list = form.querySelector(".run-search-suggestions");
    let suggestions = [];
    let active = -1;
    let liveTimer = null;
    // Whether this stretch of typing has its own history entry yet: its first
    // live search adds one, later ones (and the final Enter) update it, so Back
    // returns to the previous search rather than to each pause.
    let liveEntry = false;

    const cancelLive = () => {
        clearTimeout(liveTimer);
        liveTimer = null;
    };

    const applyLive = () => {
        liveTimer = null;
        if (!input.isConnected) return;
        const text = liveSearchText(input.value, input.selectionStart ?? input.value.length, _searchRuns);
        _searchApplyingLive = true;
        try {
            if (commitSearch(text, { live: true, replace: liveEntry })) liveEntry = true;
        } finally {
            _searchApplyingLive = false;
        }
        updateSearchStatus(form);
    };

    const highlight = (index) => {
        active = index;
        list.querySelectorAll("[role=option]").forEach((option, position) => {
            option.setAttribute("aria-selected", String(position === index));
            if (position === index) option.scrollIntoView?.({ block: "nearest" });
        });
        if (index >= 0) input.setAttribute("aria-activedescendant", `${SEARCH_SUGGESTIONS_ID}-${index}`);
        else input.removeAttribute("aria-activedescendant");
    };

    const closeSuggestions = () => {
        list.hidden = true;
        list.replaceChildren();
        suggestions = [];
        input.setAttribute("aria-expanded", "false");
        highlight(-1);
    };

    const apply = () => {
        cancelLive();
        closeSuggestions();
        commitSearch(input.value, { replace: liveEntry });
        liveEntry = false;
        updateSearchStatus(form);
    };

    const choose = (index) => {
        const suggestion = suggestions[index];
        if (!suggestion) return;
        const term = searchTermAt(input.value, input.selectionStart ?? input.value.length);
        const before = input.value.slice(0, term.start);
        const after = input.value.slice(term.end);
        const inserted = suggestion.complete ? `${suggestion.text} ` : suggestion.text;
        input.value = before + inserted + (suggestion.complete ? after.trimStart() : after);
        const caret = before.length + inserted.length;
        input.setSelectionRange(caret, caret);
        if (suggestion.complete) {
            apply();
        } else {
            updateSearchStatus(form);
            openSuggestions();
        }
    };

    const openSuggestions = () => {
        const { term, groups } = searchSuggestionGroups(
            input.value,
            input.selectionStart ?? input.value.length,
            _searchRuns
        );
        const shownGroups = groups.filter((group) => group.suggestions.length > 0);
        suggestions = shownGroups.flatMap((group) => group.suggestions);
        if (suggestions.length === 0) {
            closeSuggestions();
            return;
        }

        const rows = [];
        let index = 0;
        for (const group of shownGroups) {
            const label = document.createElement("li");
            label.className = "run-search-group-label";
            label.setAttribute("role", "presentation");
            label.textContent = group.label;
            rows.push(label);
            for (const suggestion of group.suggestions) {
                const optionIndex = index++;
                const option = document.createElement("li");
                option.className = suggestion.complete
                    ? "run-search-option"
                    : "run-search-option run-search-option-filter";
                option.id = `${SEARCH_SUGGESTIONS_ID}-${optionIndex}`;
                option.setAttribute("role", "option");
                option.setAttribute("aria-selected", "false");
                option.dataset.term = suggestion.text;

                const termText = document.createElement("span");
                termText.className = "run-search-option-term";
                if (suggestion.swatch) {
                    const swatch = document.createElement("span");
                    swatch.className = `run-search-swatch ${suggestion.swatch}`;
                    swatch.setAttribute("aria-hidden", "true");
                    termText.append(swatch);
                }
                const key = document.createElement("span");
                key.className = "run-search-option-key";
                key.textContent = `${suggestion.key}:`;
                const value = document.createElement("span");
                value.className = "run-search-option-value";
                value.textContent = suggestion.text.slice(suggestion.key.length + 1);
                termText.append(key, value);

                const hint = document.createElement("span");
                hint.className = suggestion.counted ? "run-search-option-count" : "run-search-option-hint";
                hint.textContent = suggestion.hint;
                if (suggestion.counted) hint.title = `${suggestion.hint} matching ${searchNoun()}`;

                option.append(termText, hint);
                option.addEventListener("click", () => choose(optionIndex));
                option.addEventListener("mousemove", () => {
                    if (active !== optionIndex) highlight(optionIndex);
                });
                rows.push(option);
            }
        }
        if (term.key === null && !term.value) {
            const tip = document.createElement("li");
            tip.className = "run-search-tip";
            tip.setAttribute("role", "presentation");
            tip.textContent = `Every term has to match. Quote values with spaces, as in subject:"mouse 1".${searchAppliesLive() ? "" : " Press Enter to apply."}`;
            rows.push(tip);
        }

        list.replaceChildren(...rows);
        list.hidden = false;
        input.setAttribute("aria-expanded", "true");
        highlight(-1);
    };

    input.addEventListener("input", () => {
        updateSearchStatus(form);
        openSuggestions();
        if (searchAppliesLive()) {
            cancelLive();
            liveTimer = setTimeout(applyLive, SEARCH_LIVE_DELAY_MS);
        }
    });
    input.addEventListener("focus", openSuggestions);
    input.addEventListener("click", openSuggestions);
    input.addEventListener("blur", () => {
        // Leaving the bar (e.g. to click a job card's tag) drops a pending live
        // search, which would otherwise land on top of what the click applies.
        cancelLive();
        liveEntry = false;
        closeSuggestions();
    });
    // Keeps focus in the input when the list (an option, or its scroll bar) is
    // pressed, so it stays open.
    list.addEventListener("mousedown", (event) => event.preventDefault());
    input.addEventListener("keyup", (event) => {
        // The caret may have moved to another term.
        if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key) && !list.hidden) openSuggestions();
    });
    input.addEventListener("keydown", (event) => {
        const open = !list.hidden;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            if (!open) {
                openSuggestions();
                return;
            }
            const count = suggestions.length;
            highlight(event.key === "ArrowDown" ? (active + 1) % count : active <= 0 ? count - 1 : active - 1);
        } else if (event.key === "Enter" && open && active >= 0) {
            event.preventDefault();
            choose(active);
        } else if (event.key === "Escape") {
            if (open) {
                event.preventDefault();
                closeSuggestions();
            } else if (normalizeSearchText(input.value) !== normalizeSearchText(input.dataset.applied)) {
                // Drop the draft, back to the search that is applied.
                event.preventDefault();
                input.value = input.dataset.applied ?? "";
                updateSearchStatus(form);
            } else if (input.value) {
                // Then clear the search (what browsers do natively for a
                // type="search" input, made explicit so it applies everywhere).
                event.preventDefault();
                input.value = "";
                apply();
            }
        }
    });
    // The browser's own clear button (on type="search") empties the input and
    // fires "search": that clears the search.
    input.addEventListener("search", () => {
        if (!input.value) apply();
    });
    form.addEventListener("submit", (event) => {
        event.preventDefault();
        // Put the (on-screen) keyboard away first, so the applied search is
        // shown as written rather than ready for another term.
        input.blur();
        apply();
    });
}

// Render the filter banner: the page's scope note (Common Issues only)
// and the search bar, over `availableRuns` (whose values the
// suggestions offer). The form is built once per view and then updated in
// place, so a refresh mid-typing (e.g. a hydration flush) keeps the draft,
// focus, and caret; the input only takes the applied search when that changes.
function renderFilterBanner(filter, availableRuns = []) {
    const banner = document.getElementById("filter-banner");
    if (!banner) return;
    _searchRuns = availableRuns;
    _searchFilter = filter ?? {};
    let form = banner.querySelector(".run-search");
    if (!form || form.dataset.view !== String(_viewMode)) {
        banner.innerHTML = `${renderScopedPageBanner()}${renderSearchForm()}`;
        form = banner.querySelector(".run-search");
        initSearchForm(form);
    }
    const input = form.querySelector(".run-search-input");
    const applied = filterToSearchText(_searchFilter);
    if (input.dataset.applied !== applied) {
        input.dataset.applied = applied;
        // A live search already shows as typed; anything else applied (Enter,
        // a link, Back) replaces what the bar shows.
        if (!_searchApplyingLive) {
            const focused = document.activeElement === input;
            // While focused, leave room to type the next term.
            input.value = focused && applied ? `${applied} ` : applied;
            if (focused) input.setSelectionRange(input.value.length, input.value.length);
        }
    }
    updateSearchStatus(form);
    banner.style.display = "";
}

/* ─── Job card tags ─────────────────────────────────────────── */
// A class naming a pipeline's tag color (see .run-tag-pipeline-* in
// styles.css); pipelines without one take the default color.
function pipelineTagClass(name) {
    const slug = pipelineDisplayName(name)
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, "-");
    return `run-tag-pipeline-${slug}`;
}

// The tags on a job card, reading "key | value" like the tags on the
// CodyCBakerPhD/website record cards. Each links to the current search with its
// term toggled (so it applies in place, or opens in a new tab on a modified
// click). One names the job's pipeline, one marks steps that ran out of memory,
// and one links a failed job to its pending rerun.
function renderRunTags(run) {
    const tags = [renderPipelineTag(run), renderMemoryTag(run), renderRerunTag(run)].join("");
    return tags;
}

function renderPipelineTag(run) {
    if (!run.pipelineName) return "";
    const name = pipelineDisplayName(run.pipelineName);
    const filter = parseFilter();
    const active = !!filter.pipeline && pipelineDisplayName(filter.pipeline) === name;
    const params = filterNarrowParams(filter, ["pipeline"]);
    if (!active) params.pipeline = name;
    const title = active ? `Stop filtering by pipeline:${name}` : `Show only ${name} jobs`;
    return `<a class="run-tag run-tag-pipeline ${pipelineTagClass(name)}${active ? " run-tag-active" : ""}" href="${e(narrowUrl(params))}" title="${e(title)}"><span class="run-tag-key">pipeline</span><span class="run-tag-value">${e(name)}</span></a>`;
}

// A failed job with a later job for the same recording still waiting or
// running links to that job.
function renderRerunTag(run) {
    if (!isFailedStatus(run.status) || !run.pendingRerun) return "";
    const { jobId, stalled } = run.pendingRerun;
    const state = stalled ? "stalled" : "pending";
    const title = `Show ${jobId}, a later job for this recording that hasn't finished`;
    return `<a class="run-tag run-tag-rerun" href="${e(narrowUrl({ job: jobId }))}" title="${e(title)}"><span class="run-tag-key">rerun</span><span class="run-tag-value">${state}</span></a>`;
}

// A failed job whose last attempt at a step ran out of memory links to the
// others like it. A job that got there on retries just counts them.
function renderMemoryTag(run) {
    if (isFailedStatus(run.status) && run.failureStep === OUT_OF_MEMORY_FAILURE_STEP) {
        const filter = parseFilter();
        const active = filter.failureStep === OUT_OF_MEMORY_FAILURE_STEP;
        const params = filterNarrowParams(filter, ["failureStep"]);
        if (!active) params.failureStep = OUT_OF_MEMORY_FAILURE_STEP;
        const title = active
            ? `Stop filtering by failure:${OUT_OF_MEMORY_FAILURE_STEP}`
            : "Show only jobs whose last attempt at a step ran out of memory";
        return `<a class="run-tag run-tag-memory${active ? " run-tag-active" : ""}" href="${e(narrowUrl(params))}" title="${e(title)}"><span class="run-tag-key">failure</span><span class="run-tag-value">out of memory</span></a>`;
    }
    const retriedSteps = run.memoryRetriedSteps ?? 0;
    if (retriedSteps === 0) return "";
    const label = `${retriedSteps} ${retriedSteps === 1 ? "step" : "steps"} retried`;
    return `<span class="run-tag run-tag-memory run-tag-static" title="Steps that ran out of memory and were retried with more"><span class="run-tag-key">memory</span><span class="run-tag-value">${e(label)}</span></span>`;
}

function setPageCopy(title, subtitleHtml) {
    const titleEl = document.querySelector("h1");
    const subtitleEl = document.querySelector(".page-subtitle");
    if (titleEl) titleEl.textContent = title;
    if (subtitleEl) subtitleEl.innerHTML = subtitleHtml;
}

/* ─── Theme toggle ──────────────────────────────────────────── */
function initTheme() {
    const btn = document.getElementById("theme_toggle_btn");
    const stored = localStorage.getItem("theme");
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const isDark = stored ? stored === "dark" : prefersDark;
    applyTheme(isDark ? "dark" : "light", btn);
    btn.addEventListener("click", () => {
        const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
        applyTheme(next, btn);
        localStorage.setItem("theme", next);
    });
}

/* ─── Footer ────────────────────────────────────────────────── */
function initVersion() {
    const el = document.getElementById("site_version");
    if (el) el.textContent = `v${APP_VERSION}`;
}

function applyTheme(theme, btn) {
    if (theme === "light") {
        document.documentElement.dataset.theme = "light";
        btn.setAttribute("aria-label", "Switch to dark mode");
        btn.title = "Switch to dark mode";
        btn.innerHTML = SUN_ICON;
    } else {
        delete document.documentElement.dataset.theme;
        btn.setAttribute("aria-label", "Switch to light mode");
        btn.title = "Switch to light mode";
        btn.innerHTML = MOON_ICON;
    }
}

const MOON_ICON = `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M17.293 13.293A8 8 0 016.707 2.707a8.001 8.001 0 1010.586 10.586z"/></svg>`;
const SUN_ICON = `<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="3"/><path d="M10 1v2M10 17v2M1 10h2M17 10h2M3.22 3.22l1.42 1.42M15.36 15.36l1.42 1.42M3.22 16.78l1.42-1.42M15.36 4.64l1.42-1.42" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round"/></svg>`;

// Marks links that open in Neurosift, so it's clear before clicking where they lead.
const NEUROSIFT_ICON_HTML = `<img class="neurosift-icon" src="assets/neurosift-icon.png" alt="" aria-hidden="true" width="14" height="14" />`;
// Marks links that open in the DANDI archive, so it's clear before clicking where they lead.
const DANDI_ICON_HTML = `<img class="dandi-icon" src="assets/dandi-icon.png" alt="" aria-hidden="true" width="14" height="14" />`;

/* ─── ETag-aware fetch cache ────────────────────────────────── */
// Caches response bodies in sessionStorage keyed by URL together with the
// server's ETag.  Subsequent requests send "If-None-Match" so the server can
// respond with 304 Not Modified, avoiding a redundant download.  Storage
// errors (quota exceeded, private-browsing restrictions) are silently ignored
// so that a failed cache write never prevents the fetch from succeeding.
const ETAG_CACHE_PREFIX = "aind_etag:";

async function cachedFetch(url, init = {}) {
    // Content-addressed S3 blobs are immutable: a cache hit never needs
    // revalidation, so skip the conditional-GET machinery entirely.
    if (isImmutableBlobUrl(url)) return blobCachedFetch(url, init);

    const cacheKey = ETAG_CACHE_PREFIX + url;
    let cached = null;
    try {
        const raw = sessionStorage.getItem(cacheKey);
        if (raw) cached = JSON.parse(raw);
    } catch {
        /* sessionStorage unavailable or parse error; proceed without cache */
    }

    const headers = new Headers(init.headers ?? {});
    if (cached?.etag) {
        headers.set("If-None-Match", cached.etag);
    }

    const resp = await fetch(url, { ...init, headers });

    if (resp.status === 304 && cached) {
        return new Response(cached.body, {
            status: cached.status ?? 200,
            headers: { "Content-Type": cached.contentType ?? "" },
        });
    }

    if (!resp.ok) return resp;

    const body = await resp.text();
    const etag = resp.headers.get("ETag");
    const contentType = resp.headers.get("Content-Type") ?? "";

    if (etag) {
        try {
            sessionStorage.setItem(cacheKey, JSON.stringify({ etag, body, contentType, status: resp.status }));
        } catch {
            /* Ignore storage errors (e.g., quota exceeded) */
        }
    }

    return new Response(body, { status: resp.status, headers: { "Content-Type": contentType } });
}

/* ─── Immutable S3 blob cache ───────────────────────────────── */
// DANDI S3 blob URLs are content-addressed (the blob id is a content hash), so
// the body behind a given URL can never change — a re-run surfaces as new blob
// ids in the queue state. Cached blobs therefore never need revalidation and
// are stored persistently in the Cache API (large quota, shared across
// tabs/sessions), with the sessionStorage ETag-cache format as a fallback for
// contexts without CacheStorage. A per-page memory Map sits on top so repeat
// loads in the same tab (e.g. the manual queue refresh) skip storage entirely.
// Every cache operation is best-effort: failures fall through to the network.
const BLOB_CACHE_NAME = "aind-blobs-v1";
const BLOB_MEMORY_CACHE_MAX_BODY = 512 * 1024; // keep huge bodies out of the Map
// Hard cap on the Map's total retained bytes: page memory must stay flat as
// background hydration sweeps thousands of blobs. Oldest entries evict first
// (Map iteration order; reads refresh recency); the Cache API remains the
// durable warm layer, so eviction only costs a disk re-read.
const BLOB_MEMORY_CACHE_MAX_TOTAL = 24 * 1024 * 1024;
const _blobMemoryCache = new Map(); // url -> { body, contentType, status }
let _blobMemoryCacheBytes = 0;

function blobMemoryCachePut(url, entry) {
    if (entry.body.length > BLOB_MEMORY_CACHE_MAX_BODY) return;
    const existing = _blobMemoryCache.get(url);
    if (existing) {
        _blobMemoryCacheBytes -= existing.body.length;
        _blobMemoryCache.delete(url);
    }
    _blobMemoryCache.set(url, entry);
    _blobMemoryCacheBytes += entry.body.length;
    for (const [oldUrl, oldEntry] of _blobMemoryCache) {
        if (_blobMemoryCacheBytes <= BLOB_MEMORY_CACHE_MAX_TOTAL) break;
        _blobMemoryCache.delete(oldUrl);
        _blobMemoryCacheBytes -= oldEntry.body.length;
    }
}

// Release every retained blob body (used by the filter-change soft reset).
// Only the in-memory layer is dropped: the persistent Cache API store (or its
// sessionStorage fallback) keeps the bytes, so later reads are disk hits.
function clearBlobMemoryCache() {
    _blobMemoryCache.clear();
    _blobMemoryCacheBytes = 0;
}

// Test hook: current retained-entry count and byte total of the memory layer.
function blobMemoryCacheStats() {
    return { entries: _blobMemoryCache.size, bytes: _blobMemoryCacheBytes };
}

function isImmutableBlobUrl(url) {
    return typeof url === "string" && url.startsWith(`${S3_BLOB_BASE}/`);
}

async function openBlobCache() {
    if (typeof caches === "undefined") return null;
    try {
        return await caches.open(BLOB_CACHE_NAME);
    } catch {
        return null; // insecure context or storage restrictions
    }
}

// Drop persistent blob caches left behind by older cache-name versions.
function pruneStaleBlobCaches() {
    if (typeof caches === "undefined") return;
    caches
        .keys()
        .then((names) =>
            Promise.all(
                names
                    .filter((name) => name.startsWith("aind-blobs-") && name !== BLOB_CACHE_NAME)
                    .map((name) => caches.delete(name))
            )
        )
        .catch(() => {});
}

function blobResponse({ body, contentType, status }) {
    return new Response(body, { status: status ?? 200, headers: { "Content-Type": contentType ?? "" } });
}

async function readCachedBlob(url) {
    const memoryHit = _blobMemoryCache.get(url);
    if (memoryHit) {
        blobMemoryCachePut(url, memoryHit); // refresh recency for eviction order
        return blobResponse(memoryHit);
    }

    const cache = await openBlobCache();
    if (cache) {
        try {
            const match = await cache.match(url);
            if (match) {
                const entry = {
                    body: await match.text(),
                    contentType: match.headers.get("Content-Type") ?? "",
                    status: match.status,
                };
                blobMemoryCachePut(url, entry);
                return blobResponse(entry);
            }
        } catch {
            /* fall through to the sessionStorage fallback */
        }
    }

    try {
        const raw = sessionStorage.getItem(ETAG_CACHE_PREFIX + url);
        if (raw) return blobResponse(JSON.parse(raw));
    } catch {
        /* sessionStorage unavailable or parse error */
    }
    return null;
}

function writeCachedBlob(url, body, contentType, status) {
    const entry = { body, contentType, status };
    blobMemoryCachePut(url, entry);

    if (typeof caches !== "undefined") {
        openBlobCache()
            .then((cache) => cache?.put(url, blobResponse(entry)))
            .catch(() => {});
        return;
    }
    // No CacheStorage: fall back to the sessionStorage ETag-cache format so the
    // entry is still readable by readCachedBlob (no etag → no revalidation).
    try {
        sessionStorage.setItem(ETAG_CACHE_PREFIX + url, JSON.stringify(entry));
    } catch {
        /* Ignore storage errors (e.g., quota exceeded) */
    }
}

async function blobCachedFetch(url, init = {}) {
    const hit = await readCachedBlob(url);
    if (hit) return hit;

    const resp = await fetch(url, init); // plain GET: no If-None-Match needed
    if (!resp.ok) return resp; // never cache failures

    const body = await resp.text();
    const contentType = resp.headers.get("Content-Type") ?? "";
    writeCachedBlob(url, body, contentType, resp.status);
    return blobResponse({ body, contentType, status: resp.status });
}

function normalizeRegistryEntries(registryEntries) {
    if (!registryEntries || typeof registryEntries !== "object" || Array.isArray(registryEntries)) return [];
    return Object.entries(registryEntries).flatMap(([alias, entry]) => {
        if (typeof alias !== "string" || !alias.trim()) return [];
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) return [];
        if (typeof entry.path !== "string" || !entry.path.trim()) return [];
        if (typeof entry.md5 !== "string" || !entry.md5.trim()) return [];
        return [
            {
                alias,
                md5: entry.md5.toLowerCase(),
                path: entry.path,
                description: typeof entry.description === "string" ? entry.description : "",
                priority: alias === "default" ? 0 : REGISTRY_FALLBACK_ALIAS_PRIORITY,
            },
        ];
    });
}

async function fetchRegistryEntries(path, kindLabel) {
    const response = await cachedFetch(codeRepoRawUrl(path));
    if (!response.ok) {
        const error = new Error(`Failed to load ${kindLabel} registry (HTTP ${response.status}).`);
        error.status = response.status;
        throw error;
    }
    const entries = normalizeRegistryEntries(await response.json());
    if (entries.length === 0) {
        throw new Error(`Loaded ${kindLabel} registry is empty or invalid.`);
    }
    return entries;
}

async function loadAindPipelineRegistries() {
    const [paramsResult, configResult] = await Promise.allSettled([
        fetchRegistryEntries(REGISTERED_PARAMS_PATH, "params"),
        fetchRegistryEntries(REGISTERED_CONFIGS_PATH, "config"),
    ]);
    if (paramsResult.status === "fulfilled") {
        PARAMS_REGISTRY = paramsResult.value;
    } else {
        console.warn(paramsResult.reason?.message ?? "Failed to load params registry.");
    }
    if (configResult.status === "fulfilled") {
        CONFIG_REGISTRY = configResult.value;
    } else {
        console.warn(configResult.reason?.message ?? "Failed to load config registry.");
    }
    return { paramsRegistry: PARAMS_REGISTRY, configRegistry: CONFIG_REGISTRY };
}

// Memoized registry load so init() and loadQueueData() can share one in-flight
// fetch; kicked off without await so it overlaps the queue-state/blob fetches.
// loadAindPipelineRegistries never rejects (it warns and falls back to raw
// values), so awaiting this promise cannot introduce a new failure mode. One
// that came back without a registry is not kept, so that the next call tries again.
let _registriesReady = null;

function ensureRegistriesLoaded() {
    _registriesReady ??= loadAindPipelineRegistries().then((registries) => {
        if (PARAMS_REGISTRY.length === 0 || CONFIG_REGISTRY.length === 0) _registriesReady = null;
        return registries;
    });
    return _registriesReady;
}

/* ─── Data fetching ─────────────────────────────────────────── */
// Every draft Dandiset version publishes a bulk `assets.jsonld` manifest
// (path + contentUrl per asset) directly on the public DANDI S3 bucket -- the
// same manifest dandi_compute_code.dandiset.load_assets_jsonld_metadata reads
// on the backend. It's the only way to resolve jobs.tsv's and paths.tsv's
// current S3 blob URLs, since (unlike a run's output artifacts) nothing else in
// the queue data already carries their content-ids.
function assetsJsonldUrl(dandisetId) {
    return `https://dandiarchive.s3.amazonaws.com/dandisets/${dandisetId}/draft/assets.jsonld`;
}

function queueStateCacheKey() {
    return ETAG_CACHE_PREFIX + assetsJsonldUrl(DERIVATIVES_DANDISET_ID);
}

function archiveStateCacheKey() {
    return ETAG_CACHE_PREFIX + assetsJsonldUrl(ARCHIVE_DANDISET_ID);
}

// Minimal RFC4180-style tab-delimited parser matching Python's csv module
// (the writer used to produce jobs.tsv and paths.tsv): fields are unquoted unless they
// contain the delimiter, a quote, or a newline, in which case they're
// wrapped in double quotes with embedded quotes doubled.
function parseTsvRows(text) {
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        if (inQuotes) {
            if (char === '"') {
                if (text[i + 1] === '"') {
                    field += '"';
                    i++;
                } else {
                    inQuotes = false;
                }
            } else {
                field += char;
            }
            continue;
        }
        if (char === '"' && field === "") {
            inQuotes = true;
        } else if (char === "\t") {
            row.push(field);
            field = "";
        } else if (char === "\r") {
            // ignore; paired \n below terminates the row
        } else if (char === "\n") {
            row.push(field);
            rows.push(row);
            row = [];
            field = "";
        } else {
            field += char;
        }
    }
    if (field !== "" || row.length > 0) {
        row.push(field);
        rows.push(row);
    }
    return rows;
}

// Parse a tab-separated table (header + rows) into one object per non-empty
// row, keyed by column name. Every value stays a string; empty cells are "".
function parseTsvRecords(text) {
    if (!text || !text.trim()) return [];
    const rows = parseTsvRows(text);
    if (!rows.length) return [];
    const [header, ...dataRows] = rows;
    return dataRows
        .filter((cols) => cols.some((cell) => cell !== ""))
        .map((cols) => Object.fromEntries(header.map((key, i) => [key, cols[i] ?? ""])));
}

// A job capsule's own dataset_description.json sits directly in its capsule
// directory, which is named after its job id ("…/pipeline-{name}/{job_id}/").
// Output subtrees can carry dataset_description.json files of their own, so
// the capsule's is the one whose parent directory is the job id, falling back
// to the shallowest when none is (a capsule named some other way).
function capsuleDatasetDescriptionPath(jobId, paths) {
    const candidates = paths.filter((path) => path.endsWith("/dataset_description.json"));
    if (candidates.length === 0) return null;
    const suffix = `/${jobId}/dataset_description.json`;
    const named = candidates.find((path) => path.endsWith(suffix));
    if (named) return named;
    return candidates.reduce((shallowest, path) =>
        path.split("/").length < shallowest.split("/").length ? path : shallowest
    );
}

// Join jobs.tsv rows with their paths.tsv rows into the queue-entry shape
// parseQueueEntries reads:
//   - `run_path` is the capsule directory, taken from its dataset_description.json;
//   - `dataset_description_path` / `output_paths` map each asset path to its blob id;
//   - the presence flags come from the capsule's `status` (pending → code only,
//     stalled → submitted, failed → logs without output, successful → output,
//     partial_success → submitted) plus whether any of its assets sit under `logs/`
//     and, for a partial success, `derivatives/`.
// A table with a `failure_step` column was written by a core that settles a
// capsule with output against its trace, so its `status` is passed through as
// authoritative, with `failure_step` as its failure category. In an older
// table, `successful` only means output exists, so the status is left for the
// trace to settle.
// The page's status for each `jobs.tsv` status. `unknown` is left out, so the
// page derives one from the presence flags instead.
const PAGE_STATUS_BY_JOB_STATUS = {
    pending: "queued",
    stalled: "running",
    failed: "failed",
    partial_success: "partial",
    successful: "success",
};

function joinJobsAndPaths(jobRows, pathRows) {
    const pathsByJob = new Map();
    for (const row of pathRows) {
        if (!row.job_id || !row.path) continue;
        if (!pathsByJob.has(row.job_id)) pathsByJob.set(row.job_id, new Map());
        pathsByJob.get(row.job_id).set(row.path, row.content_id);
    }
    return jobRows.map((row) => {
        const blobIdsByPath = pathsByJob.get(row.job_id) ?? new Map();
        const datasetDescriptionPath = capsuleDatasetDescriptionPath(row.job_id, [...blobIdsByPath.keys()]);
        const runPath = datasetDescriptionPath
            ? datasetDescriptionPath.slice(0, -"/dataset_description.json".length)
            : null;
        const outputPaths = {};
        for (const [path, blobId] of blobIdsByPath) {
            if (path !== datasetDescriptionPath) outputPaths[path] = blobId;
        }
        const hasLogPath =
            runPath !== null && Object.keys(outputPaths).some((path) => path.startsWith(`${runPath}/logs/`));
        // A partial success has its outputs here only when it ran before failed runs
        // began to keep them under logs/intermediate/.
        const hasOutputPath =
            runPath !== null && Object.keys(outputPaths).some((path) => path.startsWith(`${runPath}/derivatives/`));
        const status = row.status || null;
        const statusIsAuthoritative = Object.hasOwn(row, "failure_step");
        const failedStepNames = (row.failure_step ?? "").split(",").filter(Boolean);
        return {
            job_id: row.job_id || null,
            dandiset_id: row.dandiset_id || null,
            dandi_path: row.within_dandiset_path || null,
            pipeline: row.pipeline || null,
            version: row.version || null,
            params: row.params || null,
            config: row.config || null,
            codebase: row.codebase || null,
            content_id: row.content_id || null,
            asset_size_bytes:
                row.asset_size_bytes === "" || row.asset_size_bytes == null ? null : Number(row.asset_size_bytes),
            created_at: row.created_at || null,
            job_submission_time: row.job_submission_time || null,
            job_completion_time: row.job_completion_time || null,
            claim: row.claim || null,
            run_path: runPath,
            has_code: true,
            has_been_submitted: status !== "pending",
            has_output: status === "successful" || (status === "partial_success" && hasOutputPath),
            has_logs: status === "failed" || hasLogPath,
            status: statusIsAuthoritative ? (PAGE_STATUS_BY_JOB_STATUS[status] ?? null) : null,
            failure_step:
                statusIsAuthoritative && failedStepNames.length > 0 ? failureStepOfTaskNames(failedStepNames) : null,
            dataset_description_path: datasetDescriptionPath
                ? { [datasetDescriptionPath]: blobIdsByPath.get(datasetDescriptionPath) }
                : {},
            output_paths: outputPaths,
        };
    });
}

// Shared error mapping for both the assets.jsonld lookup and the resolved
// blob fetch below: cachedFetch already handles ETag/immutable-blob caching,
// this just turns a non-ok Response into a descriptive Error.
async function fetchDandiText(url, context) {
    const resp = await cachedFetch(url);
    if (resp.ok) return resp.text();
    if (resp.status === 403) {
        throw new Error(
            `Access denied while loading ${context} (HTTP 403) — the Dandiset may be embargoed or restricted.`
        );
    }
    if (resp.status === 429) {
        throw new Error("DANDI archive rate limit exceeded. Please try again in a few minutes.");
    }
    throw new Error(`Failed to load ${context} (HTTP ${resp.status}).`);
}

// Look up the current S3 blob URL of each of *paths* within *dandisetId*'s
// draft assets.jsonld manifest, in the order given. Content-addressed, so once
// resolved the blobs themselves are fetched via cachedFetch's immutable-blob
// path (see isImmutableBlobUrl) -- only this manifest lookup needs
// revalidating each session.
async function resolveAssetBlobUrls(dandisetId, paths) {
    const assetsByPath = await fetchAssetsByPath(dandisetId);
    return blobUrlsOf(assetsByPath, dandisetId, paths);
}

// A Dandiset's draft assets.jsonld, as a map of each asset's path to its entry.
async function fetchAssetsByPath(dandisetId) {
    const text = await fetchDandiText(assetsJsonldUrl(dandisetId), `asset metadata for Dandiset ${dandisetId}`);
    let assets;
    try {
        assets = JSON.parse(text);
    } catch {
        throw new Error(`Asset metadata for Dandiset ${dandisetId} is not valid JSON.`);
    }
    const assetsByPath = new Map((Array.isArray(assets) ? assets : []).filter((a) => a?.path).map((a) => [a.path, a]));
    return assetsByPath;
}

function assetBlobUrl(asset) {
    const contentUrls = asset?.contentUrl;
    const blobUrl = (Array.isArray(contentUrls) ? contentUrls : []).find(
        (u) => typeof u === "string" && u.includes("/blobs/")
    );
    return blobUrl ?? null;
}

function blobUrlsOf(assetsByPath, dandisetId, paths) {
    return paths.map((path) => {
        const blobUrl = assetBlobUrl(assetsByPath.get(path));
        if (!blobUrl) {
            throw new Error(`${path} not found in Dandiset ${dandisetId}'s asset listing.`);
        }
        return blobUrl;
    });
}

const CLAIM_ID_PATTERN = /^\d+_\d+$/;
const CLAIM_MARKER_PATTERN = /^(.+)\/code\/submitted_date-[^/]+$/;

// Fills in the claim ID of each claimed capsule still waiting on its logs
// from its newest code/submitted_date-* marker, for a jobs table written
// before it gained a `claim` column. Each marker holds the
// "{array job}_{task}" ID of the dispatch task that claimed the capsule. A
// marker that cannot be read leaves its capsule's claim unknown.
async function fillClaimsFromMarkers(entries, assetsByPath) {
    const awaiting = entries.filter(
        (entry) => !entry.claim && entry.run_path && entry.has_been_submitted && !entry.has_logs && !entry.has_output
    );
    if (awaiting.length === 0) return entries;
    const newestMarkerByCapsule = new Map();
    for (const path of assetsByPath.keys()) {
        const capsulePath = CLAIM_MARKER_PATTERN.exec(path)?.[1];
        if (!capsulePath) continue;
        const newest = newestMarkerByCapsule.get(capsulePath);
        if (!newest || path > newest) newestMarkerByCapsule.set(capsulePath, path);
    }
    await Promise.all(
        awaiting.map(async (entry) => {
            const blobUrl = assetBlobUrl(assetsByPath.get(newestMarkerByCapsule.get(entry.run_path)));
            if (!blobUrl) return;
            try {
                const claim = (await fetchDandiText(blobUrl, "a claim marker")).trim();
                if (CLAIM_ID_PATTERN.test(claim)) entry.claim = claim;
            } catch {
                /* the claim stays unknown */
            }
        })
    );
    return entries;
}

// Fetch a Dandiset's `derivatives/jobs.tsv` and `derivatives/paths.tsv` and
// join them into queue entries (see joinJobsAndPaths). Defaults to the main
// queue state; pass { dandisetId } to fetch a different source (e.g. the
// archive Dandiset's tables).
async function fetchQueueState(options = {}) {
    const { dandisetId = DERIVATIVES_DANDISET_ID } = options;
    const assetsByPath = await fetchAssetsByPath(dandisetId);
    const [jobsBlobUrl, pathsBlobUrl] = blobUrlsOf(assetsByPath, dandisetId, [
        JOBS_TSV_RELATIVE_PATH,
        PATHS_TSV_RELATIVE_PATH,
    ]);
    const [jobsText, pathsText] = await Promise.all([
        fetchDandiText(jobsBlobUrl, "the jobs table"),
        fetchDandiText(pathsBlobUrl, "the paths table"),
    ]);
    const jobRows = parseTsvRecords(jobsText);
    const entries = joinJobsAndPaths(jobRows, parseTsvRecords(pathsText));
    // Tables from dandi-compute-core 0.12.16 on carry each claim themselves.
    const hasClaimColumn = jobRows.length > 0 && "claim" in jobRows[0];
    if (hasClaimColumn) return entries;
    const entriesWithClaims = await fillClaimsFromMarkers(entries, assetsByPath);
    return entriesWithClaims;
}

// Fetch the archived failing runs from the archive Dandiset's jobs.tsv and
// paths.tsv (the same schema as the main queue's).
async function fetchArchiveState() {
    return fetchQueueState({ dandisetId: ARCHIVE_DANDISET_ID });
}

// Only the assets.jsonld manifest lookups are cleared: the resolved jobs.tsv
// and paths.tsv blobs are content-addressed (immutable), and per-run S3 blobs already
// always arrive as new blob URLs in a freshly resolved state.
function clearQueueStateCache() {
    try {
        sessionStorage.removeItem(queueStateCacheKey());
        sessionStorage.removeItem(archiveStateCacheKey());
    } catch {
        /* sessionStorage unavailable; nothing to clear */
    }
}

async function fetchTraceText(run) {
    const url = resolveBlobUrl(run, `${run.path}/logs/trace.txt`);
    if (!url) return null;
    try {
        const resp = await cachedFetch(url);
        if (!resp.ok) return null;
        return resp.text();
    } catch {
        return null;
    }
}

// List the log file basenames present for a run, sourced from its S3 blob map.
// Only direct children of "{run.path}/logs/" are returned (e.g. trace.txt,
// report.html, timeline.html, dag.html, nextflow.log, *_slurm.log).
function runLogFiles(run) {
    const outputPaths = run?.outputPaths;
    if (!outputPaths) return [];
    const prefix = `${run.path}/logs/`;
    const names = new Set();
    for (const repoPath of Object.keys(outputPaths)) {
        if (!repoPath.startsWith(prefix)) continue;
        const relative = repoPath.slice(prefix.length);
        if (!relative || relative.includes("/")) continue; // direct children only
        names.add(relative);
    }
    return Array.from(names);
}

// SLURM job log basenames for a run, sourced from its S3 blob map.
async function fetchSlurmLogs(run) {
    return runLogFiles(run)
        .filter((name) => name.endsWith("_slurm.log"))
        .sort((a, b) => a.localeCompare(b));
}

async function fetchDatasetDescription(run) {
    // dataset_description.json's blob is provided in the entry's
    // `dataset_description_path` map (merged into the run's lookup), so resolve it
    // straight from the S3 blob bucket like every other artifact.
    const path = run.datasetDescriptionPath ?? `${run.path}/dataset_description.json`;
    const url = resolveBlobUrl(run, path);
    if (!url) return null;
    try {
        const resp = await cachedFetch(url);
        if (!resp.ok) return null;
        return await resp.json();
    } catch {
        return null;
    }
}

// Build the visualization recording groups for a run from its S3 blob map.
// PNGs live under "{run.path}/derivatives/visualization/..." (or the legacy
// "{run.path}/visualization/..."), and newer capsules keep the quality control
// ones in "{run.path}/derivatives/quality_control/...". Images are grouped
// under the full path of their subdirectory, so the per-probe
// "quality_control/<probe>/" folders, whose plots share file names, stay apart.
// Images directly under visualization/ are grouped under a synthetic "summary"
// recording. Sourced entirely from the per-entry output_paths map — no
// directory listing required.
function fetchVisualizationData(run) {
    const outputPaths = run?.outputPaths;
    if (!outputPaths) return null;
    const derivativesPrefix = `${run.path}/derivatives/`;
    const prefixes = [`${derivativesPrefix}visualization/`, `${run.path}/visualization/`];

    const groups = new Map();
    for (const [repoPath, blobId] of Object.entries(outputPaths)) {
        if (!/\.png$/i.test(repoPath)) continue;
        // The QC group keeps its "quality_control/" part, which metric references include.
        const prefix = repoPath.startsWith(`${derivativesPrefix}quality_control/`)
            ? derivativesPrefix
            : prefixes.find((p) => repoPath.startsWith(p));
        if (!prefix) continue;
        const relative = repoPath.slice(prefix.length); // e.g. "rec1/drift_map.png" or "psd.png"
        const slashIndex = relative.lastIndexOf("/");
        const groupName = slashIndex === -1 ? "summary" : relative.slice(0, slashIndex);
        const baseName = relative.slice(relative.lastIndexOf("/") + 1);
        const url = blobUrl(blobId);
        if (!url) continue;
        if (!groups.has(groupName)) groups.set(groupName, []);
        groups.get(groupName).push({ name: baseName, url });
    }
    if (groups.size === 0) return null;

    // Order: the top-level "summary" group first, then recordings alphabetically.
    const orderedNames = Array.from(groups.keys()).sort((a, b) => {
        if (a === "summary") return -1;
        if (b === "summary") return 1;
        return a.localeCompare(b);
    });
    const recordings = orderedNames.map((name) => ({
        name,
        images: groups.get(name).sort((a, b) => a.name.localeCompare(b.name)),
    }));
    return recordings.length > 0 ? recordings : null;
}

// Where a run may keep a JSON artifact: alongside the visualization images, in
// the legacy top-level folder, or directly under derivatives/ as newer capsules
// do for quality_control.json.
function vizArtifactPaths(run, fileName) {
    return [
        `${run.path}/derivatives/${fileName}`,
        `${run.path}/derivatives/visualization/${fileName}`,
        `${run.path}/visualization/${fileName}`,
    ];
}

// Fetch and parse a JSON artifact, resolving its blob from the S3 map.
async function fetchVizArtifactJson(run, fileName) {
    if (!run?.outputPaths) return null;
    const candidates = vizArtifactPaths(run, fileName);
    for (const repoPath of candidates) {
        const url = resolveBlobUrl(run, repoPath);
        if (!url) continue;
        try {
            const resp = await cachedFetch(url);
            if (resp.ok) return await resp.json();
        } catch {
            /* try the next candidate */
        }
    }
    return null;
}

// quality_control.json — QC metrics for a successful run.
async function fetchQualityControl(run) {
    return fetchVizArtifactJson(run, "quality_control.json");
}

// visualization_output.json — interactive Kachery/figurl view links, keyed by
// recording: { "<recording>": { "<view>": "<figurl url>", ... }, ... }.
async function fetchVisualizationOutput(run) {
    return fetchVizArtifactJson(run, "visualization_output.json");
}

// Returns subject, falling back to a per-dandiset default when subject is null.
function resolveSubject(dandisetId, subject) {
    if (subject != null) return subject;
    return DANDISET_SUBJECT_DEFAULTS.get(String(dandisetId)) ?? null;
}

function parseDandiPath(dandiPath) {
    const pathParts = String(dandiPath ?? "")
        .split("/")
        .filter(Boolean);
    const subjectIndex = pathParts.findIndex((part) => part.startsWith("sub-"));
    const subjectPart = subjectIndex >= 0 ? pathParts[subjectIndex] : "";
    const searchAfterSubject = subjectIndex >= 0 ? pathParts.slice(subjectIndex + 1) : pathParts;

    // Prefer an explicit ses-{session} directory component...
    const sessionPart = searchAfterSubject.find((part) => part.startsWith("ses-")) ?? "";
    let session = sessionPart ? sessionPart.replace(/^ses-/, "") : null;

    // ...fall back to extracting session from the NWB filename (sub-{sub}_ses-{ses}_{rest}.nwb)
    if (!session) {
        const filename = pathParts[pathParts.length - 1] ?? "";
        const sesMatch = filename.match(/_ses-([^_]+)/);
        if (sesMatch) session = sesMatch[1];
    }

    return {
        subject: subjectPart ? subjectPart.replace(/^sub-/, "") : null,
        session,
    };
}

function dandiPathDirectoryParts(dandiPath) {
    const pathParts = String(dandiPath ?? "")
        .split("/")
        .filter(Boolean);
    if (pathParts.length === 0) return [];
    const terminalPart = pathParts[pathParts.length - 1] ?? "";
    if (!terminalPart.toLowerCase().endsWith(".nwb")) return pathParts;
    const directoryParts = pathParts.slice(0, -1);
    const nwbStem = terminalPart.slice(0, -4);
    directoryParts.push(nwbStem);
    return directoryParts;
}

// Build a run directory path from a JSONL queue entry.
// With session:    derivatives/dandiset-{id}/sub-{subject}/ses-{session}/pipeline-{pipeline}/version-{version}_params-{params}_config-{config}[_date-{date}]_attempt-{attempt}
// Without session: derivatives/dandiset-{id}/sub-{subject}/pipeline-{pipeline}/version-{version}_params-{params}_config-{config}[_date-{date}]_attempt-{attempt}
function buildRunPath(entry) {
    const parsed = parseDandiPath(entry.dandi_path);
    const subject = resolveSubject(entry.dandiset_id, entry.subject ?? parsed.subject);
    const session = entry.session ?? parsed.session;
    const dandiPathParts = dandiPathDirectoryParts(entry.dandi_path);
    const parts = ["derivatives", `dandiset-${entry.dandiset_id}`];
    if (dandiPathParts.length > 0) {
        parts.push(...dandiPathParts);
    } else {
        parts.push(`sub-${subject}`);
        if (session !== null && session !== undefined) {
            parts.push(`ses-${session}`);
        }
    }
    parts.push(`pipeline-${entry.pipeline}`);
    let capsule = `version-${entry.version}`;
    if (entry.codebase) {
        capsule += `_codebase-${entry.codebase}`;
    }
    capsule += `_params-${entry.params}_config-${entry.config}_attempt-${entry.attempt}`;
    parts.push(capsule);
    return parts.join("/");
}

/* ─── Queue entry parsing ───────────────────────────────────── */
// Merge the per-entry output/log path → blob-id maps into a single lookup.
// Keys are repo-relative paths within the 001697 derivatives dandiset; values
// are DANDI S3 content blob IDs. Both `output_paths` and an optional separate
// `log_paths` map are supported and merged into one object.
function normalizeOutputPaths(entry) {
    const merged = {};
    for (const key of ["output_paths", "log_paths", "dataset_description_path"]) {
        const map = entry?.[key];
        if (map && typeof map === "object" && !Array.isArray(map)) {
            Object.assign(merged, map);
        }
    }
    return merged;
}

// Extract the dataset_description.json repo path from an entry. Newer entries
// provide `dataset_description_path` as a { path: blob-id } map (its blob is then
// merged into the run's lookup by normalizeOutputPaths); older entries used a
// bare path string.
function datasetDescriptionPathOf(entry) {
    const dd = entry?.dataset_description_path;
    if (typeof dd === "string") return dd;
    if (dd && typeof dd === "object" && !Array.isArray(dd)) {
        const keys = Object.keys(dd);
        return keys.length > 0 ? keys[0] : null;
    }
    return null;
}

// Convert raw JSONL entries from the queue state file into run objects.
function parseQueueEntries(entries) {
    return entries.map((entry) => {
        const parsed = parseDandiPath(entry.dandi_path);
        const createdAt = entry.created_at ?? null;
        return {
            path: entry.run_path ?? buildRunPath(entry),
            jobId: entry.job_id ?? null,
            dandisetId: entry.dandiset_id,
            dandiPath: entry.dandi_path ?? null,
            subject: resolveSubject(entry.dandiset_id, entry.subject ?? parsed.subject),
            session: entry.session ?? parsed.session,
            pipelineName: entry.pipeline,
            pipelineVersion: entry.version,
            paramsProfile: entry.params,
            configHash: normalizeConfigHash(entry.config),
            attempt: entry.attempt,
            codebase: entry.codebase ?? null,
            hasCode: entry.has_code,
            hasBeenSubmitted: entry.has_been_submitted ?? false,
            hasOutput: entry.has_output,
            hasLogs: entry.has_logs,
            // A trace-aware jobs.tsv carries an authoritative status and
            // failure step (see joinJobsAndPaths), so the first render already
            // shows the settled status and hydration only adds detail.
            stateStatus: entry.status ?? null,
            stateFailureStep: entry.failure_step ?? null,
            contentHash: entry.content_id ?? null,
            outputPaths: normalizeOutputPaths(entry),
            datasetDescriptionPath: datasetDescriptionPathOf(entry),
            // Whether the source asset lives under sourcedata/ in its dandiset —
            // derived directly from the dandi_path (no DANDI API lookup needed).
            inSourcedata: String(entry.dandi_path ?? "").startsWith("sourcedata/"),
            assetSizeBytes: normalizeByteCount(entry.asset_size_bytes ?? entry.asset_bytes ?? entry.bytes),
            createdAt,
            submittedAt: entry.job_submission_time ?? null,
            claim: entry.claim ?? null,
            runDate: createdAt ?? entry.date ?? null,
        };
    });
}

// Strip _date-{...} suffix from a raw config field value so that the short
// commit hash can be resolved against the registry independently of whether
// the date was embedded in the same token (e.g. "0d4bf36_date-2026+05+21" → "0d4bf36").
function normalizeConfigHash(config) {
    if (!config) return config;
    const dateIndex = String(config).indexOf("_date-");
    return dateIndex !== -1 ? config.slice(0, dateIndex) : config;
}

/* ─── Path parsing ──────────────────────────────────────────── */
// Run paths are one of:
// - derivatives/{dandiset}/{subject}/{session?}/{pipeline}/version-{version}/{runId}
// - derivatives/{dandiset}/{subject}/{session?}/{pipeline}/version-{version}_{runId}
function parseRunPath(runPath) {
    const parts = runPath.split("/");

    const dandisetPart = parts.find((part) => part.startsWith("dandiset-")) ?? "";
    const subjectPart = parts.find((part) => part.startsWith("sub-")) ?? "";
    const pipelineIndex = parts.findIndex((part) => part.startsWith("pipeline-"));

    const dandisetId = dandisetPart.replace(/^dandiset-/, "");
    const subject = subjectPart.replace(/^sub-/, "");

    const sessionPart = pipelineIndex > 0 ? parts[pipelineIndex - 1] : "";
    const sesMatch = sessionPart?.match(/^ses-(.+)$/);
    const session = sesMatch ? sesMatch[1] : null;

    const pipelineName = pipelineIndex >= 0 ? parts[pipelineIndex].replace(/^pipeline-/, "") : "";
    const versionPart = pipelineIndex >= 0 ? (parts[pipelineIndex + 1] ?? "") : "";
    const runPart = pipelineIndex >= 0 ? (parts[pipelineIndex + 2] ?? "") : "";

    let pipelineVersion = versionPart.startsWith("version-") ? versionPart.slice("version-".length) : versionPart;
    let capsulePart = runPart;
    if (versionPart.startsWith("version-")) {
        const versionBody = versionPart.slice("version-".length);
        const flattenedMarker = "_params-";
        const flattenedIndex = versionBody.indexOf(flattenedMarker);
        if (flattenedIndex !== -1) {
            pipelineVersion = versionBody.slice(0, flattenedIndex);
            capsulePart = `params-${versionBody.slice(flattenedIndex + flattenedMarker.length)}`;
        }
    }

    let paramsProfile = capsulePart;
    let configHash = "";
    let attempt = 1;
    if (capsulePart.startsWith("params-")) {
        const capsuleBody = capsulePart.slice("params-".length);
        const attemptMarker = "_attempt-";
        const attemptIndex = capsuleBody.lastIndexOf(attemptMarker);
        if (attemptIndex !== -1) {
            const attemptText = capsuleBody.slice(attemptIndex + attemptMarker.length);
            if (/^\d+$/.test(attemptText)) {
                attempt = parseInt(attemptText, 10);
                const beforeAttempt = capsuleBody.slice(0, attemptIndex);
                const configMarker = "_config-";
                const configIndex = beforeAttempt.indexOf(configMarker);
                if (configIndex !== -1) {
                    paramsProfile = beforeAttempt.slice(0, configIndex);
                    configHash = normalizeConfigHash(beforeAttempt.slice(configIndex + configMarker.length));
                } else {
                    paramsProfile = beforeAttempt;
                }
            }
        }
    }

    return {
        path: runPath,
        dandisetId,
        subject,
        session,
        pipelineName,
        pipelineVersion,
        paramsProfile,
        configHash,
        createdAt: null,
        runDate: null,
        attempt,
    };
}

function sortRuns(runs, sortMode = _sortMode, sortDirection = _sortDirection) {
    return [...runs].sort((a, b) => {
        if (sortMode === "created_at") {
            const createdCompare = String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? ""));
            if (createdCompare !== 0) return sortDirection === "asc" ? -createdCompare : createdCompare;
        }
        if (sortMode === "dandiset_id") {
            const dandisetCompare = String(a.dandisetId ?? "").localeCompare(String(b.dandisetId ?? ""));
            if (dandisetCompare !== 0) return sortDirection === "asc" ? dandisetCompare : -dandisetCompare;
        }
        const pathCompare = String(a.path ?? "").localeCompare(String(b.path ?? ""));
        return sortDirection === "asc" ? pathCompare : -pathCompare;
    });
}

/* ─── Trace parsing ─────────────────────────────────────────── */
// CACHED steps were done by an earlier run that this one resumed.
const TRACE_DONE_STATUSES = new Set(["COMPLETED", "CACHED"]);
const TRACE_FINAL_STATUSES = new Set([...TRACE_DONE_STATUSES, "FAILED", "ABORTED"]);
// dandi-compute-core retries a step that ran out of memory with more memory:
// one the kernel killed (137), or one whose pool worker was killed (exit 1,
// BrokenProcessPool). A last attempt exiting 1 can't be told apart from any
// other error, so only 137 marks a step that never got enough memory.
const MEMORY_RETRY_EXIT_CODES = new Set(["137", "1"]);
const OUT_OF_MEMORY_EXIT_CODE = "137";
// Trace durations are rounded to the second (or tenth of one).
const RETRY_SUBMIT_TOLERANCE_MS = 1000;
const NEXTFLOW_DURATION_UNIT_MS = { d: 86_400_000, h: 3_600_000, m: 60_000, s: 1000, ms: 1 };

function parseNextflowDurationMs(text) {
    const parts = [...String(text ?? "").matchAll(/(\d+(?:\.\d+)?)(ms|d|h|m|s)\b/g)];
    if (parts.length === 0) return null;
    const totalMs = parts.reduce(
        (total, [, value, unit]) => total + Number(value) * NEXTFLOW_DURATION_UNIT_MS[unit],
        0
    );
    return totalMs;
}

// Submit times carry no zone, but every row of a trace shares one, so they
// compare fine as local times.
function parseTraceTimeMs(text) {
    const ms = Date.parse(String(text ?? "").replace(" ", "T"));
    return Number.isFinite(ms) ? ms : null;
}

const parseTraceInteger = (text) => (/^\d+$/.test(String(text ?? "")) ? Number(text) : null);

// Parallel instances of a step (one per probe, say) share its name and are
// submitted together, while a retry can only be submitted once the failed
// attempt has ended. So a later row with the same name retries a failed one
// when it is that attempt's successor (if the trace records attempts) or was
// submitted after it ended (if it records times), and otherwise by order alone.
function isRetryOf(candidate, failed) {
    if (candidate.name !== failed.name || candidate.taskId <= failed.taskId) return false;
    if (candidate.attempt !== null && failed.attempt !== null) return candidate.attempt === failed.attempt + 1;
    const failedDurationMs = parseNextflowDurationMs(failed.duration);
    if (candidate.submitMs === null || failed.submitMs === null || failedDurationMs === null) return true;
    return candidate.submitMs >= failed.submitMs + failedDurationMs - RETRY_SUBMIT_TOLERANCE_MS;
}

// Marks each failed attempt that a later one retried (`retried`), and each
// attempt that failed for lack of memory (`outOfMemory`).
function settleTraceAttempts(rows) {
    const ordered = [...rows].sort((a, b) => a.taskId - b.taskId);
    const retries = new Set();
    for (const row of ordered) {
        if (row.status !== "FAILED") continue;
        const retry = ordered.find((candidate) => !retries.has(candidate) && isRetryOf(candidate, row));
        row.retried = !!retry;
        row.outOfMemory =
            row.exit === OUT_OF_MEMORY_EXIT_CODE ||
            (MEMORY_RETRY_EXIT_CODES.has(row.exit) && (row.retried || row.retryAfterMemory));
        if (retry) {
            retries.add(retry);
            retry.retryAfterMemory = row.outOfMemory;
        }
    }
}

// Each step is settled by its last attempt. A run fails when a step's last
// attempt failed (or was aborted), and is still running while a step has no
// final row.
function parseTrace(text) {
    const empty = { status: "unknown", tasks: [], memoryRetriedSteps: 0 };
    if (!text) return empty;
    const lines = text.trim().split("\n").filter(Boolean);
    if (lines.length < 2) return empty;

    const headers = lines[0].split("\t");
    const idx = (h) => headers.indexOf(h);

    const rows = lines.slice(1).map((line, i) => {
        const cols = line.split("\t");
        return {
            taskId: parseTraceInteger(cols[idx("task_id")]) ?? i + 1,
            attempt: parseTraceInteger(cols[idx("attempt")]),
            submitMs: parseTraceTimeMs(cols[idx("submit")]),
            retried: false,
            outOfMemory: false,
            retryAfterMemory: false,
            name: cols[idx("name")] ?? "",
            status: cols[idx("status")] ?? "",
            exit: cols[idx("exit")] ?? "",
            duration: cols[idx("duration")] ?? "",
            realtime: cols[idx("realtime")] ?? "",
            nativeId: cols[idx("native_id")] ?? "",
        };
    });
    settleTraceAttempts(rows);

    const tasks = rows.map(({ name, status, exit, duration, realtime, nativeId, retried, outOfMemory }) => ({
        name,
        status,
        exit,
        duration,
        realtime,
        nativeId,
        retried,
        outOfMemory,
    }));
    const lastAttempts = tasks.filter((t) => !t.retried);
    const anyFailed = lastAttempts.some((t) => t.status === "FAILED" || t.status === "ABORTED");
    const anyUnsettled = lastAttempts.some((t) => !TRACE_FINAL_STATUSES.has(t.status));
    const status = anyFailed ? "failed" : anyUnsettled ? "running" : "success";
    const memoryRetriedSteps = new Set(tasks.filter((t) => t.retried && t.outOfMemory).map((t) => t.name)).size;
    return { status, tasks, memoryRetriedSteps };
}

/* ─── Rendering ─────────────────────────────────────────────── */
function renderSummary(runs) {
    const isArchive = _viewMode === "archive";
    const total = runs.length;
    const success = runs.filter((r) => r.status === "success").length;
    const failed = runs.filter((r) => r.status === "failed").length;
    const partial = runs.filter((r) => r.status === "partial").length;
    const queued = runs.filter((r) => r.status === "queued").length;
    const stalled = runs.filter(isStalled).length;
    const lost = runs.filter(isLost).length;
    const running = runs.filter(isRunningNow).length;
    const unknown = total - success - partial - failed - queued - running - stalled - lost;
    const successfulRuns = runs.filter((run) => run.status === "success");
    const runsWithKnownByteCounts = successfulRuns.filter((run) => runByteCount(run) !== null).length;
    const totalBytes = sumRunByteCounts(successfulRuns);
    // Until every successful run's trace is read, a table from before the
    // trace-aware status may still be counting failed runs as successful.
    const unconfirmed = successfulRuns.filter((run) => run.statusProvisional).length;
    const provisionalClass = unconfirmed ? " summary-provisional" : "";
    const provisionalTitle = unconfirmed
        ? ` (provisional: ${unconfirmed} successful run${unconfirmed !== 1 ? "s" : ""} not yet confirmed by trace)`
        : "";
    const filter = parseFilter();
    const successHref = narrowUrl({ ...filterNarrowParams(filter, ["failureStep", "status"]), status: "success" });
    const partialHref = narrowUrl({ ...filterNarrowParams(filter, ["status"]), status: "partial" });
    const failedHref = narrowUrl({ ...filterNarrowParams(filter, ["status"]), status: "failed" });
    const runningHref = narrowUrl({ ...filterNarrowParams(filter, ["status"]), status: "running" });
    const stalledHref = narrowUrl({ ...filterNarrowParams(filter, ["status"]), status: "stalled" });
    const lostHref = narrowUrl({ ...filterNarrowParams(filter, ["status"]), status: "lost" });

    document.getElementById("summary").innerHTML = `
        <div class="summary-stats">
            <div class="stat-item">
                <span class="stat-value">${total}</span>
                <span class="stat-label">Total Runs</span>
            </div>
            ${
                isArchive
                    ? ""
                    : `<a class="stat-item stat-running" href="${e(runningHref)}" title="Show only running runs">
                <span class="stat-value">${running}</span>
                <span class="stat-label">Running</span>
            </a>`
            }
            ${
                !isArchive && stalled
                    ? `<a class="stat-item stat-stalled" href="${e(stalledHref)}" title="Show only stalled runs (running for more than 24 hours)">
                <span class="stat-value">⚠ ${stalled}</span>
                <span class="stat-label">Stalled</span>
            </a>`
                    : ""
            }
            ${
                !isArchive && lost
                    ? `<a class="stat-item stat-lost" href="${e(lostHref)}" title="Show only lost runs (claimed, but their task left the queue without uploading logs)">
                <span class="stat-value">${lost}</span>
                <span class="stat-label">Lost</span>
            </a>`
                    : ""
            }
            ${
                isArchive
                    ? ""
                    : `<a class="stat-item stat-success${provisionalClass}" href="${e(successHref)}" title="Show only successful runs${e(provisionalTitle)}">
                <span class="stat-value">${success}</span>
                <span class="stat-label">Successful</span>
            </a>`
            }
            ${
                !isArchive && partial
                    ? `<a class="stat-item stat-partial" href="${e(partialHref)}" title="Show only partial successes (${e(PARTIAL_DESCRIPTION)})">
                <span class="stat-value">${partial}</span>
                <span class="stat-label">Partial</span>
            </a>`
                    : ""
            }
            ${
                isArchive
                    ? ""
                    : `<a class="stat-item stat-failed${provisionalClass}" href="${e(failedHref)}" title="Show only failed runs${e(provisionalTitle)}">
                <span class="stat-value">${failed}</span>
                <span class="stat-label">Failed</span>
            </a>`
            }
            ${
                !isArchive && queued
                    ? `<div class="stat-item stat-queued">
                <span class="stat-value">${queued}</span>
                <span class="stat-label">Queued</span>
            </div>`
                    : ""
            }
            ${
                unknown
                    ? `<div class="stat-item">
                <span class="stat-value">${unknown}</span>
                <span class="stat-label">Unknown</span>
            </div>`
                    : ""
            }
            ${
                unconfirmed
                    ? `<div class="stat-item stat-confirming" title="Successful runs whose trace has not been read yet. Their status may still change.">
                <span class="stat-value">${unconfirmed}</span>
                <span class="stat-label">Confirming</span>
            </div>`
                    : ""
            }
            ${
                runsWithKnownByteCounts
                    ? `<div class="stat-item stat-bytes${provisionalClass}"${provisionalTitle ? ` title="${e(provisionalTitle.trim())}"` : ""}>
               <span class="stat-value">${formatByteCount(totalBytes)}</span>
               <span class="stat-label">DATA PROCESSED</span>
           </div>`
                    : ""
            }
        </div>`;
}

/* ─── Queue priorities (top display) ─────────────────────────────
   Fetches dandi-compute/dandi-compute-core's pipeline_configs.json from the raw GitHub CDN
   and renders the current scheduling priorities at the top of the dashboard.
   The config schema isn't fixed here, so rendering adapts: an ordered priority
   list (with any scalar settings) when one can be detected, otherwise a generic
   key/value view. Dandiset-id entries link into the filtered dashboard.       */
async function fetchQueueConfig() {
    try {
        const resp = await cachedFetch(PIPELINE_CONFIGS_URL);
        if (!resp.ok) return null;
        return await resp.json();
    } catch {
        return null;
    }
}

function isDandisetId(value) {
    return /^\d{6}$/.test(String(value));
}

// Detect an ordered priority list within the config. Returns { list, key }
// where key is the source property (or null for a root array / numeric map).
function extractQueuePriorityList(config) {
    if (Array.isArray(config)) return { list: config, key: null };
    if (config && typeof config === "object") {
        for (const key of ["priorities", "priority", "order", "queue", "ranking", "dandisets", "dandiset_priorities"]) {
            if (Array.isArray(config[key])) return { list: config[key], key };
        }
        // A flat { "<dandiset>": <priority number> } map → sort ascending.
        const keys = Object.keys(config);
        const numeric = Object.entries(config).filter(([, v]) => typeof v === "number");
        if (keys.length > 0 && numeric.length === keys.length) {
            const list = numeric.sort((a, b) => a[1] - b[1]).map(([name, priority]) => ({ name, priority }));
            return { list, key: null };
        }
    }
    return { list: null, key: null };
}

const QUEUE_ITEM_LABEL_KEYS = ["dandiset_id", "dandiset", "id", "name", "key", "label"];
const QUEUE_ITEM_PRIORITY_KEYS = ["priority", "weight", "rank", "score"];

function normalizeQueuePriorityItem(item) {
    if (item === null || item === undefined) return null;
    if (typeof item === "string" || typeof item === "number") {
        return { label: String(item), priority: null, extra: [] };
    }
    if (typeof item === "object") {
        let label = null;
        for (const k of QUEUE_ITEM_LABEL_KEYS) {
            if (item[k] !== undefined && item[k] !== null) {
                label = String(item[k]);
                break;
            }
        }
        let priority = null;
        for (const k of QUEUE_ITEM_PRIORITY_KEYS) {
            if (item[k] !== undefined && item[k] !== null) {
                priority = item[k];
                break;
            }
        }
        const skip = new Set([...QUEUE_ITEM_LABEL_KEYS, ...QUEUE_ITEM_PRIORITY_KEYS]);
        const extra = Object.entries(item)
            .filter(
                ([k, v]) => !skip.has(k) && (typeof v === "string" || typeof v === "number" || typeof v === "boolean")
            )
            .map(([k, v]) => ({ key: k, value: v }));
        return { label: label ?? JSON.stringify(item), priority, extra };
    }
    return null;
}

// Scalar top-level config entries shown as a "settings" strip (excluding the
// property that supplied the priority list).
function queueConfigSettings(config, usedKey) {
    if (!config || typeof config !== "object" || Array.isArray(config)) return [];
    return Object.entries(config)
        .filter(([k, v]) => k !== usedKey && (typeof v === "string" || typeof v === "number" || typeof v === "boolean"))
        .map(([key, value]) => ({ key, value }));
}

function renderQueueSettingsStrip(settings) {
    if (!settings.length) return "";
    const chips = settings
        .map(
            (s) =>
                `<span class="qp-setting"><span class="qp-setting-key"${fieldTipAttrs(s.key)}>${e(prettyKey(s.key))}</span><span class="qp-setting-val">${e(String(s.value))}</span></span>`
        )
        .join("");
    return `<div class="qp-settings">${chips}</div>`;
}

// Generic fallback when no ordered list can be detected.
function renderQueueConfigGeneric(config) {
    if (config === null || typeof config !== "object") {
        return `<div class="qp-generic"><span class="qp-setting-val">${e(String(config))}</span></div>`;
    }
    const rows = Object.entries(config)
        .map(([k, v]) => {
            let valHtml;
            if (Array.isArray(v)) {
                valHtml = `<span class="qp-setting-val">${e(v.map((x) => (x && typeof x === "object" ? JSON.stringify(x) : String(x))).join(", "))}</span>`;
            } else if (v && typeof v === "object") {
                valHtml = `<span class="qp-setting-val qp-mono">${e(JSON.stringify(v))}</span>`;
            } else {
                valHtml = `<span class="qp-setting-val">${e(String(v))}</span>`;
            }
            return `<div class="qp-generic-row"><span class="qp-setting-key">${e(prettyKey(k))}</span>${valHtml}</div>`;
        })
        .join("");
    return `<div class="qp-generic">${rows}</div>`;
}

// Field descriptions from the queue_config LinkML schema (dandi-compute/dandi-compute-core),
// surfaced as hover tooltips via small info icons.
const QUEUE_CONFIG_DESCRIPTION =
    "A configuration structure for DANDI Compute pipelines, including version priorities, parameter priorities, attempt limits, and asset overrides.";
const QUEUE_FIELD_DESCRIPTIONS = {
    version_priority: "An ordered list of pipeline versions, in priority order (highest priority first).",
    params_priority: "An ordered list of parameter set names, in priority order (highest priority first).",
    max_attempts_per_asset: "The maximum number of times the pipeline should be retried on a single asset.",
    asset_overrides:
        "A mapping of asset identifiers (e.g. UUIDs) to an override value. A null value means there is no limit on the number of failures for that asset.",
    max_fail_per_dandiset:
        "The maximum number of failures permitted per dandiset before the pipeline is considered failed.",
};
const QUEUE_OVERRIDE_NULL_DESCRIPTION = "No limit on the number of failures for this asset.";

function tipAttrs(description) {
    if (!description) return "";
    return ` tabindex="0" role="note" aria-label="${e(description)}" data-tip="${e(description)}"`;
}
function fieldTipAttrs(field) {
    return tipAttrs(QUEUE_FIELD_DESCRIPTIONS[field]);
}

// Ordered priority chips (rank + value), optionally linking each value into the
// dashboard filter named by linkKey (e.g. "pipelineVersion" → ?version=…). The
// card lives on the Status page, so the links name the dashboard view.
function renderQueuePriorityChips(values, linkKey) {
    const items = (Array.isArray(values) ? values : []).filter((v) => v !== null && v !== undefined);
    if (!items.length) return `<span class="qp-empty">—</span>`;
    const chips = items
        .map((v, i) => {
            const label = e(String(v));
            const inner = linkKey
                ? `<a class="qp-chip-link" href="${e(narrowUrl({ [linkKey]: String(v) }, "dashboard"))}" title="Filter dashboard to ${label}">${label}</a>`
                : `<span class="qp-chip-label">${label}</span>`;
            return `<li class="qp-chip"><span class="qp-rank">${i + 1}</span>${inner}</li>`;
        })
        .join("");
    return `<ol class="qp-chips">${chips}</ol>`;
}

function renderQueuePriorityRow(label, values, linkKey, fieldKey) {
    return `<div class="qp-row"><span class="qp-row-label"${fieldTipAttrs(fieldKey)}>${e(label)}</span>${renderQueuePriorityChips(values, linkKey)}</div>`;
}

const QUEUE_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Per-asset overrides as a small collapsible list. Asset keys are content ids,
// so they link into Neurosift like the rest of the app.
function renderQueueAssetOverrides(overrides) {
    const entries =
        overrides && typeof overrides === "object" && !Array.isArray(overrides) ? Object.entries(overrides) : [];
    if (!entries.length) return "";
    const rows = entries
        .map(([assetId, val]) => {
            const idShort = assetId.length > 16 ? `${assetId.slice(0, 8)}…${assetId.slice(-4)}` : assetId;
            const idHtml = QUEUE_UUID_PATTERN.test(assetId)
                ? `<a class="qp-asset qp-asset-link" href="${e(neurosiftBlobUrl(assetId))}" target="_blank" rel="noopener" title="${e(assetId)} — open in Neurosift">${NEUROSIFT_ICON_HTML}${e(idShort)}</a>`
                : `<code class="qp-asset" title="${e(assetId)}">${e(idShort)}</code>`;
            const valHtml =
                val === null || val === undefined
                    ? `<span class="qp-override-val qp-override-unlimited"${tipAttrs(QUEUE_OVERRIDE_NULL_DESCRIPTION)}>no failure limit</span>`
                    : `<span class="qp-override-val">${e(typeof val === "object" ? JSON.stringify(val) : String(val))}</span>`;
            return `<div class="qp-override-row">${idHtml}<span class="qp-override-arrow">→</span>${valHtml}</div>`;
        })
        .join("");
    return `<details class="qp-overrides">
        <summary class="qp-overrides-summary"><span class="qp-overrides-term"${fieldTipAttrs("asset_overrides")}>Asset overrides</span> <span class="count-badge">${entries.length}</span></summary>
        <div class="qp-overrides-body">${rows}</div>
    </details>`;
}

// Tailored renderer for the { pipelines: { "<name>": {…} } } schema.
function renderQueuePipelines(pipelines) {
    const names = Object.keys(pipelines);
    if (!names.length) return "";
    const known = new Set(["version_priority", "params_priority", "asset_overrides"]);
    return names
        .map((name) => {
            const p = pipelines[name];
            if (!p || typeof p !== "object" || Array.isArray(p)) {
                return `<div class="qp-pipeline"><div class="qp-pipeline-name">${e(name)}</div>${renderQueueConfigGeneric(p)}</div>`;
            }
            const rows = [];
            if ("version_priority" in p)
                rows.push(
                    renderQueuePriorityRow(
                        "Version priority",
                        p.version_priority,
                        "pipelineVersion",
                        "version_priority"
                    )
                );
            if ("params_priority" in p)
                rows.push(renderQueuePriorityRow("Params priority", p.params_priority, null, "params_priority"));
            const settings = Object.entries(p)
                .filter(
                    ([k, v]) =>
                        !known.has(k) && (typeof v === "string" || typeof v === "number" || typeof v === "boolean")
                )
                .map(([key, value]) => ({ key, value }));
            return `<div class="qp-pipeline">
        <div class="qp-pipeline-name">${e(name)}</div>
        <div class="qp-rows">${rows.join("")}</div>
        ${renderQueueSettingsStrip(settings)}
        ${renderQueueAssetOverrides(p.asset_overrides)}
    </div>`;
        })
        .join("");
}

// Adaptive fallback body for configs that don't match the pipelines schema.
function renderQueueAdaptiveBody(config) {
    const { list, key } = extractQueuePriorityList(config);
    if (Array.isArray(list) && list.length > 0) {
        const items = list.map(normalizeQueuePriorityItem).filter(Boolean);
        const itemsHtml = items
            .map((it, i) => {
                const labelHtml = isDandisetId(it.label)
                    ? `<a class="qp-label qp-label-link" href="${e(narrowUrl({ dandiset: it.label }, "dashboard"))}" title="Filter dashboard to Dandiset ${e(it.label)}">${e(it.label)}</a>`
                    : `<span class="qp-label">${e(it.label)}</span>`;
                const prio =
                    it.priority !== null
                        ? `<span class="qp-priority" title="Priority">${e(String(it.priority))}</span>`
                        : "";
                const extra = it.extra.length
                    ? `<span class="qp-item-meta">${it.extra.map((x) => `${e(prettyKey(x.key))}:&nbsp;${e(String(x.value))}`).join(" · ")}</span>`
                    : "";
                return `<li class="qp-item">
            <span class="qp-rank">${i + 1}</span>
            <span class="qp-item-body">
                <span class="qp-item-head">${labelHtml}${prio}</span>
                ${extra}
            </span>
        </li>`;
            })
            .join("");
        return `<ol class="qp-list">${itemsHtml}</ol>${renderQueueSettingsStrip(queueConfigSettings(config, key))}`;
    }
    return renderQueueConfigGeneric(config);
}

function renderQueuePriorities(config) {
    if (config === null || config === undefined) return "";
    const source = `<a class="qp-source" href="${e(PIPELINE_CONFIGS_SOURCE_URL)}" target="_blank" rel="noopener">pipeline_configs.json ↗</a>`;

    const body =
        config.pipelines && typeof config.pipelines === "object" && !Array.isArray(config.pipelines)
            ? renderQueuePipelines(config.pipelines)
            : renderQueueAdaptiveBody(config);
    if (!body) return "";

    return `
<div class="queue-priorities-header">
    <span class="queue-priorities-title"${tipAttrs(QUEUE_CONFIG_DESCRIPTION)}>Queue priorities</span>
    ${source}
</div>
${body}`;
}

// Fill the queue-priorities card (the Status page's, see renderStatusPage).
async function initQueuePriorities(el = document.getElementById("queue-priorities")) {
    if (!el) return;
    const config = await fetchQueueConfig();
    const html = renderQueuePriorities(config);
    if (!html) {
        el.style.display = "none";
        return;
    }
    el.innerHTML = html;
    el.style.display = "";
}

/* ─── Live squeue monitor (top of the dashboard; the Status page) ── */
/* The runner snapshots the cluster queue (`squeue --me`) every 5 minutes into
   dandi-compute/dandi-compute-global-logs (launcher/record.sh in
   dandi-compute-runner). Each snapshot lands on that day's `monitor/YYYY-MM-DD`
   branch under monitor/{HH}/{YYYYMMDDTHHMMSS}-squeue/, and monitor/LATEST on the
   branch names the newest one. Day branches and snapshot names follow the
   cluster's clock (US Eastern). When today has no branch -- just after midnight,
   or for as long as the monitor is down -- the persistent `monitor/latest`
   branch, whose LATEST file names the newest day branch, still leads to the
   last snapshot without listing branches. Should that pointer be missing or
   lead nowhere, the newest day branch is found by listing the monitor/
   branches through the GitHub API instead (at most every 10 minutes). Files are
   read from the raw CDN (max-age=300), so a new snapshot shows within ~5
   minutes and the polls in between are browser-cache hits.
   The disk usage snapshot is recorded the same way under its own kind, `disk`:
   `disk/YYYY-MM-DD` branches, disk/{HH}/{YYYYMMDDTHHMMSS}-usage/, disk/LATEST
   and the `disk/latest` pointer branch. */
const GLOBAL_LOGS_REPO_URL = "https://github.com/dandi-compute/dandi-compute-global-logs";
const GLOBAL_LOGS_RAW_BASE = "https://raw.githubusercontent.com/dandi-compute/dandi-compute-global-logs/refs/heads";
// Every branch whose name starts with the kind (the API matches by prefix).
const monitorBranchesUrl = (kind) =>
    `https://api.github.com/repos/dandi-compute/dandi-compute-global-logs/git/matching-refs/heads/${kind}`;
const MONITOR_BRANCHES_TTL_MS = 10 * 60 * 1000;
const MONITOR_TIME_ZONE = "America/New_York";
// A snapshot kind's day branch, e.g. monitor/2026-11-05.
const dayBranchPattern = (kind) => new RegExp(`^${kind}/\\d{4}-\\d{2}-\\d{2}$`);
const MONITOR_RECORD_PATTERN = /^\d{2}\/(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})-[\w.-]+$/;
const SQUEUE_POLL_INTERVAL_MS = 60 * 1000;
// Three missed 5-minute snapshots mark the view stale.
const SQUEUE_STALE_AFTER_MS = 15 * 60 * 1000;
// A capsule is called lost only against a snapshot that is not stale.
const LIVE_QUEUE_STALE_AFTER_MS = SQUEUE_STALE_AFTER_MS;
/* The disk usage snapshot (launcher/disk.sh in dandi-compute-runner) is taken
   every 30 minutes: `df` for the DANDI project directories, on space and,
   in newer snapshots, on inodes, then the home directory's quota report (ORCD's ~/orcd/.quota, the one shown at login),
   or `du` of the home directory should that report be missing. Shown on the
   Status page. */
const SQUEUE_KIND = "monitor";
const DISK_KIND = "disk";
/* Tables launcher/monitor.sh leaves beside the squeue snapshot, each
   "|"-separated with a header line: sprio's breakdown of every pending job's
   priority, this user's sshare fair-share, and the limits of the partitions
   and QOS the jobs run under (two tables, a blank line between them). Then
   the same for everyone, with other users under pseudonyms: sprio for every
   pending job in the partitions this user queues in, and sshare for every
   user of the account with recent usage. Snapshots older than these files,
   or whose command failed, lack them, and where the cluster hides other
   users those two hold this user's rows only. Last, the cluster's
   reservations, such as upcoming maintenance. */
const MONITOR_EXTRA_FILES = {
    [SQUEUE_KIND]: [
        "priority.txt",
        "fairshare.txt",
        "limits.txt",
        "priority_all.txt",
        "fairshare_all.txt",
        "reservations.txt",
    ],
};
const DISK_POLL_INTERVAL_MS = 5 * 60 * 1000;
// Three missed 30-minute snapshots mark the view stale.
const DISK_STALE_AFTER_MS = 90 * 60 * 1000;
// A filesystem this full is a warning; this full, a problem.
const DISK_WARN_PERCENT = 80;
const DISK_CRITICAL_PERCENT = 90;
// Always-on infrastructure jobs (the queue submitter, launcher/launch_submitter.sh
// in dandi-compute-runner) that the dashboard leaves out of the snapshot so it
// shows pipeline runs only. The Status page (?view=status) shows every job.
// Both the new "dc-" name and the former "DANDI-" name are matched so the
// monitor stays correct while jobs under the old name drain during the rename.
const SQUEUE_INFRASTRUCTURE_JOB_NAMES = new Set(["dc-man", "DANDI-Compute-Submitter"]);
// SLURM's compact job state codes, in the order the tally lists them.
const SLURM_STATE_NAMES = {
    R: "running",
    PD: "pending",
    CG: "completing",
    CF: "configuring",
    S: "suspended",
    PR: "preempted",
    RQ: "requeued",
    F: "failed",
    TO: "timeout",
    OOM: "out of memory",
    NF: "node fail",
    CA: "cancelled",
    CD: "completed",
};

function globalLogsRawUrl(branch, path) {
    return `${GLOBAL_LOGS_RAW_BASE}/${branch}/${path}`;
}

// Wall-clock fields of `date` in `timeZone`, as numbers.
function zonedDateParts(date, timeZone) {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone,
        hourCycle: "h23",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
    }).formatToParts(date);
    const fields = {};
    for (const { type, value } of parts) if (type !== "literal") fields[type] = Number(value);
    return fields;
}

// Epoch milliseconds of a wall-clock time in `timeZone`. The zone's offset is
// read again at the first guess, which settles the guess across DST changes.
function zonedWallTimeToEpoch({ year, month, day, hour, minute, second }, timeZone) {
    const asUtc = Date.UTC(year, month - 1, day, hour, minute, second);
    const offsetAt = (epoch) => {
        const p = zonedDateParts(new Date(epoch), timeZone);
        return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - epoch;
    };
    return asUtc - offsetAt(asUtc - offsetAt(asUtc));
}

// The day branch the cluster records today's snapshots of `kind` on.
function monitorDayBranch(now = new Date(), kind = SQUEUE_KIND) {
    const { year, month, day } = zonedDateParts(now, MONITOR_TIME_ZONE);
    return `${kind}/${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// When a snapshot was taken, from its record name ("14/20261105T144502-squeue");
// null when the name is not one.
function monitorRecordTime(recordName) {
    const match = MONITOR_RECORD_PATTERN.exec(recordName ?? "");
    if (!match) return null;
    const [year, month, day, hour, minute, second] = match.slice(1).map(Number);
    return zonedWallTimeToEpoch({ year, month, day, hour, minute, second }, MONITOR_TIME_ZONE);
}

// A file's text from the global logs repository, or null when it is not there.
async function fetchGlobalLogsText(branch, path) {
    const resp = await fetch(globalLogsRawUrl(branch, path));
    if (resp.status === 404) return null;
    if (!resp.ok) throw new Error(`Could not read ${branch}:${path} (HTTP ${resp.status}).`);
    return resp.text();
}

// The day branch {kind}/latest names, or null when it names none.
async function pointedMonitorBranch(kind) {
    const pointed = (await fetchGlobalLogsText(`${kind}/latest`, "LATEST"))?.trim();
    return pointed && dayBranchPattern(kind).test(pointed) ? pointed : null;
}

// The newest day branch of `kind` on GitHub, by listing them; null when there
// is none or the API cannot be reached. The answer is kept for 10 minutes so
// that polling never spends the API's hourly allowance, and the request itself
// is ETag-revalidated (a 304 does not count against it).
const _newestMonitorBranch = new Map(); // kind → { branch, at }
async function newestMonitorBranch(kind, now = Date.now()) {
    const kept = _newestMonitorBranch.get(kind);
    if (kept && now - kept.at < MONITOR_BRANCHES_TTL_MS) return kept.branch;
    let branch = null;
    try {
        const resp = await cachedFetch(monitorBranchesUrl(kind));
        const refs = resp.ok ? await resp.json() : [];
        const pattern = dayBranchPattern(kind);
        const days = (Array.isArray(refs) ? refs : [])
            .map((ref) => String(ref?.ref ?? "").replace("refs/heads/", ""))
            .filter((name) => pattern.test(name))
            .sort();
        branch = days.length > 0 ? days[days.length - 1] : null;
    } catch {
        /* offline, rate-limited or malformed: no branch */
    }
    _newestMonitorBranch.set(kind, { branch, at: now });
    return branch;
}

// Where the newest snapshot of `kind` ("monitor" for squeue, "disk") is: on
// today's day branch when there is one, else on the day branch {kind}/latest
// names, else on the newest day branch GitHub lists. Null when none of them
// leads to one.
async function findLatestMonitorRecord(kind, now = new Date()) {
    const tried = new Set();
    // Today's branch is known outright, so its lookup starts without waiting.
    const candidates = [
        monitorDayBranch(now, kind),
        () => pointedMonitorBranch(kind),
        () => newestMonitorBranch(kind, now.getTime()),
    ];
    for (const candidate of candidates) {
        const branch = typeof candidate === "function" ? await candidate() : candidate;
        if (!branch || tried.has(branch)) continue;
        tried.add(branch);
        const recordName = (await fetchGlobalLogsText(branch, `${kind}/LATEST`))?.trim();
        if (recordName && MONITOR_RECORD_PATTERN.test(recordName)) {
            return { branch, recordName, directory: `${kind}/${recordName}` };
        }
    }
    return null;
}

// That snapshot's output, with the tables recorded beside it.
async function fetchLatestMonitorSnapshot(kind, now = new Date()) {
    const record = await findLatestMonitorRecord(kind, now);
    if (!record) return null;

    const { branch, recordName, directory } = record;
    const extraNames = MONITOR_EXTRA_FILES[kind] ?? [];
    const [stdout, stderr, exitStatus, ...extras] = await Promise.all([
        fetchGlobalLogsText(branch, `${directory}/stdout`),
        fetchGlobalLogsText(branch, `${directory}/stderr`).catch(() => null),
        fetchGlobalLogsText(branch, `${directory}/exit_status`).catch(() => null),
        ...extraNames.map((fileName) => fetchGlobalLogsText(branch, `${directory}/${fileName}`).catch(() => null)),
    ]);
    const snapshot = {
        branch,
        recordName,
        takenAt: monitorRecordTime(recordName),
        stdout: stdout ?? "",
        stderr: stderr ?? "",
        exitStatus: exitStatus?.trim() || null,
        sourceUrl: `${GLOBAL_LOGS_REPO_URL}/blob/${branch}/${directory}/stdout`,
    };
    if (extraNames.length > 0) snapshot.files = Object.fromEntries(extraNames.map((n, i) => [n, extras[i]]));
    return snapshot;
}

const fetchLatestSqueueSnapshot = (now = new Date()) => fetchLatestMonitorSnapshot(SQUEUE_KIND, now);
const fetchLatestDiskSnapshot = (now = new Date()) => fetchLatestMonitorSnapshot(DISK_KIND, now);

// Job count and per-state tally, read from the ST column of squeue's
// fixed-width table (its first line is the header). Null without that column.
function summarizeSqueueJobs(stdout) {
    const lines = (stdout ?? "").split("\n").filter((line) => line.trim() !== "");
    const header = /(^|\s)ST(?=\s|$)/.exec(lines[0] ?? "");
    if (!header) return null;
    const start = header.index + header[1].length;
    const states = new Map();
    for (const line of lines.slice(1)) {
        const state = line.slice(start, start + 2).trim() || "?";
        states.set(state, (states.get(state) ?? 0) + 1);
    }
    const order = Object.keys(SLURM_STATE_NAMES);
    const rank = (state) => (order.includes(state) ? order.indexOf(state) : order.length);
    return {
        jobs: lines.length - 1,
        states: [...states].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b)),
    };
}

// Each array task in squeue's table, keyed "{array job}_{task}", mapped to its
// state code. squeue folds pending tasks into one row such as "123_[4-9,12%2]"
// unless told not to, so those ranges are expanded. Null when the output does
// not parse as a table with JOBID and ST columns.
function squeueArrayTaskStates(stdout) {
    const text = squeueScreenText(stdout ?? "");
    const table = text ? parseSqueueTable(text) : null;
    if (!table) return null;
    const idColumn = table.columns.findIndex(({ label }) => label === "JOBID");
    const stateColumn = table.columns.findIndex(({ label }) => label === "ST" || label === "STATE");
    if (idColumn < 0 || stateColumn < 0) return null;
    const tasks = new Map();
    for (const row of table.rows) {
        const match = /^(\d+)_(?:(\d+)|\[([^\]]*)\])$/.exec(row[idColumn]);
        if (!match) continue;
        const [, arrayJob, task, ranges] = match;
        const state = row[stateColumn];
        if (task !== undefined) {
            tasks.set(`${arrayJob}_${task}`, state);
            continue;
        }
        for (const part of ranges.split("%")[0].split(",")) {
            const range = /^(\d+)(?:-(\d+)(?::(\d+))?)?$/.exec(part);
            if (!range) continue;
            const first = Number(range[1]);
            const last = range[2] === undefined ? first : Number(range[2]);
            const step = Number(range[3] ?? 1) || 1;
            for (let n = first; n <= last; n += step) tasks.set(`${arrayJob}_${n}`, state);
        }
    }
    return tasks;
}

// The live queue an squeue snapshot shows, or null when it cannot be relied
// on to say a task is gone (no snapshot, squeue failed, unreadable output).
function liveQueueFromSnapshot(snapshot) {
    if (!snapshot || !Number.isFinite(snapshot.takenAt)) return null;
    if (snapshot.exitStatus && snapshot.exitStatus !== "0") return null;
    const tasks = squeueArrayTaskStates(snapshot.stdout);
    const liveQueue = tasks ? { takenAt: snapshot.takenAt, tasks } : null;
    return liveQueue;
}

const liveQueueSignature = (runs) => runs.map((run) => liveTaskState(run) ?? "").join("\n");

// Takes in a new live queue and redraws the loaded jobs when it changes what
// any of them shows (Running, Lost, Stalled, or its task's state).
function setLiveQueue(liveQueue) {
    const before = liveQueueSignature(_runsInScope);
    _liveQueue = liveQueue;
    if (_activeFilterKey === null || liveQueueSignature(_runsInScope) === before) return;
    markPendingReruns(_runsInScope);
    const filter = parseFilter();
    const isFiltered = isFilterActive(filter);
    _filteredRuns = applyFilter(_runsInScope, filter);
    if (isFiltered && searchedRuns(filter).length === 0) {
        showNoMatches();
    } else {
        rerenderRunsPreservingState();
        initLayoutToggle();
        document.getElementById("error").style.display = "none";
        showResults();
    }
    renderSummary(searchedRuns(filter));
    renderFilterBanner(filter, _runsInScope);
}

function formatSnapshotAge(ms) {
    const minutes = Math.floor(ms / 60000);
    if (!(minutes >= 1)) return "just now";
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 48) return `${hours} h ago`;
    return `${Math.floor(hours / 24)} days ago`;
}

// Terminal text: squeue pads every column, so trailing spaces are dropped, as
// are blank lines before and after. Scanned rather than matched by a regex,
// which would be quadratic on a long run of newlines.
function squeueScreenText(text) {
    const lines = text.split("\n").map((line) => line.trimEnd());
    let start = 0;
    let end = lines.length;
    while (start < end && lines[start] === "") start++;
    while (end > start && lines[end - 1] === "") end--;
    return lines.slice(start, end).join("\n");
}

function renderSqueueStatus(kind, label) {
    return `<span class="squeue-status squeue-status-${kind}">${e(label)}</span>`;
}

// How a SLURM state code is coloured: running, pending, ended badly, or other.
function slurmStateKind(state) {
    if (state === "R") return "running";
    if (state === "PD") return "pending";
    if (["F", "TO", "OOM", "NF", "BF", "DL", "CA", "PR"].includes(state)) return "failed";
    return "other";
}

function renderSlurmState(state, label = state) {
    const name = SLURM_STATE_NAMES[state];
    return `<span class="squeue-st squeue-st-${slurmStateKind(state)}"${name ? ` title="${e(name)}"` : ""}>${e(label)}</span>`;
}

// One chip per state in the title bar, e.g. "R 2" and "PD 1".
function renderSqueueTally(stdout) {
    const summary = summarizeSqueueJobs(stdout);
    if (!summary || summary.states.length === 0) return "";
    const states = summary.states.map(([state, count]) => renderSlurmState(state, `${state} ${count}`)).join("");
    return `<span class="squeue-tally">${states}</span>`;
}

// squeue's output without the jobs named in `hiddenJobNames`, read from the
// NAME column of its table. Output that does not parse as a table with a NAME
// column is returned as it is.
function hideSqueueJobs(stdout, hiddenJobNames) {
    if (!hiddenJobNames || hiddenJobNames.size === 0) return stdout;
    const text = squeueScreenText(stdout ?? "");
    const table = text ? parseSqueueTable(text) : null;
    const nameColumn = table ? table.columns.findIndex(({ label }) => label === "NAME") : -1;
    if (nameColumn < 0) return stdout;
    const lines = text.split("\n").filter((line) => line.trim() !== "");
    const kept = lines.filter((line, index) => index === 0 || !hiddenJobNames.has(table.rows[index - 1][nameColumn]));
    return kept.join("\n");
}

// squeue's fixed-width table as cells. squeue pads every field to its width
// and separates fields by a space, so the columns are the runs of positions
// that are not blank on every line. A column is right-aligned when every
// value in it, header included, ends at its right edge. Null when that does
// not give one column per header word.
function parseSqueueTable(text) {
    const lines = text.split("\n").filter((line) => line.trim() !== "");
    if (lines.length === 0) return null;
    const width = lines.reduce((widest, line) => Math.max(widest, line.length), 0);
    const used = new Array(width).fill(false);
    for (const line of lines) {
        for (let i = 0; i < line.length; i++) if (line[i] !== " ") used[i] = true;
    }
    const spans = [];
    for (let i = 0; i < width; i++) {
        if (!used[i]) continue;
        const start = i;
        while (i < width && used[i]) i++;
        spans.push([start, i]);
    }
    const labels = lines[0].trim().split(/\s+/);
    // A pending reason with spaces, e.g. "(ReqNodeNotAvail, Reserved for
    // maintenance)", leaves blank gaps in the last column, so its spans merge.
    const lastLabel = labels[labels.length - 1];
    if (lastLabel.startsWith("NODELIST")) {
        const reasonStart = lines[0].lastIndexOf(lastLabel);
        const first = spans.findIndex(([start]) => start >= reasonStart);
        if (first >= 0) spans.splice(first, spans.length, [spans[first][0], spans[spans.length - 1][1]]);
    }
    if (spans.length !== labels.length) return null;
    const columns = spans.map(([start, end], index) => ({
        label: labels[index],
        right: lines.every((line) => {
            const cell = line.slice(start, end);
            return cell.trim() === "" || (cell.length === end - start && cell[cell.length - 1] !== " ");
        }),
    }));
    const rows = lines.slice(1).map((line) => spans.map(([start, end]) => line.slice(start, end).trim()));
    return { columns, rows };
}

function renderSqueueTable({ columns, rows }) {
    const stateColumn = columns.findIndex(({ label }) => label === "ST" || label === "STATE");
    const reasonColumn = columns.findIndex(({ label }) => label.startsWith("NODELIST"));
    const numeric = (column) => (column.right ? ' class="squeue-num"' : "");
    const head = columns.map((column) => `<th scope="col"${numeric(column)}>${e(column.label)}</th>`).join("");
    const body = rows
        .map((row) => {
            const cells = row.map((cell, index) => {
                if (index === stateColumn && cell)
                    return `<td${numeric(columns[index])}>${renderSlurmState(cell)}</td>`;
                // A pending job's reason, e.g. "(Priority)", rather than the nodes it runs on.
                if (index === reasonColumn && cell.startsWith("(") && cell.endsWith(")")) {
                    return `<td class="squeue-reason">${e(cell)}</td>`;
                }
                return `<td${numeric(columns[index])}>${e(cell)}</td>`;
            });
            return `<tr>${cells.join("")}</tr>`;
        })
        .join("");
    const empty = `<tr><td class="squeue-empty" colspan="${columns.length}">No jobs in the queue.</td></tr>`;
    return `<table class="squeue-table"><thead><tr>${head}</tr></thead><tbody>${body || empty}</tbody></table>`;
}

// One snapshot's screen: squeue's table (as plain text when it does not parse
// as one), then whatever squeue wrote to stderr and a non-zero exit status.
function renderSqueueOutput(snapshot) {
    let html = "";
    const stdout = squeueScreenText(snapshot.stdout);
    const table = stdout ? parseSqueueTable(stdout) : null;
    if (table) {
        html += renderSqueueTable(table);
    } else if (stdout) {
        const [header, ...rows] = stdout.split("\n");
        const rest = rows.length > 0 ? `\n${e(rows.join("\n"))}` : "";
        html += `<pre class="squeue-text"><span class="squeue-head">${e(header)}</span>${rest}</pre>`;
    }
    const messages = [];
    const stderr = squeueScreenText(snapshot.stderr);
    if (stderr) messages.push(e(stderr));
    if (snapshot.exitStatus && snapshot.exitStatus !== "0") messages.push(`[exit status ${e(snapshot.exitStatus)}]`);
    if (messages.length > 0) html += `<pre class="squeue-text squeue-stderr">${messages.join("\n")}</pre>`;
    return html;
}

// The terminal window around a monitor's output: its title bar (chips, then
// the live/stale/error status, the snapshot's age, its branch) and its screen.
// `snapshot` is undefined until the first load ends, null when no snapshot was
// found, else what fetchLatestMonitorSnapshot returned; `error` is the message
// of the last failed load, if it failed. `renderOutput` draws the snapshot's
// screen and `renderChips` (optional) the chips in the bar.
// `renderWithoutSnapshot`, when given, draws what the screen shows below the
// error or "no snapshots" message (or while connecting): data of the widget's
// own that does not come from the snapshot.
function renderMonitorFrame({
    name,
    snapshot,
    error = null,
    now,
    staleAfterMs,
    renderOutput,
    renderChips = null,
    renderWithoutSnapshot = null,
}) {
    let status;
    let meta = "";
    let body = "";
    if (snapshot) {
        // takenAt is always known: fetchLatestMonitorSnapshot only accepts record names it can date.
        const age = now - snapshot.takenAt;
        const stale = age > staleAfterMs;
        status = renderSqueueStatus(stale ? "stale" : "live", stale ? "stale" : "live");
        const takenAt = new Date(snapshot.takenAt);
        const exact = takenAt.toLocaleString(undefined, {
            year: "numeric",
            month: "short",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit",
            second: "2-digit",
            timeZoneName: "short",
        });
        meta += `<time class="squeue-age" datetime="${e(takenAt.toISOString())}" title="Snapshot taken ${e(exact)}">${e(formatSnapshotAge(age))}</time>`;
        if (error) meta += `<span class="squeue-refresh-failed" title="${e(error)}">refresh failed</span>`;
        meta += `<a class="squeue-source" href="${e(snapshot.sourceUrl)}" target="_blank" rel="noopener">${e(snapshot.branch)} ↗</a>`;
        body = renderOutput(snapshot);
    } else if (error) {
        status = renderSqueueStatus("error", "unavailable");
        body = `<pre class="squeue-text squeue-stderr">${e(error)}</pre>`;
    } else if (snapshot === null) {
        status = renderSqueueStatus("error", "no snapshots");
        body = `<pre class="squeue-text squeue-stderr">No ${e(name)} snapshot found in dandi-compute-global-logs.</pre>`;
    } else {
        status = renderSqueueStatus("connecting", "connecting");
    }
    if (!snapshot && renderWithoutSnapshot) body += renderWithoutSnapshot();

    const chips = snapshot && renderChips ? renderChips(snapshot) : "";
    return `
<div class="squeue-bar">
    <span class="squeue-dots" aria-hidden="true"><span></span><span></span><span></span></span>
    ${chips}
    <span class="squeue-bar-spacer"></span>
    ${status}${meta}
</div>
<div class="squeue-screen" tabindex="0">${body}</div>`;
}

// The squeue monitor. Jobs named in `hiddenJobNames` are left out of the
// table and the tally. With `scheduling`, the scheduling panel follows the
// terminal (see renderSchedulingPanel).
function renderSqueueMonitor(
    { snapshot, error = null } = {},
    now = Date.now(),
    { hiddenJobNames = null, scheduling = false } = {}
) {
    if (snapshot && hiddenJobNames) snapshot = { ...snapshot, stdout: hideSqueueJobs(snapshot.stdout, hiddenJobNames) };
    const frame = renderMonitorFrame({
        name: "squeue",
        snapshot,
        error,
        now,
        staleAfterMs: SQUEUE_STALE_AFTER_MS,
        renderOutput: renderSqueueOutput,
        renderChips: (shown) => renderSqueueTally(shown.stdout),
    });
    const panel = scheduling && snapshot ? renderSchedulingPanel(snapshot) : "";
    return frame + panel;
}

/* ─── Scheduling panel (the Status page, under the squeue terminal) ── */
/* Why pending jobs wait, read from the squeue snapshot and the tables
   launcher/monitor.sh records beside it: the reasons the jobs are pending
   for, what the running jobs hold against each partition's per-user caps,
   the parts each pending job's priority adds up to and this user's
   fair-share, and the limits themselves. */

// What SLURM's pending reasons mean, for the chips' tooltips.
const SLURM_PENDING_REASONS = {
    Priority: "Waiting behind jobs of higher priority.",
    Resources: "Next in line, waiting for nodes to free up.",
    Dependency: "Waiting for a job it depends on to finish.",
    DependencyNeverSatisfied: "A job it depends on failed, so it can never start.",
    BeginTime: "Not allowed to start before its begin time.",
    JobArrayTaskLimit: "The array's own throttle (the %N in its ID) is reached.",
    ReqNodeNotAvail: "The nodes it needs are down, drained or reserved.",
    PartitionTimeLimit: "It asks for more time than the partition allows.",
    QOSMaxMemoryPerUser: "This user's running jobs already hold the most memory the QOS allows one user.",
    QOSMaxCpuPerUserLimit: "This user's running jobs already hold the most CPUs the QOS allows one user.",
    QOSMaxGRESPerUser: "This user's running jobs already hold the most GPUs the QOS allows one user.",
    QOSMaxJobsPerUserLimit: "This user already runs as many jobs as the QOS allows.",
    QOSMaxSubmitJobPerUserLimit: "This user already has as many jobs queued as the QOS allows.",
    QOSMaxNodePerUserLimit: "This user's running jobs already use the most nodes the QOS allows one user.",
    QOSGrpMemLimit: "Every user of the QOS together already holds its memory limit.",
    QOSGrpCpuLimit: "Every user of the QOS together already holds its CPU limit.",
    AssocGrpCpuLimit: "The account already holds its CPU limit.",
    AssocGrpMemLimit: "The account already holds its memory limit.",
    AssocMaxJobsLimit: "The account already runs as many jobs as it may.",
};

// The reason inside a pending job's "(...)" cell, without what follows a comma
// (ReqNodeNotAvail lists the nodes). Null for a running job's node list.
function pendingReason(cell) {
    const text = String(cell ?? "").trim();
    if (!text.startsWith("(")) return null;
    const inner = text.slice(1, text.endsWith(")") ? -1 : undefined);
    const reason = inner.split(",")[0].trim();
    return reason || null;
}

// A size as squeue and sacctmgr print it ("256G", "4000M", "1.5T", "512")
// in GB. A bare number is MB, SLURM's unit. Null when it is not a size.
function parseSlurmMemoryGb(value) {
    const match = /^(\d+(?:\.\d+)?)([KMGTP]?)$/i.exec(String(value ?? "").trim());
    if (!match) return null;
    const scale = { K: 1 / (1024 * 1024), M: 1 / 1024, G: 1, T: 1024, P: 1024 * 1024 }[match[2].toUpperCase() || "M"];
    return Number(match[1]) * scale;
}

function formatGb(gb) {
    if (gb >= 1024) return `${Number((gb / 1024).toFixed(1))} TB`;
    return `${Number(gb.toFixed(gb < 10 ? 1 : 0))} GB`;
}

// A TRES list ("cpu=512,mem=4000G,gres/gpu=8") as { cpu, memGb, gpu, ... }
// for the parts this page reads. Empty for an empty list.
function parseTres(text) {
    const tres = {};
    for (const part of String(text ?? "").split(",")) {
        const [name, value] = part.split("=");
        if (!name || value === undefined) continue;
        if (name === "mem") {
            const gb = parseSlurmMemoryGb(value);
            if (gb !== null) tres.memGb = gb;
        } else if (name === "cpu") tres.cpu = Number(value);
        else if (name === "gres/gpu") tres.gpu = Number(value);
        else if (name === "node") tres.node = Number(value);
    }
    return tres;
}

// "|"-separated tables, separated by blank lines, each with a header line.
// A column is numeric when every one of its non-empty cells is a number.
function parsePipeTables(text) {
    const tables = [];
    for (const block of String(text ?? "").split(/\n\s*\n/)) {
        const lines = block.split("\n").filter((line) => line.trim() !== "");
        if (lines.length < 2 || !lines[0].includes("|")) continue;
        const labels = lines[0].split("|").map((cell) => cell.trim());
        const rows = lines.slice(1).map((line) => {
            const cells = line.split("|").map((cell) => cell.trim());
            return labels.map((_, index) => cells[index] ?? "");
        });
        const columns = labels.map((label, index) => ({
            label,
            right:
                rows.some((row) => row[index] !== "") &&
                rows.every((row) => row[index] === "" || /^-?\d+(\.\d+)?$/.test(row[index])),
        }));
        tables.push({ columns, rows });
    }
    return tables;
}

// A parsed table's rows as objects keyed by upper-cased column label.
function tableRecords({ columns, rows }) {
    return rows.map((row) => Object.fromEntries(columns.map(({ label }, index) => [label.toUpperCase(), row[index]])));
}

// The squeue snapshot's rows as { partition, state, cpus, memGb, qos, reason }.
// Memory is MIN_MEMORY per node times the nodes, or per CPU ("4000Mc") times
// the CPUs. Null when the snapshot does not parse as squeue's table.
function squeueJobs(stdout) {
    const text = squeueScreenText(stdout ?? "");
    const table = text ? parseSqueueTable(text) : null;
    if (!table) return null;
    const column = (test) => table.columns.findIndex(({ label }) => test(label));
    const at = {
        id: column((l) => l === "JOBID"),
        name: column((l) => l === "NAME"),
        partition: column((l) => l === "PARTITION"),
        state: column((l) => l === "ST" || l === "STATE"),
        nodes: column((l) => l === "NODES"),
        // squeue cuts the header to the field's width, so %.2C is headed "CP".
        cpus: column((l) => l === "CPUS" || l === "CP"),
        memory: column((l) => l === "MIN_MEMORY"),
        qos: column((l) => l === "QOS"),
        reason: column((l) => l.startsWith("NODELIST")),
    };
    return table.rows.map((row) => {
        const cell = (key) => (at[key] >= 0 ? row[at[key]] : "");
        const nodes = Number(cell("nodes")) || 1;
        const cpus = Number(cell("cpus")) || 0;
        const memoryCell = cell("memory");
        const perCpu = /c$/i.test(memoryCell);
        const memory = parseSlurmMemoryGb(perCpu ? memoryCell.slice(0, -1) : memoryCell);
        return {
            id: cell("id"),
            name: cell("name"),
            partition: cell("partition"),
            state: cell("state"),
            cpus,
            memGb: memory === null ? null : memory * (perCpu ? cpus : nodes),
            qos: cell("qos"),
            reason: cell("state") === "PD" ? pendingReason(cell("reason")) : null,
        };
    });
}

// Pending rows per reason, most first. A pending job array is one row.
function summarizePendingReasons(jobs) {
    const counts = new Map();
    for (const job of jobs ?? []) {
        if (job.state !== "PD") continue;
        const reason = job.reason ?? "unknown";
        counts.set(reason, (counts.get(reason) ?? 0) + 1);
    }
    return [...counts].sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
}

// limits.txt as { partitions: Map(name → record), qos: Map(name → record) }.
function parseLimits(text) {
    const partitions = new Map();
    const qos = new Map();
    for (const table of parsePipeTables(text)) {
        for (const record of tableRecords(table)) {
            if (record.PARTITION) partitions.set(record.PARTITION, record);
            else if (record.NAME) qos.set(record.NAME, record);
        }
    }
    return { partitions, qos };
}

// Per QOS with a per-user cap (MaxTRESPU), what this user's running jobs hold
// against it and what the pending ones ask for. SLURM counts a job against its
// own QOS and against its partition's QOS, across every partition, so a job
// is counted under each of the two that has a cap. Then the partitions with
// jobs under no capped QOS. { capped: [{ qos, partitions, caps, used, asked }],
// uncapped: [{ partition, used, asked }] }, where caps, used and asked are
// { memGb, cpu }.
function qosUsage(jobs, limits) {
    const capOf = (name) => {
        const tres = parseTres(limits.qos.get(name)?.MAXTRESPU);
        return "memGb" in tres || "cpu" in tres ? tres : null;
    };
    const governing = (job) =>
        [job.qos, limits.partitions.get(job.partition)?.QOS].filter(
            (name, index, all) => name && name !== "N/A" && all.indexOf(name) === index && capOf(name)
        );
    const empty = () => ({ memGb: 0, cpu: 0 });
    const add = (totals, job) => {
        totals.memGb += job.memGb ?? 0;
        totals.cpu += job.cpus ?? 0;
    };
    const capped = new Map();
    const uncapped = new Map();
    for (const job of jobs) {
        if (job.state !== "R" && job.state !== "PD") continue;
        const names = governing(job);
        const targets = names.length > 0 ? names.map((name) => ["qos", name]) : [["partition", job.partition]];
        for (const [type, name] of targets) {
            const into = type === "qos" ? capped : uncapped;
            if (!into.has(name)) into.set(name, { partitions: new Set(), used: empty(), asked: empty() });
            const entry = into.get(name);
            entry.partitions.add(job.partition);
            add(job.state === "R" ? entry.used : entry.asked, job);
        }
    }
    const byName = ([a], [b]) => a.localeCompare(b);
    return {
        capped: [...capped].sort(byName).map(([qos, { partitions, used, asked }]) => ({
            qos,
            partitions: [...partitions].filter(Boolean).sort(),
            caps: capOf(qos),
            used,
            asked,
        })),
        uncapped: [...uncapped]
            .sort(byName)
            .filter(([partition]) => partition)
            .map(([partition, { used, asked }]) => ({ partition, used, asked })),
    };
}

function percentCell(used, cap) {
    return cap > 0 ? `${Math.round((100 * used) / cap)}%` : "";
}

// Memory and CPUs held by running jobs against each QOS's per-user caps, with
// what the pending jobs ask for in the tooltip; then the partitions whose jobs
// no recorded cap holds.
function renderQosUsage(jobs, limits) {
    const { capped, uncapped } = qosUsage(jobs, limits);
    const pendingNote = (asked, format) =>
        asked > 0 ? `Pending jobs ask for ${format(asked)} more.` : "Nothing pending.";
    const parts = [
        { key: "memGb", kind: "memory", format: formatGb },
        { key: "cpu", kind: "CPUs", format: (n) => String(n) },
    ];
    let meters = "";
    for (const { qos, partitions, caps, used, asked } of capped) {
        parts.forEach(({ key, kind, format }, index) => {
            const cap = caps[key];
            meters += renderDiskMeter({
                name: `QOS ${qos}`,
                kind,
                continued: index > 0,
                percentCell: cap ? percentCell(used[key], cap) : "",
                text: cap ? `${format(used[key])} / ${format(cap)}` : `${format(used[key])} / no cap`,
                title: `${pendingNote(asked[key], format)} Jobs in ${partitions.join(", ") || "no partition"}.`,
            });
        });
    }
    for (const { partition, used, asked } of uncapped) {
        parts.forEach(({ key, kind, format }, index) => {
            meters += renderDiskMeter({
                name: partition,
                kind,
                continued: index > 0,
                percentCell: "",
                text: `${format(used[key])} / no per-user cap recorded`,
                title: pendingNote(asked[key], format),
            });
        });
    }
    if (!meters) return "";
    const note = limits.qos.size > 0 ? null : "caps not recorded in this snapshot";
    return `<div class="disk-meters">${renderDiskMetersCaption("Running against per-user caps", note)}${meters}</div>`;
}

function renderPipeTable({ columns, rows }, className = "") {
    const numeric = (column) => (column.right ? ' class="squeue-num"' : "");
    const head = columns.map((column) => `<th scope="col"${numeric(column)}>${e(column.label)}</th>`).join("");
    const body = rows
        .map((row) => `<tr>${row.map((cell, index) => `<td${numeric(columns[index])}>${e(cell)}</td>`).join("")}</tr>`)
        .join("");
    return `<table class="squeue-table sched-table${className ? ` ${className}` : ""}"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

function renderPendingReasons(reasons) {
    if (reasons.length === 0) return `<p class="sched-note">Nothing is pending.</p>`;
    const chips = reasons
        .map(([reason, count]) => {
            const meaning = SLURM_PENDING_REASONS[reason] ?? "See SLURM's squeue documentation for this reason.";
            return `<span class="sched-reason" title="${e(meaning)}">${e(reason)} <span class="sched-count">${count}</span></span>`;
        })
        .join("");
    return `<div class="sched-reasons">${chips}</div>`;
}

// The fair-share line: this user's row of sshare (the one with a user).
function renderFairShare(text) {
    const table = parsePipeTables(text)[0];
    const record = table ? (tableRecords(table).find((row) => row.USER) ?? tableRecords(table)[0]) : null;
    if (!record) return "";
    const facts = [
        ["Fair-share factor", record.FAIRSHARE],
        ["Effective usage", record.EFFECTVUSAGE],
        ["Normalized shares", record.NORMSHARES],
        ["Account", record.ACCOUNT],
    ].filter(([, value]) => value);
    if (facts.length === 0) return "";
    const items = facts
        .map(
            ([label, value]) =>
                `<span class="sched-fact"><span class="sched-fact-label">${e(label)}</span> ${e(value)}</span>`
        )
        .join("");
    return `<div class="sched-facts" title="From sshare. A fair-share factor near 1 means little recent usage against the account's share; near 0, a lot.">${items}</div>`;
}

const median = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const numberCell = (cell) => (/^-?\d+(\.\d+)?$/.test(cell ?? "") ? Number(cell) : null);
const roughly = (n, digits = 2) => Number(n.toPrecision(digits)).toLocaleString("en-US");
const formatPoints = (n) => Math.round(n).toLocaleString("en-US");
const FAIR_SHARE_LOW = 0.1;
const FAIR_SHARE_HIGH = 0.9;

// Where this user stands among the others, from the tables of every user:
// the share of other users with a lower fair-share factor, and the rank of
// the runner's job and of this user's best pending job in each partition (1
// is next in line). Null parts when the tables hold no other user's rows.
function queueStanding(files, jobs, me) {
    const standing = { fairShare: null, runner: null, best: [] };
    const fairShareTable = parsePipeTables(files["fairshare_all.txt"])[0];
    if (fairShareTable && me) {
        const records = tableRecords(fairShareTable);
        const mine = numberCell(records.find((row) => row.USER === me)?.FAIRSHARE);
        const others = records
            .filter((row) => row.USER && row.USER !== me)
            .map((row) => numberCell(row.FAIRSHARE))
            .filter((value) => value !== null);
        if (mine !== null && others.length > 0) {
            const below = others.filter((value) => value < mine).length;
            standing.fairShare = { users: others.length, percentile: (100 * below) / others.length };
        }
    }
    const priorityTable = parsePipeTables(files["priority_all.txt"])[0];
    if (priorityTable) {
        // A pending job array is 28331361_[5-1000%10] in squeue and 28331361 in sprio.
        const jobId = (job) => job.id.split("_")[0];
        const myIds = new Set(jobs.filter((job) => job.id).map(jobId));
        const rows = tableRecords(priorityTable)
            .map((row) => ({ id: row.JOBID, partition: row.PARTITION, priority: numberCell(row.PRIORITY) }))
            .filter((row) => row.partition && row.priority !== null);
        if (rows.some((row) => !myIds.has(row.id))) {
            const runnerJob = jobs.find((job) => job.state === "PD" && SQUEUE_INFRASTRUCTURE_JOB_NAMES.has(job.name));
            const partitions = [...new Set(rows.map((row) => row.partition))].sort();
            for (const partition of partitions) {
                const members = rows.filter((row) => row.partition === partition);
                const rank = (priority) => 1 + members.filter((row) => row.priority > priority).length;
                const mine = members.filter((row) => myIds.has(row.id));
                if (mine.length > 0) {
                    const best = Math.max(...mine.map((row) => row.priority));
                    standing.best.push({ partition, rank: rank(best), of: members.length });
                }
                const runner = runnerJob && members.find((row) => row.id === jobId(runnerJob));
                if (runner && (!standing.runner || rank(runner.priority) < standing.runner.rank)) {
                    standing.runner = { partition, rank: rank(runner.priority), of: members.length };
                }
            }
        }
    }
    return standing;
}

// The fair-share figures in plain language, one sentence per item, computed
// from the snapshot's sshare and sprio tables. Empty without this user's
// fair-share factor.
function explainFairShare(files, jobs) {
    const table = parsePipeTables(files["fairshare.txt"])[0];
    const record = table ? (tableRecords(table).find((row) => row.USER) ?? tableRecords(table)[0]) : null;
    const factor = numberCell(record?.FAIRSHARE);
    if (factor === null) return [];
    const sentences = [`Our fair-share factor is ~${roughly(factor)} on a 0–1 scale (1 = little recent usage).`];
    const shares = numberCell(record.NORMSHARES);
    const usage = numberCell(record.EFFECTVUSAGE);
    const account = record.ACCOUNT || "our account";
    if (shares > 0 && usage !== null) {
        const ratio = usage / shares;
        const used =
            ratio >= 1.5 ? `about ${roughly(ratio)}× that share` : `about ${Math.round(100 * ratio)}% of that share`;
        const whom = shares < 0.01 ? `We're one of many users in ${account}` : `We're a user of ${account}`;
        sentences.push(`${whom} (normalized share ${shares}) and used ${used} (effective usage ${usage}).`);
    }

    const priorityRecords = tableRecords(parsePipeTables(files["priority.txt"])[0] ?? { columns: [], rows: [] });
    const points = priorityRecords.map((row) => numberCell(row.FAIRSHARE)).filter((value) => value !== null);
    if (points.length > 0 && factor > 0) {
        const typical = median(points);
        sentences.push(
            `In sprio, fair-share adds ~${formatPoints(typical)} points against a maximum of roughly ${roughly(typical / factor)} (derived: points ÷ factor).`
        );
    }
    const partitionFactors = new Map();
    for (const row of priorityRecords) {
        const value = numberCell(row.PARTITION_FACTOR);
        if (row.PARTITION && value !== null) {
            partitionFactors.set(row.PARTITION, [...(partitionFactors.get(row.PARTITION) ?? []), value]);
        }
    }
    if (partitionFactors.size > 0) {
        const list = [...partitionFactors]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([partition, values]) => `${formatPoints(median(values))} on ${partition}`)
            .join("; ");
        const where =
            factor < FAIR_SHARE_LOW
                ? "ours is close to the minimum"
                : factor > FAIR_SHARE_HIGH
                  ? "ours is close to the maximum"
                  : `ours is ${roughly(factor)} of the way to the maximum`;
        sentences.push(
            `The partition factor (${list}) is the same for everyone in a partition, so fair-share is what separates us from other users, and ${where}.`
        );
    }

    const standing = queueStanding(files, jobs, record.USER);
    if (standing.fairShare) {
        const { users, percentile } = standing.fairShare;
        sentences.push(
            `Among ${users.toLocaleString("en-US")} other users of ${account} with recent usage, ours is higher than ${Math.round(percentile)}% of theirs.`
        );
    }
    if (standing.runner) {
        const { partition, rank, of } = standing.runner;
        sentences.push(`The runner's own job is pending at rank ${rank} of ${of} in ${partition}.`);
    }
    for (const { partition, rank, of } of standing.best) {
        sentences.push(`Our highest-priority pending job in ${partition} ranks ${rank} of ${of}.`);
    }
    return sentences;
}

function renderFairShareExplanation(files, jobs) {
    const sentences = explainFairShare(files, jobs);
    return sentences.length > 0 ? `<p class="sched-explain">${e(sentences.join(" "))}</p>` : "";
}

const renderSchedulingCaption = (title, note = null) =>
    `<div class="sched-caption"><span>${e(title)}</span>${note ? `<span class="sched-caption-note">${e(note)}</span>` : ""}</div>`;

function renderSchedulingPanel(snapshot) {
    const jobs = squeueJobs(snapshot.stdout);
    if (!jobs) return "";
    const files = snapshot.files ?? {};
    const limits = parseLimits(files["limits.txt"]);
    let html = renderSchedulingCaption("Why jobs are pending");
    html += renderPendingReasons(summarizePendingReasons(jobs));
    html += renderQosUsage(jobs, limits);

    const priority = parsePipeTables(files["priority.txt"])[0];
    const fairShare = renderFairShare(files["fairshare.txt"]);
    if (priority || fairShare) {
        html += renderSchedulingCaption(
            "Priority of pending jobs",
            "sprio: the weighted parts each job's priority adds up to"
        );
        html += fairShare;
        html += renderFairShareExplanation(files, jobs);
        if (priority) html += renderPipeTable(priority);
    }
    if (limits.partitions.size > 0 || limits.qos.size > 0) {
        const tables = parsePipeTables(files["limits.txt"])
            .map((table) => renderPipeTable(table))
            .join("");
        html += `<details class="sched-limits"><summary>Partition and QOS limits</summary>${tables}</details>`;
    }
    const reservations = parsePipeTables(files["reservations.txt"])[0];
    if (reservations) {
        html += renderSchedulingCaption("Reservations", "nodes held back, e.g. for maintenance");
        html += renderPipeTable(reservations);
    }
    return `<div class="sched-panel" aria-label="Scheduling details">${html}</div>`;
}

/* ─── Disk usage monitor (the Status page) ──────────────────── */

// How full a filesystem is, from its Use% cell ("23%"); null when the cell is
// not a percentage.
function parseUsePercent(cell) {
    const match = /^(\d+(?:\.\d+)?)%$/.exec((cell ?? "").trim());
    return match ? Number(match[1]) : null;
}

// How a usage percentage is coloured: fine, a warning, or critical.
function diskUsageKind(percent) {
    if (percent === null || !Number.isFinite(percent)) return "unknown";
    if (percent >= DISK_CRITICAL_PERCENT) return "critical";
    if (percent >= DISK_WARN_PERCENT) return "warn";
    return "ok";
}

function renderUsePercent(cell) {
    const percent = parseUsePercent(cell);
    if (percent === null) return e(cell);
    const kind = diskUsageKind(percent);
    const label = {
        ok: "under " + DISK_WARN_PERCENT + "% full",
        warn: "over " + DISK_WARN_PERCENT + "% full",
        critical: "over " + DISK_CRITICAL_PERCENT + "% full",
    }[kind];
    return `<span class="disk-pct disk-pct-${kind}" title="${e(label)}">${e(cell)}</span>`;
}

// ORCD's quota report (~/orcd/.quota, shown at login): a "QUOTA REPORT" title,
// a header of seven "|"-separated cells, a dashed rule, one row per space
// (HOME, SCRATCH, POOL) with its usage, limit and % used in GB, then in files,
// and a "Last updated: ..." line. { header, rows: [{ space, cells }], updated },
// where `cells` are the row's seven cells and `updated` the time after "Last
// updated:" (null without that line); null when `text` is not such a report.
// Read line by line, without regexes that could backtrack.
const QUOTA_REPORT_COLUMNS = 7;
const QUOTA_UPDATED_PREFIX = "Last updated:";
const splitQuotaCells = (line) => line.split("|").map((cell) => cell.trim());
function parseQuotaReport(text) {
    const lines = String(text ?? "")
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line !== "");
    const headerIndex = lines.findIndex((line) => line.includes("|") && splitQuotaCells(line)[0] === "Space");
    if (headerIndex < 0) return null;
    const header = splitQuotaCells(lines[headerIndex]);
    if (header.length !== QUOTA_REPORT_COLUMNS) return null;
    const rows = [];
    let updated = null;
    for (const line of lines.slice(headerIndex + 1)) {
        // The rule under the header, e.g. "---------+--------".
        if (line.replace(/[-+]/g, "") === "") continue;
        if (line.startsWith(QUOTA_UPDATED_PREFIX)) {
            updated = line.slice(QUOTA_UPDATED_PREFIX.length).trim() || null;
            continue;
        }
        const cells = splitQuotaCells(line);
        if (cells.length !== QUOTA_REPORT_COLUMNS) return null;
        rows.push({ space: cells[0], cells });
    }
    return rows.length > 0 ? { header, rows, updated } : null;
}

// A quota report's "% Used" cell ("70.36") as a percentage; null when it is not a number.
function parseQuotaPercent(cell) {
    return parseUsePercent(`${cell}%`);
}

// One row of the disk meters: the name (and, for a quota, "space" or "files"),
// a bar as full as `percentCell` ("70.36%") says, the usage as text and the
// percentage, coloured by how full. A `continued` row carries on the space
// above it (its files under its space), so its name is left blank.
function renderDiskMeter({ name, kind = null, continued = false, percentCell, text, title = null }) {
    const percent = parseUsePercent(percentCell);
    const usage = diskUsageKind(percent);
    const label = kind
        ? `<span class="disk-meter-name">${continued ? "" : e(name)}</span><span class="disk-meter-kind">${e(kind)}</span>`
        : `<span class="disk-meter-name disk-meter-name-wide">${e(name)}</span>`;
    const fill =
        percent === null
            ? ""
            : `<span class="disk-meter-fill" style="width: ${Math.max(0, Math.min(100, percent))}%"></span>`;
    const meter =
        percent === null
            ? ""
            : ` role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${e(percent)}" aria-label="${e(kind ? `${name} ${kind}` : name)}: ${e(percentCell)} used"`;
    return `<div class="disk-meter disk-meter-${usage}${continued ? " disk-meter-continued" : ""}"${title ? ` title="${e(title)}"` : ""}><span class="disk-meter-label">${label}</span><span class="disk-meter-bar"${meter}>${fill}</span><span class="disk-meter-text">${e(text)}</span>${renderUsePercent(percentCell)}</div>`;
}

// The title row above a group of meters, with a note (e.g. when it was updated) at its right.
const renderDiskMetersCaption = (title, note = null) =>
    `<div class="disk-meters-caption"><span>${e(title)}</span>${note ? `<span class="disk-meters-note">${e(note)}</span>` : ""}</div>`;

// The df table's filesystems as meters: the mount point, then used / size,
// with what is left in the tooltip. When the table also has df's inode
// columns, each filesystem gets a second meter for its number of files, as a
// quota does. Null when the table lacks the space columns or has no rows.
function renderDfMeters({ columns, rows }) {
    const column = (label) => columns.findIndex((c) => c.label === label);
    const [mount, size, used, avail, pcent] = ["Mounted", "Size", "Used", "Avail", "Use%"].map(column);
    if ([mount, size, used, pcent].some((index) => index < 0) || rows.length === 0) return null;
    const [inodes, iused, ifree, ipcent] = ["Inodes", "IUsed", "IFree", "IUse%"].map(column);
    const hasInodes = [inodes, iused, ipcent].every((index) => index >= 0);
    const meters = rows.map((row) => {
        const space = renderDiskMeter({
            name: row[mount],
            kind: hasInodes ? "space" : null,
            percentCell: row[pcent],
            text: `${row[used]} / ${row[size]}`,
            title: avail >= 0 ? `${row[avail]} available` : null,
        });
        if (!hasInodes) return space;
        const files = renderDiskMeter({
            name: row[mount],
            kind: "files",
            continued: true,
            percentCell: row[ipcent],
            text: `${row[iused]} / ${row[inodes]}`,
            title: ifree >= 0 ? `${row[ifree]} files available` : null,
        });
        return space + files;
    });
    return renderDiskMetersCaption("Filesystems") + meters.join("");
}

// DANDI Compute keeps nothing in these spaces, so their meters would only be noise.
const QUOTA_HIDDEN_SPACES = new Set(["SCRATCH", "POOL"]);

// The quota report as meters: per space not hidden, one for its space and one
// for its number of files, with when ORCD last updated the report. Empty when
// every space is hidden.
function renderQuotaMeters({ header, rows, updated }) {
    const shownRows = rows.filter(({ space }) => !QUOTA_HIDDEN_SPACES.has(space));
    if (shownRows.length === 0) return "";
    // "Usage (GB)" → "GB".
    const unitStart = header[1].indexOf("(");
    const unit = unitStart >= 0 && header[1].endsWith(")") ? header[1].slice(unitStart + 1, -1) : "";
    const percentCell = (cell) => (parseQuotaPercent(cell) === null ? cell : `${cell}%`);
    const meters = shownRows.map(({ space, cells }) => {
        const [, used, limit, spacePercent, files, filesLimit, filesPercent] = cells;
        return (
            renderDiskMeter({
                name: space,
                kind: "space",
                percentCell: percentCell(spacePercent),
                text: `${used} / ${limit}${unit ? ` ${unit}` : ""}`,
            }) +
            renderDiskMeter({
                name: space,
                kind: "files",
                continued: true,
                percentCell: percentCell(filesPercent),
                text: `${files} / ${filesLimit}`,
            })
        );
    });
    return renderDiskMetersCaption("Quota", updated ? `updated ${updated}` : null) + meters.join("");
}

// A table of the disk snapshot (the du line when there was no quota report),
// its Use% column coloured by how full.
function renderDiskTable({ columns, rows }) {
    const percentColumn = columns.findIndex(({ label }) => label === "Use%");
    const numeric = (column) => (column.right ? ' class="squeue-num"' : "");
    const head = columns.map((column) => `<th scope="col"${numeric(column)}>${e(column.label)}</th>`).join("");
    const body = rows
        .map((row) => {
            const cells = row.map((cell, index) => {
                const content = index === percentColumn ? renderUsePercent(cell) : e(cell);
                return `<td${numeric(columns[index])}>${content}</td>`;
            });
            return `<tr>${cells.join("")}</tr>`;
        })
        .join("");
    return `<table class="squeue-table disk-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

// Which partition each blob head (the first hex digit of a content ID) belongs
// on comes from the S3 backup's spec in dandi-compute-core. What each head should take there comes
// from its daily dashboard job: the head's size in the bucket, and how many of
// its directories each partition holds (a listing, never a walk of the files).
// So the section shows what usage should be and flags where practice differs.
const PARTITIONS_SPEC_URL =
    "https://raw.githubusercontent.com/dandi-compute/dandi-compute-core/main/src/dandi_compute_code/backup/partitions.json";
const PARTITIONS_SPEC_SOURCE_URL =
    "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/backup/partitions.json";
const BLOB_HEADS_URL = `${GLOBAL_LOGS_RAW_BASE}/backup-status/data/blob_heads.json`;
const BLOB_HEADS_SOURCE_URL =
    "https://github.com/dandi-compute/dandi-compute-global-logs/blob/backup-status/data/blob_heads.json";
const BLOB_HEADS_TITLE = "Blob heads";
const HEX_DIGITS = "0123456789abcdef";
const isBlobHead = (value) => typeof value === "string" && value.length === 1 && HEX_DIGITS.includes(value);
const blobHeadCount = (value) => (Number.isFinite(value) && value >= 0 ? value : null);

async function fetchBlobHeadsJson(url) {
    const resp = await cachedFetch(url);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const json = await resp.json();
    return json;
}

const isPartitionsSpec = (spec) =>
    Array.isArray(spec?.partitions) && spec.partitions.length > 0 && !!spec.blobs && typeof spec.blobs === "object";
const isBlobHeadsData = (data) => Array.isArray(data?.heads);

// The spec and the per-head data as { spec, data }, or { error } naming what
// could not be loaded. Never throws, so a failure stays inside the section.
async function fetchBlobHeads() {
    const [spec, data] = await Promise.allSettled([
        fetchBlobHeadsJson(PARTITIONS_SPEC_URL),
        fetchBlobHeadsJson(BLOB_HEADS_URL),
    ]);
    const why = (result, valid) =>
        result.status === "rejected" ? result.reason?.message || String(result.reason) : valid ? null : "unreadable";
    const failures = [
        [why(spec, isPartitionsSpec(spec.value)), "partitions.json"],
        [why(data, isBlobHeadsData(data.value)), "blob_heads.json"],
    ]
        .filter(([reason]) => reason)
        .map(([reason, name]) => `${name} (${reason})`);
    const loaded =
        failures.length > 0
            ? { error: `Could not load ${failures.join(" or ")}.` }
            : { spec: spec.value, data: data.value, error: null };
    return loaded;
}

// The size and use of each partition, from df when the disk snapshot lists it
// (it is newer), else from blob_heads.json; then each head where the spec puts
// it (or, for a head in `moved`, on the other partition) with what it takes in
// the bucket and where its directories actually are.
function planBlobHeads(spec, data, dfTable, moved = new Set()) {
    const partitionNames = spec.partitions.map(String);
    const measured = new Map(data.heads.filter((row) => isBlobHead(row?.head)).map((row) => [row.head, row]));
    const heads = Object.keys(spec.blobs)
        .filter(isBlobHead)
        .sort()
        .map((head) => {
            const assigned = String(spec.blobs[head]);
            const row = measured.get(head);
            const subdirectories = row?.subdirectories ?? {};
            const dirs = (partition) => blobHeadCount(subdirectories[partition]) ?? 0;
            const target = partitionNames.find((partition) => partition !== assigned) ?? null;
            const isMoved = target !== null && moved.has(head);
            return {
                head,
                assigned,
                measuredAs: typeof row?.partition === "string" ? row.partition : null,
                bytes: blobHeadCount(row?.remote_bytes),
                objects: blobHeadCount(row?.remote_objects),
                measured: !!row,
                missing: !!row && dirs(assigned) === 0,
                strays: partitionNames
                    .filter((partition) => partition !== assigned && dirs(partition) > 0)
                    .map((partition) => ({ partition, dirs: dirs(partition) })),
                target,
                moved: isMoved,
                projected: isMoved ? target : assigned,
            };
        });

    const column = (label) => (dfTable ? dfTable.columns.findIndex((c) => c.label === label) : -1);
    const [mount, sizeColumn, usedColumn] = ["Mounted", "Size", "Used"].map(column);
    const sum = (list) => list.reduce((total, { bytes }) => total + (bytes ?? 0), 0);
    const partitions = partitionNames.map((partition) => {
        const row =
            mount >= 0 ? dfTable.rows.find((r) => r[mount] === partition || r[mount].endsWith(`/${partition}`)) : null;
        const reported = data.partitions?.[partition] ?? {};
        const size =
            (row && sizeColumn >= 0 ? parseDfSize(row[sizeColumn]) : null) ?? blobHeadCount(reported.size_bytes);
        const used =
            (row && usedColumn >= 0 ? parseDfSize(row[usedColumn]) : null) ?? blobHeadCount(reported.used_bytes);
        const expected = sum(heads.filter((h) => h.assigned === partition));
        const placed = heads.filter((h) => h.projected === partition);
        const projected = sum(placed);
        // What is not the spec's blobs (other files, stray copies) stays put when heads move.
        const other = used === null ? null : Math.max(0, used - expected);
        const unfinished = used !== null && expected > used ? expected - used : null;
        const filled = projected + (other ?? 0);
        return {
            partition,
            size,
            used,
            expected,
            projected,
            changed: heads.some((h) => h.moved && (h.assigned === partition || h.target === partition)),
            heads: placed,
            other,
            unfinished,
            free: size === null ? null : size - filled,
            percent: size ? (filled / size) * 100 : null,
        };
    });
    const plan = { partitions, heads };
    return plan;
}

// A size as `df -h` prints it ("968T", "1.5P", "0"), in bytes; null otherwise.
const DF_SIZE_POWERS = { "": 0, K: 1, M: 2, G: 3, T: 4, P: 5, E: 6 };
function parseDfSize(cell) {
    const match = /^(\d+(?:\.\d+)?)([KMGTPE]?)$/.exec((cell ?? "").trim());
    if (!match) return null;
    const bytes = Number(match[1]) * 1024 ** DF_SIZE_POWERS[match[2]];
    return bytes;
}

// Bytes the way `df -h` shows them, so the blob heads read like the filesystems: "12T", "1.5P".
function formatDfSize(bytes) {
    if (bytes === null || !Number.isFinite(bytes)) return "?";
    const units = ["", "K", "M", "G", "T", "P", "E"];
    let value = bytes;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
        value /= 1024;
        unit++;
    }
    const digits = value < 10 && unit > 0 ? 1 : 0;
    const formatted = `${value.toFixed(digits)}${units[unit]}`;
    return formatted;
}

const formatShare = (bytes, size) => (bytes === null || !size ? "" : `${((bytes / size) * 100).toFixed(1)}%`);

// Each head keeps its own color on every bar and in the table.
const blobHeadColor = (head) => `hsl(${(parseInt(head, 16) || 0) * 22.5} 55% 55%)`;

// A head's placement on disk against the spec, as a colored label.
function renderBlobHeadPlacement({ measured, missing, strays }) {
    if (!measured) return `<span class="disk-pct disk-pct-unknown">not measured</span>`;
    const also = strays.map(({ partition, dirs }) => `also on ${partition} (${dirs} dir${dirs === 1 ? "" : "s"})`);
    const [kind, label] = missing
        ? ["critical", ["missing", ...also].join("; ")]
        : also.length > 0
          ? ["warn", `misplaced: ${also.join("; ")}`]
          : ["ok", "ok"];
    return `<span class="disk-pct disk-pct-${kind}">${e(label)}</span>`;
}

// A head as a button that moves it to the other partition, or back.
function renderBlobHeadToggle({ head, assigned, target, moved }, place, attributes, content) {
    if (target === null) return `<span ${attributes}>${content}</span>`;
    const action = moved ? `Move head ${head} back to ${assigned}` : `Move head ${head} to ${target}`;
    return `<button type="button" ${attributes} data-blob-head="${e(head)}" data-blob-head-place="${place}" aria-pressed="${moved}" aria-label="${e(action)}">${content}</button>`;
}

function renderBlobHeadsBar(partition) {
    const { partition: name, size, other, heads, unfinished, free, percent, changed } = partition;
    const blobsLabel = changed ? "projected blobs" : "expected blobs";
    const summary = [
        `${blobsLabel} ${formatDfSize(partition.projected)}`,
        other === null ? null : `other ${formatDfSize(other)}`,
        free === null ? null : free < 0 ? `over by ${formatDfSize(-free)}` : `free ${formatDfSize(free)}`,
        size === null ? "size unknown" : `of ${formatDfSize(size)}`,
    ]
        .filter(Boolean)
        .join(" · ");
    const percentCell = percent === null ? "" : renderUsePercent(`${Math.round(percent)}%`);
    const note = unfinished
        ? `<span class="blob-heads-unfinished">expected blobs exceed what df says is used by ${e(formatDfSize(unfinished))}: the backup has not finished</span>`
        : "";
    let bar = "";
    if (size) {
        const width = (bytes) => `${Math.max(0, Math.min(100, (bytes / size) * 100))}%`;
        const segments = heads
            .filter(({ bytes }) => bytes)
            .map((h) => {
                const title = `Head ${h.head}: ${formatDfSize(h.bytes)}, ${formatShare(h.bytes, size)} of ${name}${h.moved ? `, moved from ${h.assigned}` : ""}`;
                const attributes = `class="blob-head-segment${h.moved ? " blob-head-moved" : ""}" style="width: ${width(h.bytes)}; background: ${blobHeadColor(h.head)}" title="${e(title)}"`;
                return renderBlobHeadToggle(h, "bar", attributes, e(h.head));
            })
            .join("");
        const otherSegment = other
            ? `<span class="blob-head-segment blob-head-other" style="width: ${width(other)}" role="img" aria-label="${e(`other ${formatDfSize(other)}`)}" title="${e(`Not the spec's blobs on ${name}: ${formatDfSize(other)}, ${formatShare(other, size)}`)}"></span>`
            : "";
        const label = `${name}: ${summary}${percent === null ? "" : `, ${Math.round(percent)}% full`}`;
        bar = `<span class="blob-heads-bar" role="group" aria-label="${e(label)}">${segments}${otherSegment}</span>`;
    }
    return `<div class="blob-heads-row${changed ? " blob-heads-row-changed" : ""}"><span class="disk-meter-name">${e(name)}</span>${bar}<span class="disk-meter-text">${e(summary)}</span>${percentCell}${note}</div>`;
}

function renderBlobHeadsTable({ partitions, heads }) {
    const sizes = partitions.map(({ partition, size }) => ({ partition, size }));
    const shareHeaders = sizes.map(({ partition }) => `<th scope="col" class="squeue-num">% of ${e(partition)}</th>`);
    const header = `<th scope="col">Head</th><th scope="col">Assigned</th><th scope="col" class="squeue-num">Bucket size</th><th scope="col" class="squeue-num">Objects</th>${shareHeaders.join("")}<th scope="col">Placement</th>`;
    const body = heads
        .map((h) => {
            const toggle = renderBlobHeadToggle(
                h,
                "row",
                `class="blob-head-toggle${h.moved ? " blob-head-moved" : ""}"`,
                `<span class="blob-head-swatch" style="background: ${blobHeadColor(h.head)}"></span>${e(h.head)}`
            );
            const notes = [];
            if (h.moved) notes.push(`→ ${h.target}`);
            if (h.measuredAs && h.measuredAs !== h.assigned) notes.push(`measured as ${h.measuredAs}`);
            const assigned = `${e(h.assigned)}${notes.map((note) => ` <span class="blob-heads-note">${e(note)}</span>`).join("")}`;
            const shares = sizes.map(({ partition, size }) => {
                const share = formatShare(h.bytes, size);
                return `<td class="squeue-num${partition === h.projected ? "" : " blob-heads-elsewhere"}">${e(share)}</td>`;
            });
            const objects = h.objects === null ? "?" : h.objects.toLocaleString("en-US");
            return `<tr${h.moved ? ' class="blob-heads-moved-row"' : ""}><td>${toggle}</td><td>${assigned}</td><td class="squeue-num">${e(formatDfSize(h.bytes))}</td><td class="squeue-num">${e(objects)}</td>${shares.join("")}<td>${renderBlobHeadPlacement(h)}</td></tr>`;
        })
        .join("");
    return `<div class="blob-heads-table-scroll"><table class="squeue-table disk-table blob-heads-table"><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function formatBlobHeadsUpdated(updated) {
    const time = Date.parse(updated);
    if (!Number.isFinite(time)) return null;
    const date = new Date(time);
    const label = date.toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZoneName: "short",
    });
    return `<time datetime="${e(date.toISOString())}">updated ${e(label)}</time>`;
}

// The Blob heads section: per partition, a bar of its size split into the
// heads the spec puts there (at their size in the bucket), what df says is
// used beyond them, and what is free; then every head with its share of each
// partition and whether its directories are where the spec says. Selecting a
// head moves it to the other partition to plan a change, and reset undoes it.
// `blobHeads` is undefined while loading, else what fetchBlobHeads returned.
function renderBlobHeads(blobHeads, dfTable, moved = new Set()) {
    const sources = `<a class="squeue-source" href="${e(PARTITIONS_SPEC_SOURCE_URL)}" target="_blank" rel="noopener">spec ↗</a> <a class="squeue-source" href="${e(BLOB_HEADS_SOURCE_URL)}" target="_blank" rel="noopener">sizes ↗</a>`;
    const caption = (note) =>
        `<div class="disk-meters-caption"><span>${e(BLOB_HEADS_TITLE)}</span><span class="disk-meters-note">${note}</span></div>`;
    if (!blobHeads?.spec) {
        const message = blobHeads?.error ?? "Loading the partitions spec and the bucket sizes…";
        return `<div class="blob-heads">${caption(sources)}<p class="blob-heads-message">${e(message)}</p></div>`;
    }
    const plan = planBlobHeads(blobHeads.spec, blobHeads.data, dfTable, moved);
    const movedCount = plan.heads.filter((h) => h.moved).length;
    const reset =
        movedCount > 0
            ? `<button type="button" class="blob-heads-reset" data-blob-heads-reset>reset ${movedCount} moved head${movedCount === 1 ? "" : "s"}</button>`
            : "";
    const updated = formatBlobHeadsUpdated(blobHeads.data.updated);
    const failed = blobHeads.error
        ? `<span class="squeue-refresh-failed" title="${e(blobHeads.error)}">refresh failed</span>`
        : "";
    const note = [reset, updated, failed, sources].filter(Boolean).join(" ");
    const hint = `<p class="blob-heads-hint">${movedCount > 0 ? "What-if: the bars show the moved heads (outlined) on their new partition." : "Select a head to see the partitions with it moved."}</p>`;
    const bars = `<div class="blob-heads-bars">${plan.partitions.map(renderBlobHeadsBar).join("")}</div>`;
    const html = `<div class="blob-heads">${caption(note)}${hint}${bars}${renderBlobHeadsTable(plan)}</div>`;
    return html;
}

// The heads moved on the Status page, kept only as long as the widget is.
function createBlobHeadMoves() {
    const moved = new Set();
    // Toggles the head (or resets) a click landed on; returns the selector of
    // the control to focus once redrawn, or null when the click was elsewhere.
    function handleClick(event) {
        const control = event.target?.closest?.("[data-blob-head], [data-blob-heads-reset]");
        if (!control) return null;
        if (control.hasAttribute("data-blob-heads-reset")) {
            moved.clear();
            return '[data-blob-head-place="row"]';
        }
        const head = control.getAttribute("data-blob-head");
        const place = control.getAttribute("data-blob-head-place");
        if (!isBlobHead(head) || (place !== "bar" && place !== "row")) return null;
        if (moved.has(head)) moved.delete(head);
        else moved.add(head);
        return `[data-blob-head="${head}"][data-blob-head-place="${place}"]`;
    }
    return { moved, handleClick, reset: () => moved.clear() };
}

// The disk snapshot's screen, from each blank-line-separated block of its
// output: the df table's filesystems and the quota report as meters (one grid,
// so their bars line up), any other table (the du line when there was no
// quota report) as a table, and anything else as plain text. Then the Blob
// heads section, drawn against the df table's filesystems.
function renderDiskOutput(snapshot, blobHeads = undefined, movedHeads = new Set()) {
    let html = "";
    let meters = "";
    const flushMeters = () => {
        if (meters) html += `<div class="disk-meters">${meters}</div>`;
        meters = "";
    };
    const stdout = squeueScreenText(snapshot.stdout);
    const blocks = stdout ? stdout.split(/\n{2,}/) : [];
    let dfTable = null;
    for (const block of blocks) {
        const quota = parseQuotaReport(block);
        if (quota) {
            meters += renderQuotaMeters(quota);
            continue;
        }
        // A lone line (an error message) is text, not a header without rows.
        const table = block.includes("\n") ? parseSqueueTable(block) : null;
        const dfMeters = table ? renderDfMeters(table) : null;
        if (dfMeters) {
            dfTable ??= table;
            meters += dfMeters;
            continue;
        }
        flushMeters();
        html += table ? renderDiskTable(table) : `<pre class="squeue-text">${e(block)}</pre>`;
    }
    flushMeters();
    html += renderBlobHeads(blobHeads, dfTable, movedHeads);
    const messages = [];
    const stderr = squeueScreenText(snapshot.stderr);
    if (stderr) messages.push(e(stderr));
    if (snapshot.exitStatus && snapshot.exitStatus !== "0") messages.push(`[exit status ${e(snapshot.exitStatus)}]`);
    if (messages.length > 0) html += `<pre class="squeue-text squeue-stderr">${messages.join("\n")}</pre>`;
    return html;
}

function renderDiskChip(label, percentCell, title) {
    const kind = diskUsageKind(parseUsePercent(percentCell));
    return `<span class="disk-pct disk-pct-${kind}" title="${e(title)}">${e(label)} ${e(percentCell)}</span>`;
}

// Chips in the title bar: per filesystem of the df table, its mount point and
// how full it is, and how full its inodes are when the table has them; then
// how full the home directory's quota is, on space and on files.
function renderDiskChips(snapshot) {
    const stdout = squeueScreenText(snapshot.stdout);
    const blocks = stdout ? stdout.split(/\n{2,}/) : [];
    const chips = [];
    const table = blocks.length > 0 && !parseQuotaReport(blocks[0]) ? parseSqueueTable(blocks[0]) : null;
    const column = (label) => (table ? table.columns.findIndex((c) => c.label === label) : -1);
    const [mountColumn, percentColumn, inodesColumn, iusedColumn, ipercentColumn] = [
        "Mounted",
        "Use%",
        "Inodes",
        "IUsed",
        "IUse%",
    ].map(column);
    if (mountColumn >= 0 && percentColumn >= 0) {
        for (const row of table.rows) {
            const mount = row[mountColumn];
            if (parseUsePercent(row[percentColumn]) !== null) {
                chips.push(renderDiskChip(mount, row[percentColumn], mount));
            }
            if (ipercentColumn >= 0 && parseUsePercent(row[ipercentColumn]) !== null) {
                const title =
                    inodesColumn >= 0 && iusedColumn >= 0
                        ? `${mount}: ${row[iusedColumn]} of ${row[inodesColumn]} files`
                        : mount;
                chips.push(renderDiskChip(`${mount} files`, row[ipercentColumn], title));
            }
        }
    }
    const quota = blocks.map(parseQuotaReport).find(Boolean);
    const home = quota?.rows.find(({ space }) => space === "HOME");
    if (home) {
        const [, used, limit, spacePercent, files, filesLimit, filesPercent] = home.cells;
        if (parseQuotaPercent(spacePercent) !== null) {
            chips.push(renderDiskChip("home", `${spacePercent}%`, `Home directory: ${used} of ${limit} GB`));
        }
        if (parseQuotaPercent(filesPercent) !== null) {
            chips.push(
                renderDiskChip("home files", `${filesPercent}%`, `Home directory: ${files} of ${filesLimit} files`)
            );
        }
    }
    return chips.length > 0 ? `<span class="squeue-tally">${chips.join("")}</span>` : "";
}

// `extra` is the Blob heads section's data (see fetchBlobHeads) and
// `movedHeads` the heads moved to plan a change.
function renderDiskMonitor({ snapshot, error = null, extra = undefined } = {}, now = Date.now(), { movedHeads } = {}) {
    return renderMonitorFrame({
        name: "disk",
        snapshot,
        error,
        now,
        staleAfterMs: DISK_STALE_AFTER_MS,
        renderOutput: (shown) => renderDiskOutput(shown, extra, movedHeads),
        renderChips: renderDiskChips,
        // The Blob heads section does not depend on the disk snapshot, so it
        // is shown (against blob_heads.json's partitions) without one too.
        renderWithoutSnapshot: () => renderBlobHeads(extra, null, movedHeads),
    });
}

// A monitor widget: the latest snapshot of `kind` (named `name` on screen)
// drawn by `render`, kept
// current by polling while the tab is visible and catching up as soon as it
// is shown again. `init(options)` mounts it (once) and starts polling;
// `options.container` is the element it is mounted in (default: the top of
// the page content) and the rest is passed to `render`. A failed load keeps
// the last snapshot on screen and says the refresh failed. `extra`, when
// given, adds data of its own: `load()` (which never throws) runs alongside
// each snapshot load into `state.extra`, keeping its last good result if a
// later load fails; `handleClick(event)` returns the selector of the control
// to focus once redrawn, or null to ignore the click; `reset()` runs on stop.
// `onSnapshot(snapshot)`, when given, is handed each snapshot loaded (null
// when there is none).
function createMonitorWidget({
    kind,
    name,
    elementId,
    ariaLabel,
    render,
    pollIntervalMs,
    extra = null,
    onSnapshot = null,
}) {
    let state = { snapshot: undefined, error: null, extra: undefined };
    let options = {};
    let refreshing = null; // the load in flight, so polls never overlap
    let timer = null;
    const listening = new WeakSet();

    function onClick(event) {
        const focus = extra.handleClick(event);
        if (focus === null) return;
        draw()?.querySelector(focus)?.focus();
    }

    function mount() {
        let el = document.getElementById(elementId);
        if (el) {
            listen(el);
            return el;
        }
        const container = options.container ?? document.querySelector(".page-content");
        if (!container) return null;
        el = document.createElement("section");
        el.id = elementId;
        el.className = "squeue-monitor";
        el.setAttribute("aria-label", ariaLabel);
        container.insertBefore(el, options.container ? null : container.firstChild);
        listen(el);
        return el;
    }

    function listen(el) {
        if (!extra?.handleClick || listening.has(el)) return;
        listening.add(el);
        el.addEventListener("click", onClick);
    }

    function draw() {
        const el = mount();
        if (el) el.innerHTML = render(state, Date.now(), options);
        return el;
    }

    function refresh() {
        if (refreshing) return refreshing;
        refreshing = (async () => {
            const extraLoad = extra ? extra.load() : Promise.resolve(undefined);
            try {
                state = { ...state, snapshot: await fetchLatestMonitorSnapshot(kind), error: null };
            } catch (err) {
                state = {
                    ...state,
                    error: `Could not load the latest ${name} snapshot: ${err.message || err}`,
                };
            }
            if (!state.error) onSnapshot?.(state.snapshot);
            const loaded = await extraLoad;
            if (extra)
                state.extra = loaded?.error && state.extra?.spec ? { ...state.extra, error: loaded.error } : loaded;
            draw();
        })().finally(() => {
            refreshing = null;
        });
        return refreshing;
    }

    function onVisibilityChange() {
        if (document.visibilityState === "visible") refresh();
    }

    function init({ container = null, ...rest } = {}) {
        options = { container, ...rest };
        if (!draw()) return Promise.resolve();
        if (timer === null) {
            timer = setInterval(() => {
                if (document.visibilityState !== "hidden") refresh();
            }, pollIntervalMs);
            document.addEventListener("visibilitychange", onVisibilityChange);
        }
        return refresh();
    }

    // Stop polling and forget the last snapshot (tests).
    function stop() {
        if (timer !== null) clearInterval(timer);
        timer = null;
        document.removeEventListener("visibilitychange", onVisibilityChange);
        state = { snapshot: undefined, error: null, extra: undefined };
        options = {};
        extra?.reset?.();
    }

    return { init, refresh, stop };
}

const squeueMonitor = createMonitorWidget({
    kind: SQUEUE_KIND,
    name: "squeue",
    elementId: "squeue-monitor",
    ariaLabel: "Latest squeue snapshot from MIT Engaging",
    render: renderSqueueMonitor,
    pollIntervalMs: SQUEUE_POLL_INTERVAL_MS,
    onSnapshot: (snapshot) => setLiveQueue(liveQueueFromSnapshot(snapshot)),
});
const blobHeadMoves = createBlobHeadMoves();
const diskMonitor = createMonitorWidget({
    kind: DISK_KIND,
    name: "disk",
    elementId: "disk-monitor",
    ariaLabel: "Latest disk usage snapshot from MIT Engaging",
    render: (state, now, options) => renderDiskMonitor(state, now, { ...options, movedHeads: blobHeadMoves.moved }),
    pollIntervalMs: DISK_POLL_INTERVAL_MS,
    extra: { load: fetchBlobHeads, ...blobHeadMoves },
});

// `hiddenJobNames` are left out of what the squeue monitor shows.
const initSqueueMonitor = (options) => squeueMonitor.init(options);
const refreshSqueueMonitor = () => squeueMonitor.refresh();
const initDiskMonitor = (options) => diskMonitor.init(options);
const refreshDiskMonitor = () => diskMonitor.refresh();

// Stop every monitor and forget the branch listing (tests).
function stopMonitors() {
    squeueMonitor.stop();
    _liveQueue = null;
    diskMonitor.stop();
    queueHistory.stop();
    evictionsView.stop();
    jobCoverageView.stop();
    workUsageView.stop();
    checksumCoverageView.stop();
    _newestMonitorBranch.clear();
}

/* ─── Queue history (the Status page) ───────────────────────── */
/* The runner summarizes every squeue snapshot into one JSON line (launcher/
   monitor_history.py in dandi-compute-runner) and every hour pushes each day's
   lines to history/YYYY-MM-DD.jsonl on the monitor-history branch of the
   global logs, a branch that is never deleted. A line holds `t` (the cluster's
   US Eastern wall-clock time), `jobs` per state, `pending` per reason,
   `partitions` and `qos` usage ({ mem, cpu, mem_pending, cpu_pending,
   mem_cap, cpu_cap }), `fairshare` and `priority` ({ min, median, max, ...}).
   Lines from before the scheduling tables were recorded lack `qos`,
   `fairshare` and `priority`. */
const MONITOR_HISTORY_BRANCH = "monitor-history";
const HISTORY_RANGES_DAYS = [1, 7, 30];
const HISTORY_DEFAULT_RANGE_DAYS = 7;
const HISTORY_POLL_INTERVAL_MS = 30 * 60 * 1000;
// Snapshots are 5 minutes apart, so a longer silence is an outage, drawn as a break.
const HISTORY_GAP_MS = 20 * 60 * 1000;
// Pending reasons beyond these many fold into "Other".
const HISTORY_MAX_REASONS = 4;
// The categorical slots, in fixed order, stepped for the terminal's dark surface (validated).
const HISTORY_SERIES_COLORS = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b"];

// The US Eastern dates of the last `days` days, today last.
function historyDays(days, now = new Date()) {
    const dates = [];
    for (let back = days - 1; back >= 0; back--) {
        const { year, month, day } = zonedDateParts(
            new Date(now.getTime() - back * 24 * 60 * 60 * 1000),
            MONITOR_TIME_ZONE
        );
        dates.push(`${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
    }
    return [...new Set(dates)];
}

// When a history line's snapshot was taken, from its `t` ("2026-11-24T14:45:02"); null when unreadable.
function historyLineTime(t) {
    const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/.exec(String(t ?? ""));
    if (!match) return null;
    const [year, month, day, hour, minute, second] = match.slice(1).map(Number);
    return zonedWallTimeToEpoch({ year, month, day, hour, minute, second }, MONITOR_TIME_ZONE);
}

// A history file's lines as points ({ at, ...line }), skipping what does not parse.
function parseHistoryLines(text) {
    const points = [];
    for (const line of String(text ?? "").split("\n")) {
        if (!line.trim()) continue;
        try {
            const parsed = JSON.parse(line);
            const at = historyLineTime(parsed?.t);
            if (at !== null) points.push({ ...parsed, at });
        } catch {
            /* a torn or malformed line */
        }
    }
    return points;
}

// The history of the last `days` days, oldest first. A day with no file yet is skipped.
async function fetchMonitorHistory(days, now = new Date()) {
    const texts = await Promise.all(
        // A range of whole days still starts part way into the day before it.
        historyDays(days + 1, now).map((date) =>
            fetchGlobalLogsText(MONITOR_HISTORY_BRANCH, `history/${date}.jsonl`).catch(() => null)
        )
    );
    const since = now.getTime() - days * 24 * 60 * 60 * 1000;
    const points = texts
        .flatMap((text) => parseHistoryLines(text))
        .filter((point) => point.at >= since)
        .sort((a, b) => a.at - b.at);
    return points;
}

// The pending reasons to chart, most pending over the range first, with the
// rest folded into "Other".
function historyReasonSeries(points) {
    const totals = new Map();
    for (const point of points) {
        for (const [reason, count] of Object.entries(point.pending ?? {})) {
            totals.set(reason, (totals.get(reason) ?? 0) + count);
        }
    }
    const ranked = [...totals].sort(([a, x], [b, y]) => y - x || a.localeCompare(b)).map(([reason]) => reason);
    const shown = ranked.length > HISTORY_MAX_REASONS + 1 ? ranked.slice(0, HISTORY_MAX_REASONS) : ranked;
    const others = ranked.filter((reason) => !shown.includes(reason));
    const series = shown.map((reason, index) => ({
        name: reason,
        color: HISTORY_SERIES_COLORS[index],
        values: points.map((point) => point.pending?.[reason] ?? 0),
    }));
    if (others.length > 0) {
        series.push({
            name: "Other",
            color: HISTORY_SERIES_COLORS[shown.length],
            values: points.map((point) => others.reduce((sum, reason) => sum + (point.pending?.[reason] ?? 0), 0)),
        });
    }
    return series;
}

// A "nice" upper bound for an axis: 1, 2, 2.5 or 5 times a power of ten.
function niceCeiling(value) {
    if (!(value > 0)) return 1;
    const power = 10 ** Math.floor(Math.log10(value));
    const step = [1, 2, 2.5, 5, 10].find((multiple) => multiple * power >= value);
    return step * power;
}

const formatCount = (n) => String(Math.round(n));
const formatFactor = (n) => n.toFixed(2);

const historyTimeLabel = (at) =>
    new Date(at).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZone: MONITOR_TIME_ZONE,
    });

// Charts drawn on the page, by id, for the hover readout.
const _historyCharts = new Map();
let _historyChartCount = 0;

const HISTORY_CHART = { width: 640, height: 150, left: 52, right: 12, top: 10, bottom: 22 };

// One time-series chart as inline SVG: lines, or stacked areas with
// `stacked`, on one y axis from 0, with a dashed `reference` line (a cap) when
// given. Points further apart than HISTORY_GAP_MS break the marks. Returns the
// chart's HTML and keeps what the hover readout needs.
function renderHistoryChart({
    title,
    at,
    domain = null,
    series,
    stacked = false,
    reference = null,
    format = formatCount,
    note = "",
    width: chartWidth = HISTORY_CHART.width,
}) {
    const width = historyWidth(chartWidth);
    const id = `history-chart-${++_historyChartCount}`;
    const { height, left, right, top, bottom } = HISTORY_CHART;
    const plotWidth = width - left - right;
    const plotHeight = height - top - bottom;
    // The whole range asked for, so a stretch without snapshots shows as one.
    const start = domain ? Math.min(domain[0], at[0]) : at[0];
    const end = domain ? Math.max(domain[1], at[at.length - 1]) : at[at.length - 1];
    const span = Math.max(1, end - start);
    const x = (time) => left + ((time - start) / span) * plotWidth;

    const totals = at.map((_, i) => series.reduce((sum, s) => sum + (s.values[i] ?? 0), 0));
    const highest = Math.max(
        0,
        ...(stacked ? totals : series.flatMap((s) => s.values.filter((v) => v !== null && v !== undefined))),
        ...(reference ? reference.values.filter((v) => v !== null && v !== undefined) : [])
    );
    const yMax = niceCeiling(highest);
    const y = (value) => top + plotHeight - (value / yMax) * plotHeight;

    // Runs of indices with no gap longer than HISTORY_GAP_MS between neighbors.
    const runs = [];
    let run = [];
    at.forEach((time, i) => {
        if (run.length > 0 && time - at[run[run.length - 1]] > HISTORY_GAP_MS) {
            runs.push(run);
            run = [];
        }
        run.push(i);
    });
    if (run.length > 0) runs.push(run);

    const path = (indices, valueAt) =>
        indices
            .filter((i) => valueAt(i) !== null && valueAt(i) !== undefined)
            .map((i, n) => `${n === 0 ? "M" : "L"}${x(at[i]).toFixed(1)},${y(valueAt(i)).toFixed(1)}`)
            .join("");

    let marks = "";
    if (stacked) {
        const base = at.map(() => 0);
        for (const s of series) {
            const lower = [...base];
            s.values.forEach((value, i) => (base[i] += value ?? 0));
            const upper = [...base];
            for (const indices of runs) {
                const top = indices.map((i) => `${x(at[i]).toFixed(1)},${y(upper[i]).toFixed(1)}`);
                const bottom = [...indices].reverse().map((i) => `${x(at[i]).toFixed(1)},${y(lower[i]).toFixed(1)}`);
                marks += `<path class="history-band" d="M${top.join("L")}L${bottom.join("L")}Z" fill="${e(s.color)}"/>`;
            }
        }
    } else {
        for (const s of series) {
            for (const indices of runs) {
                const present = indices.filter((i) => s.values[i] !== null && s.values[i] !== undefined);
                // A lone value makes no line, so it gets a marker instead.
                if (present.length === 1) {
                    const [i] = present;
                    marks += `<circle class="history-point" cx="${x(at[i]).toFixed(1)}" cy="${y(s.values[i]).toFixed(1)}" r="4" fill="${e(s.color)}"/>`;
                    continue;
                }
                const d = path(indices, (i) => s.values[i]);
                if (d) marks += `<path class="history-line" d="${d}" stroke="${e(s.color)}"/>`;
            }
        }
    }
    // A cap is configuration, not a sample: it holds from where it is first known until it
    // changes, and the last one known holds to the end of the range.
    if (reference) {
        const known = at
            .map((_, i) => i)
            .filter((i) => reference.values[i] !== null && reference.values[i] !== undefined);
        let d = "";
        known.forEach((i, n) => {
            const level = y(reference.values[i]).toFixed(1);
            const until = n + 1 < known.length ? x(at[known[n + 1]]) : x(end);
            d += `${n === 0 || reference.values[i] !== reference.values[known[n - 1]] ? `M${x(at[i]).toFixed(1)},${level}` : ""}L${until.toFixed(1)},${level}`;
        });
        if (d) marks += `<path class="history-reference" d="${d}"/>`;
        if (known.length > 0) {
            const last = reference.values[known[known.length - 1]];
            marks += `<text class="history-tick history-reference-label" x="${width - right}" y="${(y(last) - 5).toFixed(1)}" text-anchor="end">${e(`${reference.name} ${format(last)}`)}</text>`;
        }
    }

    const yTicks = [0, yMax / 2, yMax]
        .map(
            (value) =>
                `<line class="history-grid" x1="${left}" x2="${width - right}" y1="${y(value)}" y2="${y(value)}"/>` +
                `<text class="history-tick" x="${left - 6}" y="${y(value) + 4}" text-anchor="end">${e(format(value))}</text>`
        )
        .join("");
    // One x label per day boundary (US Eastern midnight) when the range spans days, else every few hours.
    const xTicks = [];
    const daySpan = span > 36 * 60 * 60 * 1000;
    const stepMs = daySpan ? 24 * 60 * 60 * 1000 : 6 * 60 * 60 * 1000;
    // About one label per 70 px of plot, so they never crowd on a narrow screen.
    const everyNth = Math.max(1, Math.ceil(span / stepMs / Math.max(2, Math.floor(plotWidth / 70))));
    let count = 0;
    for (let time = start - (start % (60 * 60 * 1000)); time <= end; time += 60 * 60 * 1000) {
        const parts = zonedDateParts(new Date(time), MONITOR_TIME_ZONE);
        const boundary = daySpan ? parts.hour === 0 : parts.hour % 6 === 0;
        if (!boundary || time < start) continue;
        if (count++ % everyNth !== 0) continue;
        const label = daySpan
            ? new Date(time).toLocaleDateString(undefined, {
                  month: "short",
                  day: "numeric",
                  timeZone: MONITOR_TIME_ZONE,
              })
            : `${parts.hour}:00`;
        xTicks.push(
            `<text class="history-tick" x="${x(time).toFixed(1)}" y="${height - 6}" text-anchor="middle">${e(label)}</text>`
        );
    }

    const legend =
        series.length > 1
            ? `<div class="history-legend">${series
                  .map(
                      (s) =>
                          `<span class="history-key"><span class="history-key-line" style="background: ${e(s.color)}"></span>${e(s.name)}</span>`
                  )
                  .join(
                      ""
                  )}${reference ? `<span class="history-key"><span class="history-key-line history-key-reference"></span>${e(reference.name)}</span>` : ""}</div>`
            : reference
              ? `<div class="history-legend"><span class="history-key"><span class="history-key-line" style="background: ${e(series[0].color)}"></span>${e(series[0].name)}</span><span class="history-key"><span class="history-key-line history-key-reference"></span>${e(reference.name)}</span></div>`
              : "";

    _historyCharts.set(id, {
        at,
        series,
        reference,
        stacked,
        format,
        x,
        start,
        span,
        width,
        plot: { left, plotWidth },
    });
    return `<figure class="history-chart" data-history-chart="${id}">
<figcaption class="history-title"><span>${e(title)}</span>${note ? `<span class="history-note">${e(note)}</span>` : ""}</figcaption>
${legend}
<div class="history-plot">
<svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="${e(title)}">${yTicks}${marks}${xTicks.join("")}<line class="history-crosshair" x1="0" x2="0" y1="${top}" y2="${top + plotHeight}" visibility="hidden"/></svg>
<div class="history-tooltip" hidden></div>
</div>
</figure>`;
}

// Moves a chart's crosshair to the snapshot nearest the pointer and fills its readout.
function showHistoryReadout(figure, clientX) {
    const chart = _historyCharts.get(figure.getAttribute("data-history-chart"));
    const svg = figure.querySelector("svg");
    if (!chart || !svg) return;
    const box = svg.getBoundingClientRect();
    const viewX = ((clientX - box.left) / Math.max(1, box.width)) * chart.width;
    const time = chart.start + ((viewX - chart.plot.left) / chart.plot.plotWidth) * chart.span;
    let nearest = 0;
    let low = 0;
    let high = chart.at.length - 1;
    while (low <= high) {
        const mid = (low + high) >> 1;
        if (chart.at[mid] < time) low = mid + 1;
        else high = mid - 1;
    }
    nearest =
        [low - 1, low]
            .filter((i) => i >= 0 && i < chart.at.length)
            .sort((a, b) => Math.abs(chart.at[a] - time) - Math.abs(chart.at[b] - time))[0] ?? 0;
    const lineX = chart.x(chart.at[nearest]);
    const crosshair = svg.querySelector(".history-crosshair");
    crosshair.setAttribute("x1", lineX);
    crosshair.setAttribute("x2", lineX);
    crosshair.setAttribute("visibility", "visible");

    const tooltip = figure.querySelector(".history-tooltip");
    tooltip.replaceChildren();
    const heading = document.createElement("div");
    heading.className = "history-tooltip-time";
    heading.textContent = historyTimeLabel(chart.at[nearest]);
    tooltip.appendChild(heading);
    const rows = chart.series.map((s) => [s.name, s.values[nearest], s.color]);
    if (chart.reference) rows.push([chart.reference.name, chart.reference.values[nearest], null]);
    for (const [name, value, color] of rows) {
        const row = document.createElement("div");
        row.className = "history-tooltip-row";
        const key = document.createElement("span");
        key.className = color ? "history-key-line" : "history-key-line history-key-reference";
        if (color) key.style.background = color;
        const strong = document.createElement("strong");
        strong.textContent = value === null || value === undefined ? "–" : chart.format(value);
        const label = document.createElement("span");
        label.textContent = name;
        row.append(key, strong, label);
        tooltip.appendChild(row);
    }
    tooltip.hidden = false;
    const share = (lineX - chart.plot.left) / chart.plot.plotWidth;
    tooltip.style.left = share > 0.6 ? "" : `${(lineX / chart.width) * 100}%`;
    tooltip.style.right = share > 0.6 ? `${(1 - lineX / chart.width) * 100}%` : "";
}

function hideHistoryReadout(figure) {
    figure.querySelector(".history-crosshair")?.setAttribute("visibility", "hidden");
    const tooltip = figure.querySelector(".history-tooltip");
    if (tooltip) tooltip.hidden = true;
}

// The memory charts: one per capped QOS with its cap, or, for a history from
// before the caps were recorded, one per partition whose jobs held memory.
function historyMemoryCharts(points, at, domain = null, width = HISTORY_CHART.width) {
    const qosNames = [...new Set(points.flatMap((point) => Object.keys(point.qos ?? {})))].sort();
    const charts = [];
    for (const name of qosNames) {
        const held = points.map((point) => point.qos?.[name]?.mem ?? (point.qos ? 0 : null));
        const cap = points.map((point) => point.qos?.[name]?.mem_cap ?? null);
        charts.push(
            renderHistoryChart({
                title: `Memory held under QOS ${name} (GB)`,
                at,
                domain,
                width,
                width,
                series: [{ name: "Held by running jobs", color: HISTORY_SERIES_COLORS[0], values: held }],
                reference: cap.some((value) => value !== null) ? { name: "Per-user cap", values: cap } : null,
            })
        );
    }
    if (charts.length > 0) return charts;
    const partitions = [...new Set(points.flatMap((point) => Object.keys(point.partitions ?? {})))]
        .filter((name) => points.some((point) => (point.partitions?.[name]?.mem ?? 0) > 0))
        .sort();
    for (const name of partitions) {
        charts.push(
            renderHistoryChart({
                title: `Memory held in ${name} (GB)`,
                note: "caps not recorded in this range",
                at,
                domain,
                width,
                width,
                series: [
                    {
                        name: "Held by running jobs",
                        color: HISTORY_SERIES_COLORS[0],
                        values: points.map((point) => point.partitions?.[name]?.mem ?? 0),
                    },
                ],
            })
        );
    }
    return charts;
}

// An hourly table of what the charts show, the first snapshot of each hour.
function renderHistoryTable(points, reasons) {
    const hourly = [];
    let lastHour = null;
    for (const point of points) {
        const hour = Math.floor(point.at / (60 * 60 * 1000));
        if (hour !== lastHour) hourly.push(point);
        lastHour = hour;
    }
    const qosNames = [...new Set(points.flatMap((point) => Object.keys(point.qos ?? {})))].sort();
    const head = [
        "Time",
        "Running",
        "Pending",
        ...reasons.map((s) => s.name),
        ...qosNames.map((name) => `${name} GB / cap`),
        "Fair-share",
        "Median priority",
    ];
    const index = new Map(points.map((point, i) => [point, i]));
    const rows = hourly.map((point) => {
        const i = index.get(point);
        const qosCells = qosNames.map((name) => {
            const usage = point.qos?.[name];
            return usage ? `${formatCount(usage.mem ?? 0)} / ${usage.mem_cap ?? "–"}` : "–";
        });
        return [
            historyTimeLabel(point.at),
            point.jobs?.R ?? 0,
            point.jobs?.PD ?? 0,
            ...reasons.map((s) => s.values[i]),
            ...qosCells,
            point.fairshare === undefined ? "–" : formatFactor(point.fairshare),
            point.priority?.median ?? "–",
        ];
    });
    const headHtml = head.map((label) => `<th scope="col">${e(label)}</th>`).join("");
    const bodyHtml = rows
        .reverse()
        .map((row) => `<tr>${row.map((cell) => `<td>${e(String(cell))}</td>`).join("")}</tr>`)
        .join("");
    return `<details class="history-table"><summary>Table (hourly)</summary><div class="history-table-scroll"><table class="squeue-table"><thead><tr>${headHtml}</tr></thead><tbody>${bodyHtml}</tbody></table></div></details>`;
}

// A range in days the page offers, and a chart width in whole pixels: both are written into
// HTML, so anything else falls back to the defaults.
const historyRange = (days) => (HISTORY_RANGES_DAYS.includes(Number(days)) ? Number(days) : HISTORY_DEFAULT_RANGE_DAYS);
const historyWidth = (width) =>
    Number.isFinite(Number(width)) && Number(width) > 0 ? Math.round(Number(width)) : HISTORY_CHART.width;

// The history section's screen for `points` over `days`.
function renderHistoryCharts(points, rangeDays, now = Date.now(), chartWidth = HISTORY_CHART.width) {
    const days = historyRange(rangeDays);
    const width = historyWidth(chartWidth);
    _historyCharts.clear();
    if (!points || points.length === 0) {
        return `<p class="sched-note">No history for the last ${days === 1 ? "day" : `${days} days`} yet. The runner publishes it to the ${e(MONITOR_HISTORY_BRANCH)} branch every hour.</p>`;
    }
    const at = points.map((point) => point.at);
    const domain = [now - days * 24 * 60 * 60 * 1000, now];
    const reasons = historyReasonSeries(points);
    let html = "";
    html += renderHistoryChart({
        title: "Pending jobs by reason",
        at,
        domain,
        width,
        series:
            reasons.length > 0
                ? reasons
                : [{ name: "Pending", color: HISTORY_SERIES_COLORS[0], values: at.map(() => 0) }],
        stacked: true,
        note: "a pending job array counts once",
    });
    html += historyMemoryCharts(points, at, domain, width).join("");
    if (points.some((point) => point.fairshare !== undefined)) {
        html += renderHistoryChart({
            title: "Fair-share factor",
            note: "near 1 means little recent usage against the account's share",
            at,
            domain,
            width,
            series: [
                {
                    name: "Fair-share factor",
                    color: HISTORY_SERIES_COLORS[0],
                    values: points.map((p) => p.fairshare ?? null),
                },
            ],
            format: formatFactor,
        });
    }
    if (points.some((point) => point.priority)) {
        html += renderHistoryChart({
            title: "Median priority of pending jobs",
            at,
            domain,
            width,
            series: [
                {
                    name: "Median priority",
                    color: HISTORY_SERIES_COLORS[0],
                    values: points.map((p) => p.priority?.median ?? null),
                },
            ],
        });
    }
    html += renderHistoryTable(points, reasons);
    return html;
}

function renderHistoryRanges(rangeDays) {
    const selected = historyRange(rangeDays);
    const buttons = HISTORY_RANGES_DAYS.map(
        (days) =>
            `<button type="button" class="history-range${days === selected ? " history-range-active" : ""}" data-history-range="${days}" aria-pressed="${days === selected}">${days === 1 ? "24 h" : `${days} d`}</button>`
    ).join("");
    return `<span class="history-ranges" role="group" aria-label="Time range">${buttons}</span>`;
}

// The history widget: a terminal-style frame with the range control in its bar
// and the charts below. `state` is { days, points, error }; `points` is
// undefined while loading.
// `width` is the charts' width in pixels, so they are drawn at their size rather than stretched.
function renderQueueHistory(
    { days: rangeDays = HISTORY_DEFAULT_RANGE_DAYS, points = undefined, error = null } = {},
    chartWidth = HISTORY_CHART.width
) {
    const days = historyRange(rangeDays);
    const width = historyWidth(chartWidth);
    let status = "";
    let body;
    if (points === undefined && !error) {
        status = renderSqueueStatus("connecting", "loading");
        body = "";
    } else if (error && !points) {
        status = renderSqueueStatus("error", "unavailable");
        body = `<pre class="squeue-text squeue-stderr">${e(error)}</pre>`;
    } else {
        body = renderHistoryCharts(points, days, Date.now(), width);
        if (error) status = `<span class="squeue-refresh-failed" title="${e(error)}">refresh failed</span>`;
    }
    const source = `${GLOBAL_LOGS_REPO_URL}/tree/${MONITOR_HISTORY_BRANCH}/history`;
    return `
<div class="squeue-bar">
    <span class="squeue-dots" aria-hidden="true"><span></span><span></span><span></span></span>
    ${renderHistoryRanges(days)}
    <span class="squeue-bar-spacer"></span>
    ${status}<a class="squeue-source" href="${e(source)}" target="_blank" rel="noopener">${e(MONITOR_HISTORY_BRANCH)} ↗</a>
</div>
<div class="history-screen">${body}</div>`;
}

function createQueueHistory() {
    let state = { days: HISTORY_DEFAULT_RANGE_DAYS, points: undefined, error: null };
    let element = null;
    let timer = null;
    let loading = 0;

    // The screen's padding is 14 px on each side.
    const chartWidth = () => Math.max(280, Math.round((element?.clientWidth || HISTORY_CHART.width + 28) - 28));
    let drawnWidth = null;
    function draw() {
        if (!element) return;
        drawnWidth = chartWidth();
        element.innerHTML = renderQueueHistory(state, drawnWidth);
    }
    let resizeTimer = null;
    function onResize() {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
            if (element && chartWidth() !== drawnWidth) draw();
        }, 150);
    }

    async function load() {
        const ticket = ++loading;
        const days = state.days;
        try {
            const points = await fetchMonitorHistory(days);
            if (ticket !== loading) return;
            state = { ...state, points, error: null };
        } catch (err) {
            if (ticket !== loading) return;
            state = { ...state, error: `Could not load the queue history: ${err.message || err}` };
        }
        draw();
    }

    function onClick(event) {
        const button = event.target?.closest?.("[data-history-range]");
        if (!button) return;
        const days = Number(button.getAttribute("data-history-range"));
        if (!HISTORY_RANGES_DAYS.includes(days) || days === state.days) return;
        state = { days, points: undefined, error: null };
        draw();
        load();
    }

    function onPointer(event) {
        const figure = event.target?.closest?.(".history-chart");
        if (!figure) return;
        if (event.type === "pointerleave") hideHistoryReadout(figure);
        else showHistoryReadout(figure, event.clientX);
    }

    function init({ container }) {
        if (!container) return Promise.resolve();
        element = document.createElement("section");
        element.id = "queue-history";
        element.className = "squeue-monitor history-monitor";
        element.setAttribute("aria-label", "Queue history from MIT Engaging");
        container.replaceChildren(element);
        element.addEventListener("click", onClick);
        element.addEventListener("pointermove", onPointer);
        element.addEventListener("pointerleave", (event) => {
            element.querySelectorAll(".history-chart").forEach(hideHistoryReadout);
        });
        draw();
        if (timer === null) {
            timer = setInterval(() => {
                if (document.visibilityState !== "hidden") load();
            }, HISTORY_POLL_INTERVAL_MS);
            window.addEventListener("resize", onResize);
        }
        return load();
    }

    function stop() {
        if (timer !== null) clearInterval(timer);
        timer = null;
        window.removeEventListener("resize", onResize);
        element = null;
        state = { days: HISTORY_DEFAULT_RANGE_DAYS, points: undefined, error: null };
        _historyCharts.clear();
    }

    return { init, stop };
}

const queueHistory = createQueueHistory();
const initQueueHistory = (options) => queueHistory.init(options);

/* ─── Blob evictions (the Status page) ─────────────────────── */
// The S3 backup keeps each partition at 90% by evicting the largest, oldest,
// least accessed blobs (dandi-compute-core's `dandicompute backup evict`). The
// runner publishes its latest plan and the ledger of every blob it deleted to
// the evictions branch of the global logs.
const EVICTIONS_BRANCH = "evictions";
const EVICTION_PLAN_URL = `${GLOBAL_LOGS_RAW_BASE}/${EVICTIONS_BRANCH}/eviction_plan.tsv`;
const EVICTED_URL = `${GLOBAL_LOGS_RAW_BASE}/${EVICTIONS_BRANCH}/evicted.tsv`;
const EVICTIONS_POLICY_URL =
    "https://github.com/dandi-compute/dandi-compute-core/blob/main/docs/backup.md#evicting-blobs";
const EVICTIONS_SHOWN = 25;
const EVICTIONS_POLL_INTERVAL_MS = 15 * 60 * 1000;

// A published table's rows, or null when it is not published yet (404).
async function fetchEvictionTable(url) {
    const resp = await cachedFetch(url);
    if (resp.status === 404) return null;
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const rows = parseTsvRecords(await resp.text());
    return rows;
}

// { plan, evicted, error }: each table's rows (null when not published yet).
// Never throws, so a failure stays inside the section.
async function fetchEvictions() {
    const [plan, evicted] = await Promise.allSettled([
        fetchEvictionTable(EVICTION_PLAN_URL),
        fetchEvictionTable(EVICTED_URL),
    ]);
    const failures = [
        [plan, "eviction_plan.tsv"],
        [evicted, "evicted.tsv"],
    ]
        .filter(([result]) => result.status === "rejected")
        .map(([result, name]) => `${name} (${result.reason?.message || result.reason})`);
    const loaded = {
        plan: plan.status === "fulfilled" ? plan.value : null,
        evicted: evicted.status === "fulfilled" ? evicted.value : null,
        error: failures.length > 0 ? `Could not load ${failures.join(" or ")}.` : null,
    };
    return loaded;
}

const evictionNumber = (value) => {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
};
// The partition of an evicted blob, from the mirror path it was deleted from.
const evictedPartition = (path) => /\/orcd\/data\/dandi\/(\d{3})\//.exec(path ?? "")?.[1] ?? "?";

// Per partition, the blobs the plan evicts and never copies, and those already
// evicted; then the plan's highest scores, which go first, and the latest evictions.
function summarizeEvictions({ plan = [], evicted = [] } = {}, shown = EVICTIONS_SHOWN) {
    const partitions = new Map();
    const partition = (name) => {
        if (!partitions.has(name)) {
            const empty = () => ({ count: 0, bytes: 0 });
            partitions.set(name, { partition: name, evict: empty(), skip: empty(), evicted: empty(), last: null });
        }
        return partitions.get(name);
    };
    for (const row of plan ?? []) {
        const tally = partition(row.partition || "?")[row.action];
        if (!tally) continue;
        tally.count += 1;
        tally.bytes += evictionNumber(row.size);
    }
    for (const row of evicted ?? []) {
        if (row.event !== "evicted") continue;
        const entry = partition(evictedPartition(row.path));
        entry.evicted.count += 1;
        entry.evicted.bytes += evictionNumber(row.size);
        if (!entry.last || row.time > entry.last) entry.last = row.time;
    }
    const next = (plan ?? [])
        .filter((row) => row.action === "evict")
        .sort((a, b) => evictionNumber(b.score) - evictionNumber(a.score))
        .slice(0, shown);
    const recent = (evicted ?? [])
        .filter((row) => row.event === "evicted")
        .sort((a, b) => (a.time < b.time ? 1 : a.time > b.time ? -1 : 0))
        .slice(0, shown);
    const summary = {
        partitions: [...partitions.values()].sort((a, b) => a.partition.localeCompare(b.partition)),
        next,
        recent,
        planned: (plan ?? []).filter((row) => row.action === "evict").length,
        evictedCount: (evicted ?? []).filter((row) => row.event === "evicted").length,
    };
    return summary;
}

const formatEvictionDate = (text) => {
    const time = Date.parse(text);
    return Number.isFinite(time) ? new Date(time).toISOString().slice(0, 10) : "?";
};
const formatEvictionTally = ({ count, bytes }) =>
    `${count.toLocaleString("en-US")} blob${count === 1 ? "" : "s"}, ${formatDfSize(bytes)}`;

// A blob's key as a link to it in the bucket, shown by its content ID's start.
function renderEvictionBlob(key) {
    const id = String(key ?? "")
        .split("/")
        .pop();
    const url = `https://dandiarchive.s3.amazonaws.com/${String(key ?? "")
        .split("/")
        .map(encodeURIComponent)
        .join("/")}`;
    return `<a class="eviction-blob" href="${e(url)}" target="_blank" rel="noopener" title="${e(key)}">${e(id.slice(0, 8))}…</a>`;
}

function renderEvictionPartitions(partitions) {
    const header = `<th scope="col">Partition</th><th scope="col" class="squeue-num">Planned to evict</th><th scope="col" class="squeue-num">Never copied</th><th scope="col" class="squeue-num">Evicted so far</th><th scope="col">Last eviction</th>`;
    const body = partitions
        .map(
            (p) =>
                `<tr><td>${e(p.partition)}</td><td class="squeue-num">${e(formatEvictionTally(p.evict))}</td><td class="squeue-num">${e(formatEvictionTally(p.skip))}</td><td class="squeue-num">${e(formatEvictionTally(p.evicted))}</td><td>${p.last ? e(formatEvictionDate(p.last)) : "never"}</td></tr>`
        )
        .join("");
    return `<table class="squeue-table disk-table eviction-table"><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table>`;
}

function renderEvictionNext(rows, planned) {
    if (rows.length === 0) return `<p class="eviction-empty">The plan evicts nothing.</p>`;
    const header = `<th scope="col">Blob</th><th scope="col">Partition</th><th scope="col" class="squeue-num">Size</th><th scope="col">Uploaded</th><th scope="col" class="squeue-num">Accesses</th><th scope="col" class="squeue-num">Score</th>`;
    const body = rows
        .map(
            (row) =>
                `<tr><td>${renderEvictionBlob(row.key)}</td><td>${e(row.partition)}</td><td class="squeue-num">${e(formatDfSize(evictionNumber(row.size)))}</td><td>${e(formatEvictionDate(row.last_modified))}</td><td class="squeue-num">${e(evictionNumber(row.accesses).toLocaleString("en-US"))}</td><td class="squeue-num">${e(evictionNumber(row.score).toLocaleString("en-US", { maximumSignificantDigits: 3 }))}</td></tr>`
        )
        .join("");
    const caption = `Next to evict: the ${rows.length} highest scores of ${planned.toLocaleString("en-US")}`;
    return `<table class="squeue-table disk-table eviction-table"><caption>${e(caption)}</caption><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table>`;
}

function renderEvictionRecent(rows, total) {
    if (rows.length === 0) return `<p class="eviction-empty">No blob has been evicted yet.</p>`;
    const header = `<th scope="col">Evicted</th><th scope="col">Blob</th><th scope="col">Partition</th><th scope="col" class="squeue-num">Size</th>`;
    const body = rows
        .map(
            (row) =>
                `<tr><td>${e(formatEvictionDate(row.time))}</td><td>${renderEvictionBlob(row.key)}</td><td>${e(evictedPartition(row.path))}</td><td class="squeue-num">${e(formatDfSize(evictionNumber(row.size)))}</td></tr>`
        )
        .join("");
    const caption = `Latest evictions: ${rows.length} of ${total.toLocaleString("en-US")}`;
    return `<table class="squeue-table disk-table eviction-table"><caption>${e(caption)}</caption><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table>`;
}

// The Blob Evictions widget. `state` is what fetchEvictions returned, or
// undefined while loading.
function renderEvictions(state) {
    let status = "";
    let body;
    if (state === undefined) {
        status = renderSqueueStatus("connecting", "loading");
        body = "";
    } else if (state.error && !state.plan && !state.evicted) {
        status = renderSqueueStatus("error", "unavailable");
        body = `<pre class="squeue-text squeue-stderr">${e(state.error)}</pre>`;
    } else if (!state.plan && !state.evicted) {
        body = `<p class="eviction-empty">No eviction plan has been published yet.</p>`;
    } else {
        const summary = summarizeEvictions(state);
        body = [
            renderEvictionPartitions(summary.partitions),
            renderEvictionNext(summary.next, summary.planned),
            renderEvictionRecent(summary.recent, summary.evictedCount),
        ].join("");
        if (state.error) status = `<span class="squeue-refresh-failed" title="${e(state.error)}">refresh failed</span>`;
    }
    const source = `${GLOBAL_LOGS_REPO_URL}/tree/${EVICTIONS_BRANCH}`;
    return `
<div class="squeue-bar">
    <span class="squeue-dots" aria-hidden="true"><span></span><span></span><span></span></span>
    <a class="squeue-source" href="${e(EVICTIONS_POLICY_URL)}" target="_blank" rel="noopener">policy ↗</a>
    <span class="squeue-bar-spacer"></span>
    ${status}<a class="squeue-source" href="${e(source)}" target="_blank" rel="noopener">${e(EVICTIONS_BRANCH)} ↗</a>
</div>
<div class="history-screen eviction-screen">${body}</div>`;
}

function createEvictionsView() {
    let state = undefined;
    let element = null;
    let timer = null;

    function draw() {
        if (element) element.innerHTML = renderEvictions(state);
    }

    async function load() {
        const loaded = await fetchEvictions();
        // A failed refresh keeps the tables last loaded.
        state = loaded.error && state && (state.plan || state.evicted) ? { ...state, error: loaded.error } : loaded;
        draw();
    }

    function init({ container }) {
        if (!container) return Promise.resolve();
        element = document.createElement("section");
        element.id = "blob-evictions";
        element.className = "squeue-monitor history-monitor";
        element.setAttribute("aria-label", "Blob evictions of the S3 backup");
        container.replaceChildren(element);
        draw();
        if (timer === null) {
            timer = setInterval(() => {
                if (document.visibilityState !== "hidden") load();
            }, EVICTIONS_POLL_INTERVAL_MS);
        }
        return load();
    }

    function stop() {
        if (timer !== null) clearInterval(timer);
        timer = null;
        element = null;
        state = undefined;
    }

    return { init, stop };
}

const evictionsView = createEvictionsView();
const initEvictions = (options) => evictionsView.init(options);

/* ─── Checksum coverage (the Status page) ───────────────────── */
// Each dc-Verify-Checksums task of the S3 backup records, when it ends, how much
// of its blob head has a checksum that matched the bucket in the last 90 days
// (dandi-compute-core's `verify-checksums`). The backup dashboard gathers the
// sixteen records into data/checksums.json on the global logs' backup-status branch.
const CHECKSUMS_URL = `${GLOBAL_LOGS_RAW_BASE}/backup-status/data/checksums.json`;
const CHECKSUMS_SOURCE_URL = `${GLOBAL_LOGS_REPO_URL}/blob/backup-status/data/checksums.json`;
const CHECKSUMS_DOCS_URL =
    "https://github.com/dandi-compute/dandi-compute-core/blob/main/docs/backup.md#checksum-coverage";
const CHECKSUMS_POLL_INTERVAL_MS = 15 * 60 * 1000;

const isChecksumCoverage = (data) => Array.isArray(data?.heads) && !!data?.total && typeof data.total === "object";
const checksumNumber = (value) => (Number.isFinite(value) && value >= 0 ? value : 0);

// { data, error }: data is null while nothing is published yet (404).
// Never throws, so a failure stays inside the section.
async function fetchChecksumCoverage() {
    try {
        const resp = await cachedFetch(CHECKSUMS_URL);
        if (resp.status === 404) return { data: null, error: null };
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        if (!isChecksumCoverage(data)) throw new Error("unreadable");
        return { data, error: null };
    } catch (err) {
        return { data: null, error: `Could not load checksums.json (${err?.message || err}).` };
    }
}

// The share of `total` that `current` is, rounded down so that 100% means all of it; null without a total.
function coveragePercent(current, total) {
    if (!(total > 0)) return null;
    const percent = Math.floor((checksumNumber(current) / total) * 1000) / 10;
    return percent;
}

const formatChecksumDate = (text) => (typeof text === "string" && text.length >= 10 ? text.slice(0, 10) : "—");
const formatChecksumRun = (text) =>
    typeof text === "string" && text.length >= 16 ? text.slice(0, 16).replace("T", " ") : "—";
const formatChecksumTally = (blobs, bytes) =>
    checksumNumber(blobs) === 0
        ? "0"
        : `${checksumNumber(blobs).toLocaleString("en-US")} (${formatDfSize(checksumNumber(bytes))})`;

function renderCoverageBar(percent, label) {
    if (percent === null) return "";
    const width = Math.max(0, Math.min(100, percent));
    const bar = `<span class="coverage-bar" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${e(percent)}" aria-label="${e(`${percent}% ${label}`)}"><span class="coverage-bar-fill" style="width: ${width}%"></span></span>`;
    return bar;
}

// The total: how much of the mirror is current, what is left never read or
// overdue, the oldest checksum, and which heads have had no run lately.
function renderChecksumSummary(total, staleDays) {
    const bytesPercent = coveragePercent(total.current_bytes, total.mirrored_bytes);
    if (bytesPercent === null) return `<p class="eviction-empty">No checksum run has recorded its coverage yet.</p>`;
    const blobsPercent = coveragePercent(total.current_blobs, total.mirrored_blobs);
    const stale = Array.isArray(total.stale_heads) ? total.stale_heads : [];
    const parts = [
        `${formatDfSize(checksumNumber(total.current_bytes))} of ${formatDfSize(total.mirrored_bytes)}`,
        blobsPercent === null ? null : `${blobsPercent}% of blobs`,
        `never read ${formatChecksumTally(total.never_read_blobs, total.never_read_bytes)}`,
        `overdue ${formatChecksumTally(total.overdue_blobs, total.overdue_bytes)}`,
        `oldest ${formatChecksumDate(total.oldest_checksum)}`,
    ].filter(Boolean);
    const warning =
        stale.length > 0
            ? `<p class="checksum-stale-note">⚠️ No run recorded in ${e(staleDays)} days for head${stale.length > 1 ? "s" : ""} ${e(stale.join(", "))}.</p>`
            : "";
    const summary = `<div class="checksum-summary"><span class="checksum-percent">${e(bytesPercent)}% current</span>${renderCoverageBar(bytesPercent, "current")}<span class="checksum-detail">${e(parts.join(" · "))}</span></div>${warning}`;
    return summary;
}

function renderChecksumHeads(heads) {
    const header = [
        ["Head", false],
        ["Current", true],
        ["", false],
        ["Never read", true],
        ["Overdue", true],
        ["Unverifiable", true],
        ["Mismatched", true],
        ["Oldest checksum", false],
        ["Last run", false],
    ]
        .map(([label, numeric]) => `<th scope="col"${numeric ? ' class="squeue-num"' : ""}>${e(label)}</th>`)
        .join("");
    const body = heads
        .map((head) => {
            const name = `<td><code>${e(head.head)}</code></td>`;
            if (!head.recorded) {
                return `<tr class="checksum-stale">${name}<td colspan="7">—</td><td>⚠️ no run recorded</td></tr>`;
            }
            const percent = coveragePercent(head.current_bytes, head.mirrored_bytes);
            const notes = [head.finished === false ? "stopped" : null, head.listed === false ? "not all listed" : null]
                .filter(Boolean)
                .join(", ");
            const run = `${head.stale ? "⚠️ " : ""}${formatChecksumRun(head.ended)}${notes ? ` (${notes})` : ""}`;
            const current = percent === null ? "—" : `${percent}%`;
            const title = `${formatDfSize(checksumNumber(head.current_bytes))} of ${formatDfSize(checksumNumber(head.mirrored_bytes))}`;
            const cells = [
                name,
                `<td class="squeue-num" title="${e(title)}">${e(current)}</td>`,
                `<td>${renderCoverageBar(percent, "current")}</td>`,
                `<td class="squeue-num">${e(formatChecksumTally(head.never_read_blobs, head.never_read_bytes))}</td>`,
                `<td class="squeue-num">${e(formatChecksumTally(head.overdue_blobs, head.overdue_bytes))}</td>`,
                `<td class="squeue-num">${e(checksumNumber(head.unverifiable_blobs).toLocaleString("en-US"))}</td>`,
                `<td class="squeue-num">${e(checksumNumber(head.mismatched_blobs).toLocaleString("en-US"))}</td>`,
                `<td>${e(formatChecksumDate(head.oldest_checksum))}</td>`,
                `<td>${e(run)}</td>`,
            ];
            return `<tr${head.stale ? ' class="checksum-stale"' : ""}>${cells.join("")}</tr>`;
        })
        .join("");
    const table = `<table class="squeue-table disk-table checksum-table"><caption>Per blob head, as its last dc-Verify-Checksums task left it</caption><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table>`;
    return table;
}

// The Checksum Coverage widget. `state` is what fetchChecksumCoverage returned,
// or undefined while loading.
function renderChecksumCoverage(state) {
    let status = "";
    let body;
    if (state === undefined) {
        status = renderSqueueStatus("connecting", "loading");
        body = "";
    } else if (state.error && !state.data) {
        status = renderSqueueStatus("error", "unavailable");
        body = `<pre class="squeue-text squeue-stderr">${e(state.error)}</pre>`;
    } else if (!state.data) {
        body = `<p class="eviction-empty">No checksum coverage has been published yet.</p>`;
    } else {
        body =
            renderChecksumSummary(state.data.total, state.data.stale_days ?? state.data.total.stale_days ?? "?") +
            renderChecksumHeads(state.data.heads);
        if (state.error) status = `<span class="squeue-refresh-failed" title="${e(state.error)}">refresh failed</span>`;
    }
    const updated = state?.data?.updated
        ? `<span class="squeue-age">as of ${e(formatChecksumRun(state.data.updated))}</span>`
        : "";
    return `
<div class="squeue-bar">
    <span class="squeue-dots" aria-hidden="true"><span></span><span></span><span></span></span>
    <a class="squeue-source" href="${e(CHECKSUMS_DOCS_URL)}" target="_blank" rel="noopener">about ↗</a>
    <span class="squeue-bar-spacer"></span>
    ${updated}${status}<a class="squeue-source" href="${e(CHECKSUMS_SOURCE_URL)}" target="_blank" rel="noopener">checksums.json ↗</a>
</div>
<div class="history-screen eviction-screen">${body}</div>`;
}

function createChecksumCoverageView() {
    let state = undefined;
    let element = null;
    let timer = null;

    function draw() {
        if (element) element.innerHTML = renderChecksumCoverage(state);
    }

    async function load() {
        const loaded = await fetchChecksumCoverage();
        // A failed refresh keeps the coverage last loaded.
        state = loaded.error && state?.data ? { ...state, error: loaded.error } : loaded;
        draw();
    }

    function init({ container }) {
        if (!container) return Promise.resolve();
        element = document.createElement("section");
        element.id = "checksum-coverage";
        element.className = "squeue-monitor history-monitor";
        element.setAttribute("aria-label", "Checksum coverage of the S3 backup");
        container.replaceChildren(element);
        draw();
        if (timer === null) {
            timer = setInterval(() => {
                if (document.visibilityState !== "hidden") load();
            }, CHECKSUMS_POLL_INTERVAL_MS);
        }
        return load();
    }

    function stop() {
        if (timer !== null) clearInterval(timer);
        timer = null;
        element = null;
        state = undefined;
    }

    return { init, stop };
}

const checksumCoverageView = createChecksumCoverageView();
const initChecksumCoverage = (options) => checksumCoverageView.init(options);

/* ─── Status page sections that load their own data ─────────── */
// What a redraw looks the focused control up by, since it replaces every element.
const focusKey = (control) =>
    control.getAttribute("href") ?? `${control.tagName} ${control.closest("details")?.dataset.key}`;

// A section drawn by `render(state)` and kept current by polling while the tab
// is visible. `load(last)` resolves to the next state, given the one shown (or
// undefined at first), and never rejects. A redraw keeps which <details> are
// open, by their data-key, how far their lists are scrolled, and the focus.
function createStatusSection({ id, label, intervalMs, load, render }) {
    let state = undefined;
    let element = null;
    let timer = null;
    let loading = null; // the load in flight, so loads never overlap

    function draw() {
        if (!element) return;
        const focused = element.contains(document.activeElement) ? focusKey(document.activeElement) : null;
        const opened = new Map(
            [...element.querySelectorAll("details[open]")].map((details) => [
                details.dataset.key,
                details.querySelector("[role='region']").scrollTop,
            ])
        );
        element.innerHTML = render(state);
        for (const details of element.querySelectorAll("details")) {
            if (!opened.has(details.dataset.key)) continue;
            details.open = true;
            details.querySelector("[role='region']").scrollTop = opened.get(details.dataset.key);
        }
        if (focused === null) return;
        const controls = [...element.querySelectorAll("a, summary, [tabindex]")];
        controls.find((control) => focusKey(control) === focused)?.focus({ preventScroll: true });
    }

    function refresh() {
        if (loading) return loading;
        const current = load(state).then((loaded) => {
            if (loading !== current) return; // stopped meanwhile
            loading = null;
            state = loaded;
            draw();
        });
        loading = current;
        return current;
    }

    // The timer skips a hidden tab, so the age shown is out of date when it returns.
    function refreshIfVisible() {
        if (document.visibilityState !== "hidden") refresh();
    }

    function init({ container }) {
        if (!container) return Promise.resolve();
        element = document.createElement("section");
        element.id = id;
        element.className = "squeue-monitor history-monitor";
        element.setAttribute("aria-label", label);
        container.replaceChildren(element);
        draw();
        if (timer === null) {
            timer = setInterval(refreshIfVisible, intervalMs);
            document.addEventListener("visibilitychange", refreshIfVisible);
        }
        return refresh();
    }

    function stop() {
        if (timer !== null) clearInterval(timer);
        timer = null;
        document.removeEventListener("visibilitychange", refreshIfVisible);
        loading = null;
        element = null;
        state = undefined;
    }

    return { init, stop };
}

/* ─── Job coverage (the Status page) ────────────────────────── */
// How many of the assets that qualify for each pipeline it has processed, in
// total and per Dandiset. jobs.tsv cannot tell, since it lists no asset without
// a job. The runner publishes dandi-compute-core's `jobs coverage` every 4
// hours, one file per pipeline, on the global logs' job-coverage branch.
const JOB_COVERAGE_PIPELINES = ["aind+ephys", "lfp"];
const JOB_COVERAGE_SOURCE_URL = `${GLOBAL_LOGS_REPO_URL}/tree/job-coverage`;
const JOB_COVERAGE_DOCS_URL =
    "https://github.com/dandi-compute/dandi-compute-core/blob/main/docs/data_model.md#coverage-report";
const JOB_COVERAGE_POLL_INTERVAL_MS = 15 * 60 * 1000;
// Three missed counts mark a pipeline's figures stale.
const JOB_COVERAGE_STALE_AFTER_MS = 12 * 60 * 60 * 1000;

const jobCoverageUrl = (pipeline) => `${GLOBAL_LOGS_RAW_BASE}/job-coverage/${encodeURIComponent(pipeline)}.json`;
const isJobCoverageCount = (counts) => Number.isFinite(counts?.qualifying) && Number.isFinite(counts?.successful);
const isJobCoverage = (data) =>
    isJobCoverageCount(data?.total) && Array.isArray(data.dandisets) && data.dandisets.every(isJobCoverageCount);

// { pipeline, data, error }: data is null while nothing is published yet (404).
// Never throws, so a failure stays with its pipeline.
async function fetchPipelineJobCoverage(pipeline) {
    try {
        const resp = await cachedFetch(jobCoverageUrl(pipeline));
        if (resp.status === 404) return { pipeline, data: null, error: null };
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        if (!isJobCoverage(data)) throw new Error("unreadable");
        return { pipeline, data, error: null };
    } catch (err) {
        return { pipeline, data: null, error: `Could not load ${pipeline}.json (${err?.message || err}).` };
    }
}

const fetchJobCoverage = () => Promise.all(JOB_COVERAGE_PIPELINES.map(fetchPipelineJobCoverage));

// One row per Dandiset, each linking to the pipeline's jobs for it on the dashboard.
function renderJobCoverageDandisets(pipeline, dandisets) {
    const rows = dandisets
        .map((counts) => {
            const percent = coveragePercent(counts.successful, counts.qualifying);
            const href = `?${new URLSearchParams({ view: "dashboard", dandiset: counts.dandiset_id, pipeline })}`;
            return `<tr><td><a class="squeue-source" href="${e(href)}">${e(counts.dandiset_id)}</a></td><td class="squeue-num">${counts.successful.toLocaleString("en-US")}</td><td class="squeue-num">${counts.qualifying.toLocaleString("en-US")}</td><td class="squeue-num">${percent === null ? "—" : `${percent}%`}</td><td class="job-coverage-bar" aria-hidden="true">${renderCoverageBar(percent, "done")}</td></tr>`;
        })
        .join("");
    const table = `<div class="job-coverage-scroll" tabindex="0" role="region" aria-label="${e(`${pipeline} Dandisets`)}"><table class="squeue-table"><thead><tr><th scope="col">Dandiset</th><th scope="col" class="squeue-num">Done</th><th scope="col" class="squeue-num">Qualifying</th><th scope="col" class="squeue-num">Share</th><th class="job-coverage-bar" aria-hidden="true"></th></tr></thead><tbody>${rows}</tbody></table></div>`;
    return table;
}

// A pipeline's total, which opens to show its Dandisets.
function renderPipelineJobCoverage({ pipeline, data, error }, now) {
    const name = pipelineDisplayName(pipeline);
    if (!data) {
        const problem = error
            ? `<span class="squeue-stderr">${e(error)}</span>`
            : `<span class="squeue-reason">not published yet</span>`;
        return `<div class="job-coverage-row"><strong>${e(name)}</strong>${problem}</div>`;
    }
    const { qualifying, successful } = data.total;
    const percent = coveragePercent(successful, qualifying);
    const age = now - Date.parse(data.generated_at);
    const stale = !(age <= JOB_COVERAGE_STALE_AFTER_MS);
    const counted = Number.isNaN(age) ? "counted at an unknown time" : `counted ${formatSnapshotAge(age)}`;
    return `
<details class="job-coverage-pipeline" data-key="${e(pipeline)}">
    <summary class="job-coverage-row">
        <strong>${e(name)}</strong>
        ${renderCoverageBar(percent, "done")}
        <span class="job-coverage-share">${percent === null ? "—" : `${percent}%`}</span>
        <span class="job-coverage-count">${successful.toLocaleString("en-US")} of ${qualifying.toLocaleString("en-US")} qualifying assets done</span>
        <span class="${stale ? "job-coverage-stale" : "squeue-head"}" title="${e(data.generated_at ?? "")}">${stale ? "⚠️ " : ""}${e(counted)}</span>
        ${error ? `<span class="squeue-refresh-failed" title="${e(error)}">refresh failed</span>` : ""}
    </summary>
    ${renderJobCoverageDandisets(name, data.dandisets)}
</details>`;
}

// The Job Coverage widget. `pipelines` is what fetchJobCoverage returned, or
// undefined while loading.
function renderJobCoverage(pipelines, now = Date.now()) {
    const status = pipelines === undefined ? renderSqueueStatus("connecting", "loading") : "";
    const body = (pipelines ?? []).map((state) => renderPipelineJobCoverage(state, now)).join("");
    return `
<div class="squeue-bar">
    <span class="squeue-dots" aria-hidden="true"><span></span><span></span><span></span></span>
    <a class="squeue-source" href="${e(JOB_COVERAGE_DOCS_URL)}" target="_blank" rel="noopener">about ↗</a>
    <span class="squeue-bar-spacer"></span>
    ${status}<a class="squeue-source" href="${e(JOB_COVERAGE_SOURCE_URL)}" target="_blank" rel="noopener">job-coverage ↗</a>
</div>
<div class="history-screen">${body}</div>`;
}

// A failed refresh keeps the figures last loaded.
async function loadJobCoverage(last) {
    const loaded = await fetchJobCoverage();
    return loaded.map((state, i) => {
        const previous = last?.[i];
        if (state.data || !previous?.data) return state;
        return { ...previous, error: state.error ?? `${state.pipeline}.json is missing.` };
    });
}

const jobCoverageView = createStatusSection({
    id: "job-coverage",
    label: "Share of the qualifying assets each pipeline has processed",
    intervalMs: JOB_COVERAGE_POLL_INTERVAL_MS,
    load: loadJobCoverage,
    render: renderJobCoverage,
});
const initJobCoverage = (options) => jobCoverageView.init(options);

/* ─── Work directory sizes (the Status page) ────────────────── */
// The size of each folder of the cluster's shared work directory. Most are the
// Nextflow work directories of job capsules, named for the job. The runner
// measures them once a day, and every disk snapshot repeats the newest table.
const WORK_USAGE_FILE = "work-usage.tsv";
const WORK_USAGE_COLUMNS = ["folder", "bytes", "measured_at"];
const WORK_USAGE_DOCS_URL = "https://github.com/dandi-compute/dandi-compute-runner/blob/main/launcher/work_usage.sh";
const WORK_USAGE_POLL_INTERVAL_MS = 15 * 60 * 1000;
// A day between measurements, up to 6 hours to make one, and 6 to spare.
const WORK_USAGE_STALE_AFTER_MS = 36 * 60 * 60 * 1000;

// The table's folders, largest first as the runner sorts them, and when they
// were measured. Null when it is not such a table. The runner writes names as
// they are, so this does not read quotes the way parseTsvRecords does. A name
// with a line break leaves its rest in a row without a folder, which is skipped.
function parseWorkUsage(text) {
    const [header, ...lines] = text.split("\n");
    if (header !== WORK_USAGE_COLUMNS.join("\t")) return null;
    const rows = lines.map((line) => line.split("\t")).filter(([folder]) => folder !== "");
    const folders = rows.map(([folder, bytes]) => ({ folder, bytes: bytes ? Number(bytes) : NaN }));
    if (!folders.every(({ bytes }) => Number.isFinite(bytes))) return null;
    return { folders, measuredAt: rows[0]?.[2] ?? null };
}

// `data` is null without an error when the newest snapshot has no table yet.
async function fetchWorkUsage(now = new Date()) {
    try {
        const record = await findLatestMonitorRecord(DISK_KIND, now);
        if (!record) return { data: null, error: null };
        const path = `${record.directory}/${WORK_USAGE_FILE}`;
        const text = await fetchGlobalLogsText(record.branch, path);
        if (text === null) return { data: null, error: null };
        const data = parseWorkUsage(text);
        if (!data) throw new Error("unreadable");
        return { data: { ...data, sourceUrl: `${GLOBAL_LOGS_REPO_URL}/blob/${record.branch}/${path}` }, error: null };
    } catch (err) {
        return { data: null, error: `Could not load ${WORK_USAGE_FILE}: ${err.message || err}` };
    }
}

const isJobFolder = ({ folder }) => folder.startsWith("job-");

// The size of `folders` together, and how many there are, e.g. "340 folders".
function totalFolders(folders, noun) {
    const bytes = folders.reduce((total, folder) => total + folder.bytes, 0);
    const count = `${folders.length.toLocaleString("en-US")} ${noun}${folders.length === 1 ? "" : "s"}`;
    return { size: formatDfSize(bytes), count };
}

function renderWorkUsageFolders({ folders, measuredAt }, now) {
    if (folders.length === 0) return `<p class="eviction-empty">The work directory has no folders.</p>`;
    const age = now - Date.parse(measuredAt);
    const stale = !(age <= WORK_USAGE_STALE_AFTER_MS);
    const measured = Number.isNaN(age) ? "measured at an unknown time" : `measured ${formatSnapshotAge(age)}`;
    const all = totalFolders(folders, "folder");
    const jobs = totalFolders(folders.filter(isJobFolder), "job folder");
    const largest = Math.max(...folders.map(({ bytes }) => bytes));
    const rows = folders
        .map((entry) => {
            const { folder, bytes } = entry;
            const href = `?${new URLSearchParams({ view: "dashboard", job: folder })}`;
            const name = isJobFolder(entry) ? `<a class="squeue-source" href="${e(href)}">${e(folder)}</a>` : e(folder);
            const width = largest > 0 ? (100 * bytes) / largest : 0;
            return `<tr><td>${name}</td><td class="squeue-num" title="${e(bytes.toLocaleString("en-US"))} bytes">${e(formatDfSize(bytes))}</td><td class="work-usage-bar" aria-hidden="true"><span class="coverage-bar"><span class="coverage-bar-fill" style="width: ${width}%"></span></span></td></tr>`;
        })
        .join("");
    return `
<details data-key="folders">
<summary class="work-usage-summary">
    <strong>${e(all.size)} in ${e(all.count)}</strong>
    <span>${e(jobs.size)} of it in ${e(jobs.count)}</span>
    <span class="${stale ? "work-usage-stale" : "squeue-head"}" title="${e(measuredAt ?? "")}">${stale ? "⚠️ " : ""}${e(measured)}</span>
</summary>
<p class="work-usage-note">A job's folder stays after the job has ended, until the cleanup at the turn of the month.</p>
<div class="work-usage-scroll" tabindex="0" role="region" aria-label="Folders of the work directory"><table class="squeue-table"><thead><tr><th scope="col">Folder</th><th scope="col" class="squeue-num">Size</th><th class="work-usage-bar" aria-hidden="true"></th></tr></thead><tbody>${rows}</tbody></table></div>
</details>`;
}

// The Work Directory widget. `state` is what fetchWorkUsage returned, or
// undefined while loading.
function renderWorkUsage(state, now = Date.now()) {
    let status = "";
    let body = "";
    if (state === undefined) {
        status = renderSqueueStatus("connecting", "loading");
    } else if (state.data) {
        body = renderWorkUsageFolders(state.data, now);
        if (state.error) status = `<span class="squeue-refresh-failed" title="${e(state.error)}">refresh failed</span>`;
    } else if (state.error) {
        status = renderSqueueStatus("error", "unavailable");
        body = `<p class="work-usage-error squeue-stderr">${e(state.error)}</p>`;
    } else {
        body = `<p class="eviction-empty">The newest disk snapshot has no folder sizes yet.</p>`;
    }
    const source = state?.data
        ? `<a class="squeue-source" href="${e(state.data.sourceUrl)}" target="_blank" rel="noopener">${WORK_USAGE_FILE} ↗</a>`
        : "";
    return `
<div class="squeue-bar">
    <span class="squeue-dots" aria-hidden="true"><span></span><span></span><span></span></span>
    <a class="squeue-source" href="${e(WORK_USAGE_DOCS_URL)}" target="_blank" rel="noopener">about ↗</a>
    <span class="squeue-bar-spacer"></span>
    ${status}${source}
</div>
<div class="history-screen">${body}</div>`;
}

// A failed refresh keeps the sizes last loaded.
async function loadWorkUsage(last) {
    const loaded = await fetchWorkUsage();
    if (loaded.data || !last?.data) return loaded;
    return { ...last, error: loaded.error ?? `The newest disk snapshot has no ${WORK_USAGE_FILE}.` };
}

const workUsageView = createStatusSection({
    id: "work-usage",
    label: "Size of each folder of the cluster's work directory",
    intervalMs: WORK_USAGE_POLL_INTERVAL_MS,
    load: loadWorkUsage,
    render: renderWorkUsage,
});
const initWorkUsage = (options) => workUsageView.init(options);

/* ─── Status page ───────────────────────────────────────────── */
function renderStatusPage() {
    return `
<div class="status-page">
    <section class="status-section" aria-labelledby="status-queue-heading">
        <h2 class="status-heading" id="status-queue-heading">SLURM Queue</h2>
        <div id="status-queue"></div>
        <div id="queue-priorities" class="queue-priorities" style="display: none"></div>
    </section>
    <section class="status-section" aria-labelledby="status-history-heading">
        <h2 class="status-heading" id="status-history-heading">Queue History</h2>
        <div id="status-history"></div>
    </section>
    <section class="status-section" aria-labelledby="status-coverage-heading">
        <h2 class="status-heading" id="status-coverage-heading">Job Coverage</h2>
        <div id="status-coverage"></div>
    </section>
    <section class="status-section" aria-labelledby="status-disk-heading">
        <h2 class="status-heading" id="status-disk-heading">Disk Usage</h2>
        <div id="status-disk"></div>
    </section>
    <section class="status-section" aria-labelledby="status-work-heading">
        <h2 class="status-heading" id="status-work-heading">Work Directory</h2>
        <div id="status-work"></div>
    </section>
    <section class="status-section" aria-labelledby="status-checksums-heading">
        <h2 class="status-heading" id="status-checksums-heading">Checksum Coverage</h2>
        <div id="status-checksums"></div>
    </section>
    <section class="status-section" aria-labelledby="status-evictions-heading">
        <h2 class="status-heading" id="status-evictions-heading">Blob Evictions</h2>
        <div id="status-evictions"></div>
    </section>
</div>`;
}

/* Log files rendered as always-open inline iframes (not modal buttons) */
const INLINE_REPORT_FILES = new Set(["report.html", "timeline.html"]);
const INLINE_REPORT_ORDER = ["timeline.html", "report.html"];

/* Standard log files present whenever has_logs is true (Nextflow output) */
const STANDARD_LOG_FILES = ["dag.html", "nextflow.log", "report.html", "timeline.html", "trace.txt"];

/* Pretty-print a log file name */
const LOG_LABELS = {
    "dag.html": "Pipeline DAG",
    "nextflow.log": "Nextflow Log",
    "report.html": "Execution Report",
    "timeline.html": "Execution Timeline",
    "trace.txt": "Task Trace",
};
// Matches rotated Nextflow logs such as "nextflow.log.1", "nextflow.log.2".
const ROTATED_NEXTFLOW_LOG_PATTERN = /^nextflow\.log\.\d+$/;

function logLabel(fileName) {
    if (LOG_LABELS[fileName]) return LOG_LABELS[fileName];
    if (ROTATED_NEXTFLOW_LOG_PATTERN.test(fileName)) {
        return `Nextflow Log (${fileName.slice("nextflow.log.".length)})`;
    }
    if (fileName.includes("_slurm.log")) return "SLURM Job Log";
    return fileName;
}

// Split a run's discovered log files (run.logFiles, sourced from the S3 blob
// map) into inline reports (rendered as iframes) and button logs (opened in the
// modal). Standard Nextflow logs are ordered first (rotated nextflow.log.N files
// cluster with nextflow.log), with remaining files (e.g. SLURM job logs)
// following alphabetically.
function splitRunLogFiles(run) {
    const logFiles = run.logFiles ?? [];
    const orderIndex = (f) => {
        // Treat rotated nextflow.log.N like nextflow.log for primary ordering so
        // the rotations sit next to the base log rather than at the end.
        const key = ROTATED_NEXTFLOW_LOG_PATTERN.test(f) ? "nextflow.log" : f;
        const i = STANDARD_LOG_FILES.indexOf(key);
        return i === -1 ? STANDARD_LOG_FILES.length : i;
    };
    const sorted = [...logFiles].sort((a, b) => orderIndex(a) - orderIndex(b) || a.localeCompare(b));
    const inlineLogs = sorted
        .filter((f) => INLINE_REPORT_FILES.has(f))
        .sort((a, b) => {
            const ai = INLINE_REPORT_ORDER.indexOf(a);
            const bi = INLINE_REPORT_ORDER.indexOf(b);
            return (ai === -1 ? Infinity : ai) - (bi === -1 ? Infinity : bi);
        });
    const buttonLogs = sorted.filter((f) => !INLINE_REPORT_FILES.has(f));
    return { inlineLogs, buttonLogs };
}

/* Build a raw CDN URL for a repo file path (legacy; retained for non-001697 repos) */
function cdnUrl(filePath) {
    return `${CDN_BASE}/${filePath.split("/").map(encodeURIComponent).join("/")}`;
}

/* ─── DANDI S3 blob helpers ─────────────────────────────────────
   The retired dandi-compute/001697 GitHub mirror has been replaced by direct
   reads from the DANDI S3 bucket. Each successful queue entry carries an
   output_paths map whose keys are repo-relative paths within the 001697
   derivatives dandiset and whose values are the content blob IDs used to locate
   the object in S3. Blobs are nested under the first two length-3 segments of
   the hash: blobs/abc/def/abcdef123...                                       */
const S3_BLOB_BASE = "https://dandiarchive.s3.amazonaws.com/blobs";

function blobUrl(blobId) {
    const id = String(blobId ?? "");
    if (id.length < 6) return null;
    return `${S3_BLOB_BASE}/${id.slice(0, 3)}/${id.slice(3, 6)}/${id}`;
}

/* Resolve a repo-relative file path within a run to its S3 blob URL using the
   run's output_paths → blob-id map. Returns null when the path is unknown. */
function resolveBlobUrl(run, repoPath) {
    const id = run?.outputPaths?.[repoPath];
    return id ? blobUrl(id) : null;
}

/* Build a GitHub tree URL for a repo directory path */
function treeUrl(filePath) {
    return `https://github.com/${OWNER}/${REPO}/tree/${BRANCH}/${filePath.split("/").map(encodeURIComponent).join("/")}`;
}

/* Build a DANDI derivatives URL for a run capsule path */
function derivativesUrl(filePath) {
    const baseUrl = dandiBaseUrl(DERIVATIVES_DANDISET_ID);
    const location = String(filePath ?? "")
        .split("/")
        .filter(Boolean)
        .map(encodeURIComponent)
        .join("/");
    return `${baseUrl}/dandiset/${DERIVATIVES_DANDISET_ID}/draft/files?location=${location}&page=1`;
}

/* Build a Neurosift NWB URL from a DANDI S3 content hash */
function neurosiftBlobUrl(contentHash) {
    const blobFileUrl = blobUrl(contentHash);
    return `https://neurosift.app/nwb?url=${encodeURIComponent(blobFileUrl)}`;
}

/* Build a Neurosift NWB URL from the run's S3 content hash (no API call needed) */
function neurosiftSessionUrl(dandisetId, contentHash) {
    if (contentHash) {
        return neurosiftBlobUrl(contentHash);
    }
    return null;
}

/* Build a Neurosift dandiset URL */
function neurosiftDandisetUrl(dandisetId) {
    return `https://neurosift.app/dandiset/${encodeURIComponent(dandisetId)}`;
}

const PARTIAL_DESCRIPTION = "the run failed, but its spike sorting output was kept";

// A job card's status badge: its class, label and, for a claimed capsule the
// live queue can speak to, a tooltip naming its array task.
function runStatusBadge(run) {
    if (run.status === "success") return { className: "status-success", label: "✓ Success", title: null };
    if (run.status === "partial") {
        const title = `Partial success: ${PARTIAL_DESCRIPTION}`;
        return { className: "status-partial", label: "≈ Partial", title };
    }
    if (run.status === "failed") return { className: "status-failed", label: "✗ Failed", title: null };
    const taskState = liveTaskState(run);
    if (taskState === "absent") {
        const title = `Claimed by array task ${run.claim}, which is no longer in the queue, and no logs were uploaded`;
        return { className: "status-lost", label: "⊘ Lost", title };
    }
    if (isStalled(run)) return { className: "status-stalled", label: "⚠ Stalled", title: null };
    if (run.status === "running") {
        const stateName = taskState ? (SLURM_STATE_NAMES[taskState] ?? taskState) : null;
        const title = stateName ? `Array task ${run.claim} is ${stateName} in the live queue` : null;
        return { className: "status-running", label: "▶ Running", title };
    }
    if (run.status === "queued") return { className: "status-queued", label: "⧗ Queued", title: null };
    return { className: "status-unknown", label: "? Unknown", title: null };
}

// A run card's collapsible sections, in display order: what each renders, with
// its body, by data-section key. Sections the run has nothing for are left out.
function runSectionRenderers(run) {
    // Log files present for this run, sourced from the S3 blob map (run.logFiles).
    const { inlineLogs, buttonLogs } = splitRunLogFiles(run);
    const renderers = {};
    if (run.datasetDescription) renderers.provenance = () => renderProvenanceSection(run.datasetDescription);
    else if (!run.detailsLoaded && run.datasetDescriptionPath)
        renderers.provenance = () => renderSectionPlaceholder("provenance", "Provenance");
    if (run.tasks?.length > 0) renderers.trace = () => renderTraceSection(run.tasks);
    if (run.vizData?.length > 0 || Object.keys(run.vizLinks ?? {}).length > 0)
        renderers.viz = () => renderVisualizationSection(run.vizData, run.vizLinks);
    if (run.qualityControl) renderers.qc = () => renderQualityControlSection(run.qualityControl);
    else if (!run.qcLoaded && runHasQualityControl(run))
        renderers.qc = () => renderSectionPlaceholder("qc", "Quality Control");
    if (buttonLogs.length > 0) renderers.logs = () => renderLogSection(run, buttonLogs);
    if (inlineLogs.length > 0) renderers.reports = () => renderReportSection(run, inlineLogs);
    return renderers;
}

// Every section closed, as its heading alone. The bodies hold most of a card's
// elements, and each report iframe costs the browser a whole document, so
// putting them in every card made each redraw of the list take about a second.
// renderLazySectionBody adds a body when its section opens.
function renderRunSections(run) {
    return Object.values(runSectionRenderers(run))
        .map((render) => {
            const [heading, ...body] = render().split("</summary>");
            return body.length > 0 ? `${heading}</summary></details>` : heading;
        })
        .join("");
}

function renderRunEntry(run) {
    const { className: sc, label: slbl, title: stitle } = runStatusBadge(run);

    const hasSourceVersions = run.generatedBy && run.generatedBy.length > 0;
    const bytes = runByteCount(run);
    const bytesHtml =
        bytes === null
            ? ""
            : `<span class="run-sep">·</span><span class="run-bytes">Asset size:&nbsp;${formatByteCount(bytes)}</span>`;

    return `
<div class="run-entry ${sc}" data-run-key="${e(run.path)}">
    <div class="run-entry-header">
        <span class="status-badge ${sc}${run.statusProvisional ? " status-provisional" : ""}"${run.statusProvisional ? ' title="Pass/fail pending trace confirmation"' : stitle ? ` title="${e(stitle)}"` : ""}>${slbl}</span>
        ${renderRunTags(run)}
        ${run.runDate ? `<span class="run-date">${e(run.runDate)}</span><span class="run-sep">·</span>` : ""}
        ${run.paramsProfile ? `<span class="run-sep">·</span><span class="run-params">${renderRegistryLink("Params", run.paramsProfile, PARAMS_REGISTRY, "params")}</span>` : ""}
        ${run.configHash ? `<span class="run-sep">·</span><span class="run-config">${renderRegistryLink("Config", run.configHash, CONFIG_REGISTRY, "configs")}</span>` : ""}
        ${bytesHtml}
        <span class="run-attempt">${runIdentityLabel(run)}</span>
        <a class="run-entry-derivatives-link" href="${e(derivativesUrl(run.path))}" target="_blank" rel="noopener">↗ Derivatives${DANDI_ICON_HTML}</a>
        ${renderCurationLink(run)}
    </div>

    ${hasSourceVersions ? renderSourceVersionsSection(run.generatedBy) : ""}
    ${renderRunSections(run)}
</div>`;
}

function renderPipelineInfo(pipelineName, pipelineVersion) {
    const commitHash = pipelineCompareRef(pipelineVersion);
    const hasCommit = commitHash !== pipelineVersion;

    const displayName = e(pipelineDisplayName(pipelineName));

    if (hasCommit) {
        const displayVer = e(pipelineVersion.replace(/\+/g, "-"));
        const url = e(`${PIPELINE_REPO_URL}/commit/${commitHash}`);
        return (
            `<a class="pipeline-link" href="${url}" target="_blank" rel="noopener">` +
            `<span class="pipeline-name">${displayName}</span>` +
            `<span class="pipeline-version">${displayVer}</span>` +
            `</a>`
        );
    }

    const displayVer = e(pipelineVersion.replace(/\+/g, "-"));
    return `<span class="pipeline-name">${displayName}</span>` + `<span class="pipeline-version">${displayVer}</span>`;
}

// Canonicalize known pipeline repo forks to their upstream organization so links
// point at the canonical source (e.g. a CodyCBakerPhD fork of aind-ephys-pipeline
// → AllenNeuralDynamics). Any trailing path (e.g. /tree/v1.2.2) is preserved.
function canonicalizeCodeUrl(url) {
    if (!url) return url;
    return url.replace(/(https?:\/\/github\.com\/)[^/]+(\/aind-ephys-pipeline)(?=$|[/?#])/i, "$1AllenNeuralDynamics$2");
}

function resolveCodeUrl(codeUrl, version) {
    codeUrl = canonicalizeCodeUrl(codeUrl);
    if (!codeUrl) return null;

    // For the AIND ephys pipeline, a /tree/v<semver> CodeURL should link to the
    // matching GitHub release page; the upstream release tags omit the leading "v"
    // (e.g. /tree/v1.2.2 → /releases/tag/1.2.2).
    const releaseMatch = codeUrl.match(/^(https?:\/\/github\.com\/[^/]+\/aind-ephys-pipeline)\/tree\/v(.+)$/i);
    if (releaseMatch) return `${releaseMatch[1]}/releases/tag/${releaseMatch[2]}`;

    if (!version) return codeUrl;
    // If the version looks like a bare commit hash and the CodeURL doesn't already
    // point to a specific commit/tree/tag, append /tree/<hash> so the link goes
    // directly to the commit rather than the repository root.
    const isCommitHash = /^[0-9a-f]{6,40}$/i.test(version);
    const alreadySpecific = /\/(commit|tree|blob|releases\/tag)\//i.test(codeUrl);
    if (isCommitHash && !alreadySpecific) {
        let end = codeUrl.length;
        while (end > 0 && codeUrl.charCodeAt(end - 1) === 47 /* "/" */) end--;
        return codeUrl.slice(0, end) + "/tree/" + version;
    }
    return codeUrl;
}

// Extract a full/abbreviated git commit hash from a Version string. The pipeline
// records versions as "<tag-or-shortsha>+<full-commit-hash>" (e.g.
// "v1.2.2+d2b6aef…"), so prefer the segment after the last "+"; also accept a
// bare hash. Returns null when no hash-like token is present.
function extractCommitHash(version) {
    if (!version) return null;
    const v = String(version);
    const candidate = v.includes("+") ? v.slice(v.lastIndexOf("+") + 1) : v;
    return /^[0-9a-f]{7,40}$/i.test(candidate) ? candidate : null;
}

// Build a link to a GitHub repo at a specific commit state
// (https://github.com/<owner>/<repo>/tree/<hash>) from a CodeURL + Version.
// Owner is canonicalized like resolveCodeUrl. Returns null when no GitHub repo or
// commit hash can be determined.
function resolveCommitUrl(codeUrl, version) {
    const url = canonicalizeCodeUrl(codeUrl);
    const hash = extractCommitHash(version);
    if (!url || !hash) return null;
    const repoBase = url.match(/^(https?:\/\/github\.com\/[^/]+\/[^/]+?)(?:\.git)?(?:[/?#]|$)/i);
    if (!repoBase) return null;
    return `${repoBase[1]}/tree/${hash}`;
}

function renderSourceVersionsSection(generatedBy) {
    const items = generatedBy
        .map((entry) => {
            const name = e(entry.Name ?? "");
            const version = e(entry.Version ?? "");
            const rawUrl = entry.CodeURL ?? null;
            const resolvedUrl = resolveCodeUrl(rawUrl, entry.Version ?? "");
            const codeUrl = resolvedUrl ? e(resolvedUrl) : null;
            const commitUrl = resolveCommitUrl(rawUrl, entry.Version ?? "");
            const versionHtml = version
                ? commitUrl
                    ? `<a class="src-version src-version-link" href="${e(commitUrl)}" target="_blank" rel="noopener" title="Open repository at this commit">${version}</a>`
                    : `<span class="src-version">${version}</span>`
                : "";
            const nameHtml = codeUrl
                ? `<a class="src-link" href="${codeUrl}" target="_blank" rel="noopener">${name}</a>`
                : `<span class="src-name">${name}</span>`;
            return `<span class="src-entry">${nameHtml}${versionHtml}</span>`;
        })
        .join("");

    return `
<div class="source-versions">
    <span class="source-versions-label">Source versions:</span>
    <span class="source-versions-list">${items}</span>
</div>`;
}

/* ─── Provenance (dataset_description.json) ─────────────────────
   Surfaces the fuller content of dataset_description.json: top-level metadata,
   each GeneratedBy pipeline step with its version hash / description / container,
   and any SourceDatasets. Resilient to missing/extra fields.                   */
function prettyKey(key) {
    return String(key)
        .replace(/_/g, " ")
        .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .replace(/^./, (c) => c.toUpperCase());
}

function renderProvenanceGeneratedBy(entry) {
    if (entry == null) return "";
    if (typeof entry !== "object")
        return `<div class="prov-card"><span class="prov-name">${e(String(entry))}</span></div>`;
    const name = entry.Name ?? entry.name ?? "Step";
    const version = entry.Version ?? entry.version ?? null;
    const rawUrl = entry.CodeURL ?? entry.codeURL ?? entry.url ?? null;
    const codeUrl = resolveCodeUrl(rawUrl, version ?? "");
    const description = entry.Description ?? entry.description ?? null;
    const nameHtml = codeUrl
        ? `<a class="prov-name src-link" href="${e(codeUrl)}" target="_blank" rel="noopener">${e(name)}</a>`
        : `<span class="prov-name">${e(name)}</span>`;
    const commitUrl = resolveCommitUrl(rawUrl, version ?? "");
    const versionHtml = version
        ? commitUrl
            ? `<a class="prov-hash prov-hash-link" href="${e(commitUrl)}" target="_blank" rel="noopener" title="Open repository at this commit">${e(String(version))}</a>`
            : `<code class="prov-hash">${e(String(version))}</code>`
        : "";
    const descHtml = description ? `<p class="prov-card-desc">${e(String(description))}</p>` : "";

    // Container/image details (e.g. BIDS GeneratedBy[].Container { Type, Tag, URI }).
    const container = entry.Container ?? entry.container ?? null;
    let containerHtml = "";
    if (container && typeof container === "object") {
        const parts = Object.entries(container)
            .filter(([, v]) => v != null && typeof v !== "object")
            .map(([k, v]) => `${prettyKey(k)}: ${v}`);
        if (parts.length) containerHtml = `<p class="prov-card-meta">${e(parts.join(" · "))}</p>`;
    } else if (typeof container === "string") {
        containerHtml = `<p class="prov-card-meta">${e(container)}</p>`;
    }

    return `<div class="prov-card">
    <div class="prov-card-head">${nameHtml}${versionHtml}</div>
    ${descHtml}
    ${containerHtml}
</div>`;
}

function renderProvenanceSource(entry) {
    if (entry == null) return "";
    if (typeof entry !== "object")
        return `<div class="prov-card"><span class="prov-name">${e(String(entry))}</span></div>`;
    const url = entry.URL ?? entry.url ?? null;
    const doi = entry.DOI ?? entry.doi ?? null;
    const version = entry.Version ?? entry.version ?? null;
    const head = url
        ? `<a class="prov-name src-link" href="${e(url)}" target="_blank" rel="noopener">${e(url)}</a>`
        : `<span class="prov-name">${e(url ?? doi ?? "Source")}</span>`;
    const versionHtml = version ? `<code class="prov-hash">${e(String(version))}</code>` : "";
    const doiHtml = doi && doi !== url ? `<p class="prov-card-meta">DOI: ${e(String(doi))}</p>` : "";
    return `<div class="prov-card"><div class="prov-card-head">${head}${versionHtml}</div>${doiHtml}</div>`;
}

function renderProvenanceSection(desc) {
    if (!desc || typeof desc !== "object") return "";

    // 1) Top-level scalar metadata: a curated order first, then any other
    //    primitive fields so nothing useful is hidden.
    const preferred = ["Name", "DatasetType", "BIDSVersion", "schema_version", "schemaVersion", "License", "license"];
    const skip = new Set(["GeneratedBy", "SourceDatasets", "describedBy", "object_type"]);
    const metaRows = [];
    const seen = new Set();
    const addRow = (key) => {
        const v = desc[key];
        if (seen.has(key) || v == null || typeof v === "object") return;
        seen.add(key);
        metaRows.push([key, String(v)]);
    };
    for (const k of preferred) if (k in desc) addRow(k);
    for (const k of Object.keys(desc)) if (!skip.has(k)) addRow(k);

    const metaHtml = metaRows.length
        ? `<dl class="prov-meta">${metaRows
              .map(([k, v]) => `<div class="prov-row"><dt>${e(prettyKey(k))}</dt><dd>${e(v)}</dd></div>`)
              .join("")}</dl>`
        : "";

    const gb = Array.isArray(desc.GeneratedBy) ? desc.GeneratedBy : [];
    const gbHtml = gb.length
        ? `<div class="prov-group">
        <div class="prov-group-title">Generated by</div>
        <div class="prov-cards">${gb.map(renderProvenanceGeneratedBy).join("")}</div>
    </div>`
        : "";

    const sd = Array.isArray(desc.SourceDatasets) ? desc.SourceDatasets : [];
    const sdHtml = sd.length
        ? `<div class="prov-group">
        <div class="prov-group-title">Source datasets</div>
        <div class="prov-cards">${sd.map(renderProvenanceSource).join("")}</div>
    </div>`
        : "";

    if (!metaHtml && !gbHtml && !sdHtml) return "";
    const count = metaRows.length + gb.length + sd.length;

    return `
<details class="run-section" data-section="provenance">
    <summary class="run-section-title">
        Provenance
        <span class="count-badge">${count}</span>
    </summary>
    <div class="prov-body">
        ${metaHtml}
        ${gbHtml}
        ${sdHtml}
    </div>
</details>`;
}

function renderTraceSection(tasks) {
    const rows = tasks
        .map((t) => {
            const sc = t.retried
                ? "task-retried"
                : TRACE_DONE_STATUSES.has(t.status)
                  ? "task-ok"
                  : t.status === "FAILED"
                    ? "task-fail"
                    : "task-other";
            const note = t.retried
                ? ` <span class="task-note">${t.outOfMemory ? "out of memory, retried" : "retried"}</span>`
                : t.outOfMemory
                  ? ' <span class="task-note">out of memory</span>'
                  : "";
            return `<tr${t.retried ? ' class="trace-row-retried"' : ""}>
            <td>${e(t.name)}</td>
            <td><span class="task-status ${sc}">${e(t.status)}</span>${note}</td>
            <td class="mono">${e(t.exit)}</td>
            <td class="mono">${e(t.duration)}</td>
            <td class="mono">${e(t.realtime)}</td>
        </tr>`;
        })
        .join("");

    return `
<details class="run-section" data-section="trace">
    <summary class="run-section-title">
        Pipeline Steps
        <span class="count-badge">${tasks.length}</span>
    </summary>
    <div class="trace-table-wrap">
        <table class="trace-table">
            <thead><tr>
                <th>Step</th><th>Status</th><th>Exit</th><th>Wall time</th><th>CPU time</th>
            </tr></thead>
            <tbody>${rows}</tbody>
        </table>
    </div>
</details>`;
}

// How the modal shows a log file.
const logFormat = (fileName) => ({ isHtml: fileName.endsWith(".html"), asTable: fileName === "trace.txt" });

// The button that opens a log file in the modal.
function renderLogButton(run, { name, url }) {
    const { isHtml, asTable } = logFormat(name);
    return `<button class="log-link"
            data-log-url="${e(url)}"
            data-log-label="${e(`${logLabel(name)} — ${run.jobId ?? run.path}`)}"
            data-log-html="${isHtml}"
            data-log-table="${asTable}"
            ${run.jobId ? `data-log-ref="${e(`${run.jobId}/${name}`)}"` : ""}>${e(logLabel(name))}</button>`;
}

function renderLogSection(run, logFiles) {
    const buttons = logFiles
        .map((fname) => {
            const url = resolveBlobUrl(run, `${run.path}/logs/${fname}`);
            return url ? renderLogButton(run, { name: fname, url }) : "";
        })
        .filter(Boolean)
        .join("");

    return `
<details class="run-section" data-section="logs">
    <summary class="run-section-title">
        Logs
        <span class="count-badge">${logFiles.length}</span>
    </summary>
    <div class="log-links">${buttons}</div>
    ${isFailedStatus(run.status) && issueLogForRun(run) ? renderRunIssueSlot(run) : ""}
</details>`;
}

function renderReportSection(run, reportFiles) {
    const frames = reportFiles
        .map((fname) => {
            const url = resolveBlobUrl(run, `${run.path}/logs/${fname}`);
            if (!url) return "";
            const label = logLabel(fname);
            return `<div class="inline-report-wrap">
            <div class="inline-report-header">
                <span class="inline-report-label">${e(label)}</span>
            </div>
            <iframe class="inline-report-iframe"
                data-srcdoc-url="${e(url)}"
                data-srcdoc-name="${e(fname)}"
                sandbox="allow-scripts"
                title="${e(label)}"></iframe>
        </div>`;
        })
        .filter(Boolean)
        .join("");

    return `
<details class="run-section" data-section="reports">
    <summary class="run-section-title">
        Reports
        <span class="count-badge">${reportFiles.length}</span>
    </summary>
    <div class="inline-reports">${frames}</div>
</details>`;
}

// Friendly labels for the interactive views in visualization_output.json.
const KACHERY_VIEW_LABELS = { timeseries: "Timeseries", sorting_summary: "Sorting Summary" };
function kacheryViewLabel(name) {
    return (
        KACHERY_VIEW_LABELS[name] ??
        String(name)
            .replace(/_/g, " ")
            .replace(/\b\w/g, (c) => c.toUpperCase())
    );
}

// recordings: [{ name, images: [{name, url}] }] (static PNGs)
// vizLinks:   { "<recording>": { "<view>": "<figurl/kachery url>" } } (interactive)
function renderVisualizationSection(recordings, vizLinks) {
    const recs = Array.isArray(recordings) ? recordings : [];
    const links = vizLinks && typeof vizLinks === "object" && !Array.isArray(vizLinks) ? vizLinks : {};
    const imagesByRec = new Map(recs.map((r) => [r.name, r.images]));

    // Merge recording names: image groups first (their order), then any
    // recordings that only have interactive links.
    const order = [];
    const seen = new Set();
    for (const r of recs) if (!seen.has(r.name)) (seen.add(r.name), order.push(r.name));
    for (const name of Object.keys(links)) if (!seen.has(name)) (seen.add(name), order.push(name));

    let totalImages = 0;
    let totalLinks = 0;

    const recordingHtml = order
        .map((name) => {
            const images = imagesByRec.get(name) ?? [];
            totalImages += images.length;
            const imgHtml = images
                .map((img) => {
                    const href = e(img.url);
                    const caption = e(img.name.replace(/\.png$/i, "").replace(/_/g, " "));
                    return `<figure class="viz-figure">
                <a class="viz-link" data-viz-url="${href}" data-viz-label="${caption}" href="${href}" rel="noopener" aria-haspopup="dialog">
                    <img class="viz-img" src="${href}" loading="lazy" alt="${e(img.name)}">
                </a>
                <figcaption>${caption}</figcaption>
            </figure>`;
                })
                .join("");
            const gridHtml = imgHtml ? `<div class="viz-grid">${imgHtml}</div>` : "";

            const recLinks = links[name] && typeof links[name] === "object" ? links[name] : null;
            let linksHtml = "";
            if (recLinks) {
                const buttons = Object.entries(recLinks)
                    .filter(([, url]) => typeof url === "string" && /^https?:\/\//i.test(url))
                    .map(([view, url]) => {
                        totalLinks += 1;
                        return `<a class="viz-kachery-link" href="${e(url)}" target="_blank" rel="noopener"
                    title="Open interactive view in Figurl">↗ ${e(kacheryViewLabel(view))}</a>`;
                    })
                    .join("");
                if (buttons) linksHtml = `<div class="viz-kachery-links">${buttons}</div>`;
            }

            if (!gridHtml && !linksHtml) return "";
            return `<div class="viz-recording">
        <div class="viz-recording-label">${e(name)}</div>
        ${gridHtml}
        ${linksHtml}
    </div>`;
        })
        .filter(Boolean)
        .join("");

    if (!recordingHtml) return "";
    const count = totalImages + totalLinks;

    return `
<details class="run-section" data-section="viz">
    <summary class="run-section-title">
        Visualizations
        <span class="count-badge">${count}</span>
    </summary>
    ${recordingHtml}
</details>`;
}

/* ─── Quality control rendering ─────────────────────────────────
   Renders the aind-data-schema QualityControl object (quality_control.json) as a
   collapsible panel of per-metric cards grouped into nested per-stage
   dropdowns (Raw data, Processed data, …), each card showing the metric's
   name, description (with any markdown links), the selected picker value(s),
   and a link to the referenced visualization image when it can be matched to
   a known PNG. The object's Pass/Fail/Pending statuses (per-metric
   status_history and the top-level status map) are evaluation bookkeeping,
   not results of this run — they are not rendered; nor is the modality
   abbreviation, redundant for single-modality runs.                          */

// Convert a description containing markdown links into safe HTML: escape first,
// then turn [label](http…) into anchors.
function qcLinkifyDescription(text) {
    if (!text) return "";
    return e(text).replace(
        /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
        (_match, label, url) => `<a href="${url}" target="_blank" rel="noopener">${label}</a>`
    );
}

// Best-effort match of a metric "reference" (e.g.
// "quality_control/<probe>/traces_raw.png") to one of the run's known viz images.
// The image at exactly that path beside quality_control.json wins. Otherwise,
// as for runs that flattened the plots, an image of the same name is chosen,
// preferring one whose recording group matches the probe segment.
function qcResolveReference(reference, vizData) {
    if (!reference || !Array.isArray(vizData)) return null;
    const segments = reference.split("/").filter(Boolean);
    const fileName = segments[segments.length - 1];
    const probe = segments.length >= 2 ? segments[segments.length - 2] : null;
    const referenceDirectory = segments.slice(0, -1).join("/");
    const candidates = [];
    for (const rec of vizData) {
        for (const img of rec.images) {
            if (img.name === fileName) candidates.push({ recording: rec.name, ...img });
        }
    }
    if (candidates.length === 0) return null;
    const exact = candidates.find((c) => c.recording === referenceDirectory);
    if (exact) return exact;
    if (candidates.length === 1 || !probe) return candidates[0];
    const preferred = candidates.find((c) => c.recording.includes(probe) || probe.includes(c.recording));
    return preferred ?? candidates[0];
}

// Attach to each QC metric, as `.plot`, the visualization image its reference
// names. The plots also stay in the visualization gallery.
function attachQcPlots(qc, vizData) {
    const metrics = Array.isArray(qc?.metrics) ? qc.metrics : [];
    for (const metric of metrics) {
        const img = qcResolveReference(metric?.reference, vizData);
        metric.plot = img ? { name: img.name, url: img.url } : null;
    }
}

function renderQcMetric(metric) {
    const descHtml = metric?.description
        ? `<p class="qc-metric-desc">${qcLinkifyDescription(metric.description)}</p>`
        : "";

    // Embedded plot (clickable to open full size in the image modal).
    const plot = metric?.plot;
    const label = metric?.name ?? plot?.name ?? "Plot";
    const plotHtml = plot
        ? `<a class="viz-link qc-plot" data-viz-url="${e(plot.url)}" data-viz-label="${e(label)}" href="${e(plot.url)}" rel="noopener" aria-haspopup="dialog">
        <img class="qc-plot-img" src="${e(plot.url)}" loading="lazy" alt="${e(label)}">
    </a>`
        : "";

    // Picker-style values (dropdown/checkbox) carry the widget's arguments —
    // the selectable `options` and the status each choice maps to — alongside
    // the actual selection in `value`. Only the selection is a result; show it
    // as-is and leave the argument arrays unrendered.
    let valueHtml = "";
    const value = metric?.value;
    if (value && typeof value === "object" && Array.isArray(value.options)) {
        const selections = (Array.isArray(value.value) ? value.value : [value.value]).filter(
            (v) => v != null && String(v) !== ""
        );
        valueHtml = selections.length
            ? `<div class="qc-values">${selections.map((v) => `<span class="qc-value">${e(String(v))}</span>`).join("")}</div>`
            : "";
    }

    return `<div class="qc-metric">
    <div class="qc-metric-head">
        <span class="qc-metric-name">${e(metric?.name ?? "Metric")}</span>
    </div>
    ${descHtml}
    ${plotHtml}
    ${valueHtml}
</div>`;
}

function renderQualityControlSection(qc) {
    const metrics = Array.isArray(qc?.metrics) ? qc.metrics : [];
    if (metrics.length === 0) return "";

    // Group metrics by processing stage (preserving first-seen order), each
    // stage its own nested dropdown. The data-section key (stage name
    // URI-encoded so it is safe inside an attribute selector) lets an open
    // stage survive the in-place card re-renders of updateRunCard.
    const byStage = groupBy(metrics, (m) => m.stage || "Other");
    const stagesHtml = Array.from(byStage.entries())
        .map(([stage, stageMetrics]) => {
            const cards = stageMetrics.map((m) => renderQcMetric(m)).join("");
            return `<details class="qc-stage" data-section="qc-stage-${encodeURIComponent(stage)}">
        <summary class="qc-stage-title">${e(stage)}<span class="count-badge">${stageMetrics.length}</span></summary>
        <div class="qc-metrics">${cards}</div>
    </details>`;
        })
        .join("");

    return `
<details class="run-section" data-section="qc">
    <summary class="run-section-title">
        Quality Control
        <span class="count-badge">${metrics.length}</span>
    </summary>
    ${stagesHtml}
</details>`;
}

/* ─── Curation (SpikeInterface GUI) ─────────────────────────────
   A successful run's postprocessed output is one SortingAnalyzer per
   recording, each a DANDI Zarr asset under
   "{run.path}/derivatives/postprocessed/<recording>.zarr". A Zarr asset's
   content id in paths.tsv is its DANDI Zarr ID (not a blob id), and its store
   lives at s3://dandiarchive/zarr/<zarr_id>/ -- which spikeinterface can open
   directly (anonymously), so the GUI streams only the pieces it needs instead
   of downloading the whole analyzer. The Curation page (?view=curation)
   shows the script with placeholders; a run card's ✎ Curate opens it in a
   new tab with that job's values filled in (&job=<id>).                     */
const DANDI_ZARR_S3_BASE = "s3://dandiarchive/zarr";
const SPIKEINTERFACE_GUI_URL = "https://github.com/SpikeInterface/spikeinterface-gui";
const SPIKEINTERFACE_GUI_INSTALL = 'pip install "spikeinterface-gui[desktop]" s3fs';
const SPIKEINTERFACE_GUI_TUTORIAL_URL = "https://www.youtube.com/watch?v=OGlQtxzip-Q&t=3s";

function dandiZarrS3Url(zarrId) {
    return `${DANDI_ZARR_S3_BASE}/${zarrId}/`;
}

// The run's postprocessed analyzers, sorted by recording name:
// [{ name, zarrId, url }]. Only direct children of the postprocessed/
// directory count (a Zarr asset's store is a single paths.tsv row).
function runPostprocessedAnalyzers(run) {
    const outputPaths = run?.outputPaths;
    if (!outputPaths || !run.path) return [];
    const prefix = `${run.path}/derivatives/postprocessed/`;
    const analyzers = [];
    for (const [repoPath, zarrId] of Object.entries(outputPaths)) {
        if (!repoPath.startsWith(prefix) || !zarrId) continue;
        const fileName = repoPath.slice(prefix.length);
        if (fileName.includes("/") || !fileName.toLowerCase().endsWith(".zarr")) continue;
        analyzers.push({ name: fileName.slice(0, -".zarr".length), zarrId, url: dandiZarrS3Url(zarrId) });
    }
    return analyzers.sort((a, b) => a.name.localeCompare(b.name));
}

// Job ID of a run: the queue's job_id, else its capsule directory name.
function runJobLabel(run) {
    if (run.jobId) return String(run.jobId);
    const parts = String(run.path ?? "")
        .split("/")
        .filter(Boolean);
    return parts[parts.length - 1] ?? "job";
}

// Placeholders of the generic script on the Curation page (no job given);
// the page's instructions explain where to find each value.
const CURATION_PLACEHOLDERS = {
    jobId: "<JOB_ID>",
    capsulePath: "<JOB_CAPSULE_PATH>",
    recording: "<RECORDING_NAME>",
    zarrId: "<ZARR_ID>",
    sourceAsset: "<SOURCE_ASSET>",
    sourceNwbUrl: "<SOURCE_NWB_URL>",
};

// Values filled into the curation, export and upload scripts: a run's own, or
// the placeholders. The source asset is the NWB file the job processed.
function curationScriptValues(run = null) {
    const P = CURATION_PLACEHOLDERS;
    if (!run) {
        return {
            jobLabel: P.jobId,
            capsulePath: P.capsulePath,
            analyzers: [{ name: P.recording, url: dandiZarrS3Url(P.zarrId) }],
            sourceAsset: P.sourceAsset,
            sourceNwbUrl: P.sourceNwbUrl,
        };
    }
    return {
        jobLabel: runJobLabel(run),
        capsulePath: run.path,
        analyzers: runPostprocessedAnalyzers(run),
        sourceAsset: run.dandiPath ? `DANDI:${run.dandisetId}/${run.dandiPath}` : P.sourceAsset,
        sourceNwbUrl: (run.contentHash && blobUrl(run.contentHash)) || P.sourceNwbUrl,
    };
}

// Python script that opens one of a job's analyzers in the SpikeInterface
// GUI with the curation panel on. The DANDI copy is read-only, so the GUI's
// "Save" button writes (and a re-run resumes from) a local JSON file in the
// spikeinterface curation format. JSON string literals are valid Python string
// literals, so JSON.stringify quotes every interpolated value.
// spikeinterface-gui 0.15.1 cannot open the archived jobs without a curation_dict,
// nor with one that lacks label_definitions.
const pyString = (value) => JSON.stringify(String(value));

// The ANALYZERS dict and RECORDING choice shared by the curation and export
// scripts (the export script must pick the same recording).
function curationAnalyzerLines(analyzers) {
    const analyzerLines = analyzers.map((a) => `    ${pyString(a.name)}: ${pyString(a.url)},`).join("\n");
    const choice =
        analyzers.length > 1
            ? `# This job has ${analyzers.length} recordings; pick the one to curate.\nRECORDING = ${pyString(analyzers[0].name)}`
            : `RECORDING = ${pyString(analyzers[0].name)}`;
    return `ANALYZERS = {\n${analyzerLines}\n}\n${choice}`;
}

function curationScript({ jobLabel, capsulePath, analyzers }) {
    return `# Curate ${jobLabel} with SpikeInterface GUI, streaming its postprocessed
# SortingAnalyzer from the DANDI Archive (nothing is downloaded up front).
#
#   ${SPIKEINTERFACE_GUI_INSTALL}
#
# Job capsule: ${capsulePath}
import json
from pathlib import Path

import spikeinterface as si
from spikeinterface_gui import run_mainwindow

# Postprocessed recordings of this job (DANDI Zarr asset IDs on the public S3 bucket)
${curationAnalyzerLines(analyzers)}

# The DANDI copy is read-only: "Save" writes to (and a re-run resumes from) this file.
CURATION_FILE = Path(f"${jobLabel}_{RECORDING}_curation.json")

analyzer = si.load_sorting_analyzer(ANALYZERS[RECORDING], load_extensions=False)

if CURATION_FILE.exists():
    curation = json.loads(CURATION_FILE.read_text())
else:
    curation = {
        "format_version": "2",
        "unit_ids": analyzer.unit_ids.tolist(),
        "label_definitions": {"quality": {"label_options": ["good", "noise", "MUA"], "exclusive": True}},
        "manual_labels": [],
        "merges": [],
        "splits": [],
        "removed": [],
    }


def save_curation(curation_data):
    CURATION_FILE.write_text(json.dumps(curation_data, indent=4, default=str))
    print(f"Saved curation to {CURATION_FILE.resolve()}")


run_mainwindow(
    analyzer,
    mode="desktop",  # or "web" (pip install "spikeinterface-gui[web]" "panel<1.12") to curate in a browser tab
    curation=True,
    curation_dict=curation,
    curation_callback=save_curation,
    with_traces=False,  # the postprocessed output does not include the recording's traces
)
`;
}

const CURATION_EXPORT_INSTALL = 'pip install "neuroconv[ecephys-minimal]" remfile';
const DANDI_UPLOAD_DOCS_URL = "https://docs.dandiarchive.org/user-guide-sharing/uploading-data/";

// Python script that applies a saved curation to the job's analyzer and writes
// the curated units to a standalone NWB file (the curation JSON is embedded in
// its notes), ready for anyone to upload to a Dandiset they own. Verified
// against spikeinterface 0.106 / neuroconv 0.11 / dandi 0.80: the analyzer has
// no recording, so neuroconv gets a data-less stand-in carrying the analyzer's
// channel metadata for the electrodes table; template_metrics saved by older
// spikeinterface versions can't be carried through merges/splits, so they are
// recomputed from the curated templates. The result passes `dandi validate`.
function curationExportScript({ jobLabel, capsulePath, analyzers, sourceAsset, sourceNwbUrl }) {
    return `# Export the curated sorting of ${jobLabel} to NWB, ready to upload to DANDI.
# Run it next to the curation JSON; it writes ./curated/<job>_<recording>_curated.nwb.
#
#   ${CURATION_EXPORT_INSTALL}
#
# Job capsule: ${capsulePath}
import json
import uuid
from pathlib import Path

import h5py
import numpy as np
import pynwb
import remfile
import spikeinterface as si
from neuroconv.tools.nwb_helpers import configure_and_write_nwbfile, make_nwbfile_from_metadata
from neuroconv.tools.spikeinterface import add_sorting_analyzer_to_nwbfile
from spikeinterface.curation import apply_curation

${curationAnalyzerLines(analyzers)}
CURATION_FILE = Path(f"${jobLabel}_{RECORDING}_curation.json")

# The asset the job processed; its session and subject metadata are copied into the curated file.
SOURCE_ASSET = ${pyString(sourceAsset)}
SOURCE_NWB_URL = ${pyString(sourceNwbUrl)}

OUTPUT_DIR = Path("curated")

curation = json.loads(CURATION_FILE.read_text())

# Stream only the extensions the NWB units table needs (not waveforms or principal components).
analyzer = si.load_sorting_analyzer(ANALYZERS[RECORDING], load_extensions=False)
for extension in ("random_spikes", "noise_levels", "templates", "quality_metrics"):
    analyzer.load_extension(extension)

# Merges are approximated from the saved templates (the raw traces are not in the postprocessed
# output), so merged units must share most of their channels; lower SPARSITY_OVERLAP to relax this.
SPARSITY_OVERLAP = 0.75
curated = apply_curation(analyzer, curation, sparsity_overlap=SPARSITY_OVERLAP)
# Recomputed from the curated templates. A curation that only labels units leaves the analyzer
# on the read-only DANDI copy, so the result stays in memory.
curated.compute("template_metrics", save=False)

# The analyzer has no recording attached; the NWB electrodes table only needs its channel
# metadata, so give the writer a data-less stand-in recording that carries it.
recording = si.NumpyRecording(
    [np.zeros((1, curated.get_num_channels()), dtype="float32")],
    sampling_frequency=curated.sampling_frequency,
    channel_ids=curated.channel_ids,
)
for key, values in curated.rec_attributes["properties"].items():
    recording.set_property(key, values)

with h5py.File(remfile.File(SOURCE_NWB_URL), "r") as file, pynwb.NWBHDF5IO(file=file, load_namespaces=True) as io:
    source = io.read()
    metadata = {
        "NWBFile": {
            "session_description": (
                f"Spike sorting of {SOURCE_ASSET} ({RECORDING}) by the AIND Ephys pipeline (${jobLabel}), "
                "curated with SpikeInterface GUI."
            ),
            "identifier": str(uuid.uuid4()),
            "session_start_time": source.session_start_time,
            "notes": json.dumps(curation),
            **({"session_id": source.session_id} if source.session_id else {}),
        },
        "Subject": {
            key: getattr(source.subject, key)
            for key in ("subject_id", "species", "sex", "age", "date_of_birth", "description", "strain", "genotype")
            if source.subject is not None and getattr(source.subject, key, None) is not None
        },
    }

nwbfile = make_nwbfile_from_metadata(metadata)
add_sorting_analyzer_to_nwbfile(
    curated,
    nwbfile=nwbfile,
    metadata=metadata,
    recording=recording,
    units_description=f"Units of {RECORDING} after curation with SpikeInterface GUI (curation JSON in /general/notes).",
)
nwbfile.units.resolution = 1 / curated.sampling_frequency

OUTPUT_DIR.mkdir(exist_ok=True)
nwb_path = OUTPUT_DIR / f"${jobLabel}_{RECORDING}_curated.nwb"
configure_and_write_nwbfile(nwbfile, nwbfile_path=nwb_path)
print(f"Wrote {nwb_path.resolve()}")
`;
}

// Code block with a copy button (wired up by initCopyCodeButtons). Each of
// *placeholders* is highlighted in the rendered code; the copied text is the
// plain code.
function renderCopyableCode(code, placeholders = [], language = "python") {
    let html = e(code);
    for (const token of placeholders) {
        html = html.split(e(token)).join(`<mark class="code-placeholder">${e(token)}</mark>`);
    }
    return `<div class="code-block">
    <button type="button" class="copy-code-btn" aria-label="Copy code to clipboard" title="Copy">${COPY_ICON}</button>
    <pre class="code-block-pre"><code class="language-${e(language)}">${html}</code></pre>
</div>`;
}

// Key identifying a run on the Curation page (?job=…): its job ID, else its
// capsule path (older entries without a job_id).
function runCurationKey(run) {
    return run.jobId ?? run.path;
}

function curationPageUrl(run) {
    return `?view=curation&job=${encodeURIComponent(runCurationKey(run))}`;
}

function isCuratableRun(run) {
    return run.status === "success" && runPostprocessedAnalyzers(run).length > 0;
}

// Run-card header indicator: a link opening the Curation page (in a new tab)
// with the script filled in for this run, and a muted marker for successful
// runs whose capsule has no postprocessed output (nothing to curate). Other
// statuses show nothing.
function renderCurationLink(run) {
    if (run.status !== "success") return "";
    if (!isCuratableRun(run)) {
        return `<span class="run-entry-curate-link run-entry-curate-missing" title="This job capsule has no derivatives/postprocessed output, so there is nothing to curate">✎ Not curatable</span>`;
    }
    return `<a class="run-entry-curate-link" href="${e(curationPageUrl(run))}" target="_blank" rel="noopener" title="Open a SpikeInterface GUI curation script for this run in a new tab">✎ Curate</a>`;
}

/* ─── Curation page (?view=curation) ─────────────────────────── */
const CURATION_SETUP_OPEN_KEY = "curationSetupOpen";

// Whether the setup-instructions card starts expanded: open unless this
// viewer collapsed it last time (a per-browser convenience only).
function curationSetupOpen() {
    try {
        return localStorage.getItem(CURATION_SETUP_OPEN_KEY) !== "0";
    } catch {
        return true;
    }
}

function rememberCurationSetupOpen(open) {
    try {
        localStorage.setItem(CURATION_SETUP_OPEN_KEY, open ? "1" : "0");
    } catch {
        /* storage unavailable; the card just starts open next time */
    }
}

function findCurationRun(runs, key) {
    if (!key) return null;
    return runs.find((run) => run.jobId === key || run.path === key) ?? null;
}

// Why a requested ?job= fell back to the placeholder template.
const CURATION_FALLBACK_REASONS = {
    missing: "was not found in the queue",
    uncuratable: "has no <code>derivatives/postprocessed/</code> output to curate",
    error: "could not be loaded",
};

// The Curation page: without a run, the script with placeholders and how to
// find each value; with one (opened from a run card's ✎ Curate), the script
// filled in for that job. *fallback* ({ jobKey, reason, detail? }, reason a
// CURATION_FALLBACK_REASONS key) explains why a requested job fell back to
// placeholders; every part of it is escaped here.
function renderCurationPage(run = null, fallback = null) {
    const P = CURATION_PLACEHOLDERS;
    const values = curationScriptValues(run);
    const code = (text) => `<code>${e(text)}</code>`;
    const dandisetUrl = run ? `${dandiBaseUrl(run.dandisetId)}/dandiset/${encodeURIComponent(run.dandisetId)}` : "";
    const filledHtml = run
        ? `<div class="curation-filled">
        Filled in for ${code(values.jobLabel)}
        <span class="run-sep">·</span>
        <a href="${e(dandisetUrl)}" target="_blank" rel="noopener">Dandiset ${e(run.dandisetId)}</a>
        ${run.dandiPath ? `<span class="run-sep">·</span><span class="curation-filled-asset">${e(run.dandiPath)}</span>` : ""}
        <span class="run-sep">·</span>
        <a href="${e(derivativesUrl(run.path))}" target="_blank" rel="noopener">↗ Derivatives${DANDI_ICON_HTML}</a>
    </div>`
        : "";
    const reasonHtml = fallback ? (CURATION_FALLBACK_REASONS[fallback.reason] ?? CURATION_FALLBACK_REASONS.error) : "";
    const noticeHtml = fallback
        ? `<p class="curation-notice">Job <code>${e(fallback.jobKey)}</code> ${reasonHtml}${fallback.detail ? ` (${e(fallback.detail)})` : ""}, so the scripts below show placeholders.</p>`
        : "";
    // A filled-in job can still fall back to a source placeholder (no source path or content id).
    const placeholders = run
        ? Object.values(P).filter((token) => token === values.sourceAsset || token === values.sourceNwbUrl)
        : Object.values(P);

    const derivativesLink = `<a href="${e(derivativesUrl("derivatives"))}" target="_blank" rel="noopener">Dandiset ${e(DERIVATIVES_DANDISET_ID)}'s derivatives</a>`;
    const steps = [
        ...(run
            ? [
                  `The scripts below are filled in with this job's postprocessed <code>SortingAnalyzer</code> Zarr asset${values.analyzers.length === 1 ? "" : "s"}, streamed from the DANDI Archive's public S3 bucket instead of being downloaded.${values.analyzers.length > 1 ? " Set <code>RECORDING</code> (the same in both scripts) to the recording you want to curate." : ""}`,
              ]
            : [
                  `Find the run's job capsule in ${derivativesLink} (a run card's <strong>↗ Derivatives</strong> button opens it). ${code(P.jobId)} is the capsule's folder name (<code>job-…</code>) and ${code(P.capsulePath)} its full path.`,
                  `Open the capsule's <code>derivatives/postprocessed/</code> folder: each <code>${e(P.recording)}.zarr</code> asset is one recording's <code>SortingAnalyzer</code>. Its ${code(P.zarrId)} is in the asset's metadata, whose <code>contentUrl</code> includes <code>https://dandiarchive.s3.amazonaws.com/zarr/${e(P.zarrId)}/</code>. It is also the asset's <code>content_id</code> in the Dandiset's <code>derivatives/paths.tsv</code>. Add one <code>ANALYZERS</code> entry per recording and set <code>RECORDING</code> to the one to curate.`,
                  `For the export, ${code(P.sourceAsset)} names the NWB file the job processed (<code>DANDI:&lt;dandiset&gt;/&lt;path&gt;</code>, the run's <strong>Path</strong> on the dashboard) and ${code(P.sourceNwbUrl)} is its S3 URL: the <code>contentUrl</code> in that asset's metadata starting with <code>https://dandiarchive.s3.amazonaws.com/blobs/</code>.`,
              ]),
        `Install <a href="${e(SPIKEINTERFACE_GUI_URL)}" target="_blank" rel="noopener">SpikeInterface GUI</a> with S3 support: <code>${e(SPIKEINTERFACE_GUI_INSTALL)}</code>.`,
        `Copy the curation script, save it (e.g.&nbsp;<code>curate.py</code>) and run it with Python. Loading the analyzer's extensions takes a minute or two over the network.`,
        `Label, merge or remove units in the unit list, and split them in the spike amplitude panel (new to it? watch the <a href="${e(SPIKEINTERFACE_GUI_TUTORIAL_URL)}" target="_blank" rel="noopener">SpikeInterface GUI video tutorial</a>), then click <strong>Save</strong> in the curation panel. The archive copy is read-only, so the curation is saved to a local JSON file in the SpikeInterface curation format; re-running the script resumes from it. The traces view is disabled because the postprocessed output does not include the recording.`,
        `To share the curation, install the export tools (<code>${e(CURATION_EXPORT_INSTALL)}</code>) and run the export script (e.g.&nbsp;<code>export_curation.py</code>) next to the curation JSON. It applies the curation and writes the curated units to a standalone NWB file in <code>curated/</code>: labels in a <code>quality</code> column, merged and split units flagged, the curation JSON in the file's notes, and the session and subject metadata copied from the job's source asset.`,
        `Anyone can then upload the curated file to any Dandiset they own by following <a href="${e(DANDI_UPLOAD_DOCS_URL)}" target="_blank" rel="noopener">DANDI's upload instructions</a>.`,
    ];
    const stepsHtml = steps
        .map(
            (html, i) => `<div class="params-instructions-step">
            <span class="params-instructions-num">${i + 1}</span>
            <span>${html}</span>
        </div>`
        )
        .join("");
    const scriptSection = (title, codeText, language = "python") => `<section class="curation-script">
        <div class="params-output-header">
            <span class="params-output-title">${e(title)}${run ? "" : " template"}</span>
        </div>
        ${renderCopyableCode(codeText, placeholders, language)}
    </section>`;

    return `<div class="curation-page">
    <details class="params-instructions curation-setup"${curationSetupOpen() ? " open" : ""}>
        <summary class="params-instructions-title curation-setup-title">How to curate a run</summary>
        ${stepsHtml}
    </details>
    ${noticeHtml}
    ${filledHtml}
    ${
        run
            ? ""
            : `<p class="curation-tip">Tip: click <strong>✎ Curate</strong> on a successful run in the <a href="?view=dashboard">dashboard</a> to open these scripts with every value filled in for that job.</p>`
    }
    ${scriptSection("Curation script", curationScript(values))}
    <h2 class="curation-section-heading">Export the curation to NWB</h2>
    ${scriptSection("Export script", curationExportScript(values))}
</div>`;
}

// ?job=<id> (from a run card's ✎ Curate) fills the script in for that job;
// without it, or when the job can't be resolved, the page shows placeholders.
async function initCurationPage() {
    const jobKey = new URLSearchParams(window.location.search).get("job");
    let run = null;
    let fallback = null;
    if (jobKey) {
        try {
            run = findCurationRun(parseQueueEntries(await fetchQueueState()), jobKey);
            if (!run) {
                fallback = { jobKey, reason: "missing" };
            } else if (runPostprocessedAnalyzers(run).length === 0) {
                fallback = { jobKey, reason: "uncuratable" };
                run = null;
            }
        } catch (err) {
            fallback = { jobKey, reason: "error", detail: err.message || "unknown error" };
        }
    }
    document.getElementById("runs").innerHTML = renderCurationPage(run, fallback);
    showDiffResults();
    document
        .querySelector(".curation-setup")
        ?.addEventListener("toggle", (evt) => rememberCurationSetupOpen(evt.currentTarget.open));
}

const COPY_ICON = `<svg class="copy-icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="9" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M10.5 3.5V3A1.5 1.5 0 0 0 9 1.5H4A1.5 1.5 0 0 0 2.5 3v7A1.5 1.5 0 0 0 4 11.5h.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>`;
const COPIED_ICON = `<svg class="copy-icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 8.5l3.2 3L13 4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const COPY_FAILED_ICON = `<svg class="copy-icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;

// Clipboard handler for every .copy-code-btn on the page (one delegated
// listener, so code blocks rendered later need no wiring). The icon briefly
// turns into a check (or a cross on failure) and the title says which.
function initCopyCodeButtons() {
    document.addEventListener("click", (evt) => {
        const btn = evt.target.closest?.(".copy-code-btn");
        if (!btn) return;
        const code = btn.closest(".code-block")?.querySelector("code")?.textContent ?? "";
        const done = (state) => {
            btn.dataset.state = state;
            btn.innerHTML = state === "copied" ? COPIED_ICON : COPY_FAILED_ICON;
            btn.title = state === "copied" ? "Copied!" : "Copy failed";
            setTimeout(() => {
                delete btn.dataset.state;
                btn.innerHTML = COPY_ICON;
                btn.title = "Copy";
            }, 1500);
        };
        if (!navigator.clipboard?.writeText) {
            done("failed");
            return;
        }
        navigator.clipboard.writeText(code).then(
            () => done("copied"),
            () => done("failed")
        );
    });
}

// Collapsed stand-in for a section whose backing artifact has not been
// fetched yet (quality_control.json, dataset_description.json). Without it
// the section is invisible until some other section's expand happens to
// trigger the on-demand hydration and it pops in out of nowhere — expanding
// the placeholder itself is the reveal that enqueues the fetch (see
// initHydrationPromotion), and updateRunCard swaps in the real content. The
// "…" count badge is a geometry stand-in for the real count: without it the
// summary row is a few pixels shorter than the loaded section's, so the page
// would shift when the content lands.
function renderSectionPlaceholder(section, title) {
    return `
<details class="run-section" data-section="${e(section)}">
    <summary class="run-section-title">
        ${e(title)}
        <span class="count-badge">…</span>
    </summary>
    <div class="section-loading">Loading ${e(title.toLowerCase())}…</div>
</details>`;
}

/* ─── Grouping helpers ──────────────────────────────────────── */
function groupBy(arr, keyFn) {
    const map = new Map();
    for (const item of arr) {
        const key = keyFn(item);
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(item);
    }
    return map;
}

function renderGroupBadges(runs) {
    const s = runs.filter((r) => r.status === "success").length;
    const p = runs.filter((r) => r.status === "partial").length;
    const f = runs.filter((r) => r.status === "failed").length;
    const q = runs.filter((r) => r.status === "queued").length;
    const st = runs.filter(isStalled).length;
    const l = runs.filter(isLost).length;
    const r = runs.filter(isRunningNow).length;
    const u = runs.length - s - p - f - q - st - l - r;
    const runsWithKnownByteCounts = runs.filter((run) => runByteCount(run) !== null).length;
    const totalBytes = sumRunByteCounts(runs);
    // A success count is provisional while any counted run's trace could still
    // flip it to failed — render it dimmed so an unconfirmed ✓ can't mislead.
    // Failed counts never need this: hydration can only add failures.
    const provisional = runs.some((r) => r.status === "success" && r.statusProvisional);
    // Fixed left-to-right priority: running → queued → stalled → success →
    // unknown → partial, with failures always furthest right.
    const parts = [];
    if (r)
        parts.push(
            `<span class="gbadge gbadge-running" title="${r} running run${r !== 1 ? "s" : ""}">${r}&thinsp;▶</span>`
        );
    if (q)
        parts.push(
            `<span class="gbadge gbadge-queued" title="${q} queued run${q !== 1 ? "s" : ""}">${q}&thinsp;⧗</span>`
        );
    if (st)
        parts.push(
            `<span class="gbadge gbadge-stalled" title="${st} stalled run${st !== 1 ? "s" : ""} (running for more than 24 hours)">${st}&thinsp;⚠</span>`
        );
    if (l)
        parts.push(
            `<span class="gbadge gbadge-lost" title="${l} lost run${l !== 1 ? "s" : ""} (task left the queue without uploading logs)">${l}&thinsp;⊘</span>`
        );
    if (s)
        parts.push(
            `<span class="gbadge gbadge-success${provisional ? " status-provisional" : ""}" title="${s} successful run${s !== 1 ? "s" : ""}${provisional ? " (pending trace confirmation)" : ""}">${s}&thinsp;✓</span>`
        );
    if (s) {
        // How many of the group's successful runs have postprocessed output
        // that can be opened on the Curation page.
        const c = runs.filter(isCuratableRun).length;
        parts.push(
            `<span class="gbadge gbadge-curatable${c ? "" : " gbadge-curatable-none"}" title="${c} of ${s} successful run${s !== 1 ? "s" : ""} ha${c === 1 ? "s" : "ve"} postprocessed output to curate">${c}/${s}&thinsp;✎</span>`
        );
    }
    if (u)
        parts.push(
            `<span class="gbadge gbadge-unknown" title="${u} unknown run${u !== 1 ? "s" : ""}">${u}&thinsp;?</span>`
        );
    if (p)
        parts.push(
            `<span class="gbadge gbadge-partial" title="${p} partial success${p !== 1 ? "es" : ""} (${PARTIAL_DESCRIPTION})">${p}&thinsp;≈</span>`
        );
    if (f)
        parts.push(
            `<span class="gbadge gbadge-failed" title="${f} failed run${f !== 1 ? "s" : ""}">${f}&thinsp;✗</span>`
        );
    if (runsWithKnownByteCounts) {
        const totalBytesLabel = formatByteCount(totalBytes);
        parts.push(
            `<span class="gbadge gbadge-bytes" title="DATA PROCESSED: ${totalBytesLabel}">DATA PROCESSED:&nbsp;${totalBytesLabel}</span>`
        );
    }
    return parts.join("");
}

function resolveRegistryAlias(hash, registry) {
    if (!hash) return null;
    const normalizedHash = String(hash).toLowerCase();
    const exactHashMatches = [];
    const prefixHashMatches = [];
    for (const entry of registry) {
        if (entry.md5 === normalizedHash) {
            exactHashMatches.push(entry);
        } else if (entry.md5.startsWith(normalizedHash)) {
            prefixHashMatches.push(entry);
        }
    }
    const candidates = exactHashMatches.length > 0 ? exactHashMatches : prefixHashMatches;
    const FALLBACK_ALIAS_PRIORITY = 1;
    const aliasPriority = (entry) => entry.priority ?? FALLBACK_ALIAS_PRIORITY;
    candidates.sort((a, b) => aliasPriority(b) - aliasPriority(a) || a.alias.localeCompare(b.alias));
    return candidates[0] ?? null;
}

function renderRegistryLink(prefix, hash, registry, subdir) {
    if (!hash) return "";
    const match = resolveRegistryAlias(hash, registry);
    if (!match) return `${prefix}:&nbsp;${e(String(hash))}`;
    const sourceUrl = e(`${AIND_EPHYS_PIPELINE_CODE_URL}/${subdir}/${match.path}`);
    return `${prefix}:&nbsp;<a class="src-link" href="${sourceUrl}" target="_blank" rel="noopener">${e(match.alias)}</a>`;
}

function pipelineCompareRef(version) {
    const versionText = String(version ?? "");
    const hashPart = pipelineCompareRefCandidates(versionText)[0];
    if (hashPart) {
        return hashPart;
    }
    return versionText;
}

function pipelineCompareRefCandidates(version) {
    return String(version ?? "")
        .split("+")
        .slice(1)
        .filter((part) => COMMIT_HASH_PATTERN.test(part));
}

const _pipelineCompareRefCache = new Map();

async function resolvePipelineCompareRef(version) {
    const versionText = String(version ?? "");
    const refs = pipelineCompareRefCandidates(versionText);
    if (refs.length === 0) {
        // The pipeline's tags have no "v", which earlier jobs recorded.
        return versionText.replace(/^v(?=\d)/, "");
    }
    for (const ref of refs) {
        if (ref.length === FULL_COMMIT_HASH_LENGTH) {
            return ref;
        }
        if (_pipelineCompareRefCache.has(ref)) {
            const cachedResolved = await _pipelineCompareRefCache.get(ref);
            if (cachedResolved) {
                return cachedResolved;
            }
            continue;
        }
        const request = (async () => {
            try {
                const resp = await cachedFetch(`${PIPELINE_API_BASE}/commits/${encodeURIComponent(ref)}`, {
                    headers: { Accept: "application/vnd.github+json" },
                });
                // Only an answer that there is no such commit is final.
                if (!resp.ok && ![404, 422].includes(resp.status)) _pipelineCompareRefCache.delete(ref);
                if (!resp.ok) return null;
                const data = await resp.json();
                return typeof data?.sha === "string" && data.sha ? data.sha : null;
            } catch {
                _pipelineCompareRefCache.delete(ref);
                return null;
            }
        })();
        _pipelineCompareRefCache.set(ref, request);
        const resolved = await request;
        if (resolved) {
            return resolved;
        }
    }
    return refs[0] ?? versionText;
}

async function fetchPipelineCompareSummary(baseRef, headRef) {
    if (!baseRef || !headRef || baseRef === headRef) {
        return { kind: "same-ref" };
    }
    try {
        const resp = await cachedFetch(
            `${PIPELINE_API_BASE}/compare/${encodeURIComponent(baseRef)}...${encodeURIComponent(headRef)}`,
            {
                headers: { Accept: "application/vnd.github+json" },
            }
        );
        if (!resp.ok) {
            const message = [403, 429].includes(resp.status)
                ? "GitHub allows only so many of these requests an hour, and they are used up for now."
                : `Unable to load pipeline compare details (HTTP ${resp.status}).`;
            return { kind: "error", message };
        }
        const data = await resp.json();
        return {
            kind: "compare",
            aheadBy: Number(data?.ahead_by ?? 0),
            behindBy: Number(data?.behind_by ?? 0),
            totalCommits: Number(data?.total_commits ?? 0),
            files: Array.isArray(data?.files) ? data.files : [],
            commits: Array.isArray(data?.commits) ? data.commits : [],
        };
    } catch {
        return { kind: "error", message: "Unable to load pipeline compare details." };
    }
}

function isPlainObject(value) {
    return Object.prototype.toString.call(value) === "[object Object]";
}

async function fetchRegistryFile(path, subdir, kindLabel) {
    const resp = await cachedFetch(codeRepoRawUrl(`src/dandi_compute_code/aind_ephys_pipeline/${subdir}/${path}`));
    if (!resp.ok) {
        throw new Error(`Failed to load registered ${kindLabel} file ${path} (HTTP ${resp.status}).`);
    }
    return resp;
}

/* ─── Params page: the Compare tab ──────────────────────────── */
// Compares two registered files or pipeline versions, after the comparison of
// software environments on NeurodataWithoutBorders/nwb-benchmarks-dashboard:
// From and To lists, one column of old → new values, and a badge and a count
// for each kind of change. The address holds what is compared.
const AIND_PIPELINE_NAME = "aind+ephys";
const COMPARE_CHANGE_MARKS = { added: "+", removed: "−", changed: "~", same: "" };

// Each kind's `loadChoices` resolves to what its lists offer, those in use first
// and then the newest: { id, names, label, inUse, description, sourceUrl } and
// the file's `path` or the commit's `ref`, by which `compare` loads two of them
// for `render`.
const COMPARE_KINDS = {
    params: {
        label: "Parameter sets",
        hideSameLabel: "Hide unchanged parameters",
        loadChoices: loadParamsChoices,
        compare: compareParamsFiles,
        render: renderParamsComparison,
    },
    config: {
        label: "Cluster configs",
        hideSameLabel: "Hide unchanged lines",
        loadChoices: loadConfigChoices,
        compare: compareConfigFiles,
        render: renderConfigComparison,
    },
    pipeline: {
        label: "Pipeline versions",
        hideSameLabel: null,
        loadChoices: loadPipelineChoices,
        compare: comparePipelineVersions,
        render: renderPipelineComparison,
    },
};

const pluralize = (count, noun) => `${count.toLocaleString("en-US")} ${noun}${count === 1 ? "" : "s"}`;

// A registry can name one file several times, as "default" and "default-v1.5.3".
// The file is offered once, and its versioned name, which never moves on to
// another file, goes in the address.
function registryChoices(registry, { subdir, versionedName, inUse }) {
    if (registry.length === 0) throw new Error("The registry could not be loaded.");
    const useOrder = (choice) => inUse.findIndex((name) => choice.names.includes(name));
    const choices = [...groupBy(registry, (entry) => entry.md5).values()].reverse().map((entries) => {
        const names = entries.map((entry) => entry.alias);
        const versioned = entries.find((entry) => versionedName.test(entry.alias)) ?? entries[0];
        const others = names.filter((name) => name !== versioned.alias);
        return {
            id: versioned.alias,
            names,
            label: others.length > 0 ? `${others.join(", ")} (${versioned.alias})` : versioned.alias,
            inUse: names.some((name) => inUse.includes(name)),
            description: versioned.description,
            path: versioned.path,
            sourceUrl: codeRepoBlobUrl(`src/dandi_compute_code/aind_ephys_pipeline/${subdir}/${versioned.path}`),
        };
    });
    const used = choices.filter((choice) => choice.inUse).sort((a, b) => useOrder(a) - useOrder(b));
    return [...used, ...choices.filter((choice) => !choice.inUse)];
}

// The keys of the parameter sets the queue runs every qualifying asset with.
async function fetchParamsInUse() {
    const params = (await fetchQueueConfig())?.pipelines?.[AIND_PIPELINE_NAME]?.params;
    return Array.isArray(params) ? params.filter((key) => typeof key === "string") : [];
}

async function loadParamsChoices() {
    const [inUse] = await Promise.all([fetchParamsInUse(), ensureRegistriesLoaded()]);
    return registryChoices(PARAMS_REGISTRY, { subdir: "params", versionedName: /-v\d/, inUse });
}

async function loadConfigChoices() {
    await ensureRegistriesLoaded();
    return registryChoices(CONFIG_REGISTRY, { subdir: "configs", versionedName: /^v\d+$/, inUse: ["default"] });
}

// The versions of the AIND pipeline that jobs ran with. The LFP pipeline's
// versions are those of dandi-compute-core, which has no tags to compare.
async function loadPipelineChoices() {
    const runs = parseQueueEntries(await fetchQueueState()).filter((run) => run.pipelineName === AIND_PIPELINE_NAME);
    const versions = await Promise.all(
        [...groupBy(runs, (run) => run.pipelineVersion)].map(async ([version, members]) => ({
            version,
            jobs: members.length,
            ref: await resolvePipelineCompareRef(version),
        }))
    );
    // Jobs can record one commit in several ways, the shortest of which is shown.
    return [...groupBy(versions, ({ ref }) => ref)]
        .map(([ref, recorded]) => {
            const names = recorded.map(({ version }) => version).sort((a, b) => a.length - b.length);
            const id = names[0].replace(/^v(?=\d)/, "");
            const jobs = recorded.reduce((sum, each) => sum + each.jobs, 0);
            return {
                id,
                names: [id, ...names],
                label: id,
                inUse: false,
                description: `Used by ${pluralize(jobs, "job")}.`,
                ref,
                sourceUrl: `${PIPELINE_REPO_URL}/tree/${encodeURIComponent(ref)}`,
            };
        })
        .sort((a, b) => compareVersionsDescending(a.id, b.id));
}

// A file's settings by their dotted path, in file order. A list is one value,
// so that a changed item does not shift the ones after it.
function flattenParams(value, path = []) {
    if (isPlainObject(value) && (Object.keys(value).length > 0 || path.length === 0)) {
        return Object.entries(value).flatMap(([key, child]) => flattenParams(child, [...path, key]));
    }
    return [{ path, value }];
}

function compareParams(from, to) {
    const before = new Map(flattenParams(from).map((leaf) => [leaf.path.join("."), leaf]));
    const after = new Map(flattenParams(to).map((leaf) => [leaf.path.join("."), leaf]));
    // An object emptied or filled shows by its settings, not as a change of its own.
    const isEmptied = (key) =>
        [before, after].some((leaves) => isPlainObject(leaves.get(key)?.value)) &&
        [...before.keys(), ...after.keys()].some((other) => other.startsWith(`${key}.`));
    const keys = [...new Set([...after.keys(), ...before.keys()])].filter((key) => !isEmptied(key));
    return keys.map((key) => {
        const { path } = after.get(key) ?? before.get(key);
        const [old, now] = [before.get(key)?.value, after.get(key)?.value];
        let change = "changed";
        if (!before.has(key)) change = "added";
        else if (!after.has(key)) change = "removed";
        else if (JSON.stringify(old) === JSON.stringify(now)) change = "same";
        return {
            path: key,
            section: path.length > 1 ? path[0] : "General",
            name: path.slice(path.length > 1 ? 1 : 0).join("."),
            from: old,
            to: now,
            change,
        };
    });
}

// The lines of two texts in order, each in both ("same") or in one of them,
// with its line number in each: their longest common subsequence.
function compareLines(fromText, toText) {
    const from = fromText.replace(/\n$/, "").split("\n");
    const to = toText.replace(/\n$/, "").split("\n");
    const common = Array.from({ length: from.length + 1 }, () => new Array(to.length + 1).fill(0));
    for (let i = from.length - 1; i >= 0; i--) {
        for (let j = to.length - 1; j >= 0; j--) {
            common[i][j] = from[i] === to[j] ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);
        }
    }
    const lines = [];
    let [i, j] = [0, 0];
    while (i < from.length || j < to.length) {
        if (i < from.length && j < to.length && from[i] === to[j]) {
            lines.push({ change: "same", from: ++i, to: ++j, text: to[j - 1] });
        } else if (j >= to.length || (i < from.length && common[i + 1][j] >= common[i][j + 1])) {
            lines.push({ change: "removed", from: ++i, to: null, text: from[i - 1] });
        } else {
            lines.push({ change: "added", from: null, to: ++j, text: to[j - 1] });
        }
    }
    return lines;
}

async function compareParamsFiles(from, to) {
    const files = [from, to].map(async ({ path }) => (await fetchRegistryFile(path, "params", "params")).json());
    const [before, after] = await Promise.all(files);
    return compareParams(before, after);
}

async function compareConfigFiles(from, to) {
    const files = [from, to].map(async ({ path }) => (await fetchRegistryFile(path, "configs", "config")).text());
    const [before, after] = await Promise.all(files);
    return compareLines(before, after);
}

function comparePipelineVersions(from, to) {
    return fetchPipelineCompareSummary(from.ref, to.ref);
}

function renderChangeBadge(change, label = change) {
    const mark = COMPARE_CHANGE_MARKS[change];
    return `<span class="compare-badge compare-${change}">${mark ? `${mark} ` : ""}${e(label)}</span>`;
}

// A sentence, then a chip counting each kind of change there is.
function renderCompareSummary(text, items) {
    const chips = ["changed", "added", "removed"]
        .map((change) => [change, items.filter((item) => item.change === change).length])
        .filter(([, count]) => count > 0)
        .map(([change, count]) => renderChangeBadge(change, `${count} ${change}`));
    return `<p class="compare-summary"><strong>${e(text)}</strong>${chips.join("")}</p>`;
}

const renderCompareNote = (text) => `<p class="compare-note">${e(text)}</p>`;

function renderCompareValue(value) {
    if (value === undefined) return "–";
    return Array.isArray(value)
        ? `[${value.map((item) => JSON.stringify(item)).join(", ")}]`
        : String(JSON.stringify(value));
}

function renderParamsRow(row) {
    const values =
        row.change === "same"
            ? `<span class="compare-old">${e(renderCompareValue(row.to))}</span>`
            : `<span class="compare-old">${e(renderCompareValue(row.from))}</span><span class="compare-arrow compare-${row.change}">→</span><strong>${e(renderCompareValue(row.to))}</strong>`;
    return `<tr><th scope="row" title="${e(row.path)}">${e(row.name)}</th><td class="compare-values">${values}</td><td>${renderChangeBadge(row.change)}</td></tr>`;
}

function renderParamsComparison(rows, { from, to, hideSame }) {
    const differing = rows.filter((row) => row.change !== "same");
    const shown = hideSame ? differing : rows;
    const text =
        differing.length === 0
            ? `These two sets have the same ${rows.length.toLocaleString("en-US")} parameters.`
            : `${differing.length.toLocaleString("en-US")} of ${pluralize(rows.length, "parameter")} ${differing.length === 1 ? "differs" : "differ"}`;
    const summary = renderCompareSummary(text, rows);
    if (shown.length === 0) return summary;
    const sections = [...groupBy(shown, (row) => row.section)]
        .map(
            ([section, members]) =>
                `<tbody><tr class="compare-section"><th colspan="3" scope="colgroup">${e(section)}<span class="compare-count">${members.length}</span></th></tr>${members.map(renderParamsRow).join("")}</tbody>`
        )
        .join("");
    return `${summary}<div class="compare-scroll" tabindex="0" role="region" aria-label="Parameters"><table class="compare-table"><thead><tr><th scope="col">Parameter</th><th scope="col">${e(from.id)} → ${e(to.id)}</th><th scope="col">Change</th></tr></thead>${sections}</table></div>`;
}

// The changed lines with three lines around them, or every line.
function renderConfigComparison(lines, { hideSame }) {
    const CONTEXT_LINES = 3;
    const differing = lines.filter((line) => line.change !== "same");
    const text =
        differing.length === 0
            ? "These two configs are the same."
            : `${pluralize(differing.length, "line")} ${differing.length === 1 ? "differs" : "differ"}`;
    const summary = renderCompareSummary(text, lines);
    const near = new Set(
        lines.flatMap((line, index) =>
            line.change === "same"
                ? []
                : Array.from({ length: 2 * CONTEXT_LINES + 1 }, (_, offset) => index + offset - CONTEXT_LINES)
        )
    );
    const shown = lines.map((line, index) => ({ line, index })).filter(({ index }) => !hideSame || near.has(index));
    if (shown.length === 0) return summary;
    const gapRow = (skipped) =>
        skipped > 0 ? `<tr class="compare-gap"><td colspan="4">${pluralize(skipped, "unchanged line")}</td></tr>` : "";
    const rows = shown
        .map(({ line, index }, position) => {
            return `${gapRow(index - (position > 0 ? shown[position - 1].index + 1 : 0))}<tr class="compare-line compare-${line.change}"><td>${line.from ?? ""}</td><td>${line.to ?? ""}</td><td>${COMPARE_CHANGE_MARKS[line.change]}</td><td><code>${e(line.text)}</code></td></tr>`;
        })
        .join("");
    return `${summary}<div class="compare-scroll" tabindex="0" role="region" aria-label="Config lines"><table class="compare-lines"><thead class="visually-hidden"><tr><th scope="col">Line before</th><th scope="col">Line after</th><th scope="col">Change</th><th scope="col">Text</th></tr></thead><tbody>${rows}${gapRow(lines.length - 1 - shown.at(-1).index)}</tbody></table></div>`;
}

const PIPELINE_FILE_CHANGES = { added: "added", removed: "removed" };

function renderPipelineComparison(summary, { from, to }) {
    const compareUrl = `${PIPELINE_REPO_URL}/compare/${encodeURIComponent(from.ref)}...${encodeURIComponent(to.ref)}`;
    const link = `<p class="compare-note"><a href="${e(compareUrl)}" target="_blank" rel="noopener">View this comparison on GitHub ↗</a></p>`;
    if (summary.kind === "error") return renderCompareNote(summary.message) + link;
    if (summary.kind === "same-ref") return renderCompareNote("These two versions are the same commit.");
    if (summary.aheadBy === 0 && summary.behindBy > 0) {
        return renderCompareNote(`${to.label} came before ${from.label}. Swap the two to see what changed.`) + link;
    }
    const files = summary.files.map((file) => ({
        name: file.filename ?? "(unknown file)",
        change: PIPELINE_FILE_CHANGES[file.status] ?? "changed",
        lines: `+${Number(file.additions ?? 0)} −${Number(file.deletions ?? 0)}`,
    }));
    const text = `${pluralize(summary.totalCommits, "commit")}, ${pluralize(files.length, "file")} changed`;
    const fileRows = files
        .map(
            (file) =>
                `<tr><th scope="row">${e(file.name)}</th><td class="compare-values">${file.lines}</td><td>${renderChangeBadge(file.change)}</td></tr>`
        )
        .join("");
    const commitRows = summary.commits
        .map((commit) => {
            const sha = String(commit?.sha ?? "");
            const message = String(commit?.commit?.message ?? "").split("\n")[0] || "(no commit message)";
            return `<tr><th scope="row"><a href="${e(`${PIPELINE_REPO_URL}/commit/${encodeURIComponent(sha)}`)}" target="_blank" rel="noopener">${e(sha.slice(0, 7))}</a></th><td colspan="2">${e(message)}</td></tr>`;
        })
        .join("");
    const section = (title, count, rows) =>
        rows
            ? `<tbody><tr class="compare-section"><th colspan="3" scope="colgroup">${title}<span class="compare-count">${count}</span></th></tr>${rows}</tbody>`
            : "";
    return `${renderCompareSummary(text, files)}${link}<div class="compare-scroll" tabindex="0" role="region" aria-label="Commits and files"><table class="compare-table"><thead><tr><th scope="col">Commit or file</th><th scope="col">Message or lines</th><th scope="col">Change</th></tr></thead>${section("Commits", summary.commits.length, commitRows)}${section("Files", files.length, fileRows)}</table></div>`;
}

// What the address asks to compare.
function parseCompareState(search = window.location.search) {
    const params = new URLSearchParams(search);
    const kind = Object.hasOwn(COMPARE_KINDS, params.get("what")) ? params.get("what") : "params";
    return { kind, from: params.get("from"), to: params.get("to"), hideSame: params.get("all") !== "1" };
}

// The pair to compare. A side that names none of the choices gets one of the
// first two sets in use, or else of the newest version and the one before it.
function chooseComparedPair(choices, { from = null, to = null } = {}) {
    const find = (name) => choices.find((choice) => choice.names.includes(name));
    const twoInUse = choices.filter((choice) => choice.inUse).length > 1;
    const defaults = twoInUse ? choices.slice(0, 2) : [choices[1], choices[0]];
    const chosenFrom = find(from) ?? defaults.find((choice) => choice !== find(to));
    const chosenTo = [find(to), defaults[1], defaults[0]].find((choice) => choice && choice !== chosenFrom);
    return { from: chosenFrom, to: chosenTo };
}

function renderCompareOptions(choices, selected) {
    const option = (choice) =>
        `<option value="${e(choice.id)}"${choice === selected ? " selected" : ""}>${e(choice.label)}</option>`;
    const used = choices.filter((choice) => choice.inUse);
    const others = choices.filter((choice) => !choice.inUse);
    if (used.length === 0 || others.length === 0) return choices.map(option).join("");
    return `<optgroup label="In use">${used.map(option).join("")}</optgroup><optgroup label="Other registered files">${others.map(option).join("")}</optgroup>`;
}

// A description from a registry, whose `code` marks become elements.
const renderRegistryText = (text) => e(text ?? "").replace(/`([^`]+)`/g, "<code>$1</code>");

function renderComparedChoice(title, choice) {
    return `<div><dt>${title}: <a href="${e(choice.sourceUrl)}" target="_blank" rel="noopener">${e(choice.label)} ↗</a></dt><dd>${renderRegistryText(choice.description)}</dd></div>`;
}

function renderCompareShell({ kind, hideSame }) {
    const kinds = Object.entries(COMPARE_KINDS)
        .map(
            ([key, { label }]) =>
                `<a class="page-tab" data-view="compare-${key}"${key === kind ? ' aria-current="true"' : ""} href="${e(paramsTabUrl("compare", key === "params" ? {} : { what: key }))}">${e(label)}</a>`
        )
        .join("");
    const { hideSameLabel } = COMPARE_KINDS[kind];
    return `<section class="compare-card">
    <nav class="page-tabs compare-kinds" aria-label="What to compare">${kinds}</nav>
    <div class="compare-pickers">
        <label class="compare-picker"><span>From</span><select data-part="from" disabled><option>Loading…</option></select></label>
        <button type="button" data-part="swap" class="params-toolbar-btn" aria-label="Swap From and To" title="Swap From and To" disabled>⇄</button>
        <label class="compare-picker"><span>To</span><select data-part="to" disabled><option>Loading…</option></select></label>
        ${hideSameLabel ? `<label class="compare-toggle"><input type="checkbox" data-part="hide-same"${hideSame ? " checked" : ""} disabled> ${hideSameLabel}</label>` : ""}
        ${kind === "params" ? `<button type="button" data-part="download" class="params-toolbar-btn" disabled>Download TSV</button>` : ""}
    </div>
    <dl data-part="about" class="compare-about"></dl>
    <p data-part="status" class="visually-hidden" role="status"></p>
    <div data-part="missing"></div>
    <div data-part="result" aria-busy="true"></div>
</section>`;
}

// The compared parameters as a table to download, unchanged ones included if shown.
function paramsComparisonTsv(rows, { from, to, hideSame }) {
    const cell = (value) => (value === undefined ? "" : String(JSON.stringify(value)).replace(/\t/g, " "));
    const lines = rows
        .filter((row) => !hideSame || row.change !== "same")
        .map((row) => [row.path, cell(row.from), cell(row.to), row.change]);
    return [["parameter", from.id, to.id, "change"], ...lines].map((line) => `${line.join("\t")}\n`).join("");
}

function downloadText(fileName, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
}

async function initCompareTab(container) {
    const state = parseCompareState();
    const { kind } = state;
    const { label, loadChoices, compare, render } = COMPARE_KINDS[kind];
    container.innerHTML = renderCompareShell(state);
    const element = (part) => container.querySelector(`[data-part="${part}"]`);

    function showResult(html) {
        element("result").innerHTML = html;
        element("result").removeAttribute("aria-busy");
        // Only the sentence above the table is read out, not all of it.
        element("status").textContent =
            element("result").querySelector(".compare-summary, .compare-note")?.textContent ?? "";
    }

    let choices = [];
    try {
        choices = await loadChoices();
        if (choices.length < 2) throw new Error("There are not two of them to compare.");
    } catch (err) {
        for (const id of ["from", "to"]) element(id).innerHTML = "<option>—</option>";
        showResult(renderCompareNote(`Could not load the ${label.toLowerCase()}. ${err?.message ?? ""}`));
        return false;
    }

    let pair = chooseComparedPair(choices, state);
    let result = null; // what was loaded for `pair`, or null until it is
    let generation = 0;
    const shown = () => ({ ...pair, hideSame: state.hideSame });

    function writeAddress() {
        const params = { from: pair.from.id, to: pair.to.id };
        if (kind !== "params") params.what = kind;
        if (!state.hideSame) params.all = "1";
        // The reader may have gone to another tab, or another comparison, meanwhile.
        const panel = container.closest(".params-panel");
        if (!panel?.isConnected) return;
        panel.dataset.address = paramsTabUrl("compare", params);
        if (!panel.hidden) window.history.replaceState(null, "", panel.dataset.address);
    }

    async function load() {
        const current = ++generation;
        result = null;
        if (element("download")) element("download").disabled = true;
        element("from").innerHTML = renderCompareOptions(choices, pair.from);
        element("to").innerHTML = renderCompareOptions(
            choices.filter((choice) => choice !== pair.from),
            pair.to
        );
        element("about").innerHTML = renderComparedChoice("From", pair.from) + renderComparedChoice("To", pair.to);
        element("result").setAttribute("aria-busy", "true");
        try {
            const loaded = await compare(pair.from, pair.to);
            if (current !== generation) return;
            result = loaded;
            showResult(render(result, shown()));
            if (element("download")) element("download").disabled = false;
        } catch (err) {
            if (current === generation) showResult(renderCompareNote(err?.message ?? "Could not compare the two."));
        }
        // Without the sets in use, the list still works but starts from another pair.
        const isListComplete = kind !== "params" || choices.some((choice) => choice.inUse);
        const isLoaded = result !== null && result.kind !== "error" && isListComplete;
        container.closest(".params-panel")?.toggleAttribute("data-failed", !isLoaded);
    }

    function choose(from, to) {
        // Choosing the other side's item swaps the two.
        pair = chooseComparedPair(choices, { from, to: from === to ? pair.from.id : to });
        element("missing").innerHTML = "";
        writeAddress();
        return load();
    }

    for (const id of ["from", "to", "swap", "hide-same"]) {
        if (element(id)) element(id).disabled = false;
    }
    element("from").addEventListener("change", (evt) => choose(evt.target.value, pair.to.id));
    element("to").addEventListener("change", (evt) => choose(pair.from.id, evt.target.value));
    element("swap").addEventListener("click", () => choose(pair.to.id, pair.from.id));
    element("hide-same")?.addEventListener("change", (evt) => {
        state.hideSame = evt.target.checked;
        writeAddress();
        if (result) showResult(render(result, shown()));
    });
    element("download")?.addEventListener("click", () =>
        downloadText(
            `params_${pair.from.id}_${pair.to.id}.tsv`,
            paramsComparisonTsv(result, shown()),
            "text/tab-separated-values"
        )
    );

    const missing = ["from", "to"].filter((side) => state[side] && !pair[side].names.includes(state[side]));
    if (missing.length > 0) {
        const notes = missing.map(
            (side) => `${state[side]} is not in the list, so ${pair[side].label} is shown instead.`
        );
        element("missing").innerHTML = renderCompareNote(notes.join(" "));
        writeAddress();
    }
    await load();
}

/* ─── Nested rendering ──────────────────────────────────────── */
function renderDandisets(runs) {
    const byDandiset = groupBy(runs, (r) => r.dandisetId);
    const dandisetIds = [...byDandiset.keys()].sort((a, b) => {
        if (_sortMode === "dandiset_id") {
            const dandisetCompare = String(a ?? "").localeCompare(String(b ?? ""));
            return _sortDirection === "asc" ? dandisetCompare : -dandisetCompare;
        }
        // Sort dandisets by most recent run (runs are already sorted newest-first)
        const aDate = byDandiset.get(a)[0]?.runDate ?? "";
        const bDate = byDandiset.get(b)[0]?.runDate ?? "";
        return bDate.localeCompare(aDate);
    });
    const autoExpand = dandisetIds.length === 1;
    return dandisetIds.map((id) => renderDandisetGroup(id, byDandiset.get(id), autoExpand)).join("");
}

// The stable data-group-key values a run belongs to, from dandiset down to
// session. Shared by the renderers, badge refresh, and lazy body rendering.
function runGroupKeys(run) {
    return [
        `d:${run.dandisetId}`,
        `s:${run.dandisetId}/${run.subject}`,
        `e:${run.dandisetId}/${run.subject}/${run.session ?? ""}`,
    ];
}

// Group bodies render lazily: a collapsed group contributes only its summary
// row (label, counts, status badges) to the DOM, and its body — ultimately the
// full run cards — is built on first open (see renderLazyGroupBody). This
// keeps page memory proportional to what the user has expanded rather than to
// the total queue size. _openGroupKeys mirrors which groups are open so full
// re-renders (sort/layout toggles, filter-membership flushes) rebuild the same
// expansion state.
function groupIsOpen(key, autoExpand) {
    if (autoExpand) _openGroupKeys.add(key);
    return autoExpand || _openGroupKeys.has(key);
}

function renderDandisetGroupBody(runs, autoExpand = false) {
    const dandisetId = runs[0]?.dandisetId;
    const bySubject = groupBy(runs, (r) => r.subject);
    const subjects = [...bySubject.keys()].sort();
    const autoExpandSubject = autoExpand && subjects.length === 1;
    return subjects.map((s) => renderSubjectGroup(dandisetId, s, bySubject.get(s), autoExpandSubject)).join("");
}

function renderDandisetGroup(dandisetId, runs, autoExpand = false) {
    const bySubject = groupBy(runs, (r) => r.subject);
    const subjects = [...bySubject.keys()].sort();
    const key = `d:${dandisetId}`;
    const open = groupIsOpen(key, autoExpand);
    const subjectHtml = open ? renderDandisetGroupBody(runs, autoExpand) : "";

    return `
<details class="dandiset-group" data-group-key="d:${e(dandisetId)}"${open ? ' open data-body-rendered="1"' : ""}>
    <summary class="dandiset-summary">
        <span class="dandiset-summary-inner">
            <a class="dandiset-link" href="${e(neurosiftDandisetUrl(dandisetId))}"
               target="_blank" rel="noopener" onclick="event.stopPropagation()">${NEUROSIFT_ICON_HTML}Dandiset&nbsp;${e(dandisetId)}</a>
            <a class="dandi-view-link" href="${dandiBaseUrl(dandisetId)}/dandiset/${e(dandisetId)}"
               target="_blank" rel="noopener" onclick="event.stopPropagation()">${DANDI_ICON_HTML}Sourcedata&nbsp;↖</a>
            <span class="group-meta">
                <span class="group-count">${subjects.length}&nbsp;subject${subjects.length !== 1 ? "s" : ""}</span>
                <span class="run-sep">·</span>
                <span class="group-count">${runs.length}&nbsp;run${runs.length !== 1 ? "s" : ""}</span>
            </span>
            <span class="group-badges">${renderGroupBadges(runs)}</span>
            <a class="narrow-link" href="${narrowUrl({ dandiset: dandisetId })}"
               title="Narrow view to Dandiset ${e(dandisetId)}" onclick="event.stopPropagation()">⊕ Narrow</a>
        </span>
    </summary>
    <div class="dandiset-body" data-group-body>
        ${subjectHtml}
    </div>
</details>`;
}

function renderSubjectGroupBody(runs, autoExpand = false) {
    const dandisetId = runs[0]?.dandisetId;
    const subject = runs[0]?.subject;
    const bySession = groupBy(runs, (r) => r.session);
    // Sort sessions; null (no session) sorts last
    const sessions = [...bySession.keys()].sort((a, b) => {
        if (a === null) return 1;
        if (b === null) return -1;
        return String(a).localeCompare(String(b));
    });
    const autoExpandSession = autoExpand && sessions.length === 1;
    return sessions
        .map((ses) => renderSessionGroup(dandisetId, subject, ses, bySession.get(ses), autoExpandSession))
        .join("");
}

function renderSubjectGroup(dandisetId, subject, runs, autoExpand = false) {
    // Whether the subject lives under sourcedata/ (derived from each run's dandi_path).
    const inSourcedata = runs.some((r) => r.inSourcedata);
    const location = inSourcedata ? `sourcedata/sub-${subject}` : `sub-${subject}`;
    const subjectUrl = `${dandiBaseUrl(dandisetId)}/dandiset/${e(dandisetId)}/draft/files?location=${e(location)}`;

    const bySession = groupBy(runs, (r) => r.session);
    const sessions = [...bySession.keys()];
    const key = `s:${dandisetId}/${subject}`;
    const open = groupIsOpen(key, autoExpand);
    const sessionHtml = open ? renderSubjectGroupBody(runs, autoExpand) : "";

    return `
<details class="subject-group" data-group-key="s:${e(dandisetId)}/${e(subject)}"${open ? ' open data-body-rendered="1"' : ""}>
    <summary class="subject-summary">
        <span class="group-summary-inner">
            <a class="group-link" href="${e(subjectUrl)}" target="_blank" rel="noopener"
               onclick="event.stopPropagation()">${DANDI_ICON_HTML}Sub:&nbsp;<strong>${e(subject)}</strong></a>
            <span class="group-meta">
                <span class="group-count">${sessions.length}&nbsp;session${sessions.length !== 1 ? "s" : ""}</span>
            </span>
            <span class="group-badges">${renderGroupBadges(runs)}</span>
            <a class="narrow-link" href="${narrowUrl({ dandiset: dandisetId, subject })}"
               title="Narrow view to Sub: ${e(subject)}" onclick="event.stopPropagation()">⊕ Narrow</a>
        </span>
    </summary>
    <div class="subject-body" data-group-body>
        ${sessionHtml}
    </div>
</details>`;
}

function renderSessionGroupBody(runs) {
    return runs.map(renderRunEntry).join("");
}

function renderSessionGroup(dandisetId, subject, session, runs, autoExpand = false) {
    const rep = runs.find((r) => r.contentHash) ?? runs[0];
    const sessionLabel = session !== null ? session : "—";
    const sessionHref = neurosiftSessionUrl(dandisetId, rep.contentHash);
    const sessionLinkHtml = sessionHref
        ? `<a class="group-link" href="${e(sessionHref)}"
              target="_blank" rel="noopener" onclick="event.stopPropagation()">${NEUROSIFT_ICON_HTML}Ses:&nbsp;<strong>${e(sessionLabel)}</strong></a>`
        : `<span class="group-label">Ses:&nbsp;<strong>${e(sessionLabel)}</strong></span>`;

    const key = `e:${dandisetId}/${subject}/${session ?? ""}`;
    const open = groupIsOpen(key, autoExpand);
    const runsHtml = open ? renderSessionGroupBody(runs) : "";

    return `
<details class="session-group" data-group-key="e:${e(dandisetId)}/${e(subject)}/${e(session ?? "")}"${open ? ' open data-body-rendered="1"' : ""}>
    <summary class="session-summary">
        <span class="group-summary-inner">
            ${sessionLinkHtml}
            <span class="group-meta">
                <span class="group-count">${runs.length}&nbsp;job${runs.length !== 1 ? "s" : ""}</span>
            </span>
            <span class="group-badges">${renderGroupBadges(runs)}</span>
            <a class="narrow-link" href="${narrowUrl({ dandiset: dandisetId, subject, session })}"
               title="Narrow view to Ses: ${e(session)}" onclick="event.stopPropagation()">⊕ Narrow</a>
        </span>
    </summary>
    <div class="session-body" data-group-body>
        ${runsHtml}
    </div>
</details>`;
}

function renderPipelineVersionGroup(dandisetId, subject, session, pipelineName, pipelineVersion, runs) {
    const byParams = groupBy(runs, (r) => `${r.paramsProfile}\x00${r.configHash}`);
    const paramKeys = [...byParams.keys()].sort();
    const paramsHtml = paramKeys
        .map((key) => {
            const sep = key.indexOf("\x00");
            const paramsProfile = key.slice(0, sep);
            const configHash = key.slice(sep + 1);
            return renderParamsGroup(paramsProfile, configHash, byParams.get(key));
        })
        .join("");

    return `
<details class="pipeline-version-group" data-group-key="v:${e(dandisetId)}/${e(subject)}/${e(session ?? "")}/${e(pipelineVersion)}">
    <summary class="pipeline-version-summary">
        <span class="group-summary-inner">
            <span class="group-pipeline">${renderPipelineInfo(pipelineName, pipelineVersion)}</span>
            <span class="group-meta">
                <span class="group-count">${paramKeys.length}&nbsp;configuration${paramKeys.length !== 1 ? "s" : ""}</span>
            </span>
            <span class="group-badges">${renderGroupBadges(runs)}</span>
            <a class="narrow-link" href="${e(narrowUrl({ dandiset: dandisetId, subject, session, pipelineVersion }))}"
               title="Narrow view to version: ${e(pipelineVersion)}" onclick="event.stopPropagation()">⊕ Narrow</a>
        </span>
    </summary>
    <div class="pipeline-version-body">
        ${paramsHtml}
    </div>
</details>`;
}

function renderParamsGroup(paramsProfile, configHash, runs) {
    const runsHtml = runs.map(renderRunEntry).join("");
    const paramsLabel = renderRegistryLink("Params", paramsProfile, PARAMS_REGISTRY, "params");
    const configLabel = configHash
        ? `&nbsp;·&nbsp;${renderRegistryLink("Config", configHash, CONFIG_REGISTRY, "configs")}`
        : "";

    return `
<details class="params-group" data-group-key="p:${e(paramsProfile ?? "")}/${e(configHash ?? "")}">
    <summary class="params-summary">
        <span class="group-summary-inner">
            <span class="group-label">${paramsLabel}${configLabel}</span>
            <span class="group-meta">
                <span class="group-count">${runs.length}&nbsp;run${runs.length !== 1 ? "s" : ""}</span>
            </span>
            <span class="group-badges">${renderGroupBadges(runs)}</span>
        </span>
    </summary>
    <div class="params-body">
        ${runsHtml}
    </div>
</details>`;
}

/* ─── Flat view rendering ───────────────────────────────────── */
function renderFlatRunEntry(run) {
    const { className: sc, label: slbl, title: stitle } = runStatusBadge(run);

    const hasSourceVersions = run.generatedBy && run.generatedBy.length > 0;
    const bytes = runByteCount(run);
    const bytesHtml =
        bytes === null
            ? ""
            : `<span class="run-sep">·</span><span class="run-bytes">Asset size:&nbsp;${formatByteCount(bytes)}</span>`;

    const dandiPath = String(run.dandiPath ?? "").trim();
    const dandiPathParts = String(dandiPath).split("/").filter(Boolean);
    const terminalPart = dandiPathParts[dandiPathParts.length - 1] ?? "";
    const dandiDirectoryParts = terminalPart.toLowerCase().endsWith(".nwb")
        ? dandiPathParts.slice(0, -1)
        : dandiPathParts;
    const dandiDirectory = dandiDirectoryParts.join("/");
    const fallbackLocation = run.inSourcedata ? `sourcedata/sub-${run.subject}` : `sub-${run.subject}`;
    const location = dandiDirectory ? `${dandiDirectory}/` : fallbackLocation;
    const dandiPathLabel = dandiPath || location;
    const dandiPathUrl = `${dandiBaseUrl(run.dandisetId)}/dandiset/${e(run.dandisetId)}/draft/files?location=${encodeURIComponent(location)}`;

    return `
<div class="run-entry flat-run-entry ${sc}" data-run-key="${e(run.path)}">
    <div class="run-entry-header flat-run-header">
        <a class="dandi-view-link" href="${dandiBaseUrl(run.dandisetId)}/dandiset/${e(run.dandisetId)}" target="_blank" rel="noopener">${DANDI_ICON_HTML}Sourcedata&nbsp;↖</a>
        <span class="status-badge ${sc}${run.statusProvisional ? " status-provisional" : ""}"${run.statusProvisional ? ' title="Pass/fail pending trace confirmation"' : stitle ? ` title="${e(stitle)}"` : ""}>${slbl}</span>
        ${renderRunTags(run)}
        <span class="flat-run-context">
            <a class="flat-ctx-link" href="${e(neurosiftDandisetUrl(run.dandisetId))}" target="_blank" rel="noopener">${NEUROSIFT_ICON_HTML}Dandiset&nbsp;${e(run.dandisetId)}</a>
            <span class="run-sep">·</span>
            <a class="flat-ctx-link flat-ctx-path" href="${e(dandiPathUrl)}" target="_blank" rel="noopener">${DANDI_ICON_HTML}Path:&nbsp;<strong>${e(dandiPathLabel)}</strong></a>
            ${run.runDate ? `<span class="flat-ctx-break"></span><span class="flat-ctx-text flat-ctx-date">${e(run.runDate)}</span>` : ""}
            <span class="run-sep">·</span>
            <span class="flat-ctx-text">${renderRegistryLink("Params", run.paramsProfile, PARAMS_REGISTRY, "params")}</span>
            ${run.configHash ? `<span class="run-sep">·</span><span class="flat-ctx-text">${renderRegistryLink("Config", run.configHash, CONFIG_REGISTRY, "configs")}</span>` : ""}
        </span>
        ${bytesHtml}
        <span class="run-attempt">${runIdentityLabel(run)}</span>
        <a class="run-entry-derivatives-link" href="${e(derivativesUrl(run.path))}" target="_blank" rel="noopener">↗ Derivatives${DANDI_ICON_HTML}</a>
        ${renderCurationLink(run)}
    </div>

    ${hasSourceVersions ? renderSourceVersionsSection(run.generatedBy) : ""}
    ${renderRunSections(run)}
</div>`;
}

// Flat layout materializes cards in chunks: the DOM (and its memory) grows via
// the "Show more" button rather than scaling with the whole queue up front.
function renderFlatList(runs) {
    const sorted = sortRuns(runs);
    const visible = sorted.slice(0, _flatRenderLimit);
    const hidden = sorted.length - visible.length;
    const moreHtml =
        hidden > 0
            ? `<button class="layout-btn flat-show-more" type="button" data-flat-more>
        Show ${Math.min(hidden, FLAT_RENDER_CHUNK)} more (${hidden} not shown)
    </button>`
            : "";
    return `<div class="flat-list">${visible.map(renderFlatRunEntry).join("")}</div>${moreHtml}`;
}

function initFlatShowMore() {
    const runsEl = document.getElementById("runs");
    if (!runsEl || runsEl.dataset.flatMoreInit) return;
    runsEl.dataset.flatMoreInit = "1";
    runsEl.addEventListener("click", (evt) => {
        if (!evt.target.closest("[data-flat-more]")) return;
        _flatRenderLimit += FLAT_RENDER_CHUNK;
        rerenderRuns();
    });
}

/* ─── Layout toggle ─────────────────────────────────────────── */
function renderLayoutBar() {
    const isFlat = _layoutMode === "flat";
    const isAscending = _sortDirection === "asc";
    const sortOptionsHtml = SORT_MODES.map(
        (mode) => `<option value="${mode}"${_sortMode === mode ? " selected" : ""}>${SORT_MODE_LABELS[mode]}</option>`
    ).join("");
    const hideQueuedHtml =
        parseViewMode() === "dashboard"
            ? `<label class="layout-hide-queued" title="Leave out jobs that have not started yet">
            <input type="checkbox" data-hide-queued${parseHideQueued() ? " checked" : ""}>
            Hide queued
        </label>`
            : "";
    return `<div class="layout-bar">
    <div class="layout-bar-group">
        <span class="layout-bar-label">View:</span>
        <button class="layout-btn${isFlat ? " layout-btn-active" : ""}" data-layout="flat" aria-pressed="${isFlat}">Flat</button>
        <button class="layout-btn${!isFlat ? " layout-btn-active" : ""}" data-layout="tree" aria-pressed="${!isFlat}">Tree</button>
    </div>
    <div class="layout-bar-group layout-bar-group-sort">
        <label class="layout-sort-wrap">
            <span class="layout-bar-label">Sort by:</span>
            <select class="layout-sort-select" data-sort-mode aria-label="Sort runs">${sortOptionsHtml}</select>
        </label>
        <button
            class="layout-btn layout-sort-direction-btn"
            type="button"
            data-sort-direction
            aria-label="${isAscending ? "Sort ascending" : "Sort descending"}"
            aria-pressed="${isAscending}"
            title="${isAscending ? "Sort ascending" : "Sort descending"}"
        >${isAscending ? "↑" : "↓"}</button>
    </div>
    <div class="layout-bar-group">
        ${hideQueuedHtml}
        <button
            class="layout-btn layout-btn-refresh"
            type="button"
            data-refresh-queue
            aria-label="Refresh queue state"
            title="Clear cache and reload queue state"
        >↺ Refresh</button>
    </div>
</div>`;
}

function renderRunList(runs) {
    const hiddenCount = runs.length === 0 ? searchedRuns().length : 0;
    if (hiddenCount > 0) {
        const jobs = hiddenCount === 1 ? "The only matching job is" : `All ${hiddenCount} matching jobs are`;
        return `<p class="runs-empty">${jobs} queued. Untick "Hide queued" to show ${hiddenCount === 1 ? "it" : "them"}.</p>`;
    }
    return _layoutMode === "flat" ? renderFlatList(runs) : renderDandisets(runs);
}

function rerenderRuns() {
    document.getElementById("runs").innerHTML = renderRunList(sortRuns(_filteredRuns));
    initInlineHtmlFrames();
}

function initLayoutToggle() {
    const bar = document.getElementById("layout-bar");
    if (!bar) return;
    // Always sync the bar HTML with the current layout/sort state (e.g. after a data reload).
    bar.innerHTML = renderLayoutBar();
    // Attach event listeners only once per element; subsequent calls only need the HTML update above.
    if (bar.dataset.initialized) return;
    bar.dataset.initialized = "1";
    bar.addEventListener("click", (ev) => {
        const btn = ev.target.closest("[data-layout]");
        if (btn) {
            const mode = btn.dataset.layout;
            if (mode === _layoutMode) return;
            _layoutMode = mode;
            localStorage.setItem("layoutMode", mode);
            updateLayoutModeUrl(mode);
            bar.innerHTML = renderLayoutBar();
            rerenderRuns();
            return;
        }
        const directionBtn = ev.target.closest("[data-sort-direction]");
        if (directionBtn) {
            _sortDirection = _sortDirection === "desc" ? "asc" : "desc";
            localStorage.setItem("sortDirection", _sortDirection);
            updateSortDirectionUrl(_sortDirection);
            bar.innerHTML = renderLayoutBar();
            rerenderRuns();
            return;
        }
        const refreshBtn = ev.target.closest("[data-refresh-queue]");
        if (!refreshBtn) return;
        // Only the queue/archive state caches are cleared: per-run S3 blobs are
        // content-addressed (immutable), so new results always arrive as new
        // blob URLs in the freshly fetched state.
        clearQueueStateCache();
        loadQueueData();
    });
    bar.addEventListener("change", (ev) => {
        const hideQueuedBox = ev.target.closest("[data-hide-queued]");
        if (hideQueuedBox) {
            const hideQueued = hideQueuedBox.checked;
            localStorage.setItem("hideQueued", String(hideQueued));
            updateHideQueuedUrl(hideQueued);
            // A load in flight reads the new value from the URL when it lands.
            if (_activeFilterKey === null) return;
            softResetForFilterChange({ live: true });
            bar.querySelector("[data-hide-queued]")?.focus();
            return;
        }
        const select = ev.target.closest("[data-sort-mode]");
        if (!select) return;
        const mode = select.value;
        if (mode === _sortMode) return;
        _sortMode = mode;
        localStorage.setItem("sortMode", mode);
        updateSortModeUrl(mode);
        bar.innerHTML = renderLayoutBar();
        rerenderRuns();
    });
}
/* ─── Log modal ─────────────────────────────────────────────── */
let _modalGeneration = 0;
// The open log's name in the page's address (see setLogInAddress).
let _openLogRef = null;
// The page's own title, while an open log has replaced it.
let _pageTitle = null;
// What had the focus before the modal opened.
let _focusBeforeModal = null;

/* ─── Inline "Open" object URLs ─────────────────────────────────
   S3 blob objects are content-addressed and extension-less, so linking the
   "↗ Open" button directly at the blob URL makes the browser download the file
   instead of rendering it. Instead we wrap the already-fetched bytes in a Blob
   with an explicit MIME type and point "Open" at the resulting object URL, which
   opens inline in a new tab. Tracked URLs are revoked when the next modal opens
   (an already-opened tab keeps its loaded copy).                              */
let _modalObjectUrls = [];

function makeObjectUrl(parts, type) {
    try {
        const blob = new Blob(parts, type ? { type } : undefined);
        const objUrl = URL.createObjectURL(blob);
        _modalObjectUrls.push(objUrl);
        return objUrl;
    } catch {
        return null;
    }
}

function revokeModalObjectUrls() {
    for (const objUrl of _modalObjectUrls) {
        try {
            URL.revokeObjectURL(objUrl);
        } catch {
            /* already revoked or unsupported */
        }
    }
    _modalObjectUrls = [];
}

// Build a tiny self-contained HTML document that embeds an image by URL, and
// return it as an object URL. Opening this in a new tab renders the image inline
// (an <img> element displays a resource regardless of its content-disposition,
// unlike a top-level navigation to the raw blob, which S3 serves as a download).
// No fetch of the image bytes is required, so this works even without CORS.
function makeImageViewerObjectUrl(url, label) {
    const safeUrl = e(url);
    const safeLabel = e(label || "Image");
    const viewerHtml =
        `<!doctype html><html><head><meta charset="utf-8">` +
        `<meta name="viewport" content="width=device-width, initial-scale=1">` +
        `<title>${safeLabel}</title></head>` +
        `<body style="margin:0;background:#111;display:flex;align-items:center;justify-content:center;min-height:100vh">` +
        `<img src="${safeUrl}" alt="${e(label || "")}" style="max-width:100%;max-height:100vh;object-fit:contain"></body></html>`;
    return makeObjectUrl([viewerHtml], "text/html");
}

// Ctrl+A, or Cmd+A on macOS. A keyboard layout with no Latin "a", such as a
// Cyrillic one, is matched by the key's position instead.
function isSelectAllShortcut(evt) {
    if (!(evt.ctrlKey || evt.metaKey) || evt.altKey || evt.shiftKey) return false;
    const key = evt.key.toLowerCase();
    const isLatinLetter = /^[a-z]$/.test(key);
    const isSelectAll = key === "a" || (!isLatinLetter && evt.code === "KeyA");
    return isSelectAll;
}

// Selects the open modal's content in place of the whole page behind it. A
// field left focused behind the modal loses focus, so that copying takes the
// modal's selection.
function selectModalContent(evt) {
    const field =
        evt.target instanceof Element ? evt.target.closest("input, textarea, select, [contenteditable]") : null;
    evt.preventDefault();
    field?.blur();
    window.getSelection().selectAllChildren(document.getElementById("log-modal-body"));
}

function initModal() {
    document.getElementById("log-modal-close").addEventListener("click", closeLogModal);
    document.getElementById("log-modal-share").addEventListener("click", copyLogLink);
    // Back and Forward can change which log the address names without leaving the page.
    window.addEventListener("popstate", () => {
        const logRef = new URLSearchParams(window.location.search).get("log");
        if (!logRef) {
            if (document.getElementById("log-modal")?.hidden === false) closeLogModal();
        } else if (logRef !== _openLogRef && _activeFilterKey !== null) {
            openLinkedLog(_runsInScope);
        }
    });
    document.getElementById("log-modal").addEventListener("click", (evt) => {
        if (evt.target === document.getElementById("log-modal")) closeLogModal();
    });
    document.addEventListener("keydown", (evt) => {
        if (document.getElementById("log-modal").hidden) return;
        if (evt.key === "Escape") closeLogModal();
        else if (isSelectAllShortcut(evt)) selectModalContent(evt);
    });

    document.getElementById("runs").addEventListener("click", (evt) => {
        const btn = evt.target.closest(".log-link");
        if (!btn) return;
        openLogModal({
            fileUrl: btn.dataset.logUrl,
            title: btn.dataset.logLabel,
            isHtml: btn.dataset.logHtml === "true",
            asTable: btn.dataset.logTable === "true",
            logRef: btn.dataset.logRef ?? null,
        });
    });

    const runsEl = document.getElementById("runs");
    if (runsEl) {
        runsEl.addEventListener("click", (evt) => {
            const link = evt.target.closest(".viz-link");
            if (!link) return;
            evt.preventDefault();
            openVizModal(link.dataset.vizUrl, link.dataset.vizLabel);
        });
    }
}

const SHARE_LABEL = "🔗 Share link";

// Names the log file shown in the modal in the page's address ("<job ID>/<file
// name>"), or takes it out (null). The address then opens the same page with the
// same log (see openLinkedLog). It replaces the address rather than adding to the
// history, and no filter reads it, so the list behind the modal stays as it is.
function setLogInAddress(logRef) {
    const url = new URL(window.location.href);
    if (!logRef && !url.searchParams.has("log")) return;
    if (logRef) url.searchParams.set("log", logRef);
    else url.searchParams.delete("log");
    url.search = url.searchParams.toString().replaceAll("%2F", "/");
    window.history.replaceState(null, "", url);
}

function copyLogLink() {
    const button = document.getElementById("log-modal-share");
    const show = (label) => {
        button.textContent = label;
        setTimeout(() => (button.textContent = SHARE_LABEL), 1500);
    };
    if (!navigator.clipboard?.writeText) return show("Copy failed");
    navigator.clipboard.writeText(window.location.href).then(
        () => show("Link copied"),
        () => show("Copy failed")
    );
}

function setModalExternalLink(externalHref) {
    const extLink = document.getElementById("log-modal-external");
    if (externalHref) {
        extLink.href = externalHref;
        extLink.hidden = false;
    } else {
        extLink.hidden = true;
        extLink.removeAttribute("href");
    }
}

function setModalTitle(title) {
    const modalBox = document.querySelector("#log-modal .log-modal-box");
    const titleEl = document.getElementById("log-modal-title");
    titleEl.textContent = title ?? "";
    titleEl.hidden = !title;
    if (title) {
        modalBox?.setAttribute("aria-labelledby", "log-modal-title");
        modalBox?.removeAttribute("aria-label");
    } else {
        modalBox?.removeAttribute("aria-labelledby");
        modalBox?.setAttribute("aria-label", "Details");
    }
}

// Opens the log file the page's address names (see setLogInAddress), from the
// page's loaded jobs.
function openLinkedLog(runs) {
    const logRef = new URLSearchParams(window.location.search).get("log");
    if (!logRef) return;
    const [, jobId, fileName] = /^([^/]*)\/?(.*)$/s.exec(logRef);
    const run = runs.find((r) => r.jobId && r.jobId === jobId);
    const fileUrl = run ? resolveBlobUrl(run, `${run.path}/logs/${fileName}`) : null;
    if (fileUrl) {
        const title = `${logLabel(fileName)} — ${jobId}`;
        openLogModal({ fileUrl, title, logRef, ...logFormat(fileName) });
        return;
    }
    // Failed jobs get moved to the archive, so a link can outlive its job's
    // place on this page.
    const archiveHref = `?${new URLSearchParams({ view: "archive", log: logRef })}`;
    const coversArchive = _viewMode === "archive" || (_viewMode === "issues" && parseFilter().source !== "main");
    let problem = `${e(jobId)} is not on this page.`;
    if (!jobId || !fileName) {
        problem = "This link does not name a log file.";
    } else if (run) {
        problem = `${e(jobId)} has no log file named ${e(fileName)}.`;
    } else if (!coversArchive) {
        problem += ` It may have been archived, so <a href="${e(archiveHref)}">look for its log on the Archived Runs page</a>.`;
    }
    if (_openLogRef) {
        closeLogModal();
        setLogInAddress(logRef);
    }
    openHtmlModal("Log not found", `<p class="log-modal-error">${problem}</p>`);
}

// The page behind the modal is inert, so that the keyboard cannot open or filter
// anything there while the address names the open log.
function setModalShown(shown) {
    const overlay = document.getElementById("log-modal");
    if (shown && overlay.hidden) _focusBeforeModal = document.activeElement;
    overlay.hidden = !shown;
    document.body.style.overflow = shown ? "hidden" : "";
    for (const element of document.body.children) {
        if (element !== overlay) element.toggleAttribute("inert", shown);
    }
}

// `logRef` names the file in the page's address while it is open, which is what
// "Share link" copies. A job without an ID has none, and gets "Open" instead.
function openLogModal({ fileUrl, title, isHtml, asTable, logRef = null }) {
    const bodyEl = document.getElementById("log-modal-body");

    const generation = ++_modalGeneration;
    revokeModalObjectUrls();

    setModalTitle(title);
    // Hide "Open" until the content is loaded; we then point it at an inline
    // object URL so the browser renders the file instead of downloading it.
    setModalExternalLink(null);
    _openLogRef = logRef;
    if (logRef) setLogInAddress(logRef);
    document.getElementById("log-modal-share").hidden = !logRef;
    _pageTitle ??= document.title;
    document.title = title;
    setModalShown(true);

    bodyEl.innerHTML = `<div class="log-modal-loading"><div class="spinner"></div> Loading…</div>`;
    // So that the keyboard scrolls the log rather than the page behind it.
    bodyEl.tabIndex = -1;
    bodyEl.focus();
    fetchLogText(fileUrl).then((content) => {
        if (_modalGeneration !== generation) return;
        if (content === null) {
            // Fall back to the raw URL so the user can still try to retrieve it.
            setModalExternalLink(fileUrl);
            bodyEl.innerHTML = `<p class="log-modal-error">Failed to load log file.</p>`;
            return;
        }
        if (!logRef) {
            setModalExternalLink(makeObjectUrl([content], isHtml ? "text/html" : "text/plain") ?? fileUrl);
        }
        bodyEl.innerHTML = "";
        if (isHtml) {
            // Use srcdoc so the report renders inline regardless of the source
            // host's framing headers.
            const iframe = document.createElement("iframe");
            iframe.className = "log-modal-iframe";
            iframe.setAttribute("sandbox", "allow-scripts");
            iframe.setAttribute("title", title);
            iframe.srcdoc = content;
            bodyEl.appendChild(iframe);
        } else if (asTable) {
            // Render tab-separated content (e.g. Nextflow trace.txt) as a table,
            // falling back to plain text if it doesn't parse into rows.
            const tableHtml = tsvToTableHtml(content);
            if (tableHtml) {
                bodyEl.innerHTML = tableHtml;
            } else {
                const pre = document.createElement("pre");
                pre.className = "log-modal-text";
                pre.textContent = content;
                bodyEl.appendChild(pre);
            }
        } else {
            const pre = document.createElement("pre");
            pre.className = "log-modal-text";
            pre.textContent = content;
            bodyEl.appendChild(pre);
        }
    });
}

// Convert tab-separated text into a themed table. Returns null when there isn't
// at least a header plus one data row.
function tsvToTableHtml(text) {
    const rows = String(text)
        .replace(/\r\n/g, "\n")
        .split("\n")
        .filter((line) => line.length > 0)
        .map((line) => line.split("\t"));
    if (rows.length < 2) return null;
    const [header, ...body] = rows;
    const thead = `<thead><tr>${header.map((c) => `<th>${e(c)}</th>`).join("")}</tr></thead>`;
    const tbody = `<tbody>${body
        .map((cells) => `<tr>${cells.map((c) => `<td>${e(c)}</td>`).join("")}</tr>`)
        .join("")}</tbody>`;
    return `<div class="log-modal-table-wrap"><table class="trace-table log-modal-table">${thead}${tbody}</table></div>`;
}

function closeLogModal() {
    _modalGeneration++;
    setModalShown(false);
    document.getElementById("log-modal-share").hidden = true;
    document.getElementById("log-modal-body").innerHTML = "";
    // Redrawing the page behind a log replaces the button that opened it. Another
    // card's list of a common issue can have a button for the same log.
    const cardKey = (element) => element?.closest("[data-run-key]")?.dataset.runKey;
    const opener = _focusBeforeModal?.isConnected
        ? _focusBeforeModal
        : [...document.querySelectorAll("#runs .log-link")].find(
              (button) => button.dataset.logRef === _openLogRef && cardKey(button) === cardKey(_focusBeforeModal)
          );
    opener?.focus({ preventScroll: true });
    _focusBeforeModal = null;
    if (_pageTitle !== null) document.title = _pageTitle;
    _pageTitle = null;
    _openLogRef = null;
    setLogInAddress(null);
}

function openHtmlModal(title, html) {
    const bodyEl = document.getElementById("log-modal-body");

    _modalGeneration++;
    revokeModalObjectUrls();

    setModalTitle(title);
    setModalExternalLink(null);
    setModalShown(true);
    bodyEl.innerHTML = html;
}

function openVizModal(url, label) {
    const bodyEl = document.getElementById("log-modal-body");

    _modalGeneration++;
    revokeModalObjectUrls();

    setModalTitle(label);
    setModalShown(true);

    // The image itself loads from the direct S3 URL: <img> renders a resource
    // inline regardless of its content-disposition.
    bodyEl.innerHTML = "";
    const img = document.createElement("img");
    img.className = "viz-modal-img";
    img.src = url;
    img.alt = label;
    bodyEl.appendChild(img);

    // "Open" points at a self-contained HTML viewer (not the raw blob), so the
    // new tab renders the image inline instead of downloading it.
    setModalExternalLink(makeImageViewerObjectUrl(url, label) ?? url);
}

async function fetchLogText(fileUrl) {
    if (!fileUrl) return null;
    try {
        const resp = await cachedFetch(fileUrl);
        if (!resp.ok) return null;
        return resp.text();
    } catch {
        return null;
    }
}

// Every inline-report iframe ever registered for height messages. A single
// module-level "message" listener sizes whichever registered frame reported;
// frames that have left the DOM (e.g. replaced by a hydration update) are
// pruned as messages arrive. One shared listener (instead of one per
// invocation) keeps per-card hydration updates from accumulating listeners.
const _inlineFrameSet = new Set();
let _inlineFrameListenerInstalled = false;

// _framePatchedContent holds the fully-patched HTML for each iframe, populated
// asynchronously; _frameInjected tracks which iframes already had their srcdoc
// set; _frameFetching dedups in-flight content fetches. Report HTML is fetched
// AND injected lazily — only once the iframe is no longer inside a closed
// <details>. Fetch-on-reveal matters as much as inject-on-reveal: Nextflow
// report/timeline files run to megabytes each, so eagerly fetching them for
// every run both floods the S3 connection pool (starving the trace/status
// hydration passes) and pins the whole queue's report HTML in memory at once —
// enough to OOM the tab on large queues. Injection additionally waits for
// visibility so chart libraries (e.g. Highcharts in timeline.html) render in a
// non-zero container and avoid invalid negative <rect> widths. Module-level
// (weak, so replaced cards' frames drop out) because toggle listeners and
// content fetches can come from different initInlineHtmlFrames invocations.
const _framePatchedContent = new WeakMap();
const _frameInjected = new WeakSet();
const _frameFetching = new WeakSet();

function maybeInjectFrame(iframe) {
    if (_frameInjected.has(iframe)) return;
    if (!_framePatchedContent.has(iframe)) return; // content not yet fetched
    if (iframe.closest("details:not([open])")) return; // still inside a closed <details>
    _frameInjected.add(iframe);
    iframe.srcdoc = _framePatchedContent.get(iframe);
}

// The injected script reports scrollHeight on load AND responds to a
// 'requestHeight' message from the parent. The parent re-requests when a
// collapsed <details> is opened, because the iframe layout is zero-height
// while the section is hidden. Sandboxed srcdoc iframes have opaque origin so
// evt.origin === 'null'; we also verify evt.source is one of our known iframe
// windows as an additional guard.
const INLINE_FRAME_HEIGHT_SCRIPT = `<script>
(function(){
function send(){window.parent.postMessage({type:'iframeHeight',h:document.documentElement.scrollHeight},'*');}
if(document.readyState==='complete'){send();}else{window.addEventListener('load',send);}
window.addEventListener('message',function(e){if(e.source===window.parent&&e.data&&e.data.type==='requestHeight')send();});
})();
</script>`;

// Injected into <head> for most reports: nudge the browser's default
// color-scheme to light so any unset colors pick up readable dark-on-white
// defaults. timeline.html (Nextflow-generated) has an *explicit* dark navy
// background in its own CSS, so color-scheme alone cannot help — override
// background + text explicitly for it.
const INLINE_FRAME_LIGHT_STYLE = "<style>html{color-scheme:light;}</style>";
const INLINE_FRAME_TIMELINE_LIGHT_STYLE =
    "<style>html,body{background:#ffffff!important;color:#333333!important;color-scheme:light;}</style>";

// Fetch, patch, and (once visible) inject one report iframe's content. Safe to
// call repeatedly — in-flight and already-fetched frames are no-ops.
async function ensureFrameContent(iframe) {
    if (_frameInjected.has(iframe) || _frameFetching.has(iframe)) return;
    if (_framePatchedContent.has(iframe)) return maybeInjectFrame(iframe);
    _frameFetching.add(iframe);
    try {
        const content = await fetchLogText(iframe.dataset.srcdocUrl);
        const html =
            content !== null
                ? content
                : '<body style="font-family:sans-serif;padding:20px;color:#e05c5c">Failed to load report.</body>';
        // Insert the light-mode override and height-reporter into the document.
        // Prefer inserting the style in <head> and the script before </body>.
        const isTimeline = iframe.dataset.srcdocName === "timeline.html";
        const styleToInject = isTimeline ? INLINE_FRAME_TIMELINE_LIGHT_STYLE : INLINE_FRAME_LIGHT_STYLE;
        const lcHtml = html.toLowerCase();
        const headClose = lcHtml.indexOf("</head>");
        const bodyClose = lcHtml.lastIndexOf("</body>");
        let patched =
            headClose !== -1 ? html.slice(0, headClose) + styleToInject + html.slice(headClose) : styleToInject + html;
        // styleToInject was inserted at or before bodyClose, so adjust the position by its length.
        const adjustedBodyClose = bodyClose !== -1 ? bodyClose + styleToInject.length : -1;
        patched =
            adjustedBodyClose !== -1
                ? patched.slice(0, adjustedBodyClose) + INLINE_FRAME_HEIGHT_SCRIPT + patched.slice(adjustedBodyClose)
                : patched + INLINE_FRAME_HEIGHT_SCRIPT;
        _framePatchedContent.set(iframe, patched);
    } finally {
        _frameFetching.delete(iframe);
    }
    maybeInjectFrame(iframe);
}

function ensureInlineFrameListener() {
    if (_inlineFrameListenerInstalled) return;
    _inlineFrameListenerInstalled = true;
    window.addEventListener("message", (evt) => {
        if (typeof evt.origin !== "string" || (evt.origin !== "null" && evt.origin !== window.location.origin)) return;
        if (!evt.data || evt.data.type !== "iframeHeight") return;
        for (const iframe of _inlineFrameSet) {
            if (!iframe.isConnected) {
                _inlineFrameSet.delete(iframe);
                continue;
            }
            if (iframe.contentWindow === evt.source && evt.data.h > 0) {
                iframe.style.height = evt.data.h + "px";
            }
        }
    });
}

/* Wire lazy fetch-and-inject for inline report iframes under `root` — the
   whole document by default, or a single replaced run card during hydration.
   Content is only fetched once an iframe is revealed (no closed <details>
   ancestor), either immediately below or via the toggle listeners. */
function initInlineHtmlFrames(root = document) {
    // Sweep frames whose cards left the DOM (hydration replacements) so the
    // strong references here don't pin detached card trees in memory.
    for (const iframe of _inlineFrameSet) {
        if (!iframe.isConnected) _inlineFrameSet.delete(iframe);
    }
    const frames = Array.from(root.querySelectorAll("iframe[data-srcdoc-url]"));
    for (const iframe of frames) _inlineFrameSet.add(iframe);
    ensureInlineFrameListener();

    // When a <details> containing inline frames is opened, fetch/inject any
    // frames it reveals and request a fresh height measurement from frames
    // that are already loaded. State lives at module level (see
    // _framePatchedContent) so listeners attached by one invocation (e.g. a
    // group opener wired earlier) also serve iframes registered by a
    // later one (e.g. a run card replaced during hydration).
    root.querySelectorAll("details").forEach((details) => {
        if (details.dataset.framesWired) return;
        if (!details.querySelector("iframe[data-srcdoc-url]")) return;
        details.dataset.framesWired = "1";
        details.addEventListener("toggle", () => {
            if (!details.open) return;
            requestAnimationFrame(() => {
                details.querySelectorAll("iframe[data-srcdoc-url]").forEach((iframe) => {
                    if (_frameInjected.has(iframe)) {
                        if (iframe.contentWindow) {
                            // '*' is required: sandboxed srcdoc iframes have opaque ('null') origin,
                            // which is not a valid targetOrigin — only '*' reaches them.
                            // The message contains no sensitive data ({type:'requestHeight'} only).
                            iframe.contentWindow.postMessage({ type: "requestHeight" }, "*");
                        }
                    } else if (!iframe.closest("details:not([open])")) {
                        // Fetch only frames this open actually revealed — a
                        // group opening must not pull reports for cards whose
                        // Reports section is itself still closed.
                        ensureFrameContent(iframe);
                    }
                });
            });
        });
    });

    // Fetch content now only for frames that are already revealed (e.g. a
    // hydration update replaced a card whose Reports section was open).
    for (const iframe of frames) {
        if (!iframe.closest("details:not([open])")) ensureFrameContent(iframe);
    }
}

/* ─── Params page: its tabs, and the Overview tab ───────────── */
const PARAMS_TABS = {
    overview: { label: "Overview", intro: "", init: initParamsOverview },
    register: {
        label: "Register",
        intro: `Create a custom parameter file for the <a href="${PIPELINE_REPO_URL}" target="_blank" rel="noopener">AIND Ephys Pipeline</a> and submit it for use in the compute pipeline.`,
        init: initParamsEditor,
    },
    compare: {
        label: "Compare",
        intro: "What differs between two registered parameter sets, cluster configs or versions of the pipeline.",
        init: initCompareTab,
    },
};

function parseParamsTab(search = window.location.search) {
    const tab = new URLSearchParams(search).get("tab");
    return Object.hasOwn(PARAMS_TABS, tab ?? "") ? tab : "overview";
}

function paramsTabUrl(tab, params = {}) {
    return `?${new URLSearchParams({ view: "params", ...(tab === "overview" ? {} : { tab }), ...params })}`;
}

// What the page shows: a tab or, on Compare, one of the kinds of comparison.
function parseParamsView(search = window.location.search) {
    const tab = parseParamsTab(search);
    return tab === "compare" ? `compare-${parseCompareState(search).kind}` : tab;
}

function renderParamsTabs() {
    const links = Object.entries(PARAMS_TABS).map(
        ([tab, { label }]) => `<a class="page-tab" data-tab="${tab}" href="${e(paramsTabUrl(tab))}">${label}</a>`
    );
    return `<nav class="page-tabs" aria-label="Parameters">${links.join("")}</nav>`;
}

const SORTER_NAMES = { kilosort4: "Kilosort 4", lupin: "Lupin", dartsort: "DARTsort" };

// One table per pipeline. `pipelines` is what loadParamsInUse returned, or
// undefined while loading, or null when it failed.
function renderParamsInUse(pipelines) {
    if (pipelines === undefined) return `<p class="landing-note">Loading the sets in use…</p>`;
    if (pipelines === null) return `<p class="landing-note">The sets in use could not be loaded.</p>`;
    return pipelines
        .map(({ pipeline, sets }) => {
            const count = sets?.length ? `<span>${sets.length} ${sets.length === 1 ? "set" : "sets"}</span>` : "";
            const group = (content) =>
                `<section class="params-pipeline"><header class="params-pipeline-header"><h3>${e(pipelineDisplayName(pipeline))}</h3>${count}</header>${content}</section>`;
            if (sets === null) return group(`<p class="landing-note">Its sets could not be loaded.</p>`);
            if (sets.length === 0) return group(`<p class="landing-note">No sets in use yet.</p>`);
            const hasSorters = sets.some((set) => set.sorter);
            const rows = sets
                .map((set) => {
                    const name = set.sourceUrl
                        ? `<a href="${e(set.sourceUrl)}" target="_blank" rel="noopener">${e(set.name)}</a>`
                        : e(set.name);
                    const sorter = hasSorters ? `<td>${e(set.sorter ?? "—")}</td>` : "";
                    const description = renderRegistryText(set.description || "No description yet.");
                    return `<tr><th scope="row">${name}</th>${sorter}<td>${description}</td></tr>`;
                })
                .join("");
            return group(
                `<div class="params-pipeline-table"><table class="landing-resources-table"><thead><tr><th scope="col">Set</th>${hasSorters ? '<th scope="col">Spike sorter</th>' : ""}<th scope="col">Description</th></tr></thead><tbody>${rows}</tbody></table></div>`
            );
        })
        .join("");
}

function renderParamsOverview() {
    return `<div class="landing-page">
    <section class="landing-card">
        <h2 class="landing-heading">How we choose parameters</h2>
        <p>
            DANDI Compute runs passively. It finds <a href="./">qualifying assets</a> on the DANDI Archive and
            processes them without anyone explicitly triggering the tasks, so the parameters of individual jobs are
            rarely tuned for a specific asset.
        </p>
        <p>
            Instead, every asset is processed with the same small number of established parameter sets, as determined
            from community recommendations. This keeps the processing consistent, at the cost of values that may not be
            the best for any one asset.
        </p>
        <ul class="landing-conditions">
            <li>
                <strong>A registered file stays as it is.</strong> When a release of the pipeline changes the defaults,
                we register a new file and point the set's name at it.
            </li>
            <li>
                <strong>Every job tracks provenance.</strong>
            </li>
            <li>
                <strong>Earlier files stay registered.</strong> You can
                <a href="${e(paramsTabUrl("compare"))}">compare any two</a>.
            </li>
        </ul>
    </section>
    <section class="landing-card">
        <h2 class="landing-heading">Sets in use</h2>
        <div id="params-in-use">${renderParamsInUse(undefined)}</div>
    </section>
    <section class="landing-card">
        <h2 class="landing-heading">When the defaults don't fit</h2>
        <p>
            You can <a href="${e(paramsTabUrl("register"))}">build and register a file of your own</a>. Registering a
            file does not necessarily run it on every asset. It is there for associating particular constraints with
            respective assets, such as predetermined bad channel selections for an extracellular recording.
        </p>
    </section>
</div>`;
}

// Every pipeline the queue runs, with its parameter sets in the queue's order.
// Each pipeline keeps its files in a package named for it, as "lfp" in
// lfp_pipeline/. A set whose file is not found there is listed by name only.
// `sets` is null for a pipeline whose registry could not be loaded.
async function loadParamsInUse() {
    const pipelines = Object.entries((await fetchQueueConfig())?.pipelines ?? {});
    if (pipelines.length === 0) return null;
    return Promise.all(
        pipelines.map(async ([pipeline, config]) => {
            const directory = `src/dandi_compute_code/${pipeline.replaceAll("+", "_")}_pipeline`;
            const registry = await fetchRegistryEntries(
                `${directory}/registries/registered_params.json`,
                "params"
            ).catch((error) => (error.status === 404 ? [] : null));
            if (registry === null) return { pipeline, sets: null };
            const names = Array.isArray(config?.params) ? config.params : [];
            const sets = names.map(async (name) => {
                const entry = registry.find(({ alias }) => alias === name);
                if (!entry) return { name, sorter: null, description: "", sourceUrl: null };
                const path = `${directory}/params/${entry.path}`;
                return {
                    name,
                    sorter: await fetchSpikeSorter(path),
                    description: entry.description,
                    sourceUrl: codeRepoBlobUrl(path),
                };
            });
            return { pipeline, sets: await Promise.all(sets) };
        })
    );
}

// The spike sorter a params file selects, null for one that sorts no spikes, or
// undefined when the file could not be loaded.
async function fetchSpikeSorter(path) {
    const params = await cachedFetch(codeRepoRawUrl(path))
        .then((resp) => (resp.ok ? resp.json() : undefined))
        .catch(() => undefined);
    if (params === undefined) return undefined;
    if (!params?.spikesorting) return null;
    // Without a sorter of its own, a file leaves the choice to the pipeline, which runs Kilosort 4.
    const sorter = params.spikesorting.sorter ?? "kilosort4";
    return SORTER_NAMES[sorter] ?? String(sorter);
}

async function initParamsOverview(container) {
    container.innerHTML = renderParamsOverview();
    const pipelines = await loadParamsInUse().catch(() => null);
    container.querySelector("#params-in-use").innerHTML = renderParamsInUse(pipelines);
    return pipelines?.every(({ sets }) => sets?.every(({ sorter }) => sorter !== undefined)) ?? false;
}

async function loadParamsPage() {
    setPageCopy("Pipeline Parameters", "");
    document.getElementById("runs").innerHTML = renderParamsTabs();
    showDiffResults();
    await showParamsView();
}

const paramsPanel = (view) => document.querySelector(`#runs > .params-panel[data-view="${view}"]`);

// Show the view the address names. Each has a panel, which is built once and then
// only hidden, so that going back and forth is instant. A panel remembers the
// address it shows. It is built anew for another one, such as a shared link to a
// different pair, or when something in it could not be loaded.
async function showParamsView() {
    const address = window.location.search;
    const view = parseParamsView(address);
    const tab = parseParamsTab(address);
    const kept = paramsPanel(view);
    const isKept = kept?.dataset.address === address && !kept.hasAttribute("data-failed");
    const panel = isKept ? kept : document.createElement("div");
    if (!isKept) {
        panel.className = "params-panel";
        panel.dataset.view = view;
        panel.dataset.address = address;
    }
    const hadFocus = document.activeElement?.closest("#runs > .params-panel:not([hidden])");

    // Replacing the old panel leaves what is still loading into it without effect.
    if (isKept) panel.hidden = false;
    else if (kept) kept.replaceWith(panel);
    else document.getElementById("runs").append(panel);
    for (const other of document.querySelectorAll("#runs > .params-panel")) other.hidden = other !== panel;
    for (const link of document.querySelectorAll("#runs > .page-tabs .page-tab")) {
        if (link.dataset.tab !== tab) {
            link.removeAttribute("aria-current");
            continue;
        }
        link.setAttribute("aria-current", "page");
        // The tab leads back to the kind of comparison last shown.
        link.dataset.view = view;
    }
    document.querySelector(".page-content")?.classList.toggle("params-page", tab === "register");

    const { intro, init } = PARAMS_TABS[tab];
    let isLoaded = true;
    let loading = null;
    if (!isKept) {
        panel.innerHTML = `${intro ? `<p class="params-intro">${intro}</p>` : ""}<div></div>`;
        loading = init(panel.lastElementChild);
    }
    // The focus was on something that is no longer shown.
    if (hadFocus && !document.activeElement?.closest("#runs > .params-panel:not([hidden])")) {
        const kindLink = panel.querySelector(".compare-kinds [aria-current]");
        const isSameTab = hadFocus.dataset.view.startsWith("compare-") && tab === "compare";
        const target = isSameTab ? kindLink : document.querySelector("#runs > .page-tabs [aria-current]");
        target?.focus({ preventScroll: true });
    }
    try {
        isLoaded = (await loading) !== false;
    } catch (err) {
        isLoaded = false;
        panel.innerHTML = `<div class="error-state" role="alert"><p>${e(err?.message || "The parameters could not be loaded.")}</p></div>`;
    }
    if (!isLoaded) panel.setAttribute("data-failed", "");
}

// Links between the views switch in place. A full load of the page would flash,
// and start everything over.
function initParamsNavigation() {
    document.addEventListener("click", (evt) => {
        if (_viewMode !== "params" || evt.defaultPrevented) return;
        if (evt.button !== 0 || evt.metaKey || evt.ctrlKey || evt.shiftKey || evt.altKey) return;
        const link = evt.target instanceof Element ? evt.target.closest("a[href^='?view=params']") : null;
        if (!link || (link.target && link.target !== "_self")) return;
        evt.preventDefault();
        // A tab opens where it was left.
        const address = paramsPanel(link.dataset.view)?.dataset.address ?? link.getAttribute("href");
        if (address !== window.location.search) window.history.pushState(null, "", address);
        if (!link.closest(".page-tabs")) window.scrollTo(0, 0);
        showParamsView();
    });
    window.addEventListener("popstate", () => {
        if (_viewMode === "params") showParamsView();
    });
}

/* ─── Params page: the Register tab ─────────────────────────────────────────── */

/* Module-level params editor state */
let _paramsSchema = null;
let _paramsCurrentValues = null;
let _paramsDefaultValues = null;

/* Desired display order for top-level schema sections.
   Sections not listed here appear after, in schema order. */
const PARAMS_SECTION_ORDER = [
    "job_dispatch",
    "preprocessing",
    "spikesorting",
    "postprocessing",
    "curation",
    "visualization",
    "nwb",
];

/* Strip trailing commas from JSON-like text so files authored with them
   (e.g. default_params.json from the pipeline repo) can be parsed. */
function stripTrailingCommas(text) {
    return text.replace(/,\s*([}\]])/g, "$1");
}

function paramsResolveRef(node) {
    if (!node || typeof node !== "object") return node;
    if (node.$ref) {
        const parts = node.$ref.replace(/^#\//, "").split("/");
        let resolved = _paramsSchema;
        for (const p of parts) resolved = resolved[p];
        const { $ref: _, ...rest } = node;
        return { ...paramsResolveRef(resolved), ...rest };
    }
    return node;
}

function paramsBuildDefaults(schemaNode) {
    const node = paramsResolveRef(schemaNode);
    if (!node) return undefined;
    if (node.type === "object" && node.properties) {
        const obj = {};
        for (const [k, v] of Object.entries(node.properties)) {
            const val = paramsBuildDefaults(v);
            if (val !== undefined) obj[k] = val;
        }
        return Object.keys(obj).length ? obj : {};
    }
    if ("default" in node) return JSON.parse(JSON.stringify(node.default));
    return undefined;
}

function paramsDeepGet(obj, path) {
    let cur = obj;
    for (const p of path) {
        if (cur == null || typeof cur !== "object") return undefined;
        cur = cur[p];
    }
    return cur;
}

function paramsDeepSet(obj, path, value) {
    let cur = obj;
    for (let i = 0; i < path.length - 1; i++) {
        if (!(path[i] in cur) || typeof cur[path[i]] !== "object") cur[path[i]] = {};
        cur = cur[path[i]];
    }
    cur[path[path.length - 1]] = value;
}

function paramsGetTypeDefault(type) {
    if (type === "string") return "";
    if (type === "number" || type === "integer") return 0;
    if (type === "boolean") return false;
    if (type === "array") return [];
    if (type === "object") return {};
    return null;
}

function paramsEl(tag, attrs, ...children) {
    const elem = document.createElement(tag);
    if (attrs) {
        for (const [k, v] of Object.entries(attrs)) {
            if (k === "class") {
                elem.className = v;
            } else if (k.startsWith("on")) {
                elem.addEventListener(k.slice(2), v);
            } else if (v === true) {
                elem.setAttribute(k, "");
            } else if (v !== false && v !== null && v !== undefined) {
                elem.setAttribute(k, v);
            }
        }
    }
    for (const c of children) {
        if (c == null) continue;
        if (typeof c === "string") elem.appendChild(document.createTextNode(c));
        else elem.appendChild(c);
    }
    return elem;
}

function updateParamsPreview() {
    const output = document.getElementById("params-output");
    if (output) output.textContent = JSON.stringify(_paramsCurrentValues, null, 4);
}

function paramsMarkChanged(field, path) {
    const defVal = paramsDeepGet(_paramsDefaultValues, path);
    const curVal = paramsDeepGet(_paramsCurrentValues, path);
    field.classList.toggle("changed", JSON.stringify(curVal) !== JSON.stringify(defVal));
    updateParamsPreview();
}

function buildParamsField(label, schemaNode, path) {
    const node = paramsResolveRef(schemaNode);
    const curVal = paramsDeepGet(_paramsCurrentValues, path);
    const defVal = paramsDeepGet(_paramsDefaultValues, path);
    const isChanged = JSON.stringify(curVal) !== JSON.stringify(defVal);

    const field = paramsEl("div", { class: "params-field" + (isChanged ? " changed" : "") });
    field.dataset.path = path.join(".");

    const labelEl = paramsEl("div", { class: "params-field-label" }, label);
    if (node.description) {
        labelEl.appendChild(paramsEl("span", { class: "params-field-desc" }, node.description));
    }
    field.appendChild(labelEl);

    const inputWrap = paramsEl("div", { class: "params-field-input" });

    const nullable = Array.isArray(node.type) && node.type.includes("null");
    const types = Array.isArray(node.type) ? node.type.filter((t) => t !== "null") : [node.type];
    const primaryType = types[0] || "string";

    if (nullable) {
        const isNull = curVal === null || curVal === undefined;
        const toggle = paramsEl(
            "label",
            { class: "params-null-toggle" },
            paramsEl("input", {
                type: "checkbox",
                checked: isNull ? true : false,
                onchange: function () {
                    if (this.checked) {
                        paramsDeepSet(_paramsCurrentValues, path, null);
                    } else {
                        const fallback =
                            defVal !== null && defVal !== undefined ? defVal : paramsGetTypeDefault(primaryType);
                        paramsDeepSet(_paramsCurrentValues, path, JSON.parse(JSON.stringify(fallback)));
                    }
                    buildParamsForm();
                    updateParamsPreview();
                },
            }),
            "null"
        );
        inputWrap.appendChild(toggle);
        if (isNull) {
            field.appendChild(inputWrap);
            return field;
        }
    }

    if (node.enum) {
        const select = paramsEl("select", {
            onchange: function () {
                let v = this.value;
                if (v === "__null__") v = null;
                else if (primaryType === "number" || primaryType === "integer") v = Number(v);
                paramsDeepSet(_paramsCurrentValues, path, v);
                paramsMarkChanged(field, path);
            },
        });
        if (nullable) select.appendChild(paramsEl("option", { value: "__null__" }, "(null)"));
        for (const opt of node.enum) {
            if (opt === null) continue;
            const option = paramsEl("option", { value: String(opt) }, String(opt));
            if (String(curVal) === String(opt)) option.selected = true;
            select.appendChild(option);
        }
        inputWrap.appendChild(select);
    } else if (primaryType === "boolean") {
        const select = paramsEl("select", {
            onchange: function () {
                paramsDeepSet(_paramsCurrentValues, path, this.value === "true");
                paramsMarkChanged(field, path);
            },
        });
        [true, false].forEach((val) => {
            const opt = paramsEl("option", { value: String(val) }, String(val));
            if (curVal === val) opt.selected = true;
            select.appendChild(opt);
        });
        inputWrap.appendChild(select);
    } else if (primaryType === "array" || primaryType === "object") {
        const ta = document.createElement("textarea");
        ta.value = JSON.stringify(curVal ?? (primaryType === "array" ? [] : {}), null, 2);
        ta.addEventListener("input", function () {
            try {
                const parsed = JSON.parse(this.value);
                paramsDeepSet(_paramsCurrentValues, path, parsed);
                this.style.borderColor = "";
                paramsMarkChanged(field, path);
            } catch {
                this.style.borderColor = "var(--color-failed)";
            }
        });
        inputWrap.appendChild(ta);
    } else if (primaryType === "integer" || primaryType === "number") {
        const attrs = {
            type: "number",
            value: curVal != null ? String(curVal) : "",
            step: primaryType === "integer" ? "1" : "any",
            oninput: function () {
                const v = primaryType === "integer" ? parseInt(this.value, 10) : parseFloat(this.value);
                if (!isNaN(v)) {
                    paramsDeepSet(_paramsCurrentValues, path, v);
                    paramsMarkChanged(field, path);
                }
            },
        };
        if (node.minimum != null) attrs.min = String(node.minimum);
        if (node.maximum != null) attrs.max = String(node.maximum);
        inputWrap.appendChild(paramsEl("input", attrs));
    } else {
        inputWrap.appendChild(
            paramsEl("input", {
                type: "text",
                value: curVal != null ? String(curVal) : "",
                oninput: function () {
                    paramsDeepSet(_paramsCurrentValues, path, this.value);
                    paramsMarkChanged(field, path);
                },
            })
        );
    }

    field.appendChild(inputWrap);
    return field;
}

function buildParamsSection(label, schemaNode, path) {
    const node = paramsResolveRef(schemaNode);
    const wrapper = paramsEl("div", { class: "params-section collapsed" });

    const header = paramsEl(
        "div",
        { class: "params-section-header" },
        paramsEl("span", { class: "params-section-arrow" }, "▼"),
        document.createTextNode(label)
    );
    if (node.description) {
        header.appendChild(paramsEl("span", { class: "params-section-desc" }, node.description));
    }
    header.addEventListener("click", () => wrapper.classList.toggle("collapsed"));
    wrapper.appendChild(header);

    const body = paramsEl("div", { class: "params-section-body" });
    const nodeTypes = Array.isArray(node.type) ? node.type : [node.type];
    if (nodeTypes.includes("object") && node.properties) {
        for (const [k, v] of Object.entries(node.properties)) {
            const resolved = paramsResolveRef(v);
            const childPath = [...path, k];
            const resolvedTypes = Array.isArray(resolved.type) ? resolved.type : [resolved.type];
            if (resolvedTypes.includes("object") && resolved.properties) {
                body.appendChild(buildParamsSection(k, resolved, childPath));
            } else {
                body.appendChild(buildParamsField(k, resolved, childPath));
            }
        }
    }
    wrapper.appendChild(body);
    return wrapper;
}

function buildParamsForm() {
    const formRoot = document.getElementById("params-form-root");
    if (!formRoot) return;
    formRoot.innerHTML = "";

    const schemaEntries = Object.entries(_paramsSchema.properties);
    const ordered = [
        ...PARAMS_SECTION_ORDER.filter((k) => _paramsSchema.properties[k]).map((k) => [k, _paramsSchema.properties[k]]),
        ...schemaEntries.filter(([k]) => !PARAMS_SECTION_ORDER.includes(k)),
    ];
    for (const [key, propSchema] of ordered) {
        const resolved = paramsResolveRef(propSchema);
        formRoot.appendChild(buildParamsSection(key, resolved, [key]));
    }

    const chk = document.getElementById("params-chk-only-changed");
    if (chk && chk.checked) {
        formRoot.querySelectorAll(".params-field").forEach((f) => {
            f.style.display = f.classList.contains("changed") ? "" : "none";
        });
    }
}

function renderParamsEditorShell() {
    const contributingUrl =
        "https://github.com/dandi-compute/dandi-compute-core/blob/main/.github/CONTRIBUTING.md#adding-a-parameter-set";
    const codeRepoUrl = "https://github.com/dandi-compute/dandi-compute-core";
    const paramsDir = "src/dandi_compute_code/aind_ephys_pipeline/params/";
    const registryFile = "src/dandi_compute_code/aind_ephys_pipeline/registries/registered_params.json";

    return `<div class="params-editor">
    <div class="params-editor-split">
        <div class="params-editor-left">
            <div class="params-toolbar">
                <button class="params-toolbar-btn" id="params-btn-defaults">Restore</button>
                <button class="params-toolbar-btn" id="params-btn-collapse">Collapse All</button>
                <button class="params-toolbar-btn" id="params-btn-expand">Expand All</button>
                <label class="params-toolbar-toggle">
                    <input type="checkbox" id="params-chk-only-changed"> Show only changed
                </label>
            </div>
            <div id="params-form-root"></div>
        </div>
        <div class="params-editor-right">
            <div class="params-output-header">
                <span class="params-output-title">Generated JSON</span>
                <div class="params-toolbar">
                    <button class="params-toolbar-btn" id="params-btn-download">Download</button>
                    <button class="params-toolbar-btn" id="params-btn-copy">Copy</button>
                    <label class="params-toolbar-file-label">Import…<input type="file" id="params-file-import" accept=".json"></label>
                </div>
            </div>
            <pre id="params-output" class="params-output-pre"></pre>
        </div>
    </div>
    <div class="params-instructions">
        <div class="params-instructions-title">How to submit your params file</div>
        <div class="params-instructions-step">
            <span class="params-instructions-num">1</span>
            <span>Login to GitHub (or <a href="https://github.com/join" target="_blank" rel="noopener">create a free account</a>).</span>
        </div>
        <div class="params-instructions-step">
            <span class="params-instructions-num">2</span>
            <span>Customize your parameters using the form above, then click <strong>Download</strong> and rename the file to a short descriptive name (e.g.&nbsp;<code>my-params.json</code>).</span>
        </div>
        <div class="params-instructions-step">
            <span class="params-instructions-num">3</span>
            <span>Open the <a href="${e(codeRepoUrl)}" target="_blank" rel="noopener">dandi-compute/dandi-compute-core</a> repository and click <strong>Fork</strong> to create your own copy.</span>
        </div>
        <div class="params-instructions-step">
            <span class="params-instructions-num">4</span>
            <span>In your fork, upload your JSON file to <code>${e(paramsDir)}</code> and register it in <code>${e(registryFile)}</code> following the <a href="${e(contributingUrl)}" target="_blank" rel="noopener">contributing instructions</a>.</span>
        </div>
        <div class="params-instructions-step">
            <span class="params-instructions-num">5</span>
            <span>Open a Pull Request from your fork back to <code>dandi-compute/dandi-compute-core</code>. A maintainer will review and merge your file.</span>
        </div>
    </div>
</div>`;
}

function initParamsEditorUI() {
    buildParamsForm();
    updateParamsPreview();

    document.getElementById("params-btn-defaults").addEventListener("click", () => {
        _paramsCurrentValues = JSON.parse(JSON.stringify(_paramsDefaultValues));
        buildParamsForm();
        updateParamsPreview();
    });

    document.getElementById("params-btn-collapse").addEventListener("click", () => {
        document
            .getElementById("params-form-root")
            .querySelectorAll(".params-section")
            .forEach((s) => s.classList.add("collapsed"));
    });

    document.getElementById("params-btn-expand").addEventListener("click", () => {
        document
            .getElementById("params-form-root")
            .querySelectorAll(".params-section")
            .forEach((s) => s.classList.remove("collapsed"));
    });

    document.getElementById("params-chk-only-changed").addEventListener("change", function () {
        document
            .getElementById("params-form-root")
            .querySelectorAll(".params-field")
            .forEach((f) => {
                f.style.display = this.checked ? (f.classList.contains("changed") ? "" : "none") : "";
            });
    });

    document.getElementById("params-btn-download").addEventListener("click", () => {
        downloadText("params.json", JSON.stringify(_paramsCurrentValues, null, 4), "application/json");
    });

    document.getElementById("params-btn-copy").addEventListener("click", () => {
        const json = JSON.stringify(_paramsCurrentValues, null, 4);
        navigator.clipboard.writeText(json).then(() => {
            const btn = document.getElementById("params-btn-copy");
            btn.textContent = "Copied!";
            setTimeout(() => (btn.textContent = "Copy"), 1500);
        });
    });

    document.getElementById("params-file-import").addEventListener("change", function () {
        const file = this.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            try {
                const text = stripTrailingCommas(reader.result);
                _paramsCurrentValues = JSON.parse(text);
                buildParamsForm();
                updateParamsPreview();
            } catch (err) {
                alert("Invalid JSON: " + err.message);
            }
        };
        reader.readAsText(file);
        this.value = "";
    });
}

async function initParamsEditor(container) {
    container.innerHTML = '<div class="section-loading">Loading the parameters…</div>';
    const schemaResp = await cachedFetch(PARAMS_SCHEMA_URL);
    if (!schemaResp.ok) {
        throw new Error(`Failed to load parameter schema (HTTP ${schemaResp.status}).`);
    }
    _paramsSchema = await schemaResp.json();

    let hasPipelineDefaults = true;
    try {
        const defResp = await cachedFetch(PARAMS_PLACEHOLDER_URL);
        if (!defResp.ok) throw new Error(`HTTP ${defResp.status}`);
        _paramsDefaultValues = JSON.parse(stripTrailingCommas(await defResp.text()));
    } catch {
        hasPipelineDefaults = false;
        _paramsDefaultValues = paramsBuildDefaults(_paramsSchema);
    }

    _paramsCurrentValues = JSON.parse(JSON.stringify(_paramsDefaultValues));

    if (!container.isConnected) return;
    const warning = hasPipelineDefaults
        ? ""
        : `<p class="params-defaults-warning" role="alert">The pipeline's default values could not be loaded, so the form starts from those of its schema, which differ. Reload the page to try again.</p>`;
    container.innerHTML = warning + renderParamsEditorShell();
    initParamsEditorUI();
}

/* ─── Page state helpers ────────────────────────────────────── */
function showLoading() {
    document.getElementById("loading").style.display = "";
    document.getElementById("error").style.display = "none";
    document.getElementById("filter-banner").style.display = "none";
    document.getElementById("summary").style.display = "none";
    document.getElementById("runs").style.display = "none";
}

function showError(msg) {
    document.getElementById("loading").style.display = "none";
    const el = document.getElementById("error");
    el.style.display = "";
    el.innerHTML = `<p class="error-icon">⚠</p><p>${e(msg)}</p>`;
}

// Failed jobs get moved from the main queue to the archive, so a job's
// dashboard link can outlive its place there. Points at the archive for a job
// the dashboard doesn't have.
function renderArchivedJobHint() {
    const { jobId } = parseFilter();
    if (!jobId || parseViewMode() !== "dashboard") return "";
    if (_runsInScope.some((run) => run.jobId === jobId)) return "";
    const href = narrowUrl({ job: jobId }, "archive");
    return ` The job may have been archived, so <a class="runs-empty-link" href="${e(href)}">look for it on the Archived Runs page</a>.`;
}

// No job matches the applied search: say so where the job cards would be,
// without the (all-zero) summary or the layout bar.
function showNoMatches() {
    document.getElementById("loading").style.display = "none";
    document.getElementById("error").style.display = "none";
    document.getElementById("summary").style.display = "none";
    document.getElementById("layout-bar").style.display = "none";
    const runs = document.getElementById("runs");
    runs.innerHTML = `<p class="runs-empty">No jobs match this search.${renderArchivedJobHint()}</p>`;
    runs.style.display = "";
}

function showResults() {
    document.getElementById("loading").style.display = "none";
    document.getElementById("summary").style.display = "";
    document.getElementById("layout-bar").style.display = "";
    document.getElementById("runs").style.display = "";
}

function showDiffResults() {
    document.getElementById("loading").style.display = "none";
    document.getElementById("error").style.display = "none";
    document.getElementById("filter-banner").style.display = "none";
    document.getElementById("summary").style.display = "none";
    document.getElementById("layout-bar").style.display = "none";
    document.getElementById("runs").style.display = "";
}

/* ─── Utility ───────────────────────────────────────────────── */
function e(str) {
    return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/* ─── Landing page ──────────────────────────────────────────── */
// Build the landing page HTML. Each pipeline gets a subsection with its
// qualification conditions, which link back to the authoritative source repo.
// The brief project description lives in the page subtitle set by init().
function renderLandingPage() {
    return `<div class="landing-page">
    <section class="landing-card">
        <h2 class="landing-heading">How it runs</h2>
        <p>
            Most compute services work on demand. Someone picks the data, chooses the settings and starts the job.
            DANDI Compute runs passively instead. It finds qualifying assets on the DANDI Archive and processes them
            without anyone explicitly triggering the tasks. The results go back to the archive in
            <a href="https://dandiarchive.org/dandiset/${DERIVATIVES_DANDISET_ID}" target="_blank" rel="noopener"
                >Dandiset ${DERIVATIVES_DANDISET_ID}</a
            >.
        </p>
        <p>
            This also means that parameters are rarely tuned for a specific asset. Every asset is processed with the
            same small number of established parameter sets. See <a href="?view=params">how we choose parameters</a>.
        </p>
    </section>

    <section class="landing-card landing-qualify">
        <h2 class="landing-heading">Pipelines</h2>
        <p>
            Each pipeline is a processing routine of its own. So far, all of them take assets that are listed within a
            public Dandiset and are valid NWB files. Each one then sets further conditions.
        </p>
        <h3 class="landing-subheading">LFP extraction</h3>
        <p>
            Extracts the local field potential from raw electrical recordings. To qualify, an asset must contain at
            least one <code>ElectricalSeries</code> data stream in the <code>acquisition</code> group with a
            <code>rate</code> greater than 10&nbsp;kHz.
        </p>
        <p class="landing-note">
            <a href="?view=dashboard&amp;pipeline=lfp">See its job results</a> and read its
            <a href="${e(QUALIFYING_LFP_README_URL)}" target="_blank" rel="noopener">full qualification conditions</a>.
        </p>
        <h3 class="landing-subheading">AIND Ephys</h3>
        <p>
            Runs the
            <a href="${e(PIPELINE_REPO_URL)}" target="_blank" rel="noopener"
                >Allen Institute for Neural Dynamics (AIND) Ephys pipeline</a
            >, which spike sorts recordings from dense extracellular electrophysiology probes. To qualify, an asset
            must meet the condition for LFP extraction, and each of its series above 10&nbsp;kHz must additionally:
        </p>
        <ul class="landing-conditions">
            <li>have a total duration of more than 2 minutes.</li>
            <li>have channel locations without <code>NaN</code> values.</li>
            <li>
                survive the pipeline's split-then-aggregate step. When a series spans more than one channel group, the
                pipeline splits it by channel group and recombines the groups with
                <code>spikeinterface.aggregate_channels</code>, which requires the relative channel locations to remain
                unique once combined.
            </li>
        </ul>
        <p class="landing-note">
            <a href="?view=dashboard&amp;pipeline=aind-ephys">See its job results</a> and read its
            <a href="${e(QUALIFYING_AIND_README_URL)}" target="_blank" rel="noopener">full qualification conditions</a>
            for the exact checks and common failure modes.
        </p>
    </section>

    <section class="landing-card landing-resources">
        <h2 class="landing-heading">Explore &amp; resources</h2>
        <table class="landing-resources-table">
            <thead>
                <tr>
                    <th scope="col">Resource</th>
                    <th scope="col">Description</th>
                </tr>
            </thead>
            <tbody>
                <tr>
                    <th scope="row"><a href="?view=dashboard">Pipeline Results dashboard</a></th>
                    <td>Browse processing runs across Dandisets.</td>
                </tr>
                <tr>
                    <th scope="row"><a href="?view=curation">Curate sorting results</a></th>
                    <td>
                        Open a successful run's postprocessed spike sorting in SpikeInterface GUI, streamed from the
                        DANDI Archive.
                    </td>
                </tr>
                <tr>
                    <th scope="row">
                        <a href="${e(CODE_REPO_URL)}" target="_blank" rel="noopener">DANDI Compute code</a>
                    </th>
                    <td>The compute codebase driving these runs.</td>
                </tr>
                <tr>
                    <th scope="row">
                        <a href="https://dandiarchive.org" target="_blank" rel="noopener">DANDI Archive</a>
                    </th>
                    <td>The neural data archive backing the project.</td>
                </tr>
            </tbody>
        </table>
    </section>

    <section class="landing-card">
        <p>
            If you have any questions or requests, please start a discussion on our
            <a href="${e(HELP_DESK_URL)}" target="_blank" rel="noopener">help desk</a>.
        </p>
    </section>
</div>`;
}

// Render the static landing page into the shared content region.
function loadLandingPage() {
    document.getElementById("runs").innerHTML = renderLandingPage();
    showDiffResults();
}

/* ─── Progressive hydration ─────────────────────────────────── */
// The queue views render immediately from the state file alone (flag-derived
// statuses plus the synchronously derivable visualization/log listings); the
// per-run blob artifacts are fetched afterwards by a small background worker
// pool that folds results into the rendered page as they land. Work is queued
// as (run, kind) tasks in two eager passes plus one on-demand pass:
//
//   "status" — trace.txt only (a few KB per run). The ONLY background pass:
//              it is what makes the pass/fail glyphs on cards and group badges
//              truthful, and nothing else on the list view needs a fetch.
//              Until a run's status pass lands its optimistic ✓ carries a
//              provisional marker (see statusProvisional).
//   "detail" — dataset_description.json + visualization_output.json
//              (provenance, source versions, figurl links). Card-detail data:
//              enqueued only when the user expands one of the run's card
//              sections — except when a codebase-hash filter is active, which
//              needs every run's provenance and hydrates it eagerly.
//   "qc"     — quality_control.json, by far the heaviest artifact. Enqueued
//              only on card expand, like "detail".
//
// Expanding a run's card (or a group containing it) promotes its tasks to the
// front of the queue. A generation counter lets a new load (page refresh,
// ↺ Refresh) supersede in-flight hydration so stale results never touch the
// fresh DOM.
//
// Concurrency: every task is a single request to the same S3 host and browsers
// allow ~6 concurrent connections per host; 3 workers keep the pool busy while
// a promoted task still starts quickly.
const HYDRATION_CONCURRENCY = 3;
const HYDRATION_FLUSH_MS = 400;

let _hydrationGeneration = 0; // epoch: bumped whenever a load supersedes hydration
let _hydrationPending = []; // { run, kind } tasks awaiting hydration (front = next)
let _hydrationActiveCount = 0; // workers currently running
let _hydrationDirtyKeys = new Set(); // run.path values hydrated since last flush
let _hydrationFlushTimer = null;
let _hydrationIdleResolvers = [];

// Resolves once no hydration work is pending or in flight (the primary
// synchronization hook for tests).
function hydrationIdle() {
    if (_hydrationPending.length === 0 && _hydrationActiveCount === 0) return Promise.resolve();
    return new Promise((resolve) => _hydrationIdleResolvers.push(resolve));
}

function cancelHydration() {
    _hydrationGeneration++;
    _hydrationPending = [];
    _hydrationDirtyKeys.clear();
    // Superseded workers no longer count: they exit silently without touching
    // the counter (see hydrationWorker), so a worker wedged on a hung fetch
    // can never block a later generation's drain.
    _hydrationActiveCount = 0;
    if (_hydrationFlushTimer !== null) {
        clearTimeout(_hydrationFlushTimer);
        _hydrationFlushTimer = null;
    }
    for (const resolve of _hydrationIdleResolvers.splice(0)) resolve();
}

function startHydration(runs) {
    cancelHydration();
    // Background hydration fetches ONLY the small traces — pass/fail truth for
    // the whole queue. Detail/QC tasks are enqueued on demand by
    // initHydrationPromotion when a card is expanded, with one exception: an
    // active codebase-hash filter needs every run's provenance up front.
    const needsEagerDetails = !!parseFilter().dandiCodebaseHash;
    _hydrationPending = [
        ...runs.filter((run) => !run.traceLoaded).map((run) => ({ run, kind: "status" })),
        ...(needsEagerDetails ? runs.filter((run) => !run.detailsLoaded).map((run) => ({ run, kind: "detail" })) : []),
    ];
    const gen = _hydrationGeneration;
    const workers = Math.min(HYDRATION_CONCURRENCY, _hydrationPending.length);
    for (let i = 0; i < workers; i++) hydrationWorker(gen);
}

async function hydrationWorker(gen) {
    _hydrationActiveCount++;
    try {
        while (gen === _hydrationGeneration && _hydrationPending.length > 0) {
            const task = _hydrationPending.shift();
            try {
                await hydrateRunTask(task.run, task.kind);
            } catch {
                /* task never re-queued; render whatever landed */
            }
            if (gen !== _hydrationGeneration) return;
            _hydrationDirtyKeys.add(task.run.path);
            scheduleHydrationFlush();
        }
    } finally {
        // Only current-generation workers own the counter — cancelHydration
        // already zeroed it for superseded ones.
        if (gen === _hydrationGeneration) {
            _hydrationActiveCount--;
            if (_hydrationActiveCount === 0 && _hydrationPending.length === 0) {
                // Drain: flush synchronously (so awaiting hydrationIdle()
                // observes a fully updated DOM) and release idle waiters.
                if (_hydrationFlushTimer !== null) {
                    clearTimeout(_hydrationFlushTimer);
                    _hydrationFlushTimer = null;
                }
                flushHydrationUpdates();
                for (const resolve of _hydrationIdleResolvers.splice(0)) resolve();
            }
        }
    }
}

// All hydration mutates the run object IN PLACE: _runsInScope, _filteredRuns,
// and the pending queue share one object per run, so sort/layout re-renders
// mid-hydration always show the latest data.
async function hydrateRunTask(run, kind) {
    if (kind === "status") return hydrateRunStatus(run);
    if (kind === "qc") return hydrateRunQc(run);
    return hydrateRunDetails(run);
}

// Status pass: fetch the run's trace (skipped for runs without logs) and settle
// its authoritative status, failure step, and task table.
async function hydrateRunStatus(run) {
    const text = run.hasLogs ? await fetchTraceText(run) : null;
    const parsed = parseTrace(text);
    // An explicit upstream status is authoritative; otherwise the trace refines
    // the flag-derived status (a run with output may still have failed tasks).
    const status = run.stateStatus
        ? run.stateStatus
        : run.hasOutput
          ? parsed.status !== "unknown"
              ? parsed.status
              : "success"
          : deriveFlagStatus(run);
    // The trace tells an out-of-memory failure apart, which the table's
    // failure step cannot, so it wins whenever it has tasks.
    const failureStep = !isFailedStatus(status)
        ? null
        : parsed.tasks.length > 0
          ? runFailureStep({ status, tasks: parsed.tasks })
          : (run.stateFailureStep ?? runFailureStep({ status, tasks: [] }));
    Object.assign(run, {
        ...parsed,
        status,
        failureStep,
        statusProvisional: false,
        traceLoaded: true,
        statusSettled: true,
    });
}

// Detail pass: provenance and interactive-viz links (both small artifacts).
async function hydrateRunDetails(run) {
    const [datasetDesc, vizLinks] = await Promise.all([
        run.datasetDescriptionPath ? fetchDatasetDescription(run) : Promise.resolve(null),
        run.hasOutput ? fetchVisualizationOutput(run) : Promise.resolve(null),
    ]);
    Object.assign(run, {
        generatedBy: Array.isArray(datasetDesc?.GeneratedBy) ? datasetDesc.GeneratedBy : [],
        datasetDescription: datasetDesc ?? null,
        vizLinks: vizLinks && typeof vizLinks === "object" ? vizLinks : null,
        detailsLoaded: true,
    });
}

// On-demand pass: quality_control.json (the heaviest artifact), fetched only
// once the user expands one of the run's card sections. QC-referenced plots
// are shown in the QC cards as well as in the visualization gallery.
async function hydrateRunQc(run) {
    const qualityControl = run.hasOutput ? await fetchQualityControl(run) : null;
    const vizData = run.hasOutput ? fetchVisualizationData(run) : null;
    if (qualityControl) attachQcPlots(qualityControl, vizData);
    Object.assign(run, {
        qualityControl,
        vizData,
        qcLoaded: true,
    });
}

// Whether the run has a quality_control.json artifact to fetch (sync check
// against the output_paths map).
function runHasQualityControl(run) {
    if (!run?.hasOutput || !run?.outputPaths) return false;
    return vizArtifactPaths(run, "quality_control.json").some((path) => path in run.outputPaths);
}

// Move a run's pending tasks to the front of the hydration queue, preserving
// status-before-detail order (no-op for unknown or fully hydrated runs). With
// { reveal: true } (a card section was expanded) the run's card-detail
// artifacts — dataset_description/visualization_output and, when present,
// quality_control.json — are also enqueued; none of them is ever fetched
// without such a reveal (codebase-hash filters excepted, see startHydration).
function prioritizeRun(runKey, { reveal = false } = {}) {
    const mine = [];
    const rest = [];
    for (const task of _hydrationPending) (task.run.path === runKey ? mine : rest).push(task);
    const run = mine[0]?.run ?? _runsInScope.find((r) => r.path === runKey);
    if (reveal && run) {
        if (!run.detailsLoaded && !run.detailQueued && (run.datasetDescriptionPath || run.hasOutput)) {
            run.detailQueued = true;
            mine.push({ run, kind: "detail" });
        }
        if (!run.qcLoaded && !run.qcQueued && runHasQualityControl(run)) {
            run.qcQueued = true;
            mine.push({ run, kind: "qc" });
        }
    }
    if (mine.length === 0) return;
    _hydrationPending = [...mine, ...rest];
    // Revive workers if the queue had already drained (QC arrives on demand).
    const gen = _hydrationGeneration;
    const needed = Math.min(HYDRATION_CONCURRENCY, _hydrationPending.length) - _hydrationActiveCount;
    for (let i = 0; i < needed; i++) hydrationWorker(gen);
}

// Promote runs the user reveals. 'toggle' does not bubble, so listen in the
// capture phase on #runs — the element itself survives innerHTML swaps.
// The runs backing a tree group, in current sort order. Used to build lazily
// deferred group bodies at open time (always from the live, possibly-hydrated
// run objects, so a body rendered late is born up to date).
function runsForGroupKey(groupKey) {
    return sortRuns(_filteredRuns).filter((run) => runGroupKeys(run).includes(groupKey));
}

// Reclaim a closed tree group's materialized body. Bodies used to linger
// until the next full re-render; over a long browsing session the accumulated
// cards — and the decoded images their <img> elements keep alive — dominate
// the tab's memory, so drop them eagerly. Reopening rebuilds the body from
// the live (possibly further-hydrated) run objects via renderLazyGroupBody,
// exactly like a first open; descendant groups keep their _openGroupKeys
// entries, so their expansion state is restored by that rebuild.
function releaseGroupBody(details) {
    if (!details.dataset.bodyRendered) return;
    const body = details.querySelector(":scope > [data-group-body]");
    if (!body) return;
    delete details.dataset.bodyRendered;
    body.innerHTML = "";
}

// Build a lazily deferred group body on first open. No-op for groups whose
// body was already rendered (data-body-rendered) or non-tree groups.
function renderLazyGroupBody(details) {
    if (details.dataset.bodyRendered) return;
    const groupKey = details.dataset.groupKey ?? "";
    if (!/^[dse]:/.test(groupKey)) return;
    const body = details.querySelector(":scope > [data-group-body]");
    if (!body) return;
    details.dataset.bodyRendered = "1";
    const runs = runsForGroupKey(groupKey);
    body.innerHTML =
        groupKey[0] === "d"
            ? renderDandisetGroupBody(runs)
            : groupKey[0] === "s"
              ? renderSubjectGroupBody(runs)
              : renderSessionGroupBody(runs);
    initInlineHtmlFrames(details);
}

// Build an opened card section's body from its live run object. Returns whether
// it added one, which it does once per section element.
function renderLazySectionBody(details) {
    if (details.dataset.bodyRendered || !details.classList.contains("run-section")) return false;
    const runKey = details.closest("[data-run-key]")?.dataset.runKey;
    const run = _runsInScope.find((r) => r.path === runKey);
    const render = run && runSectionRenderers(run)[details.dataset.section];
    if (!render) return false;
    const tpl = document.createElement("template");
    tpl.innerHTML = render().trim();
    const full = tpl.content.firstElementChild;
    if (!full) return false;
    details.dataset.bodyRendered = "1";
    full.querySelector(":scope > summary")?.remove();
    details.append(...full.childNodes);
    // From the document down, since it only wires elements below the root it is
    // given: this section and the version and params groups around the card must
    // all re-measure the new frames when they reopen.
    if (details.isConnected && details.querySelector("iframe[data-srcdoc-url]")) initInlineHtmlFrames();
    return true;
}

function initHydrationPromotion() {
    const runsEl = document.getElementById("runs");
    if (!runsEl || runsEl.dataset.hydrationInit) return;
    runsEl.dataset.hydrationInit = "1";
    runsEl.addEventListener(
        "toggle",
        (evt) => {
            const details = evt.target;
            if (!(details instanceof Element)) return;
            const groupKey = details.dataset?.groupKey;
            if (groupKey) {
                // Track expansion state for lazy re-renders. A closing group
                // releases its materialized body immediately so a long
                // open-browse-close session doesn't accumulate card DOM (and
                // pinned images) for groups no longer on screen.
                if (!details.open) {
                    _openGroupKeys.delete(groupKey);
                    releaseGroupBody(details);
                    return;
                }
                _openGroupKeys.add(groupKey);
                renderLazyGroupBody(details);
                // Promote the revealed runs' status/detail tasks (not QC — the
                // heavy artifact waits for a card-level expand), iterating in
                // reverse DOM order so the topmost card goes first.
                const cards = details.querySelectorAll("[data-run-key]");
                for (let i = cards.length - 1; i >= 0; i--) prioritizeRun(cards[i].dataset.runKey);
                return;
            }
            if (!details.open) return;
            renderLazySectionBody(details);
            const card = details.closest("[data-run-key]");
            // A card section opened: full promotion, including detail + QC.
            if (card) prioritizeRun(card.dataset.runKey, { reveal: true });
            if (card && details.dataset.section === "logs") revealRunIssue(card.dataset.runKey);
        },
        true
    );
}

// Stable identity for a <details> element across re-renders: group key for
// group nodes, "<runKey>::<section>" for run detail sections.
function detailsStateKey(details) {
    if (details.dataset.groupKey) return `g:${details.dataset.groupKey}`;
    if (details.dataset.section) {
        const card = details.closest("[data-run-key]");
        if (card) return `${card.dataset.runKey}::${details.dataset.section}`;
    }
    return null;
}

// Replace one run card in place, preserving its open <details> sections.
// Ancestor group nodes are untouched, so expansion state and scroll position
// survive. No-op when the run is not currently in the DOM.
function updateRunCard(run) {
    const runsEl = document.getElementById("runs");
    if (!runsEl) return;
    // Attribute-equality lookup instead of a selector: run paths contain
    // characters that would need CSS escaping (and jsdom lacks CSS.escape).
    const old = Array.from(runsEl.querySelectorAll("[data-run-key]")).find((el) => el.dataset.runKey === run.path);
    if (!old) return;
    const tpl = document.createElement("template");
    tpl.innerHTML = (_layoutMode === "flat" ? renderFlatRunEntry(run) : renderRunEntry(run)).trim();
    const fresh = tpl.content.firstElementChild;
    if (!fresh) return;
    // Document order, so a section has its body before the stages nested in it.
    for (const openDetails of old.querySelectorAll("details[data-section][open]")) {
        const details = fresh.querySelector(`details[data-section="${openDetails.dataset.section}"]`);
        if (!details) continue;
        details.setAttribute("open", "");
        renderLazySectionBody(details);
    }
    old.replaceWith(fresh);
    initInlineHtmlFrames(fresh);
}

// Rewrite group status badges (tree layout) after hydration refines statuses.
// While filter membership is stable only the badges can change — the
// subject/session/run counts are membership-derived.
function refreshGroupBadges() {
    const runsEl = document.getElementById("runs");
    if (!runsEl) return;
    const groups = new Map(); // data-group-key -> runs
    for (const run of _filteredRuns) {
        for (const key of runGroupKeys(run)) {
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push(run);
        }
    }
    for (const el of runsEl.querySelectorAll("details[data-group-key]")) {
        const groupRuns = groups.get(el.dataset.groupKey);
        if (!groupRuns) continue;
        const badges = el.querySelector(":scope > summary .group-badges");
        if (badges) badges.innerHTML = renderGroupBadges(groupRuns);
    }
}

// Wholesale re-render preserving expansion state and scroll. Used when
// hydration changes which runs match the active filter — rare (requires an
// active hydration-dependent filter) and a keyed re-render is simpler and
// safer than incremental creation/pruning of nested group chains.
function rerenderRunsPreservingState() {
    const runsEl = document.getElementById("runs");
    if (!runsEl) return;
    const openKeys = new Set();
    const closedKeys = new Set();
    for (const details of runsEl.querySelectorAll("details")) {
        const key = detailsStateKey(details);
        if (key) (details.open ? openKeys : closedKeys).add(key);
    }
    const scrollX = window.scrollX;
    const scrollY = window.scrollY;
    rerenderRuns();
    const restore = (details) => {
        const key = detailsStateKey(details);
        if (!key) return;
        if (openKeys.has(key)) {
            details.setAttribute("open", "");
            renderLazyGroupBody(details); // restored-open groups need their lazy body
            if (renderLazySectionBody(details)) details.querySelectorAll("details").forEach(restore);
        }
        // Restoring the closed set too keeps autoExpand defaults from popping
        // groups the user explicitly collapsed.
        else if (closedKeys.has(key)) details.removeAttribute("open");
    };
    runsEl.querySelectorAll("details").forEach(restore);
    // Reconcile the expansion registry with what the restore produced (e.g.
    // autoExpand groups the user had explicitly collapsed).
    _openGroupKeys = new Set(
        Array.from(runsEl.querySelectorAll("details[data-group-key][open]"), (el) => el.dataset.groupKey)
    );
    window.scrollTo(scrollX, scrollY);
}

function scheduleHydrationFlush() {
    if (_hydrationFlushTimer !== null) return; // trailing-edge batch
    const gen = _hydrationGeneration;
    _hydrationFlushTimer = setTimeout(() => {
        _hydrationFlushTimer = null;
        if (gen === _hydrationGeneration) flushHydrationUpdates();
    }, HYDRATION_FLUSH_MS);
}

// Fold freshly hydrated runs into the page: refresh dirty cards in place when
// filter membership is unchanged, or re-render the whole list (preserving
// expansion + scroll) when hydration moved runs in/out of the filtered set.
// Summary stats and the filter banner's value lists refresh on every flush.
function flushHydrationUpdates() {
    const dirty = [..._hydrationDirtyKeys];
    _hydrationDirtyKeys.clear();
    if (dirty.length === 0) return;

    const filter = parseFilter();
    const isFiltered = isFilterActive(filter);
    const nextFiltered = applyFilter(sortRuns(_runsInScope), filter);
    const nextKeys = new Set(nextFiltered.map((run) => run.path));
    const membershipChanged =
        nextKeys.size !== _filteredRuns.length || _filteredRuns.some((run) => !nextKeys.has(run.path));
    _filteredRuns = nextFiltered;

    if (membershipChanged) {
        if (isFiltered && searchedRuns(filter).length === 0) {
            // Entering the empty-filter state mid-view: replace the stale list.
            showNoMatches();
        } else {
            // Recover from an earlier empty-filter state.
            rerenderRunsPreservingState();
            initLayoutToggle();
            document.getElementById("error").style.display = "none";
            showResults();
        }
    } else if (nextFiltered.length > 0) {
        const dirtySet = new Set(dirty);
        for (const run of _filteredRuns) {
            if (dirtySet.has(run.path)) updateRunCard(run);
        }
        if (_layoutMode !== "flat") refreshGroupBadges();
    }

    renderSummary(searchedRuns(filter));
    // Updates the search bar in place (its counts and suggestions catch up),
    // leaving any search being typed alone.
    renderFilterBanner(filter, _runsInScope);
}

/* ─── In-page filter changes + memory soft reset ────────────── */
// Filter changes historically navigated (the filter form was a plain GET form;
// summary stats, narrow links, and job card tags are plain anchors), so
// every change rebuilt the page from scratch. Same-view filter navigations are
// instead applied in place via history.pushState: the queue state is already in
// memory, so the new scope renders instantly — and the switch doubles as a
// "soft reset" that reclaims what a long-lived tab accumulated for the old
// scope (retained blob bodies, hydrated card payloads, materialized DOM).
//
// The soft reset never touches the durable layers: the Cache API blob store
// (content-addressed, immutable), the sessionStorage queue-state ETag cache,
// and the params/config registries all survive, so everything dropped here
// re-reads from disk instead of the network when needed again.
//
// View switches (?view=...) still navigate for real — they load a different
// page type — as does anything cross-origin, cross-path, or targeted.

// JSON snapshot of the parseFilter() set the rendered queue reflects. Null
// until a queue load succeeds, which keeps in-page interception off on the
// landing/compare/params pages and after a failed load.
let _activeFilterKey = null;
let _inPageFilterNavInit = false;

function filterStateKey(filter = parseFilter()) {
    // A GET submit of the filter form serializes untouched inputs as empty
    // params; applyFilter/isFilterActive treat "" and absent alike, so the
    // snapshot must too.
    return JSON.stringify(filter, (key, value) => (value === "" ? null : value));
}

// Test hook: the live run objects backing the current load.
function getRunsInScope() {
    return _runsInScope;
}

// Drop everything hydration attached to a run, resetting it to its
// buildInitialRun shape except for the settled status fields: status,
// failureStep, memoryRetriedSteps, statusProvisional, and statusSettled survive so badges and
// summary stats stay truthful without a refetch. The cleared queueing flags
// make the run re-fetch once it matters again (re-entering the filtered set,
// or a card reveal) — cheaply, via the persistent blob cache.
function releaseRunHydration(run) {
    run.tasks = [];
    run.generatedBy = [];
    run.datasetDescription = null;
    run.vizData = run.hasOutput ? fetchVisualizationData(run) : null;
    run.vizLinks = null;
    run.qualityControl = null;
    run.traceLoaded = !run.hasLogs;
    run.detailsLoaded = false;
    run.detailQueued = false;
    run.qcLoaded = false;
    run.qcQueued = false;
}

// Re-render the already-loaded queue for the filter set in the current URL,
// reclaiming memory held for the previous scope. A `live` change (a search
// applying as it is typed) keeps open groups and the scroll position.
function softResetForFilterChange({ live = false } = {}) {
    const filter = parseFilter();
    _activeFilterKey = filterStateKey(filter);

    // Supersede in-flight hydration before mutating scope (existing generation
    // bump — stale results must never touch the re-rendered DOM).
    cancelHydration();
    clearBlobMemoryCache();

    const isFiltered = isFilterActive(filter);
    const filteredRuns = applyFilter(sortRuns(_runsInScope), filter);
    const keep = new Set(filteredRuns);
    for (const run of _runsInScope) {
        if (!keep.has(run)) releaseRunHydration(run);
    }
    _filteredRuns = filteredRuns;

    // Collapse the tree and reset flat-layout chunking, exactly like a fresh
    // load: the old scope's materialized group bodies are reclaimed with the
    // re-render.
    if (!live) _openGroupKeys = new Set();
    _flatRenderLimit = FLAT_RENDER_CHUNK;

    if (isFiltered && searchedRuns(filter).length === 0) {
        // Possibly transient: the restarted hydration below may yet bring runs
        // into the filtered set (see the matching branch in loadQueueData).
        showNoMatches();
    } else {
        renderSummary(searchedRuns(filter));
        document.getElementById("runs").innerHTML = renderRunList(sortRuns(filteredRuns));
        initInlineHtmlFrames();
        initLayoutToggle();
        document.getElementById("error").style.display = "none";
        showResults();
    }
    renderFilterBanner(filter, _runsInScope);
    if (!live) window.scrollTo(0, 0);

    // Restart hydration for the new scope, visible runs first (same ordering
    // as loadQueueData). Out-of-scope runs whose status a trace already
    // settled are deliberately NOT re-enqueued: re-reading their traces would
    // repopulate the tasks arrays and the memory cache just dropped, and
    // their retained status/failureStep already keeps the summary and filter
    // membership truthful. They re-hydrate when a later filter change brings
    // them back into the visible set. Never-settled runs stay queued so
    // hydration-dependent filters keep converging via flushHydrationUpdates —
    // and a codebase-hash filter hydrates the whole scope, since membership
    // needs every run's provenance (see needsEagerDetails in startHydration).
    const rest = _runsInScope.filter((run) => !keep.has(run));
    const backgroundRuns = filter.dandiCodebaseHash ? rest : rest.filter((run) => !run.statusSettled);
    startHydration([...filteredRuns, ...backgroundRuns]);
}

// Apply the current URL to the loaded queue without a navigation. In-page URLs
// built by narrowUrl embed the live layout/sort values, so normally only the
// filter set differs — but popstate can restore an entry carrying older
// layout/sort params, so those re-sync too.
function handleInPageFilterUrlChange({ live = false } = {}) {
    const layoutChanged =
        _layoutMode !== parseLayoutMode() || _sortMode !== parseSortMode() || _sortDirection !== parseSortDirection();
    _layoutMode = parseLayoutMode();
    _sortMode = parseSortMode();
    _sortDirection = parseSortDirection();
    if (filterStateKey() !== _activeFilterKey) {
        softResetForFilterChange({ live });
    } else if (layoutChanged) {
        initLayoutToggle();
        rerenderRuns();
    }
}

// Whether a URL can be applied in place: same origin and path, no fragment,
// and staying on the view the page rendered (view switches load a different
// page type and keep navigating for real).
function isInPageFilterUrl(url) {
    if (url.origin !== window.location.origin || url.pathname !== window.location.pathname || url.hash) return false;
    const rawView = new URLSearchParams(url.search).get("view");
    return (ALLOWED_VIEW_MODES.has(rawView) ? rawView : null) === _viewMode;
}

function initInPageFilterNavigation() {
    if (_inPageFilterNavInit) return;
    _inPageFilterNavInit = true;

    // Filter links (summary stats, narrow links, job card tags, priority
    // chips) — delegated so links from every re-render are covered, and in the
    // capture phase because the ⊕ Narrow links inside group summaries stop
    // propagation inline (to keep the click from toggling their group), which
    // would never let a bubble listener see them. Modified clicks (new tab,
    // download) keep their native behavior.
    document.addEventListener(
        "click",
        (evt) => {
            if (_activeFilterKey === null || evt.defaultPrevented) return;
            if (evt.button !== 0 || evt.metaKey || evt.ctrlKey || evt.shiftKey || evt.altKey) return;
            if (!(evt.target instanceof Element)) return;
            const anchor = evt.target.closest("a[href]");
            if (!anchor || anchor.hasAttribute("download")) return;
            if (anchor.target && anchor.target !== "_self") return;
            const url = new URL(anchor.getAttribute("href"), window.location.href);
            if (!isInPageFilterUrl(url)) return;
            evt.preventDefault();
            // A link can lead to the jobs already shown, which adds no history
            // entry (as in a browser), so Back still leaves them.
            if (filterStateKey(parseFilter(url.search)) === _activeFilterKey) return;
            window.history.pushState(null, "", `${url.pathname}${url.search}`);
            handleInPageFilterUrlChange();
        },
        true
    );

    // The search bar applies its searches through commitSearch, which takes
    // the same in-place path.

    // Back/forward across pushState entries stays in-page too.
    window.addEventListener("popstate", () => {
        if (_activeFilterKey === null) return;
        handleInPageFilterUrlChange();
    });
}

/* ─── Queue data loader ─────────────────────────────────────── */
// Fetches, processes, and renders the queue state for the current view.
// Only applies to the dashboard queue views ("dashboard" and "archive");
// the "compare" and "params" views are handled separately in init() and never
// call this function.
// Called on initial page load and when the user clicks the Refresh button.
async function loadQueueData() {
    showLoading();
    renderFilterBanner(parseFilter(), []);
    // Supersede any in-flight hydration from a previous load before the new
    // state fetch begins (stale results must never touch the fresh DOM).
    cancelHydration();
    // In-page filter application stays off until this load succeeds (the
    // in-memory scope it would re-render is about to be replaced).
    _activeFilterKey = null;
    // Fresh load: collapse the tree and reset flat-layout chunking, matching
    // the pre-lazy-rendering behavior of a full reload.
    _openGroupKeys = new Set();
    _flatRenderLimit = FLAT_RENDER_CHUNK;

    try {
        // Registries are only consumed at filter/render time, so let their
        // fetch overlap the queue-state download and the per-run blob fan-out.
        const registriesReady = ensureRegistriesLoaded();
        const entries = _viewMode === "archive" ? await fetchArchiveState() : await fetchQueueState();
        const runs = parseQueueEntries(entries);

        if (runs.length === 0) {
            renderFilterBanner(parseFilter(), []);
            showError(_viewMode === "archive" ? "No archived runs found." : "No pipeline runs found in the queue.");
            return;
        }

        // First paint uses only the state file: flag-derived statuses plus the
        // visualization images and log-file listings derivable synchronously
        // from each entry's output_paths map. The per-run blob artifacts
        // (trace, dataset_description, quality_control, visualization_output)
        // hydrate in the background after render — see startHydration below.
        const initialRuns = markPendingReruns(runs.map(buildInitialRun));

        // Params/config alias resolution (filtering, registry links) needs the
        // registries from here on.
        await registriesReady;

        const sortedRuns = sortRuns(initialRuns, parseSortMode());

        // Scope runs by view mode:
        //   archive page  → show every entry from the archive state file as-is
        //   dashboard     → hide TEST_DANDISETS entries
        const runsInScope =
            _viewMode === "archive" ? sortedRuns : sortedRuns.filter((r) => !TEST_DANDISETS.has(r.dandisetId));

        const filter = parseFilter();
        const isFiltered = isFilterActive(filter);
        const filteredRuns = applyFilter(runsInScope, filter);

        _runsInScope = runsInScope;
        _filteredRuns = filteredRuns;
        _activeFilterKey = filterStateKey(filter);
        _layoutMode = parseLayoutMode();
        _sortMode = parseSortMode();
        _sortDirection = parseSortDirection();
        updateLayoutModeUrl(_layoutMode);
        updateSortModeUrl(_sortMode);
        updateSortDirectionUrl(_sortDirection);
        if (parseViewMode() === "dashboard") updateHideQueuedUrl(parseHideQueued());

        if (isFiltered && searchedRuns(filter).length === 0) {
            renderFilterBanner(filter, runsInScope);
            showNoMatches();
            // No early return: hydration below may yet bring runs into the
            // filtered set (e.g. failure-step filters need trace data), at
            // which point flushHydrationUpdates switches back to the results.
        } else {
            // Show the full summary for the in-scope runs; when a specific
            // filter is active show only the matching subset.
            renderSummary(searchedRuns(filter));
            renderFilterBanner(filter, runsInScope);
            document.getElementById("runs").innerHTML = renderRunList(sortRuns(filteredRuns));
            initInlineHtmlFrames();
            initLayoutToggle();
            showResults();
        }

        // Hydrate the full scope (summary stats and the filter banner's value
        // lists cover out-of-filter runs too), visible runs first.
        const visible = new Set(filteredRuns);
        startHydration([...filteredRuns, ...runsInScope.filter((run) => !visible.has(run))]);
        openLinkedLog(runsInScope);
    } catch (err) {
        renderFilterBanner(parseFilter(), []);
        showError(err.message || "An unexpected error occurred.");
    }
}

/* ─── Common Issues page ────────────────────────────────────── */
// The Common Issues page (?view=issues) aggregates the terminal error of every
// failed job across the main queue and the failed-runs archive. Nothing
// upstream publishes a per-job error summary, so the page reads each failed
// job's Nextflow log (falling back to its SLURM log) straight from the S3
// blob, pulls out the failing process, its exit status, and the most telling
// stderr line, and groups jobs whose message normalizes to the same signature
// (paths, ids, hashes, and numbers collapsed). Logs are fetched by a small
// worker pool and the page re-renders as they land; each extracted record is
// cached in sessionStorage by blob URL (content-addressed, so never stale) so
// filter changes — which reload the page — don't rescan.
const ISSUE_SOURCE_LABELS = { main: "Main queue", archive: "Archive" };
const ISSUES_SCAN_CONCURRENCY = 6;
const ISSUE_RECORD_CACHE_PREFIX = "issue-record-v1:";
const ISSUE_MESSAGE_MAX_LENGTH = 400;
const ISSUE_RENDER_THROTTLE_MS = 400;
// Nextflow's failure block headers (trimmed lines), in the order they appear.
const NEXTFLOW_FAILURE_SECTIONS = new Set([
    "Caused by:",
    "Command executed:",
    "Command exit status:",
    "Command output:",
    "Command error:",
]);
const NEXTFLOW_FAILURE_BLOCK_END = /^(Work dir:|Container:|Tip:)/;
// Lines Nextflow writes while a task is still fine but that contain "error" —
// never the thing that went wrong.
const NEXTFLOW_LOG_LINE_PREFIX = /^\w{3}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3} \[[^\]]*\] \w+\s+\S+ - /;
// "ValueError: ...", "Exception: ...", "concurrent.futures.process.BrokenProcessPool: ...",
// "nextflow.exception.AbortOperationException: ..."
const EXCEPTION_LINE_PATTERN =
    /^(?:[A-Za-z_][\w.]*\.)?(?:[A-Z]\w*(?:Error|Exception|Warning|Interrupt|Exit)|Exception|BrokenProcessPool|StopIteration)\b:?(?:\s|$)/;
// Terminal color codes (Singularity/Apptainer error output is colored).
const ANSI_ESCAPE_PATTERN = /\x1b\[[0-9;]*[A-Za-z]/g;
const GENERIC_ERROR_LINE_PATTERN = /\b(error|fatal|failed|exception|killed|denied|not found|no such|traceback)\b/i;
// Exit statuses whose meaning is clearer than whatever the process printed last.
const EXIT_STATUS_LABELS = {
    137: "Killed (exit status 137 — likely out of memory)",
    140: "Time limit exceeded (exit status 140)",
};
const SYNTHETIC_ISSUE_MESSAGE_PATTERN = /^(?:Killed|Time limit exceeded|Exit status \d+) \(/;

let _issuesScanGeneration = 0;
let _issuesRenderTimer = null;
let _issuesIdleResolvers = [];
let _issuesState = null;
let _openIssueKeys = new Set();
let _issuesToggleInit = false;
// The group named by the page's `issue` param (a signature, as job cards link
// to it): opened, highlighted, and scrolled to once it appears.
let _focusedIssueKey = null;
let _focusedIssueScrolled = false;

// Pick the one line of a stderr/stdout tail that best names the failure.
function pickKeyErrorLine(lines) {
    // A Python "Exception ignored in ..." block is interpreter-shutdown noise
    // that trails the real traceback; nothing after it is informative.
    const ignoredAt = lines.findIndex((line) => line.startsWith("Exception ignored in"));
    const useful = ignoredAt === -1 ? lines : lines.slice(0, ignoredAt);
    for (let i = useful.length - 1; i >= 0; i--) {
        if (EXCEPTION_LINE_PATTERN.test(useful[i])) return useful[i];
    }
    for (let i = useful.length - 1; i >= 0; i--) {
        if (GENERIC_ERROR_LINE_PATTERN.test(useful[i])) return useful[i];
    }
    return null;
}

function cleanLogLine(line) {
    return String(line ?? "")
        .replace(ANSI_ESCAPE_PATTERN, "")
        .replace(NEXTFLOW_LOG_LINE_PREFIX, "")
        .replace(/^\+ /, "")
        .trim();
}

// Extract { process, exitStatus, message } from a Nextflow (or SLURM job) log.
// Returns nulls when the log carries no recognizable failure.
function extractLogFailure(text) {
    const empty = { process: null, exitStatus: null, message: null };
    if (!text) return empty;
    const lines = text.split("\n");
    let blockStart = -1;
    for (let i = lines.length - 1; i >= 0; i--) {
        if (lines[i].includes("Error executing process")) {
            blockStart = i;
            break;
        }
    }
    if (blockStart === -1) {
        // No failed task: Nextflow itself aborted (e.g. the pipeline could
        // not be resolved). Use the last exception-looking or ERROR line.
        let message = null;
        for (let i = lines.length - 1; i >= 0; i--) {
            const line = cleanLogLine(lines[i]);
            if (!line) continue;
            if (EXCEPTION_LINE_PATTERN.test(line) || /\bERROR\b/.test(lines[i])) {
                message = line;
                break;
            }
        }
        return { ...empty, message: message ? message.slice(0, ISSUE_MESSAGE_MAX_LENGTH) : null };
    }

    // "name (tag)" → "name", without a backtracking-prone regex on log text.
    const processMatch = lines[blockStart].match(/Error executing process > '([^']+)'/);
    const processLabel = processMatch ? processMatch[1] : "";
    const tagIndex = processLabel.indexOf("(");
    const process = (tagIndex === -1 ? processLabel : processLabel.slice(0, tagIndex)).trim() || null;

    const sections = new Map();
    let current = null;
    for (let i = blockStart + 1; i < lines.length; i++) {
        const trimmed = lines[i].trim();
        if (NEXTFLOW_FAILURE_BLOCK_END.test(trimmed)) break;
        if (NEXTFLOW_FAILURE_SECTIONS.has(trimmed)) {
            current = trimmed;
            sections.set(current, []);
            continue;
        }
        if (current && trimmed) sections.get(current).push(trimmed);
    }
    const exitText = sections.get("Command exit status:")?.[0] ?? null;
    const exitStatus = exitText && /^-?\d+$/.test(exitText) ? Number(exitText) : null;
    const errLines = sections.get("Command error:") ?? [];
    const outLines = sections.get("Command output:") ?? [];
    let message = pickKeyErrorLine(errLines) ?? pickKeyErrorLine(outLines);
    const exceptionFound = message !== null && EXCEPTION_LINE_PATTERN.test(message);
    if (!exceptionFound && exitStatus !== null && EXIT_STATUS_LABELS[exitStatus]) {
        message = EXIT_STATUS_LABELS[exitStatus];
    } else if (message === null) {
        // Nothing telling was printed: summarize by exit status (the "Caused
        // by" line only restates the process name, which would split one
        // silent failure into a group per process).
        message =
            exitStatus !== null
                ? `Exit status ${exitStatus} (no error message in log)`
                : (sections.get("Caused by:")?.[0] ?? null);
    }
    return {
        process,
        exitStatus,
        message: message ? cleanLogLine(message).slice(0, ISSUE_MESSAGE_MAX_LENGTH) : null,
    };
}

// Collapse the volatile parts of an error message so that the same failure on
// different inputs groups together: URLs, absolute paths, uuids, hashes,
// addresses, and numbers become placeholders.
function normalizeIssueSignature(message) {
    if (!message) return null;
    // Labels this page synthesizes (exit-status summaries) are already stable.
    if (SYNTHETIC_ISSUE_MESSAGE_PATTERN.test(message)) return message;
    return cleanLogLine(message)
        .replace(/https?:\/\/\S+/g, "<url>")
        .replace(/(^|[\s"'`=:(,])\/[^\s"'`),]+/g, "$1<path>")
        .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "<id>")
        .replace(/\b0x[0-9a-f]+\b/gi, "<addr>")
        .replace(/\b[0-9a-f]{7,}\b/gi, "<hash>")
        .replace(/\b\d+(?:\.\d+)*\b/g, "<n>")
        .replace(/\s+/g, " ")
        .trim();
}

// Build a run's issue record from its log text (null text = log unavailable).
function issueRecordFromLog(text, logName = null) {
    const failure = extractLogFailure(text);
    return {
        log: logName,
        process: failure.process,
        exitStatus: failure.exitStatus,
        message: failure.message,
        signature: normalizeIssueSignature(failure.message),
    };
}

// The log to read for a run: nextflow.log, else its (first) SLURM job log.
function issueLogForRun(run) {
    const logFiles = run.logFiles ?? runLogFiles(run);
    const name =
        (logFiles.includes("nextflow.log") ? "nextflow.log" : null) ??
        logFiles.filter((f) => f.endsWith("_slurm.log")).sort()[0] ??
        null;
    if (!name) return null;
    const url = resolveBlobUrl(run, `${run.path}/logs/${name}`);
    return url ? { name, url } : null;
}

function readCachedIssueRecord(url) {
    try {
        const raw = sessionStorage.getItem(ISSUE_RECORD_CACHE_PREFIX + url);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

function writeCachedIssueRecord(url, record) {
    try {
        sessionStorage.setItem(ISSUE_RECORD_CACHE_PREFIX + url, JSON.stringify(record));
    } catch {
        /* storage unavailable or full; the Cache API still holds the blob */
    }
}

async function scanRunIssue(run) {
    const log = issueLogForRun(run);
    if (!log) return issueRecordFromLog(null, null);
    const cached = readCachedIssueRecord(log.url);
    if (cached) return cached;
    let text = null;
    try {
        const resp = await cachedFetch(log.url);
        if (resp.ok) text = await resp.text();
    } catch {
        /* unreachable log: recorded as "no error details" */
    }
    const record = issueRecordFromLog(text, log.name);
    if (text !== null) writeCachedIssueRecord(log.url, record);
    return record;
}

// Attach a scanned record to its run. The failing process also settles the
// run's failure step so the shared Failure Step filter applies here too.
function applyIssueRecord(run, record) {
    run.issue = record;
    run.failureStep =
        String(record.exitStatus) === OUT_OF_MEMORY_EXIT_CODE
            ? OUT_OF_MEMORY_FAILURE_STEP
            : record.process
              ? classifyFailedTaskStep(record.process)
              : "other";
    run.traceLoaded = true;
    run.statusSettled = true;
}

const countInto = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
const sortedCounts = (map) =>
    [...map.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));

// Group scanned runs by issue signature, most frequent first.
function groupIssues(runs) {
    const groups = new Map();
    for (const run of runs) {
        const record = run.issue;
        if (!record) continue;
        const key = record.signature ?? "__no_details__";
        if (!groups.has(key)) {
            groups.set(key, {
                key,
                signature: record.signature,
                example: record.message,
                count: 0,
                runs: [],
                processes: new Map(),
                exitStatuses: new Map(),
                versions: new Map(),
                sources: new Map(),
                dandisets: new Map(),
                firstSeen: null,
                lastSeen: null,
            });
        }
        const group = groups.get(key);
        group.count++;
        group.runs.push(run);
        if (record.process) countInto(group.processes, record.process);
        if (record.exitStatus !== null && record.exitStatus !== undefined)
            countInto(group.exitStatuses, record.exitStatus);
        if (run.pipelineVersion) countInto(group.versions, run.pipelineVersion);
        if (run.source) countInto(group.sources, run.source);
        if (run.dandisetId) countInto(group.dandisets, run.dandisetId);
        if (run.createdAt) {
            if (!group.firstSeen || run.createdAt < group.firstSeen) group.firstSeen = run.createdAt;
            if (!group.lastSeen || run.createdAt > group.lastSeen) group.lastSeen = run.createdAt;
        }
    }
    return [...groups.values()].sort((a, b) => {
        // Jobs without any error details always sink to the bottom.
        if ((a.signature === null) !== (b.signature === null)) return a.signature === null ? 1 : -1;
        return b.count - a.count || String(a.signature).localeCompare(String(b.signature));
    });
}

function formatIssueDate(value) {
    if (!value) return "";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? String(value).slice(0, 10) : date.toISOString().slice(0, 10);
}

// Link to the job on the dashboard or archive page. A run without a job
// id is narrowed to its session instead.
function issueRunHref(run) {
    const view = run.source === "archive" ? "archive" : "dashboard";
    const params = run.jobId
        ? { job: run.jobId }
        : { dandiset: run.dandisetId, subject: run.subject, session: run.session, status: "failed" };
    const sp = new URLSearchParams(narrowUrl(params, view));
    sp.set("layout", "flat");
    return `?${sp.toString()}`;
}

function renderIssueChips(label, counts, hrefFor = null, formatValue = (value) => String(value)) {
    if (counts.length === 0) return "";
    const chips = counts
        .map(([value, count]) => {
            const text = `${e(formatValue(value))} <span class="issue-chip-count">${count}</span>`;
            const href = hrefFor ? hrefFor(value) : null;
            return href
                ? `<a class="issue-chip issue-chip-link" href="${e(href)}">${text}</a>`
                : `<span class="issue-chip">${text}</span>`;
        })
        .join("");
    return `<span class="issue-chip-row"><span class="issue-chip-label">${e(label)}</span>${chips}</span>`;
}

function renderIssueJobsTable(group) {
    const rows = [...group.runs]
        .sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")))
        .map((run) => {
            const log = issueLogForRun(run);
            const logBtn = log ? renderLogButton(run, log) : `<span class="issue-muted">—</span>`;
            const where = [run.subject ? `sub-${run.subject}` : null, run.session ? `ses-${run.session}` : null]
                .filter(Boolean)
                .join(" / ");
            return `<tr>
    <td><a class="issue-job-link" href="${e(issueRunHref(run))}" title="Show this job on its results page">${e(run.jobId ?? `Attempt ${run.attempt ?? "?"}`)}</a></td>
    <td>${e(run.dandisetId ?? "")}</td>
    <td class="issue-jobs-where">${e(where)}</td>
    <td>${e(run.pipelineVersion ?? "")}</td>
    <td>${e(run.issue?.process ?? "")}</td>
    <td>${e(run.issue?.exitStatus ?? "")}</td>
    <td>${e(ISSUE_SOURCE_LABELS[run.source] ?? run.source ?? "")}</td>
    <td>${e(formatIssueDate(run.createdAt))}</td>
    <td>${logBtn}</td>
</tr>`;
        })
        .join("");
    return `<div class="issue-jobs-wrap"><table class="issue-jobs">
    <thead><tr><th>Job</th><th>Dandiset</th><th>Subject / Session</th><th>Version</th><th>Process</th><th>Exit</th><th>Source</th><th>Created</th><th>Log</th></tr></thead>
    <tbody>${rows}</tbody>
</table></div>`;
}

// `options.embedded` renders the group inside a job card's logs section: no
// Source chip (the card's page has one source), and its open state is kept by
// the card's own section bookkeeping. `options.provisional` marks a count that
// is still growing while other jobs' logs are read.
function renderIssueGroup(group, rank, scannedTotal, maxCount, filter, options = {}) {
    const { embedded = false, provisional = false } = options;
    const share = scannedTotal ? Math.round((group.count / scannedTotal) * 100) : 0;
    const width = maxCount ? Math.max(2, Math.round((group.count / maxCount) * 100)) : 0;
    const title = group.signature ?? "No error details found in the job's logs";
    const example = group.example && group.example !== group.signature ? group.example : null;
    const stepHref = (process) => {
        const step = classifyFailedTaskStep(process);
        return step === "other" ? null : narrowUrl({ ...filterNarrowParams(filter), failureStep: step });
    };
    const chips = [
        renderIssueChips("Process", sortedCounts(group.processes), stepHref),
        renderIssueChips("Exit", sortedCounts(group.exitStatuses), (exit) =>
            String(exit) === OUT_OF_MEMORY_EXIT_CODE
                ? narrowUrl({ ...filterNarrowParams(filter), failureStep: OUT_OF_MEMORY_FAILURE_STEP })
                : null
        ),
        renderIssueChips("Version", sortedCounts(group.versions), (version) =>
            narrowUrl({ ...filterNarrowParams(filter), pipelineVersion: version })
        ),
        embedded
            ? ""
            : renderIssueChips(
                  "Source",
                  sortedCounts(group.sources),
                  (source) => narrowUrl({ ...filterNarrowParams(filter), source }),
                  (source) => ISSUE_SOURCE_LABELS[source] ?? source
              ),
        renderIssueChips("Dandiset", sortedCounts(group.dandisets).slice(0, 8), (dandisetId) =>
            narrowUrl({ ...filterNarrowParams(filter, ["subject", "session"]), dandiset: dandisetId })
        ),
    ].join("");
    const seen =
        group.firstSeen || group.lastSeen
            ? `<span class="issue-seen">${e(formatIssueDate(group.firstSeen))}${group.firstSeen !== group.lastSeen ? ` → ${e(formatIssueDate(group.lastSeen))}` : ""}</span>`
            : "";
    const open = !embedded && _openIssueKeys.has(group.key) ? " open" : "";
    const focused = !embedded && group.key === _focusedIssueKey ? " issue-group-focused" : "";
    const countValue = provisional ? `≥${group.count}` : String(group.count);
    const countLabel = `${group.count === 1 ? "job" : "jobs"}${provisional ? " so far" : ` · ${share}%`}`;
    // Rendered into markup: coerce to an integer first.
    const rankNumber = Math.max(0, Math.trunc(Number(rank)) || 0);
    const rankHtml = rankNumber ? `<span class="issue-rank">#${rankNumber}</span>` : "";
    const sectionAttr = embedded ? ' data-section="issue"' : "";
    return `<li class="issue-group${group.signature === null ? " issue-group-nodetails" : ""}${focused}">
<details class="issue-details" data-issue-key="${e(group.key)}"${sectionAttr}${open}>
    <summary class="issue-summary">
        ${rankHtml}
        <span class="issue-count${provisional ? " issue-count-provisional" : ""}"><span class="issue-count-value">${e(countValue)}</span><span class="issue-count-label">${e(countLabel)}</span></span>
        <span class="issue-main">
            <code class="issue-message">${e(title)}</code>
            <span class="issue-bar" aria-hidden="true"><span class="issue-bar-fill" style="width: ${width}%"></span></span>
            <span class="issue-chips">${chips}${seen}</span>
        </span>
    </summary>
    <div class="issue-body">
        ${example ? `<p class="issue-example"><span class="issue-example-label">Example</span> <code>${e(example)}</code></p>` : ""}
        ${renderIssueJobsTable(group)}
    </div>
</details>
</li>`;
}

// Render the page from the current scan state. `runs` are the in-filter failed
// jobs (scanned or not); groups cover the scanned ones.
function renderIssuesPage(state) {
    const { runs, filter, done } = state;
    // Counts are rendered into markup: coerce them to integers first.
    const scanned = Math.max(0, Math.trunc(Number(state.scanned)) || 0);
    const total = Math.max(0, Math.trunc(Number(state.total)) || 0);
    const scannedRuns = runs.filter((run) => run.issue);
    const groups = groupIssues(scannedRuns);
    const noDetails = scannedRuns.filter((run) => !run.issue.signature).length;
    const distinct = groups.filter((group) => group.signature !== null).length;
    const pct = total ? Math.round((scanned / total) * 100) : 100;
    document.getElementById("summary").innerHTML = `
        <div class="summary-stats">
            <div class="stat-item stat-failed">
                <span class="stat-value">${runs.length}</span>
                <span class="stat-label">Failed Jobs</span>
            </div>
            <div class="stat-item">
                <span class="stat-value">${distinct}</span>
                <span class="stat-label">Distinct Issues</span>
            </div>
            <div class="stat-item${done ? "" : " stat-scanning"}">
                <span class="stat-value">${scanned}<span class="stat-of"> / ${total}</span></span>
                <span class="stat-label">Logs Scanned</span>
                <span class="issue-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span class="issue-progress-fill" style="width: ${pct}%"></span></span>
            </div>
            ${
                noDetails
                    ? `<div class="stat-item">
                <span class="stat-value">${noDetails}</span>
                <span class="stat-label">No Error Details</span>
            </div>`
                    : ""
            }
        </div>`;
    const maxCount = groups[0]?.count ?? 0;
    const list = groups.length
        ? `<ol class="issue-list">${groups.map((group, i) => renderIssueGroup(group, i + 1, scannedRuns.length, maxCount, filter)).join("")}</ol>`
        : `<p class="issue-empty">${done ? "No failed jobs match the current filter." : "Scanning failed jobs' logs…"}</p>`;
    const runsEl = document.getElementById("runs");
    runsEl.innerHTML = `<section class="issues-page">
    <p class="issue-intro">Failed jobs grouped by the error that ended them. Each group's message is normalized (paths, ids, hashes, and numbers collapsed); expand a group for the affected jobs and their logs.${
        done
            ? ""
            : ` <span class="issue-scanning">Scanning ${total - scanned} more log${total - scanned === 1 ? "" : "s"}…</span>`
    }</p>
    ${list}
</section>`;
    scrollToFocusedIssue(runsEl);
}

function scrollToFocusedIssue(container) {
    if (_focusedIssueKey === null || _focusedIssueScrolled) return;
    const details = [...container.querySelectorAll(".issue-details")].find(
        (el) => el.dataset.issueKey === _focusedIssueKey
    );
    if (!details) return;
    _focusedIssueScrolled = true;
    details.scrollIntoView?.({ block: "start" });
}

// Link to the Common Issues page opened at one signature's group, from the
// same source as the job (whose card counted its peers in that source only).
function issuesPageHref(signature, source) {
    const sp = new URLSearchParams();
    sp.set("view", "issues");
    if (source) sp.set("source", source);
    sp.set("issue", signature);
    return `?${sp.toString()}`;
}

function scheduleIssuesRender() {
    if (_issuesRenderTimer !== null) return;
    _issuesRenderTimer = setTimeout(() => {
        _issuesRenderTimer = null;
        if (_issuesState) renderIssuesPage(_issuesState);
    }, ISSUE_RENDER_THROTTLE_MS);
}

// Resolves once the current scan has finished (tests and debugging).
function issuesScanIdle() {
    if (!_issuesState || _issuesState.done) return Promise.resolve();
    return new Promise((resolve) => _issuesIdleResolvers.push(resolve));
}

function initIssueToggles() {
    if (_issuesToggleInit) return;
    _issuesToggleInit = true;
    // "toggle" doesn't bubble; capture on the container sees every group.
    document.getElementById("runs")?.addEventListener(
        "toggle",
        (evt) => {
            const details = evt.target;
            if (!(details instanceof Element) || !details.classList.contains("issue-details")) return;
            const key = details.dataset.issueKey;
            if (details.open) _openIssueKeys.add(key);
            else _openIssueKeys.delete(key);
        },
        true
    );
}

// Fetch the failed jobs of the requested source(s), scan their logs, and
// render the grouped issues as the scan progresses.
async function loadIssuesData() {
    // This loader is the Common Issues view, whatever entry point called it
    // (init, or a test driving it directly).
    _viewMode = "issues";
    showLoading();
    renderFilterBanner(parseFilter(), []);
    const gen = ++_issuesScanGeneration;
    _issuesState = null;
    _activeFilterKey = null; // filter changes reload the page (no in-page navigation here)
    initIssueToggles();
    _focusedIssueKey = new URLSearchParams(window.location.search).get("issue");
    _focusedIssueScrolled = false;
    if (_focusedIssueKey !== null) _openIssueKeys.add(_focusedIssueKey);

    try {
        const registriesReady = ensureRegistriesLoaded();
        const filter = parseFilter();
        const sources =
            filter.source === "main" ? ["main"] : filter.source === "archive" ? ["archive"] : ["main", "archive"];
        const states = await Promise.all(
            sources.map(async (source) => {
                const entries = source === "archive" ? await fetchArchiveState() : await fetchQueueState();
                return parseQueueEntries(entries).map((run) => ({ ...run, source }));
            })
        );
        await registriesReady;
        const allRuns = markPendingReruns(states.flat().map(buildInitialRun));
        // Same scope as the dashboard: internal test runs stay out of the main
        // queue's failures; the archive is shown as-is.
        const failedRuns = allRuns.filter(
            (run) => isFailedStatus(run.status) && !(run.source === "main" && TEST_DANDISETS.has(run.dandisetId))
        );
        if (gen !== _issuesScanGeneration) return;

        // The failure-step filter needs the scan (it is derived from the failing
        // process), so the scan scope is the filter minus that one field.
        const scanRuns = applyFilter(failedRuns, { ...filter, failureStep: null, status: null });
        const inFilter = () => applyFilter(scanRuns, { ...filter, status: null });
        const state = { runs: inFilter(), scanned: 0, total: scanRuns.length, filter, done: scanRuns.length === 0 };
        _issuesState = state;
        renderFilterBanner(filter, failedRuns);
        renderIssuesPage(state);
        showResults();
        document.getElementById("layout-bar").style.display = "none";
        openLinkedLog(failedRuns);

        const queue = [...scanRuns];
        const worker = async () => {
            while (gen === _issuesScanGeneration && queue.length > 0) {
                const run = queue.shift();
                const record = await scanRunIssue(run);
                if (gen !== _issuesScanGeneration) return;
                applyIssueRecord(run, record);
                state.scanned++;
                state.runs = inFilter();
                scheduleIssuesRender();
            }
        };
        await Promise.all(Array.from({ length: Math.min(ISSUES_SCAN_CONCURRENCY, queue.length) }, worker));
        if (gen !== _issuesScanGeneration) return;
        state.done = true;
        if (_issuesRenderTimer !== null) {
            clearTimeout(_issuesRenderTimer);
            _issuesRenderTimer = null;
        }
        renderIssuesPage(state);
        for (const resolve of _issuesIdleResolvers.splice(0)) resolve();
    } catch (err) {
        if (gen !== _issuesScanGeneration) return;
        renderFilterBanner(parseFilter(), []);
        showError(err.message || "An unexpected error occurred.");
        for (const resolve of _issuesIdleResolvers.splice(0)) resolve();
    }
}

/* ─── Common issue on a failed job's card ───────────────────── */
// Opening a failed job's Logs section reads its terminal error the way the
// Common Issues page does and, when other failed jobs in view share the
// signature, shows that page's card for the group. Counting the peers needs
// their records too: cached ones are used at once, and the rest are read by a
// background scan of the failed jobs in view (the opened job first, then those
// matching the filter), started only by that first open.
const COMMON_ISSUE_MIN_JOBS = 2;

let _runIssueScan = null;
let _runIssueRefreshTimer = null;
let _runIssueIdleResolvers = [];

function runIssueSource() {
    return _viewMode === "archive" ? "archive" : "main";
}

// The failed jobs in view that have a log to read, as of the scan's start.
function runIssuePopulation() {
    return _runsInScope.filter((run) => isFailedStatus(run.status) && issueLogForRun(run));
}

function revealRunIssue(runKey) {
    const run = _runsInScope.find((r) => r.path === runKey);
    if (!run || !isFailedStatus(run.status) || !issueLogForRun(run)) return;
    let scan = _runIssueScan;
    if (!scan || scan.scope !== _runsInScope) {
        scan = startRunIssueScan();
    }
    if (!scan.members.has(run)) {
        // Settled as failed after the scan began: count it in.
        scan.members.add(run);
        scan.total++;
        run.source ??= runIssueSource();
        if (run.issue) scan.scanned++;
        else scan.queue.unshift(run);
    } else if (scan.queue.includes(run)) {
        scan.queue = [run, ...scan.queue.filter((r) => r !== run)];
    }
    reviveRunIssueWorkers(scan);
    refreshRunIssueSlots();
}

function startRunIssueScan() {
    const population = runIssuePopulation();
    const source = runIssueSource();
    const filtered = new Set(_filteredRuns);
    const queue = [];
    let scanned = 0;
    for (const run of population) {
        run.source ??= source;
        if (!run.issue) {
            const log = issueLogForRun(run);
            const cached = readCachedIssueRecord(log.url);
            if (cached) run.issue = cached;
        }
        if (run.issue) scanned++;
        else queue.push(run);
    }
    queue.sort((a, b) => Number(filtered.has(b)) - Number(filtered.has(a)));
    const scan = {
        scope: _runsInScope,
        members: new Set(population),
        queue,
        scanned,
        total: population.length,
        active: 0,
        done: false,
    };
    _runIssueScan = scan;
    if (queue.length === 0) finishRunIssueScan(scan);
    return scan;
}

function reviveRunIssueWorkers(scan) {
    if (scan.queue.length > 0) scan.done = false;
    const needed = Math.min(ISSUES_SCAN_CONCURRENCY, scan.queue.length) - scan.active;
    for (let i = 0; i < needed; i++) runIssueWorker(scan);
}

async function runIssueWorker(scan) {
    scan.active++;
    try {
        while (scan === _runIssueScan && scan.queue.length > 0) {
            const run = scan.queue.shift();
            const record = await scanRunIssue(run);
            if (scan !== _runIssueScan) return;
            run.issue = record;
            scan.scanned++;
            scheduleRunIssueRefresh();
        }
    } finally {
        scan.active--;
        if (scan === _runIssueScan && scan.active === 0 && scan.queue.length === 0) finishRunIssueScan(scan);
    }
}

function finishRunIssueScan(scan) {
    scan.done = true;
    if (_runIssueRefreshTimer !== null) {
        clearTimeout(_runIssueRefreshTimer);
        _runIssueRefreshTimer = null;
    }
    refreshRunIssueSlots();
    for (const resolve of _runIssueIdleResolvers.splice(0)) resolve();
}

// Resolves once the card scan has read every queued log (tests and debugging).
function runIssueScanIdle() {
    if (!_runIssueScan || _runIssueScan.done) return Promise.resolve();
    return new Promise((resolve) => _runIssueIdleResolvers.push(resolve));
}

function scheduleRunIssueRefresh() {
    if (_runIssueRefreshTimer !== null) return;
    _runIssueRefreshTimer = setTimeout(() => {
        _runIssueRefreshTimer = null;
        refreshRunIssueSlots();
    }, ISSUE_RENDER_THROTTLE_MS);
}

function runIssueGroups() {
    const scan = _runIssueScan;
    if (!scan || scan.scope !== _runsInScope) return [];
    const groups = groupIssues([...scan.members].filter((run) => run.issue));
    return groups;
}

// Re-render every card slot in the DOM in place, keeping an expanded group open.
function refreshRunIssueSlots() {
    const runsEl = document.getElementById("runs");
    if (!runsEl) return;
    const slots = runsEl.querySelectorAll(".run-issue-slot");
    if (slots.length === 0) return;
    const groups = runIssueGroups();
    for (const slot of slots) {
        const runKey = slot.closest("[data-run-key]")?.dataset.runKey;
        const run = _runsInScope.find((r) => r.path === runKey);
        if (!run) continue;
        const wasOpen = slot.querySelector("details.issue-details")?.open ?? false;
        slot.innerHTML = renderRunIssueBody(run, groups);
        if (wasOpen) slot.querySelector("details.issue-details")?.setAttribute("open", "");
    }
}

function renderRunIssueSlot(run) {
    return `<div class="run-issue-slot">${renderRunIssueBody(run, runIssueGroups())}</div>`;
}

function renderRunIssueBody(run, groups) {
    const scan = _runIssueScan && _runIssueScan.scope === _runsInScope ? _runIssueScan : null;
    if (!scan) return "";
    const progress = `${scan.scanned} of ${scan.total} failed jobs' logs read`;
    if (!run.issue) {
        return `<p class="run-issue-status">Reading this job's log for the error that ended it…</p>`;
    }
    if (!run.issue.signature) return "";
    const real = groups.filter((group) => group.signature !== null);
    const index = real.findIndex((group) => group.key === run.issue.signature);
    const group = real[index];
    if (!group) return "";
    if (group.count < COMMON_ISSUE_MIN_JOBS) {
        const verdict = scan.done
            ? "No other failed job here ended with this error."
            : `Checking whether other failed jobs ended with this error (${progress})…`;
        return `<div class="run-issue run-issue-unique">
    <p class="run-issue-status">${e(verdict)}</p>
    <code class="issue-message">${e(run.issue.signature)}</code>
</div>`;
    }
    const scannedTotal = groups.reduce((sum, g) => sum + g.count, 0);
    const provisional = !scan.done;
    // The group spans the whole queue, so its chips must not stay on one job.
    const chipFilter = { ...parseFilter(), jobId: null };
    const card = renderIssueGroup(group, provisional ? null : index + 1, scannedTotal, real[0].count, chipFilter, {
        embedded: true,
        provisional,
    });
    return `<div class="run-issue">
    <div class="run-issue-head">
        <span class="run-issue-title">Common issue</span>
        ${provisional ? `<span class="run-issue-progress">Counting: ${e(progress)}</span>` : ""}
        <a class="run-issue-link" href="${e(issuesPageHref(group.signature, runIssueSource()))}">Open in Common Issues →</a>
    </div>
    <ul class="issue-list run-issue-list">${card}</ul>
</div>`;
}

/* ─── Main ──────────────────────────────────────────────────── */
async function init() {
    // The Compare tab used to be a page of its own.
    if (new URLSearchParams(window.location.search).get("view") === "compare") {
        window.history.replaceState(null, "", paramsTabUrl("compare"));
    }
    _viewMode = parseViewMode();
    initTheme();
    initVersion();
    initModal();
    initCopyCodeButtons();
    initHydrationPromotion();
    initFlatShowMore();
    initInPageFilterNavigation();
    initParamsNavigation();
    syncTopNav(_viewMode);

    // The landing page is the default view (no `view` param). It has no queue
    // data or registries to load, so render it and return before the queue path.
    if (_viewMode === null) {
        setPageCopy(
            "Welcome to DANDI Compute",
            'An experiment in reproducible processing of neurophysiology data on the <a href="https://dandiarchive.org" target="_blank" rel="noopener">DANDI Archive</a>.'
        );
        loadLandingPage();
        return;
    }

    if (_viewMode === "params") {
        await loadParamsPage();
        return;
    }
    if (_viewMode === "curation") {
        setPageCopy(
            "Curate Sorting Results",
            'Open a successful run\'s postprocessed spike sorting in <a href="https://github.com/SpikeInterface/spikeinterface-gui" target="_blank" rel="noopener">SpikeInterface GUI</a>, streamed directly from the DANDI Archive.'
        );
    }
    if (_viewMode === "issues") {
        setPageCopy(
            "Common Issues in Failed Jobs",
            `The most frequent errors across failed pipeline jobs, including <a href="?view=dashboard&status=partial">partial successes</a>, read from each job's Nextflow log in the <a href="?view=dashboard&status=failed">main queue</a> (Dandiset ${DERIVATIVES_DANDISET_ID}) and the <a href="?view=archive">failed-runs archive</a> (Dandiset ${ARCHIVE_DANDISET_ID}).`
        );
    }
    if (_viewMode === "status") {
        setPageCopy(
            "Cluster Status",
            `The SLURM queue, job coverage, disk usage, work directory, checksum coverage and blob evictions on MIT Engaging, from the snapshots the runner records to <a href="${GLOBAL_LOGS_REPO_URL}" target="_blank" rel="noopener">dandi-compute-global-logs</a>.`
        );
        // Nothing else to load: the monitors are the page.
        document.getElementById("runs").innerHTML = renderStatusPage();
        showDiffResults();
        initSqueueMonitor({ container: document.getElementById("status-queue"), scheduling: true });
        initQueuePriorities();
        initQueueHistory({ container: document.getElementById("status-history") });
        initJobCoverage({ container: document.getElementById("status-coverage") });
        initDiskMonitor({ container: document.getElementById("status-disk") });
        initWorkUsage({ container: document.getElementById("status-work") });
        initChecksumCoverage({ container: document.getElementById("status-checksums") });
        initEvictions({ container: document.getElementById("status-evictions") });
        return;
    }
    if (_viewMode === "archive") {
        setPageCopy("Archived Pipeline Runs", "Failed runs that have been archived from the main collection.");
    }

    showLoading();
    pruneStaleBlobCaches();
    if (_viewMode === "curation") {
        try {
            await initCurationPage();
        } catch (err) {
            showError(err.message || "Failed to load the job list.");
        }
        return;
    }
    // The live squeue snapshot heads the dashboard, above the page title, with
    // the always-on infrastructure jobs left out (the Status page shows them).
    if (_viewMode === "dashboard") initSqueueMonitor({ hiddenJobNames: SQUEUE_INFRASTRUCTURE_JOB_NAMES });
    if (_viewMode === "issues") {
        await loadIssuesData();
        return;
    }
    await loadQueueData();
}

document.addEventListener("DOMContentLoaded", init);

if (typeof module !== "undefined" && module.exports) {
    module.exports = {
        loadParamsPage,
        parseParamsTab,
        showParamsView,
        compareParams,
        compareLines,
        chooseComparedPair,
        parseDfSize,
        formatDfSize,
        parseSqueueTable,
        planBlobHeads,
        renderBlobHeads,
        fetchEvictions,
        initEvictions,
        fetchJobCoverage,
        initJobCoverage,
        renderJobCoverage,
        fetchWorkUsage,
        initWorkUsage,
        renderWorkUsage,
        fetchChecksumCoverage,
        initChecksumCoverage,
        renderChecksumCoverage,
        coveragePercent,
        parseTsvRecords,
        renderEvictions,
        summarizeEvictions,
        createBlobHeadMoves,
        PARTITIONS_SPEC_URL,
        BLOB_HEADS_URL,
        applyFilter,
        commitSearch,
        compareVersionsDescending,
        filterToSearchText,
        liveSearchText,
        parseFilter,
        parseSearchTerms,
        pipelineDisplayName,
        renderRunTags,
        searchSuggestionGroups,
        searchTermsToParams,
        searchTextToUrl,
        blobMemoryCacheStats,
        buildInitialRun,
        markPendingReruns,
        buildRunPath,
        cachedFetch,
        cancelHydration,
        clearBlobMemoryCache,
        getRunsInScope,
        initInPageFilterNavigation,
        softResetForFilterChange,
        classifyFailedTaskStep,
        clearQueueStateCache,
        deriveFlagStatus,
        ensureRegistriesLoaded,
        fetchQueueConfig,
        fetchQueueState,
        flushHydrationUpdates,
        hydrateRunStatus,
        runHasQualityControl,
        hydrationIdle,
        initFlatShowMore,
        initHydrationPromotion,
        isImmutableBlobUrl,
        prioritizeRun,
        startHydration,
        updateRunCard,
        rerenderRunsPreservingState,
        fetchArchiveState,
        fetchLatestSqueueSnapshot,
        fetchLatestDiskSnapshot,
        fetchLatestMonitorSnapshot,
        hideSqueueJobs,
        initSqueueMonitor,
        initDiskMonitor,
        SQUEUE_INFRASTRUCTURE_JOB_NAMES,
        monitorDayBranch,
        monitorRecordTime,
        refreshSqueueMonitor,
        refreshDiskMonitor,
        renderSqueueMonitor,
        renderDiskMonitor,
        renderSchedulingPanel,
        explainFairShare,
        queueStanding,
        historyDays,
        historyLineTime,
        parseHistoryLines,
        fetchMonitorHistory,
        historyReasonSeries,
        niceCeiling,
        renderHistoryCharts,
        renderQueueHistory,
        initQueueHistory,
        parsePipeTables,
        parseSlurmMemoryGb,
        parseTres,
        squeueJobs,
        summarizePendingReasons,
        qosUsage,
        parseLimits,
        renderStatusPage,
        stopMonitors,
        summarizeSqueueJobs,
        squeueArrayTaskStates,
        liveQueueFromSnapshot,
        setLiveQueue,
        liveTaskState,
        isLost,
        runStatusBadge,
        archiveStateCacheKey,
        fetchSlurmLogs,
        fetchVisualizationData,
        attachQcPlots,
        initModal,
        initCopyCodeButtons,
        curationScript,
        findCurationRun,
        initCurationPage,
        curationScriptValues,
        curationExportScript,
        renderCurationLink,
        renderGroupBadges,
        renderCurationPage,
        runPostprocessedAnalyzers,
        initLayoutToggle,
        loadQueueData,
        openHtmlModal,
        neurosiftBlobUrl,
        neurosiftDandisetUrl,
        neurosiftSessionUrl,
        parseQueueEntries,
        parseLayoutMode,
        parseSortDirection,
        parseSortMode,
        parseRunPath,
        parseTrace,
        parseViewMode,
        queueStateCacheKey,
        syncTopNav,
        renderDandisets,
        loadAindPipelineRegistries,
        normalizeConfigHash,
        normalizeRegistryEntries,
        renderParamsGroup,
        renderLandingPage,
        renderFilterBanner,
        renderSummary,
        renderFlatList,
        runSectionRenderers,
        renderQualityControlSection,
        renderQueuePriorities,
        renderRegistryLink,
        renderVisualizationSection,
        runFailureStep,
        sortRuns,
        showError,
        showDiffResults,
        showLoading,
        showResults,
        extractLogFailure,
        normalizeIssueSignature,
        groupIssues,
        issueRecordFromLog,
        loadIssuesData,
        renderIssuesPage,
        issuesScanIdle,
        issuesPageHref,
        renderIssueGroup,
        renderRunIssueBody,
        revealRunIssue,
        runIssueScanIdle,
        COMMON_ISSUE_MIN_JOBS,
        ISSUE_SOURCE_LABELS,
        TEST_DANDISETS,
        DANDISET_SUBJECT_DEFAULTS,
        resolveSubject,
        derivativesUrl,
        treeUrl,
    };
}
