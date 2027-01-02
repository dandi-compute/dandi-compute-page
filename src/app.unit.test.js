const {
    applyFilter,
    compareVersionsDescending,
    liveSearchText,
    filterToSearchText,
    parseFilter,
    parseSearchTerms,
    pipelineDisplayName,
    renderRunTags,
    markPendingReruns,
    searchTermsToParams,
    buildInitialRun,
    buildRunPath,
    buildPipelineDiffPairs,
    buildParamsCompareEntries,
    cachedFetch,
    deriveFlagStatus,
    runHasQualityControl,
    classifyFailedTaskStep,
    clearQueueStateCache,
    collectJsonDiffs,
    collectTextDiffs,
    ensureRegistriesLoaded,
    fetchQueueConfig,
    fetchQueueState,
    isImmutableBlobUrl,
    fetchArchiveState,
    fetchLatestSqueueSnapshot,
    fetchLatestDiskSnapshot,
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
    parseDfSize,
    formatDfSize,
    parseSqueueTable,
    planBlobHeads,
    renderBlobHeads,
    createBlobHeadMoves,
    PARTITIONS_SPEC_URL,
    BLOB_HEADS_URL,
    renderStatusPage,
    fetchEvictions,
    initEvictions,
    fetchJobCoverage,
    initJobCoverage,
    renderJobCoverage,
    fetchChecksumCoverage,
    initChecksumCoverage,
    renderChecksumCoverage,
    coveragePercent,
    parseTsvRecords,
    renderEvictions,
    summarizeEvictions,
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
    stopMonitors,
    squeueArrayTaskStates,
    liveQueueFromSnapshot,
    setLiveQueue,
    liveTaskState,
    isLost,
    runStatusBadge,
    summarizeSqueueJobs,
    archiveStateCacheKey,
    fetchSlurmLogs,
    fetchVisualizationData,
    attachQcPlots,
    initModal,
    initCopyCodeButtons,
    curationScript,
    curationScriptValues,
    curationExportScript,
    findCurationRun,
    initCurationPage,
    renderCurationLink,
    renderGroupBadges,
    renderCurationPage,
    runPostprocessedAnalyzers,
    initLayoutToggle,
    loadAindPipelineRegistries,
    normalizeConfigHash,
    normalizeRegistryEntries,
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
    renderDiffPage,
    renderDandisets,
    renderLandingPage,
    renderParamsGroup,
    renderQueuePriorities,
    renderRegistryLink,
    renderFlatList,
    runSectionRenderers,
    renderQualityControlSection,
    renderVisualizationSection,
    runFailureStep,
    sortRuns,
    TEST_DANDISETS,
    DANDISET_SUBJECT_DEFAULTS,
    derivativesUrl,
    resolveSubject,
    treeUrl,
    uniquePipelineEntries,
} = require("./app");

const QUEUE_STATE_CACHE_KEY = queueStateCacheKey();

/** Column order for the `jobs.tsv` table (mirrors _JOBS_TSV_FIELD_NAMES on the Python side). */
const JOBS_TSV_FIELD_NAMES = [
    "job_id",
    "dandiset_id",
    "within_dandiset_path",
    "pipeline",
    "version",
    "params",
    "config",
    "codebase",
    "content_id",
    "asset_size_bytes",
    "status",
    "created_at",
    "job_submission_time",
    "job_completion_time",
    "queue_wait_seconds",
    "run_duration_seconds",
    "process_wall_time_seconds",
];

/** Column order for the `paths.tsv` table (mirrors _PATHS_TSV_FIELD_NAMES on the Python side). */
const PATHS_TSV_FIELD_NAMES = ["job_id", "path", "content_id"];

/** Mirror Python csv.DictWriter's QUOTE_MINIMAL: quote-wrap (doubling inner quotes)
 * only when a cell contains the delimiter, a quote, or a newline. */
function tsvQuote(cell) {
    if (!/[\t"\n]/.test(cell)) return cell;
    return `"${cell.replace(/"/g, '""')}"`;
}

/** Serialise row objects into a tab-separated table (header + one row each). */
function makeTsv(fieldNames, rows) {
    const lines = [fieldNames.join("\t")];
    for (const row of rows) {
        lines.push(fieldNames.map((key) => (row[key] == null ? "" : tsvQuote(String(row[key])))).join("\t"));
    }
    return lines.join("\n") + "\n";
}

const makeJobsTsv = (rows) => makeTsv(JOBS_TSV_FIELD_NAMES, rows);
const makePathsTsv = (rows) => makeTsv(PATHS_TSV_FIELD_NAMES, rows);

const REGISTERED_PARAMS_FIXTURE = {
    deterministic: { path: "name-deterministic.json", md5: "4af6a25e20e376c81895ce9350a9cbd4" },
    default: { path: "name-deterministic.json", md5: "4af6a25e20e376c81895ce9350a9cbd4" },
    original: { path: "name-original.json", md5: "98fd947595f60b65812a4b0ea29b7141" },
};
const REGISTERED_CONFIGS_FIXTURE = {
    v1: { path: "name-mit+engaging_revision-1.config", md5: "0d4bf36ddb61418ae7714e7d6e5ff8b8" },
    default: { path: "name-mit+engaging_revision-1.config", md5: "0d4bf36ddb61418ae7714e7d6e5ff8b8" },
    v0: { path: "name-mit+engaging_revision-0.config", md5: "6568ddacdedabc7b855769340ed8874f" },
};

async function loadFixtureRegistries() {
    const originalFetch = global.fetch;
    global.fetch = vi
        .fn()
        .mockResolvedValueOnce(new Response(JSON.stringify(REGISTERED_PARAMS_FIXTURE), { status: 200 }))
        .mockResolvedValueOnce(new Response(JSON.stringify(REGISTERED_CONFIGS_FIXTURE), { status: 200 }));
    try {
        await loadAindPipelineRegistries();
    } finally {
        global.fetch = originalFetch;
    }
}

beforeEach(() => {
    document.body.innerHTML = "";
});

afterEach(() => {
    document.body.innerHTML = "";
    localStorage.clear();
    window.history.replaceState(null, "", "/");
});

describe("app unit behavior", () => {
    it("parses layout mode from URL query when present", () => {
        localStorage.setItem("layoutMode", "tree");
        window.history.replaceState(null, "", "/?layout=flat");
        expect(parseLayoutMode()).toBe("flat");
    });

    it("falls back to localStorage layout mode when URL query is absent", () => {
        localStorage.setItem("layoutMode", "tree");
        window.history.replaceState(null, "", "/");
        expect(parseLayoutMode()).toBe("tree");
    });

    it("defaults to the flat layout", () => {
        window.history.replaceState(null, "", "/");
        expect(parseLayoutMode()).toBe("flat");
    });

    it("parses sort mode from URL query when present", () => {
        localStorage.setItem("sortMode", "dandiset_id");
        window.history.replaceState(null, "", "/?sort=created_at");
        expect(parseSortMode()).toBe("created_at");
    });

    it("defaults to sorting by creation time, newest first", () => {
        window.history.replaceState(null, "", "/");
        expect(parseSortMode()).toBe("created_at");
        expect(parseSortDirection()).toBe("desc");
    });

    it.each([
        ["the removed attempt mode in the URL", "/?sort=attempt", null, "created_at"],
        ["the removed attempt mode in storage", "/", "attempt", "created_at"],
        ["an unknown mode in the URL", "/?sort=nonsense", null, "created_at"],
        ["the removed attempt mode in the URL over a stored mode", "/?sort=attempt", "dandiset_id", "dandiset_id"],
    ])("skips %s", (_label, url, storedSortMode, expected) => {
        if (storedSortMode) localStorage.setItem("sortMode", storedSortMode);
        window.history.replaceState(null, "", url);
        expect(parseSortMode()).toBe(expected);
    });

    it("falls back to localStorage sort mode when URL query is absent", () => {
        localStorage.setItem("sortMode", "dandiset_id");
        window.history.replaceState(null, "", "/");
        expect(parseSortMode()).toBe("dandiset_id");
    });

    it("parses sort direction from URL query when present", () => {
        localStorage.setItem("sortDirection", "desc");
        window.history.replaceState(null, "", "/?sortDir=asc");
        expect(parseSortDirection()).toBe("asc");
    });

    it("falls back to localStorage sort direction when URL query is absent", () => {
        localStorage.setItem("sortDirection", "asc");
        window.history.replaceState(null, "", "/");
        expect(parseSortDirection()).toBe("asc");
    });

    it("allows only known view modes and falls back to the landing page otherwise", () => {
        window.history.replaceState(null, "", "/?view=dashboard");
        expect(parseViewMode()).toBe("dashboard");
        window.history.replaceState(null, "", "/?view=archive");
        expect(parseViewMode()).toBe("archive");
        window.history.replaceState(null, "", "/?view=curation");
        expect(parseViewMode()).toBe("curation");
        window.history.replaceState(null, "", "/?view=status");
        expect(parseViewMode()).toBe("status");
        window.history.replaceState(null, "", "/?view=bogus");
        expect(parseViewMode()).toBe(null);
        window.history.replaceState(null, "", "/?view=tests");
        expect(parseViewMode()).toBe(null);
        window.history.replaceState(null, "", "/");
        expect(parseViewMode()).toBe(null);
    });

    it("marks only the selected top nav link as active", () => {
        document.body.innerHTML = `
            <nav>
                <a class="site-welcome-link site-view-toggle-link" href="./"></a>
                <a class="site-dashboard-link site-view-toggle-link" href="?view=dashboard"></a>
                <a class="site-diffs-link site-view-toggle-link" href="?view=compare"></a>
                <a class="site-params-link site-view-toggle-link" href="?view=params"></a>
                <a class="site-status-link site-view-toggle-link" href="?view=status"></a>
            </nav>
        `;

        syncTopNav("compare");

        expect(document.querySelector(".site-welcome-link").classList.contains("active")).toBe(false);
        expect(document.querySelector(".site-dashboard-link").classList.contains("active")).toBe(false);
        expect(document.querySelector(".site-diffs-link").classList.contains("active")).toBe(true);
        expect(document.querySelector(".site-diffs-link").getAttribute("aria-current")).toBe("page");
        expect(document.querySelector(".site-params-link").classList.contains("active")).toBe(false);
        expect(document.querySelector(".site-status-link").classList.contains("active")).toBe(false);

        syncTopNav("status");
        expect(document.querySelector(".site-status-link").classList.contains("active")).toBe(true);
        expect(document.querySelector(".site-status-link").getAttribute("aria-current")).toBe("page");
        expect(document.querySelector(".site-diffs-link").classList.contains("active")).toBe(false);
    });

    it("marks welcome top nav link as active when no view is selected", () => {
        document.body.innerHTML = `
            <nav>
                <a class="site-welcome-link site-view-toggle-link" href="./"></a>
                <a class="site-dashboard-link site-view-toggle-link active" href="?view=dashboard" aria-current="page"></a>
                <a class="site-diffs-link site-view-toggle-link active" href="?view=compare" aria-current="page"></a>
                <a class="site-params-link site-view-toggle-link active" href="?view=params" aria-current="page"></a>
            </nav>
        `;

        syncTopNav(null);

        expect(document.querySelector(".site-welcome-link").classList.contains("active")).toBe(true);
        expect(document.querySelector(".site-welcome-link").getAttribute("aria-current")).toBe("page");
        expect(document.querySelector(".site-dashboard-link").classList.contains("active")).toBe(false);
        expect(document.querySelector(".site-dashboard-link").hasAttribute("aria-current")).toBe(false);
        expect(document.querySelector(".site-diffs-link").classList.contains("active")).toBe(false);
        expect(document.querySelector(".site-diffs-link").hasAttribute("aria-current")).toBe(false);
        expect(document.querySelector(".site-params-link").classList.contains("active")).toBe(false);
        expect(document.querySelector(".site-params-link").hasAttribute("aria-current")).toBe(false);
    });

    it("marks dashboard top nav link as active when dashboard view is selected", () => {
        document.body.innerHTML = `
            <nav>
                <a class="site-welcome-link site-view-toggle-link" href="./"></a>
                <a class="site-dashboard-link site-view-toggle-link" href="?view=dashboard"></a>
            </nav>
        `;

        syncTopNav("dashboard");
        const dashboardLink = document.querySelector('.site-view-toggle-link[href="?view=dashboard"]');

        expect(dashboardLink.classList.contains("active")).toBe(true);
        expect(dashboardLink.getAttribute("aria-current")).toBe("page");
        expect(document.querySelector(".site-welcome-link").classList.contains("active")).toBe(false);
    });

    it("marks archive top nav link as active when archive view is selected", () => {
        document.body.innerHTML = `
            <nav>
                <a class="site-welcome-link site-view-toggle-link" href="./"></a>
                <a class="site-dashboard-link site-view-toggle-link" href="?view=dashboard"></a>
                <a class="site-archive-link site-view-toggle-link" href="?view=archive"></a>
            </nav>
        `;

        syncTopNav("archive");
        const archiveLink = document.querySelector('.site-view-toggle-link[href="?view=archive"]');

        expect(archiveLink.classList.contains("active")).toBe(true);
        expect(archiveLink.getAttribute("aria-current")).toBe("page");
        expect(document.querySelector(".site-welcome-link").classList.contains("active")).toBe(false);
        expect(document.querySelector(".site-dashboard-link").classList.contains("active")).toBe(false);
    });

    it("renders the landing page with qualification conditions and resource links", () => {
        const html = renderLandingPage();
        expect(html).toContain("AIND Ephys pipeline qualification conditions");
        expect(html).toContain("<code>ElectricalSeries</code>");
        expect(html).toContain('href="?view=dashboard"');
        expect(html).toContain("qualifying-aind-content-ids");
        expect(html).toContain("Explore &amp; resources");
        expect(html).toContain('href="?view=curation"');
    });

    it("includes all test-only dandisets used to scope dashboard and tests views", () => {
        expect(TEST_DANDISETS.has("001849")).toBe(true);
        expect(TEST_DANDISETS.has("214527")).toBe(false);
    });

    it("DANDISET_SUBJECT_DEFAULTS maps null subject to 'test' for dandiset 001849", () => {
        expect(DANDISET_SUBJECT_DEFAULTS.get("001849")).toBe("test");
    });

    it("resolveSubject returns subject when non-null", () => {
        expect(resolveSubject("001849", "my-subject")).toBe("my-subject");
    });

    it("resolveSubject falls back to dandiset default when subject is null", () => {
        expect(resolveSubject("001849", null)).toBe("test");
    });

    it("resolveSubject returns null when no default exists and subject is null", () => {
        expect(resolveSubject("000001", null)).toBeNull();
    });

    it("classifies failure steps from task names", () => {
        expect(classifyFailedTaskStep("dispatch workflow")).toBe("job-dispatch");
        expect(classifyFailedTaskStep("pre_process data")).toBe("pre-processing");
        expect(classifyFailedTaskStep("post-processing upload")).toBe("post-processing");
        expect(classifyFailedTaskStep("other step")).toBe("other");
    });

    it("parses trace status and tasks", () => {
        const trace = [
            "name\tstatus\texit\tduration\trealtime\tnative_id",
            "step-one\tCOMPLETED\t0\t1m\t1m\t101",
            "step-two\tFAILED\t1\t2m\t2m\t102",
        ].join("\n");

        const parsed = parseTrace(trace);
        expect(parsed.status).toBe("failed");
        expect(parsed.tasks).toHaveLength(2);
        expect(parsed.tasks[1]).toMatchObject({ name: "step-two", status: "FAILED" });
    });

    const TRACE_HEADER = "task_id\tname\tstatus\texit\tsubmit\tduration";
    const traceOf = (...rows) => [TRACE_HEADER, ...rows.map((row) => row.join("\t"))].join("\n");

    describe("parseTrace settles each step by its last attempt", () => {
        it.each([
            [
                "a resumed run with cached steps",
                traceOf(
                    ["1", "job_dispatch", "CACHED", "0", "2026-10-01 05:17:05.003", "1m 9s"],
                    ["2", "curation", "COMPLETED", "0", "2026-10-01 06:00:00.000", "5m"]
                ),
                "success",
                0,
            ],
            [
                "a step retried after running out of memory",
                traceOf(
                    ["1", "preprocessing", "FAILED", "137", "2026-10-01 05:00:00.000", "10m 5s"],
                    ["2", "preprocessing", "COMPLETED", "0", "2026-10-01 05:10:06.000", "20m"]
                ),
                "success",
                1,
            ],
            [
                "a pool worker killed, then retried",
                traceOf(
                    ["1", "postprocessing", "FAILED", "1", "2026-10-01 05:00:00.000", "1h 2m"],
                    ["2", "postprocessing", "FAILED", "137", "2026-10-01 06:02:00.500", "1h"],
                    ["3", "postprocessing", "COMPLETED", "0", "2026-10-01 07:02:01.000", "1h"]
                ),
                "success",
                1,
            ],
            [
                "a last attempt that still ran out of memory",
                traceOf(
                    ["1", "visualization", "FAILED", "137", "2026-10-01 05:00:00.000", "7m 30s"],
                    ["2", "visualization", "FAILED", "137", "2026-10-01 05:07:31.000", "7m 30s"]
                ),
                "failed",
                1,
            ],
            [
                // Parallel instances share a name but go in together, so the
                // later ones aren't retries of the one that failed.
                "a failed parallel instance that was never retried",
                traceOf(
                    ["24", "quality_control", "COMPLETED", "0", "2026-07-05 09:31:27.115", "1m 4s"],
                    ["26", "quality_control", "FAILED", "-", "2026-07-05 09:31:26.951", "8m 15s"],
                    ["27", "quality_control", "COMPLETED", "0", "2026-07-05 09:31:27.249", "1m 4s"]
                ),
                "failed",
                0,
            ],
            [
                "a run whose other steps were aborted",
                traceOf(
                    ["1", "nwb_units", "FAILED", "1", "2026-10-10 05:47:14.846", "1m 9s"],
                    ["2", "quality_control", "ABORTED", "-", "2026-10-10 05:47:14.695", "-"]
                ),
                "failed",
                0,
            ],
            [
                "a step with no final row yet",
                traceOf(["1", "spikesort", "SUBMITTED", "-", "2026-10-01 05:00:00.000", "-"]),
                "running",
                0,
            ],
        ])("reads %s", (_label, trace, expectedStatus, expectedRetriedSteps) => {
            const parsed = parseTrace(trace);
            expect(parsed.status).toBe(expectedStatus);
            expect(parsed.memoryRetriedSteps).toBe(expectedRetriedSteps);
        });

        it("marks retried attempts in the task table", () => {
            const parsed = parseTrace(
                traceOf(
                    ["1", "preprocessing", "FAILED", "137", "2026-10-01 05:00:00.000", "10m"],
                    ["2", "preprocessing", "COMPLETED", "0", "2026-10-01 05:10:01.000", "20m"]
                )
            );
            expect(parsed.tasks.map((task) => [task.retried, task.outOfMemory])).toEqual([
                [true, true],
                [false, false],
            ]);
        });

        it.each([
            [
                "the attempt column",
                "task_id\tname\tstatus\texit\tattempt\n1\tsort\tFAILED\t137\t1\n2\tsort\tCOMPLETED\t0\t2",
            ],
            [
                "task order when the trace has no times",
                "task_id\tname\tstatus\texit\n1\tsort\tFAILED\t137\n2\tsort\tCOMPLETED\t0",
            ],
        ])("pairs retries by %s", (_label, trace) => {
            const parsed = parseTrace(trace);
            expect(parsed.status).toBe("success");
            expect(parsed.memoryRetriedSteps).toBe(1);
        });

        it("doesn't take another instance's next attempt for a retry", () => {
            const trace = "task_id\tname\tstatus\texit\tattempt\n1\tsort\tFAILED\t137\t1\n2\tsort\tCOMPLETED\t0\t1";
            expect(parseTrace(trace).status).toBe("failed");
        });
    });

    it.each([
        [
            "a last attempt killed for lack of memory",
            [{ name: "visualization", status: "FAILED", exit: "137", outOfMemory: true }],
            "out-of-memory",
        ],
        [
            "a failure after a memory retry succeeded elsewhere",
            [
                { name: "preprocessing", status: "FAILED", exit: "137", retried: true, outOfMemory: true },
                { name: "preprocessing", status: "COMPLETED", exit: "0" },
                { name: "post_process", status: "FAILED", exit: "1" },
            ],
            "post-processing",
        ],
    ])("derives the failure step of %s", (_label, tasks, expectedStep) => {
        expect(runFailureStep({ status: "failed", tasks })).toBe(expectedStep);
    });

    it("treats a partial success as a failure with a status of its own", () => {
        const partial = { status: "partial", failureStep: "post-processing" };
        const failed = { status: "failed", failureStep: "post-processing" };
        const runs = [partial, failed, { status: "success" }];

        expect(applyFilter(runs, { status: "partial" })).toEqual([partial]);
        expect(applyFilter(runs, { status: "failed" })).toEqual([failed]);
        expect(applyFilter(runs, { failureStep: "post-processing" })).toEqual([partial, failed]);
        expect(runStatusBadge(partial)).toMatchObject({ className: "status-partial", label: "≈ Partial" });
    });

    it("filters runs by the out-of-memory failure category", () => {
        const runs = [
            { status: "failed", failureStep: "out-of-memory", id: 1 },
            { status: "failed", failureStep: "pre-processing", id: 2 },
            { status: "success", failureStep: null, memoryRetriedSteps: 2, id: 3 },
        ];
        expect(applyFilter(runs, { failureStep: "out-of-memory" })).toEqual([runs[0]]);
        expect(applyFilter(runs, { failureStep: "exclude-job-dispatch" })).toEqual([runs[0], runs[1]]);
    });

    it.each([
        ["a failed run out of memory", { status: "failed", failureStep: "out-of-memory" }, "out of memory", true],
        ["a success with one memory retry", { status: "success", memoryRetriedSteps: 1 }, "1 step retried", false],
        ["a success with memory retries", { status: "success", memoryRetriedSteps: 3 }, "3 steps retried", false],
    ])("tags %s", (_label, run, expectedText, expectedLink) => {
        const host = document.createElement("div");
        host.innerHTML = renderRunTags(run);
        const tag = host.querySelector(".run-tag-memory");
        expect(tag.querySelector(".run-tag-value").textContent).toBe(expectedText);
        expect(tag.tagName === "A").toBe(expectedLink);
        if (expectedLink) expect(tag.getAttribute("href")).toContain("failureStep=out-of-memory");
    });

    it.each([
        ["a success without retries", { status: "success", memoryRetriedSteps: 0 }],
        ["a failure in another category", { status: "failed", failureStep: "pre-processing" }],
    ])("leaves %s untagged", (_label, run) => {
        expect(renderRunTags(run)).toBe("");
    });

    describe("markPendingReruns", () => {
        const hoursAgo = (hours) => new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
        const job = (jobId, status, createdAt, overrides = {}) => ({
            jobId,
            status,
            createdAt,
            dandisetId: "001275",
            dandiPath: "sub-a/sub-a_ecephys.nwb",
            pipelineName: "aind+ephys",
            ...overrides,
        });

        it.each([
            ["a later queued job", [job("new", "queued", hoursAgo(1))], { jobId: "new", stalled: false }],
            ["a later job running past a day", [job("new", "running", hoursAgo(30))], { jobId: "new", stalled: true }],
            [
                "the newest of several later jobs",
                [job("mid", "queued", hoursAgo(10)), job("new", "queued", hoursAgo(1))],
                { jobId: "new", stalled: false },
            ],
            ["only an earlier queued job", [job("old", "queued", hoursAgo(100))], null],
            ["a later job that also failed", [job("new", "failed", hoursAgo(1))], null],
            [
                "a later job for another recording",
                [job("new", "queued", hoursAgo(1), { dandiPath: "sub-b/x.nwb" })],
                null,
            ],
            ["a later job for another pipeline", [job("new", "queued", hoursAgo(1), { pipelineName: "lfp" })], null],
        ])("links a failed job to %s", (_label, others, expectedRerun) => {
            const failed = job("old-failed", "failed", hoursAgo(48));
            markPendingReruns([failed, ...others]);
            expect(failed.pendingRerun).toEqual(expectedRerun);
        });
    });

    it.each([
        ["a pending rerun", { jobId: "job-new", stalled: false }, "pending"],
        ["a stalled rerun", { jobId: "job-new", stalled: true }, "stalled"],
    ])("tags a failed job with %s", (_label, pendingRerun, expectedValue) => {
        const host = document.createElement("div");
        host.innerHTML = renderRunTags({ status: "failed", failureStep: "other", pendingRerun });
        const tag = host.querySelector(".run-tag-rerun");
        expect(tag.querySelector(".run-tag-value").textContent).toBe(expectedValue);
        const params = new URL(tag.href, "http://x/").searchParams;
        expect(params.get("job")).toBe("job-new");
        expect(params.get("q")).toBeNull();
    });

    it("doesn't tag a successful job with a rerun", () => {
        expect(renderRunTags({ status: "success", pendingRerun: { jobId: "job-new", stalled: false } })).toBe("");
    });

    it("derives run failure step priority from failed tasks", () => {
        expect(
            runFailureStep({
                status: "failed",
                tasks: [
                    { name: "dispatch workflow", status: "FAILED" },
                    { name: "post_process", status: "FAILED" },
                ],
            })
        ).toBe("post-processing");
    });

    it("filters runs by failure-step preset", () => {
        const runs = [
            { status: "failed", failureStep: "job-dispatch" },
            { status: "failed", failureStep: "pre-processing" },
            { status: "success", failureStep: null },
        ];

        const filtered = applyFilter(runs, { failureStep: "exclude-job-dispatch" });
        expect(filtered).toEqual([{ status: "failed", failureStep: "pre-processing" }]);
    });

    it("filters runs by status", () => {
        const runs = [
            { status: "success", id: 1 },
            { status: "failed", id: 2 },
            { status: "queued", id: 3 },
            { status: "running", id: 4 },
        ];

        expect(applyFilter(runs, { status: "failed" })).toEqual([{ status: "failed", id: 2 }]);
        expect(applyFilter(runs, { status: "SUCCESS" })).toEqual([{ status: "success", id: 1 }]);
        expect(applyFilter(runs, { status: "running" })).toEqual([{ status: "running", id: 4 }]);
    });

    it("excludes stalled runs from the running status filter", () => {
        const stalledCreatedAt = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
        const recentCreatedAt = new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString();
        const runs = [
            { status: "running", createdAt: stalledCreatedAt, id: 1 },
            { status: "running", createdAt: recentCreatedAt, id: 2 },
        ];

        expect(applyFilter(runs, { status: "running" })).toEqual([runs[1]]);
        expect(applyFilter(runs, { status: "stalled" })).toEqual([runs[0]]);
    });

    it("filters runs by params/config types and dandi codebase hash", async () => {
        await loadFixtureRegistries();
        const runs = [
            {
                paramsProfile: "4af6a25",
                configHash: "0d4bf36",
                generatedBy: [
                    { CodeURL: "https://github.com/dandi-compute/dandi-compute-core", Version: "1.0.0+abc1234" },
                ],
            },
            {
                paramsProfile: "98fd947",
                configHash: "6568dda",
                generatedBy: [
                    { CodeURL: "https://github.com/dandi-compute/dandi-compute-core/tree/main", Version: "def5678" },
                ],
            },
            {
                paramsProfile: "4af6a25",
                configHash: "0d4bf36",
                generatedBy: [{ CodeURL: "https://github.com/other/repo", Version: "xyz9876" }],
            },
            {
                paramsProfile: "aa073df",
                configHash: "6568dda",
                generatedBy: [
                    { CodeURL: "https://github.com/dandi-compute/dandi-compute-core", Version: "release-tag" },
                ],
            },
            {
                paramsProfile: "unknown-params",
                configHash: "unknown-config",
                generatedBy: [{ CodeURL: "https://github.com/dandi-compute/dandi-compute-core", Version: null }],
            },
        ];

        expect(applyFilter(runs, { paramsType: "deterministic" })).toEqual([runs[0], runs[2]]);
        expect(applyFilter(runs, { configType: "v1" })).toEqual([runs[0], runs[2]]);
        expect(applyFilter(runs, { paramsType: "4af6a25" })).toEqual([runs[0], runs[2]]);
        expect(applyFilter(runs, { configType: "0d4bf36" })).toEqual([runs[0], runs[2]]);
        expect(applyFilter(runs, { dandiCodebaseHash: "abc1234" })).toEqual([runs[0]]);
        expect(applyFilter(runs, { dandiCodebaseHash: "def5678" })).toEqual([runs[1]]);
        expect(applyFilter(runs, { dandiCodebaseHash: "release-tag" })).toEqual([runs[3]]);
        expect(applyFilter(runs, { dandiCodebaseHash: "missing" })).toEqual([]);
    });

    it("filters by dandi codebase hash for runs provenanced under the pre-rename repo name", async () => {
        await loadFixtureRegistries();
        const runs = [
            {
                paramsProfile: "4af6a25",
                configHash: "0d4bf36",
                generatedBy: [{ CodeURL: "https://github.com/dandi-compute/code", Version: "1.0.0+abc1234" }],
            },
            {
                paramsProfile: "98fd947",
                configHash: "6568dda",
                generatedBy: [{ CodeURL: "https://github.com/dandi-compute/code/tree/main", Version: "def5678" }],
            },
        ];

        expect(applyFilter(runs, { dandiCodebaseHash: "abc1234" })).toEqual([runs[0]]);
        expect(applyFilter(runs, { dandiCodebaseHash: "def5678" })).toEqual([runs[1]]);
    });

    it("parses run path segments", () => {
        const parsed = parseRunPath(
            "derivatives/dandiset-001697/sub-123/ses-456/pipeline-ephys/version-v2/params-fast_config-abcdef_attempt-3"
        );
        expect(parsed).toMatchObject({
            dandisetId: "001697",
            subject: "123",
            session: "456",
            pipelineName: "ephys",
            pipelineVersion: "v2",
            paramsProfile: "fast",
            configHash: "abcdef",
            attempt: 3,
        });
    });

    it("parses flattened version+capsule run path segments", () => {
        const parsed = parseRunPath(
            "derivatives/dandiset-214527/sub-test/ses-aind+sample/pipeline-aind+ephys/version-v1.1.1+b268fd2+5d20fd2_params-4af6a25_config-0d4bf36_date-2026+05+14_attempt-2"
        );
        expect(parsed).toMatchObject({
            dandisetId: "214527",
            subject: "test",
            session: "aind+sample",
            pipelineName: "aind+ephys",
            pipelineVersion: "v1.1.1+b268fd2+5d20fd2",
            paramsProfile: "4af6a25",
            configHash: "0d4bf36",
            runDate: null,
            attempt: 2,
        });
    });

    it("normalizeConfigHash strips _date- suffix from config hash", () => {
        expect(normalizeConfigHash("0d4bf36_date-2026+05+21")).toBe("0d4bf36");
        expect(normalizeConfigHash("0d4bf36")).toBe("0d4bf36");
        expect(normalizeConfigHash("0d4bf36_date-2026+05+14")).toBe("0d4bf36");
        expect(normalizeConfigHash("")).toBe("");
        expect(normalizeConfigHash(null)).toBeNull();
        expect(normalizeConfigHash(undefined)).toBeUndefined();
    });

    it("builds run path with session from JSONL entry", () => {
        const path = buildRunPath({
            dandiset_id: "000233",
            subject: "CGM3",
            session: "CGM3",
            pipeline: "aind+ephys",
            version: "v1.0.0+fixes+20abeb6",
            params: "98fd947",
            config: "6568dda",
            attempt: 1,
        });
        expect(path).toBe(
            "derivatives/dandiset-000233/sub-CGM3/ses-CGM3/pipeline-aind+ephys/version-v1.0.0+fixes+20abeb6_params-98fd947_config-6568dda_attempt-1"
        );
    });

    it("builds run path without session when session is null", () => {
        const path = buildRunPath({
            dandiset_id: "001469",
            subject: "Chronic-Implant-2",
            session: null,
            pipeline: "aind+ephys",
            version: "v1.0.0+fixes+20abeb6",
            params: "98fd947",
            config: "6568dda",
            attempt: 1,
        });
        expect(path).toBe(
            "derivatives/dandiset-001469/sub-Chronic-Implant-2/pipeline-aind+ephys/version-v1.0.0+fixes+20abeb6_params-98fd947_config-6568dda_attempt-1"
        );
    });

    it("builds run path from dandi_path when subject/session fields are absent", () => {
        const path = buildRunPath({
            dandiset_id: "001747",
            dandi_path: "sub-chip19894/ses-recording049",
            pipeline: "aind+ephys",
            version: "v1.1.1+b268fd2",
            params: "98fd947",
            config: "6568dda",
            attempt: 1,
        });
        expect(path).toBe(
            "derivatives/dandiset-001747/sub-chip19894/ses-recording049/pipeline-aind+ephys/version-v1.1.1+b268fd2_params-98fd947_config-6568dda_attempt-1"
        );
    });

    it("builds run path from NWB filename dandi_path by preserving the stem directory", () => {
        const path = buildRunPath({
            dandiset_id: "000363",
            dandi_path: "sub-480134/sub-480134_ses-20210107T120825_behavior+ecephys+ogen.nwb",
            pipeline: "aind+ephys",
            version: "v1.1.1+b268fd2+a0c5e04",
            params: "4af6a25",
            config: "0d4bf36",
            attempt: 1,
        });
        expect(path).toBe(
            "derivatives/dandiset-000363/sub-480134/sub-480134_ses-20210107T120825_behavior+ecephys+ogen/pipeline-aind+ephys/version-v1.1.1+b268fd2+a0c5e04_params-4af6a25_config-0d4bf36_attempt-1"
        );
    });

    it("builds run path from single-file ecephys dandi_path with filename stem directory", () => {
        const path = buildRunPath({
            dandiset_id: "001765",
            dandi_path: "sub-NP06/sub-NP06_ecephys.nwb",
            pipeline: "aind+ephys",
            version: "1.2.2+d2b6aef+be2047d",
            params: "e6a0e86",
            config: "0d4bf36",
            attempt: 1,
        });
        expect(path).toBe(
            "derivatives/dandiset-001765/sub-NP06/sub-NP06_ecephys/pipeline-aind+ephys/version-1.2.2+d2b6aef+be2047d_params-e6a0e86_config-0d4bf36_attempt-1"
        );
    });

    it("builds run path from full dandi_path hierarchy when sourcedata segments are present", () => {
        const path = buildRunPath({
            dandiset_id: "001849",
            dandi_path: "sub-test/sourcedata/aind-sample/sub-test_ses-aind+sample_ecephys.nwb",
            pipeline: "aind+ephys",
            version: "v1.1.1+b268fd2+938ee17",
            params: "4af6a25",
            config: "0d4bf36",
            date: "2026+05+24",
            attempt: 1,
        });
        expect(path).toContain(
            "derivatives/dandiset-001849/sub-test/sourcedata/aind-sample/sub-test_ses-aind+sample_ecephys/pipeline-aind+ephys/version-v1.1.1+b268fd2+938ee17_params-4af6a25_config-0d4bf36"
        );
        expect(path).toContain("_attempt-1");
    });

    it("builds run path from dandi_path when sourcedata is before subject", () => {
        const path = buildRunPath({
            dandiset_id: "001470",
            dandi_path: "sourcedata/sub-M536/ses-2025+04+13/sub-M536_ses-2025-04-13_ecephys.nwb",
            pipeline: "aind+ephys",
            version: "1.2.2+d2b6aef+be2047d",
            params: "4af6a25",
            config: "0d4bf36",
            attempt: 1,
        });
        expect(path).toBe(
            "derivatives/dandiset-001470/sourcedata/sub-M536/ses-2025+04+13/sub-M536_ses-2025-04-13_ecephys/pipeline-aind+ephys/version-1.2.2+d2b6aef+be2047d_params-4af6a25_config-0d4bf36_attempt-1"
        );
    });

    it("builds run path without date even when date field is present", () => {
        const path = buildRunPath({
            dandiset_id: "001849",
            subject: "test",
            session: null,
            pipeline: "aind+ephys",
            version: "v1.1.1+b268fd2+a66c8df",
            params: "4af6a25",
            config: "0d4bf36",
            date: "2026+05+21",
            attempt: 1,
        });
        expect(path).toBe(
            "derivatives/dandiset-001849/sub-test/pipeline-aind+ephys/version-v1.1.1+b268fd2+a66c8df_params-4af6a25_config-0d4bf36_attempt-1"
        );
    });

    it("builds run path without date when date field is absent", () => {
        const path = buildRunPath({
            dandiset_id: "001849",
            subject: "test",
            session: null,
            pipeline: "aind+ephys",
            version: "v1.1.1+b268fd2+a66c8df",
            params: "4af6a25",
            config: "0d4bf36",
            attempt: 1,
        });
        expect(path).toBe(
            "derivatives/dandiset-001849/sub-test/pipeline-aind+ephys/version-v1.1.1+b268fd2+a66c8df_params-4af6a25_config-0d4bf36_attempt-1"
        );
        expect(path).not.toContain("_date-");
    });

    it("maps null subject to default for dandiset 001849 in path", () => {
        const path = buildRunPath({
            dandiset_id: "001849",
            subject: null,
            session: null,
            pipeline: "aind+ephys",
            version: "v1.1.1+b268fd2+a66c8df",
            params: "4af6a25",
            config: "0d4bf36",
            date: "2026+05+21",
            attempt: 1,
        });
        expect(path).toBe(
            "derivatives/dandiset-001849/sub-test/pipeline-aind+ephys/version-v1.1.1+b268fd2+a66c8df_params-4af6a25_config-0d4bf36_attempt-1"
        );
    });

    it("parses JSONL queue entries into run objects", () => {
        const entries = [
            {
                dandiset_id: "000233",
                subject: "CGM3",
                session: "CGM3",
                pipeline: "aind+ephys",
                version: "v1.0.0+fixes+20abeb6",
                params: "98fd947",
                config: "6568dda",
                attempt: 1,
                has_code: true,
                has_output: false,
                has_logs: true,
                asset_size_bytes: 1024,
            },
            {
                dandiset_id: "001469",
                subject: "Chronic-Implant-2",
                session: null,
                pipeline: "aind+ephys",
                version: "v1.0.0+fixes+20abeb6",
                params: "aa073df",
                config: "6568dda",
                attempt: 1,
                has_code: true,
                has_output: false,
                has_logs: false,
            },
        ];
        const runs = parseQueueEntries(entries);
        expect(runs).toHaveLength(2);
        expect(runs[0]).toMatchObject({
            dandisetId: "000233",
            subject: "CGM3",
            session: "CGM3",
            pipelineName: "aind+ephys",
            pipelineVersion: "v1.0.0+fixes+20abeb6",
            paramsProfile: "98fd947",
            configHash: "6568dda",
            attempt: 1,
            hasCode: true,
            hasOutput: false,
            hasLogs: true,
            assetSizeBytes: 1024,
        });
        expect(runs[1].session).toBeNull();
        expect(runs[1].hasLogs).toBe(false);
        // null session should not appear in path
        expect(runs[1].path).not.toContain("ses-");
    });

    it("parses content_id from JSONL entries into run objects", () => {
        const entries = [
            {
                dandiset_id: "000233",
                subject: "CGM3",
                session: "CGM3",
                pipeline: "aind+ephys",
                version: "v1.0.0+fixes+20abeb6",
                params: "98fd947",
                config: "6568dda",
                attempt: 1,
                has_code: true,
                has_output: true,
                has_logs: true,
                content_id: "abcdef1234567890abcdef1234567890abcdef12",
            },
            {
                dandiset_id: "001469",
                subject: "Chronic-Implant-2",
                session: null,
                pipeline: "aind+ephys",
                version: "v1.0.0+fixes+20abeb6",
                params: "aa073df",
                config: "6568dda",
                attempt: 1,
                has_code: true,
                has_output: false,
                has_logs: false,
            },
        ];
        const runs = parseQueueEntries(entries);
        expect(runs[0].contentHash).toBe("abcdef1234567890abcdef1234567890abcdef12");
        expect(runs[1].contentHash).toBeNull();
    });

    it("parses created_at from JSONL entries into run objects", () => {
        const entries = [
            {
                dandiset_id: "000233",
                subject: "CGM3",
                session: "CGM3",
                pipeline: "aind+ephys",
                version: "v1.0.0+fixes+20abeb6",
                params: "98fd947",
                config: "6568dda",
                attempt: 1,
                has_code: true,
                has_output: true,
                has_logs: true,
                created_at: "2026-05-20T09:15:00Z",
            },
        ];

        const runs = parseQueueEntries(entries);
        expect(runs[0].createdAt).toBe("2026-05-20T09:15:00Z");
        expect(runs[0].runDate).toBe("2026-05-20T09:15:00Z");
    });

    it("omits _date- from path and falls back to date for runDate when entry has date field", () => {
        const entries = [
            {
                dandiset_id: "001849",
                subject: "test",
                session: null,
                pipeline: "aind+ephys",
                version: "v1.1.1+b268fd2+a66c8df",
                params: "4af6a25",
                config: "0d4bf36",
                date: "2026+05+21",
                attempt: 1,
                has_code: true,
                has_output: true,
                has_logs: true,
            },
        ];

        const runs = parseQueueEntries(entries);
        expect(runs[0].path).toBe(
            "derivatives/dandiset-001849/sub-test/pipeline-aind+ephys/version-v1.1.1+b268fd2+a66c8df_params-4af6a25_config-0d4bf36_attempt-1"
        );
        expect(runs[0].runDate).toBe("2026+05+21");
    });

    it("strips _date- suffix from configHash when entry.config embeds the date", () => {
        const entries = [
            {
                dandiset_id: "001849",
                subject: "test",
                session: null,
                pipeline: "aind+ephys",
                version: "v1.1.1+b268fd2+a66c8df",
                params: "4af6a25",
                config: "0d4bf36_date-2026+05+21",
                attempt: 1,
                has_code: true,
                has_output: true,
                has_logs: true,
            },
        ];

        const runs = parseQueueEntries(entries);
        expect(runs[0].configHash).toBe("0d4bf36");
    });

    it("prefers created_at over date for runDate when both are present", () => {
        const entries = [
            {
                dandiset_id: "001849",
                subject: "test",
                session: null,
                pipeline: "aind+ephys",
                version: "v1.1.1+b268fd2+a66c8df",
                params: "4af6a25",
                config: "0d4bf36",
                date: "2026+05+21",
                attempt: 1,
                has_code: true,
                has_output: true,
                has_logs: true,
                created_at: "2026-05-21T14:30:00Z",
            },
        ];

        const runs = parseQueueEntries(entries);
        expect(runs[0].runDate).toBe("2026-05-21T14:30:00Z");
    });

    it("maps null subject to 'test' for dandiset 001849 in parseQueueEntries", () => {
        const entries = [
            {
                dandiset_id: "001849",
                subject: null,
                session: null,
                pipeline: "aind+ephys",
                version: "v1.1.1+b268fd2+a66c8df",
                params: "4af6a25",
                config: "0d4bf36",
                date: "2026+05+21",
                attempt: 1,
                has_code: true,
                has_output: true,
                has_logs: true,
            },
        ];

        const runs = parseQueueEntries(entries);
        expect(runs[0].subject).toBe("test");
        expect(runs[0].path).toBe(
            "derivatives/dandiset-001849/sub-test/pipeline-aind+ephys/version-v1.1.1+b268fd2+a66c8df_params-4af6a25_config-0d4bf36_attempt-1"
        );
    });

    it("parses subject and session from dandi_path when queue entry omits fields", () => {
        const entries = [
            {
                dandiset_id: "001747",
                dandi_path: "sub-chip19894/ses-recording049",
                pipeline: "aind+ephys",
                version: "v1.1.1+b268fd2",
                params: "98fd947",
                config: "6568dda",
                attempt: 1,
                has_code: true,
                has_output: false,
                has_logs: true,
            },
        ];

        const runs = parseQueueEntries(entries);
        expect(runs).toHaveLength(1);
        expect(runs[0]).toMatchObject({
            subject: "chip19894",
            session: "recording049",
            path: "derivatives/dandiset-001747/sub-chip19894/ses-recording049/pipeline-aind+ephys/version-v1.1.1+b268fd2_params-98fd947_config-6568dda_attempt-1",
        });
    });

    it("extracts session from NWB filename in dandi_path", () => {
        const entries = [
            {
                dandiset_id: "000363",
                dandi_path: "sub-480134/sub-480134_ses-20210107T120825_behavior+ecephys+ogen.nwb",
                pipeline: "aind+ephys",
                version: "v1.1.1+b268fd2+a0c5e04",
                params: "4af6a25",
                config: "0d4bf36",
                attempt: 1,
                has_code: true,
                has_output: false,
                has_logs: true,
            },
        ];

        const runs = parseQueueEntries(entries);
        expect(runs).toHaveLength(1);
        expect(runs[0]).toMatchObject({
            subject: "480134",
            session: "20210107T120825",
            path: "derivatives/dandiset-000363/sub-480134/sub-480134_ses-20210107T120825_behavior+ecephys+ogen/pipeline-aind+ephys/version-v1.1.1+b268fd2+a0c5e04_params-4af6a25_config-0d4bf36_attempt-1",
        });
    });

    it("preserves sourcedata hierarchy from dandi_path in run path", () => {
        const entries = [
            {
                dandiset_id: "001849",
                dandi_path: "sub-test/sourcedata/aind-sample/sub-test_ses-aind+sample_ecephys.nwb",
                pipeline: "aind+ephys",
                version: "v1.1.1+b268fd2+938ee17",
                params: "4af6a25",
                config: "0d4bf36",
                date: "2026+05+24",
                attempt: 1,
                has_code: true,
                has_output: true,
                has_logs: true,
            },
        ];

        const runs = parseQueueEntries(entries);
        expect(runs).toHaveLength(1);
        expect(runs[0]).toMatchObject({
            subject: "test",
            session: "aind+sample",
        });
        expect(runs[0].path).toContain(
            "derivatives/dandiset-001849/sub-test/sourcedata/aind-sample/sub-test_ses-aind+sample_ecephys/pipeline-aind+ephys/version-v1.1.1+b268fd2+938ee17_params-4af6a25_config-0d4bf36"
        );
        expect(runs[0].runDate).toBe("2026+05+24");
    });

    it("preserves full dandi_path hierarchy when sourcedata precedes subject", () => {
        const entries = [
            {
                dandiset_id: "001470",
                dandi_path: "sourcedata/sub-M536/ses-2025+04+13/sub-M536_ses-2025-04-13_ecephys.nwb",
                pipeline: "aind+ephys",
                version: "1.2.2+d2b6aef+be2047d",
                params: "4af6a25",
                config: "0d4bf36",
                attempt: 1,
                has_code: true,
                has_output: false,
                has_logs: true,
            },
        ];
        const runs = parseQueueEntries(entries);
        expect(runs).toHaveLength(1);
        expect(runs[0]).toMatchObject({
            subject: "M536",
            session: "2025+04+13",
            dandiPath: "sourcedata/sub-M536/ses-2025+04+13/sub-M536_ses-2025-04-13_ecephys.nwb",
            path: "derivatives/dandiset-001470/sourcedata/sub-M536/ses-2025+04+13/sub-M536_ses-2025-04-13_ecephys/pipeline-aind+ephys/version-1.2.2+d2b6aef+be2047d_params-4af6a25_config-0d4bf36_attempt-1",
        });
    });

    it("returns null session from dandi_path when NWB filename has no ses- entity", () => {
        const entries = [
            {
                dandiset_id: "001469",
                dandi_path: "sub-Chronic-Implant-2/sub-Chronic-Implant-2_obj-nvg8om_ecephys.nwb",
                pipeline: "aind+ephys",
                version: "v1.0.0+fixes+20abeb6",
                params: "98fd947",
                config: "6568dda",
                attempt: 1,
                has_code: true,
                has_output: true,
                has_logs: true,
            },
        ];

        const runs = parseQueueEntries(entries);
        expect(runs).toHaveLength(1);
        expect(runs[0]).toMatchObject({
            subject: "Chronic-Implant-2",
            session: null,
            path: "derivatives/dandiset-001469/sub-Chronic-Implant-2/sub-Chronic-Implant-2_obj-nvg8om_ecephys/pipeline-aind+ephys/version-v1.0.0+fixes+20abeb6_params-98fd947_config-6568dda_attempt-1",
        });
    });

    it("parses has_been_submitted from JSONL entries into hasBeenSubmitted field", () => {
        const entries = [
            {
                dandiset_id: "001849",
                dandi_path: "sourcedata/aind-sample.nwb",
                pipeline: "aind+ephys",
                version: "v1.2.2",
                params: "1cbdbee",
                config: "0d4bf36",
                attempt: 1,
                has_code: true,
                has_been_submitted: true,
                has_output: false,
                has_logs: false,
                asset_size_bytes: 580204232,
                content_id: "048d1ee9-83b7-491f-8f02-1ca615b1d455",
                created_at: "2026-06-05T02:39:15.523551-04:00",
            },
            {
                dandiset_id: "000233",
                subject: "CGM3",
                session: "CGM3",
                pipeline: "aind+ephys",
                version: "v1.0.0+fixes+20abeb6",
                params: "98fd947",
                config: "6568dda",
                attempt: 1,
                has_code: true,
                has_been_submitted: false,
                has_output: false,
                has_logs: false,
            },
            {
                dandiset_id: "001469",
                subject: "Chronic-Implant-2",
                session: null,
                pipeline: "aind+ephys",
                version: "v1.0.0+fixes+20abeb6",
                params: "aa073df",
                config: "6568dda",
                attempt: 1,
                has_code: true,
                has_output: false,
                has_logs: false,
            },
        ];

        const runs = parseQueueEntries(entries);
        expect(runs[0].hasBeenSubmitted).toBe(true);
        expect(runs[1].hasBeenSubmitted).toBe(false);
        expect(runs[2].hasBeenSubmitted).toBe(false);
    });
});

describe("treeUrl", () => {
    it("builds a GitHub tree URL with /tree/ for a run path with session", () => {
        const path =
            "derivatives/dandiset-000363/sub-480134/ses-20210107T120825/pipeline-aind+ephys/version-v1.1.1+b268fd2+a0c5e04_params-4af6a25_config-0d4bf36_attempt-1";
        const url = treeUrl(path);
        expect(url).toBe(
            "https://github.com/dandi-compute/001697/tree/draft/" +
                "derivatives/dandiset-000363/sub-480134/ses-20210107T120825/pipeline-aind%2Bephys/version-v1.1.1%2Bb268fd2%2Ba0c5e04_params-4af6a25_config-0d4bf36_attempt-1"
        );
    });

    describe("derivativesUrl", () => {
        it("builds a DANDI Archive files URL for a run path with session", () => {
            const path =
                "derivatives/dandiset-001849/sourcedata/aind-sample/pipeline-aind+ephys/version-v1.1.1+b268fd2+398f3c4_params-4af6a25_config-0d4bf36_date-2026+05+24_attempt-1";
            const url = derivativesUrl(path);
            expect(url).toBe(
                "https://dandiarchive.org/dandiset/001697/draft/files?location=" +
                    "derivatives/dandiset-001849/sourcedata/aind-sample/pipeline-aind%2Bephys/" +
                    "version-v1.1.1%2Bb268fd2%2B398f3c4_params-4af6a25_config-0d4bf36_date-2026%2B05%2B24_attempt-1&page=1"
            );
        });

        it("omits leading/trailing slashes in encoded location", () => {
            const url = derivativesUrl(
                "/derivatives/dandiset-001470/sub-M536/ses-2025+04+13/pipeline-aind+ephys/version-v1.2.2+d2b6aef+be2047d_params-4af6a25_config-0d4bf36_attempt-1/"
            );
            expect(url).toContain("location=derivatives/dandiset-001470/sub-M536/ses-2025%2B04%2B13/");
            expect(url).toContain("&page=1");
        });
    });

    it("renderFlatList labels the dandiset root link as Sourcedata", () => {
        const html = renderFlatList([
            {
                status: "success",
                hasLogs: false,
                tasks: [],
                generatedBy: [],
                vizData: [],
                dandiPath: "sub-NP06/sub-NP06_ecephys.nwb",
                inSourcedata: false,
                subject: "NP06",
                attempt: 1,
                path: "derivatives/dandiset-001765/sub-NP06/sub-NP06_ecephys/pipeline-aind+ephys/version-1.2.2+d2b6aef+be2047d_params-e6a0e86_config-0d4bf36_attempt-1",
                dandisetId: "001765",
                paramsProfile: "e6a0e86",
                configHash: "0d4bf36",
                runDate: "2026-05-24",
            },
        ]);
        expect(html).toContain("Sourcedata&nbsp;↖");
        expect(html).not.toContain("DANDI&nbsp;↖");
    });

    it("renderFlatList links Path to the parent directory of NWB dandi_path", () => {
        const html = renderFlatList([
            {
                status: "success",
                hasLogs: false,
                tasks: [],
                generatedBy: [],
                vizData: [],
                dandiPath: "sub-NP06/sub-NP06_ecephys.nwb",
                inSourcedata: false,
                subject: "NP06",
                attempt: 1,
                path: "derivatives/dandiset-001765/sub-NP06/sub-NP06_ecephys/pipeline-aind+ephys/version-1.2.2+d2b6aef+be2047d_params-e6a0e86_config-0d4bf36_attempt-1",
                dandisetId: "001765",
                paramsProfile: "e6a0e86",
                configHash: "0d4bf36",
                runDate: "2026-05-24",
            },
        ]);
        expect(html).toContain("location=sub-NP06%2F");
        expect(html).not.toContain("location=sub-NP06%2Fsub-NP06_ecephys");
    });

    it("builds a GitHub tree URL without session when session is absent", () => {
        const path =
            "derivatives/dandiset-001469/sub-Chronic-Implant-2/pipeline-aind+ephys/version-v1.0.0_params-98fd947_config-6568dda_attempt-1";
        const url = treeUrl(path);
        expect(url).toContain("https://github.com/dandi-compute/001697/tree/draft/");
        expect(url).not.toContain("/blob/");
    });
});

describe("Neurosift URL helpers", () => {
    it("neurosiftBlobUrl builds correct S3 blob URL", () => {
        const hash = "abcdef1234567890abcdef1234567890abcdef12";
        const url = neurosiftBlobUrl(hash);
        expect(url).toBe(
            "https://neurosift.app/nwb?url=" +
                encodeURIComponent(
                    "https://dandiarchive.s3.amazonaws.com/blobs/abc/def/abcdef1234567890abcdef1234567890abcdef12"
                )
        );
    });

    it("neurosiftDandisetUrl builds correct dandiset URL", () => {
        expect(neurosiftDandisetUrl("000233")).toBe("https://neurosift.app/dandiset/000233");
    });

    it("neurosiftSessionUrl prefers blob URL when contentHash is present", () => {
        const hash = "abcdef1234567890abcdef1234567890abcdef12";
        const url = neurosiftSessionUrl("000233", hash);
        expect(url).toContain("neurosift.app/nwb?url=");
        expect(url).toContain(encodeURIComponent("dandiarchive.s3.amazonaws.com/blobs/abc/def/"));
    });

    it("neurosiftSessionUrl returns null when contentHash is absent", () => {
        expect(neurosiftSessionUrl("000233", null)).toBeNull();
    });
});

// jobs.tsv and paths.tsv aren't referenced by a known content-id (unlike a
// run's output artifacts), so fetchQueueState/fetchArchiveState resolve them in
// two steps: (1) fetch the Dandiset's `assets.jsonld` manifest and find the
// entries whose `path` is "derivatives/jobs.tsv" and "derivatives/paths.tsv",
// (2) fetch their S3 blob contentUrls. These helpers build fixtures/mocks for
// both steps.
// Blob URLs are cached forever in a module-level, cross-test in-memory map
// (see clearBlobMemoryCache's docstring in app.js), so each call defaults to
// fresh content ids -- reusing one across tests would make a later test's
// "fetch" a stale cache hit from an earlier test's fixture.
let _tableBlobCounter = 0;
function tableBlobUrl(contentId = `tb${String(_tableBlobCounter++).padStart(38, "0")}`) {
    return `https://dandiarchive.s3.amazonaws.com/blobs/${contentId.slice(0, 3)}/${contentId.slice(3, 6)}/${contentId}`;
}

function assetsJsonldManifest({ jobsBlobUrl, pathsBlobUrl }) {
    return JSON.stringify(
        [
            ["derivatives/jobs.tsv", jobsBlobUrl],
            ["derivatives/paths.tsv", pathsBlobUrl],
        ]
            .filter(([, blobUrl]) => blobUrl)
            .map(([path, blobUrl]) => ({
                path,
                contentUrl: ["https://api.dandiarchive.org/api/assets/some-id/download/", blobUrl],
            }))
    );
}

function assetsJsonldUrlFor(dandisetId) {
    return `https://dandiarchive.s3.amazonaws.com/dandisets/${dandisetId}/draft/assets.jsonld`;
}

// Route a mock fetch: the manifest URL for *dandisetId* serves *manifestBody*
// (default: pointing at both blob URLs), and each blob URL serves its table.
// Anything else 404s. Returns the mock so callers can inspect its call log.
function installQueueTablesFetch({
    dandisetId,
    jobsTsv,
    pathsTsv = makePathsTsv([]),
    jobsBlobUrl = tableBlobUrl(),
    pathsBlobUrl = tableBlobUrl(),
    manifestBody,
    manifestHeaders = { ETag: '"manifest-etag"' },
}) {
    const manifest = manifestBody ?? assetsJsonldManifest({ jobsBlobUrl, pathsBlobUrl });
    const mock = vi.fn(async (url) => {
        const u = String(url);
        if (u === assetsJsonldUrlFor(dandisetId)) {
            return new Response(manifest, { status: 200, headers: manifestHeaders });
        }
        if (u === jobsBlobUrl) return new Response(jobsTsv, { status: 200 });
        if (u === pathsBlobUrl) return new Response(pathsTsv, { status: 200 });
        return new Response(null, { status: 404 });
    });
    global.fetch = mock;
    return { mock, jobsBlobUrl, pathsBlobUrl };
}

const CAPSULE_DIRECTORY =
    "derivatives/dandisets-000/dandiset-000397/sub-Pt01/sub-Pt01_ecephys/pipeline-aind+ephys/job-26070830b5ff";

const SAMPLE_JOB = {
    job_id: "job-26070830b5ff",
    dandiset_id: "000397",
    within_dandiset_path: "sub-Pt01/sub-Pt01_ecephys.nwb",
    pipeline: "aind+ephys",
    version: "v1.2.4",
    params: "1cbdbee",
    config: "7940dfd",
    codebase: "v0.3.49",
    content_id: "c4e36f4d-132d-4153-ab18-41b46fc0ccab",
    asset_size_bytes: 9005377211,
    status: "successful",
    created_at: "2026-09-17T11:52:06.988488-04:00",
    job_submission_time: "2026-09-17T11:52:07.195344-04:00",
    job_completion_time: "2026-09-17T11:52:10.675168-04:00",
};

const SAMPLE_PATHS = [
    { job_id: SAMPLE_JOB.job_id, path: `${CAPSULE_DIRECTORY}/dataset_description.json`, content_id: "dd-blob" },
    { job_id: SAMPLE_JOB.job_id, path: `${CAPSULE_DIRECTORY}/logs/trace.txt`, content_id: "trace-blob" },
    {
        job_id: SAMPLE_JOB.job_id,
        path: `${CAPSULE_DIRECTORY}/derivatives/visualization/psd.png`,
        content_id: "png-blob",
    },
];

describe("fetchQueueState", () => {
    let originalFetch;

    beforeEach(() => {
        sessionStorage.clear();
        originalFetch = global.fetch;
    });

    afterEach(() => {
        global.fetch = originalFetch;
        sessionStorage.clear();
    });

    it("resolves jobs.tsv and paths.tsv via assets.jsonld, then joins them into entries", async () => {
        installQueueTablesFetch({
            dandisetId: "001697",
            jobsTsv: makeJobsTsv([SAMPLE_JOB]),
            pathsTsv: makePathsTsv(SAMPLE_PATHS),
        });

        const [entry] = await fetchQueueState();

        expect(entry.job_id).toBe("job-26070830b5ff");
        expect(entry.dandiset_id).toBe("000397");
        expect(entry.dandi_path).toBe("sub-Pt01/sub-Pt01_ecephys.nwb");
        expect(entry.run_path).toBe(CAPSULE_DIRECTORY);
        expect(entry.asset_size_bytes).toBe(9005377211);
        expect(entry.dataset_description_path).toEqual({
            [`${CAPSULE_DIRECTORY}/dataset_description.json`]: "dd-blob",
        });
        expect(entry.output_paths).toEqual({
            [`${CAPSULE_DIRECTORY}/logs/trace.txt`]: "trace-blob",
            [`${CAPSULE_DIRECTORY}/derivatives/visualization/psd.png`]: "png-blob",
        });
        expect(entry.has_output).toBe(true);
        expect(entry.has_logs).toBe(true);
    });

    it("feeds parseQueueEntries the capsule directory and job id", async () => {
        installQueueTablesFetch({
            dandisetId: "001697",
            jobsTsv: makeJobsTsv([SAMPLE_JOB]),
            pathsTsv: makePathsTsv(SAMPLE_PATHS),
        });

        const [run] = parseQueueEntries(await fetchQueueState());

        expect(run.path).toBe(CAPSULE_DIRECTORY);
        expect(run.jobId).toBe("job-26070830b5ff");
        expect(run.subject).toBe("Pt01");
        expect(run.datasetDescriptionPath).toBe(`${CAPSULE_DIRECTORY}/dataset_description.json`);
        expect(run.outputPaths[`${CAPSULE_DIRECTORY}/dataset_description.json`]).toBe("dd-blob");
    });

    it.each([
        ["pending", [], { has_been_submitted: false, has_output: false, has_logs: false }, "queued"],
        ["stalled", [], { has_been_submitted: true, has_output: false, has_logs: false }, "running"],
        ["failed", [], { has_been_submitted: true, has_output: false, has_logs: true }, "failed"],
        ["successful", [], { has_been_submitted: true, has_output: true, has_logs: false }, "success"],
        ["successful", ["logs/trace.txt"], { has_been_submitted: true, has_output: true, has_logs: true }, "success"],
    ])(
        "maps a %s capsule with extra paths %j onto flags %j (page status %s)",
        async (status, extra, flags, pageStatus) => {
            const pathRows = [
                { job_id: "job-1", path: "derivatives/x/job-1/dataset_description.json", content_id: "dd" },
                ...extra.map((relative) => ({
                    job_id: "job-1",
                    path: `derivatives/x/job-1/${relative}`,
                    content_id: "b",
                })),
            ];
            installQueueTablesFetch({
                dandisetId: "001697",
                jobsTsv: makeJobsTsv([{ ...SAMPLE_JOB, job_id: "job-1", status }]),
                pathsTsv: makePathsTsv(pathRows),
            });

            const [entry] = await fetchQueueState();

            expect({
                has_been_submitted: entry.has_been_submitted,
                has_output: entry.has_output,
                has_logs: entry.has_logs,
            }).toEqual(flags);
            expect(deriveFlagStatus(parseQueueEntries([entry])[0])).toBe(pageStatus);
        }
    );

    const TRACE_AWARE_JOBS_TSV_FIELD_NAMES = [
        ...JOBS_TSV_FIELD_NAMES.slice(0, JOBS_TSV_FIELD_NAMES.indexOf("status") + 1),
        "failure_step",
        ...JOBS_TSV_FIELD_NAMES.slice(JOBS_TSV_FIELD_NAMES.indexOf("status") + 1),
    ];

    it.each([
        ["successful", "", "success", null],
        ["failed", "quality_control (quality-control)", "failed", "other"],
        ["failed", "preprocessing (pre-processing),quality_control", "failed", "pre-processing"],
        ["failed", "", "failed", null],
        ["partial_success", "quality_control (quality-control)", "partial", "other"],
        ["pending", "", "queued", null],
        ["stalled", "", "running", null],
        ["unknown", "", null, null],
    ])(
        "passes a trace-aware table's %s status (failure step %j) through as %s",
        async (status, failureStep, stateStatus, stateFailureStep) => {
            installQueueTablesFetch({
                dandisetId: "001697",
                jobsTsv: makeTsv(TRACE_AWARE_JOBS_TSV_FIELD_NAMES, [
                    { ...SAMPLE_JOB, status, failure_step: failureStep },
                ]),
                pathsTsv: makePathsTsv(SAMPLE_PATHS),
            });

            const [run] = parseQueueEntries(await fetchQueueState());

            expect([run.stateStatus, run.stateFailureStep]).toEqual([stateStatus, stateFailureStep]);
        }
    );

    it.each([
        ["without outputs", "logs/intermediate/nwb/a.nwb", false],
        ["with outputs", "derivatives/nwb/a.nwb", true],
    ])("reads a partial success %s", async (_label, relativePath, expectedHasOutput) => {
        installQueueTablesFetch({
            dandisetId: "001697",
            jobsTsv: makeTsv(TRACE_AWARE_JOBS_TSV_FIELD_NAMES, [
                { ...SAMPLE_JOB, status: "partial_success", failure_step: "quality_control" },
            ]),
            pathsTsv: makePathsTsv([
                {
                    job_id: SAMPLE_JOB.job_id,
                    path: `${CAPSULE_DIRECTORY}/dataset_description.json`,
                    content_id: "dd-blob",
                },
                { job_id: SAMPLE_JOB.job_id, path: `${CAPSULE_DIRECTORY}/${relativePath}`, content_id: "kept" },
            ]),
        });

        const run = buildInitialRun(parseQueueEntries(await fetchQueueState())[0]);

        expect([run.status, run.failureStep, run.hasOutput]).toEqual(["partial", "other", expectedHasOutput]);
    });

    it("settles a trace-aware table's status at first render", async () => {
        installQueueTablesFetch({
            dandisetId: "001697",
            jobsTsv: makeTsv(TRACE_AWARE_JOBS_TSV_FIELD_NAMES, [{ ...SAMPLE_JOB, status: "successful" }]),
            pathsTsv: makePathsTsv(SAMPLE_PATHS),
        });

        const initial = buildInitialRun(parseQueueEntries(await fetchQueueState())[0]);

        expect([initial.status, initial.statusProvisional]).toEqual(["success", false]);
    });

    it.each([
        ["without a failed step as other", "failed", "", "other"],
        ["with a failed step as that step", "failed", "preprocessing", "pre-processing"],
        ["that succeeded without a failure step", "successful", "", null],
    ])("counts a trace-aware table's job %s at first render", async (_label, status, failureStep, expected) => {
        installQueueTablesFetch({
            dandisetId: "001697",
            jobsTsv: makeTsv(TRACE_AWARE_JOBS_TSV_FIELD_NAMES, [{ ...SAMPLE_JOB, status, failure_step: failureStep }]),
            pathsTsv: makePathsTsv(SAMPLE_PATHS),
        });

        const initial = buildInitialRun(parseQueueEntries(await fetchQueueState())[0]);

        expect(initial.failureStep).toBe(expected);
    });

    it("leaves an older table's failed step for the trace to settle", async () => {
        installQueueTablesFetch({
            dandisetId: "001697",
            jobsTsv: makeJobsTsv([{ ...SAMPLE_JOB, status: "failed" }]),
            pathsTsv: makePathsTsv(SAMPLE_PATHS),
        });

        const initial = buildInitialRun(parseQueueEntries(await fetchQueueState())[0]);

        expect([initial.status, initial.failureStep]).toEqual(["failed", null]);
    });

    it("leaves an older table's successful status for the trace to settle", async () => {
        installQueueTablesFetch({
            dandisetId: "001697",
            jobsTsv: makeJobsTsv([SAMPLE_JOB]),
            pathsTsv: makePathsTsv(SAMPLE_PATHS),
        });

        const initial = buildInitialRun(parseQueueEntries(await fetchQueueState())[0]);

        expect([initial.status, initial.statusProvisional]).toEqual(["success", true]);
    });

    it("takes the capsule's own dataset_description.json over nested ones", async () => {
        installQueueTablesFetch({
            dandisetId: "001697",
            jobsTsv: makeJobsTsv([SAMPLE_JOB]),
            pathsTsv: makePathsTsv([
                {
                    job_id: SAMPLE_JOB.job_id,
                    path: `${CAPSULE_DIRECTORY}/derivatives/nwb/dataset_description.json`,
                    content_id: "nested",
                },
                ...SAMPLE_PATHS,
            ]),
        });

        const [entry] = await fetchQueueState();

        expect(entry.run_path).toBe(CAPSULE_DIRECTORY);
        expect(entry.output_paths[`${CAPSULE_DIRECTORY}/derivatives/nwb/dataset_description.json`]).toBe("nested");
    });

    it("caches the assets.jsonld manifest lookup with ETag-based revalidation", async () => {
        const { mock, jobsBlobUrl, pathsBlobUrl } = installQueueTablesFetch({
            dandisetId: "001697",
            jobsTsv: makeJobsTsv([SAMPLE_JOB]),
            pathsTsv: makePathsTsv(SAMPLE_PATHS),
        });
        mock.mockImplementationOnce(
            async () =>
                new Response(assetsJsonldManifest({ jobsBlobUrl, pathsBlobUrl }), {
                    status: 200,
                    headers: { ETag: '"manifest-v1"' },
                })
        );

        await fetchQueueState();

        // Manifest ETag/body must be stored under queueStateCacheKey.
        const stored = JSON.parse(sessionStorage.getItem(QUEUE_STATE_CACHE_KEY));
        expect(stored.etag).toBe('"manifest-v1"');

        // A second call must revalidate the manifest with If-None-Match...
        const manifestUrl = assetsJsonldUrlFor("001697");
        mock.mockImplementationOnce(async (url, init) => {
            expect(String(url)).toBe(manifestUrl);
            expect(init.headers.get("If-None-Match")).toBe('"manifest-v1"');
            return new Response(null, { status: 304 });
        });

        const result = await fetchQueueState();
        expect(result).toHaveLength(1);

        // ...and must not re-fetch either (content-addressed, already-cached) table.
        for (const blobUrl of [jobsBlobUrl, pathsBlobUrl]) {
            const blobCallCount = mock.mock.calls.filter(([url]) => String(url) === blobUrl).length;
            expect(blobCallCount).toBe(1);
        }
    });

    it.each([
        ["derivatives/jobs.tsv", { pathsBlobUrl: tableBlobUrl(), jobsBlobUrl: null }],
        ["derivatives/paths.tsv", { jobsBlobUrl: tableBlobUrl(), pathsBlobUrl: null }],
    ])("throws when %s is absent from the manifest", async (missingPath, blobUrls) => {
        installQueueTablesFetch({
            dandisetId: "001697",
            jobsTsv: makeJobsTsv([SAMPLE_JOB]),
            manifestBody: assetsJsonldManifest(blobUrls),
        });
        await expect(fetchQueueState()).rejects.toThrow(`${missingPath} not found in Dandiset 001697's asset listing`);
    });

    it("throws an access-denied error when the manifest fetch returns 403", async () => {
        global.fetch = vi.fn().mockResolvedValue(new Response(null, { status: 403 }));
        await expect(fetchQueueState()).rejects.toThrow("Access denied");
    });

    it("throws a rate-limit error when the manifest fetch returns 429", async () => {
        global.fetch = vi.fn().mockResolvedValue(new Response(null, { status: 429 }));
        await expect(fetchQueueState()).rejects.toThrow("rate limit");
    });

    it("throws a generic error on other manifest HTTP failures", async () => {
        global.fetch = vi.fn().mockResolvedValue(new Response(null, { status: 500 }));
        await expect(fetchQueueState()).rejects.toThrow("HTTP 500");
    });

    it("throws when a resolved table fails to load", async () => {
        const jobsBlobUrl = tableBlobUrl();
        const pathsBlobUrl = tableBlobUrl();
        global.fetch = vi.fn(async (url) => {
            if (String(url) === assetsJsonldUrlFor("001697")) {
                return new Response(assetsJsonldManifest({ jobsBlobUrl, pathsBlobUrl }), { status: 200 });
            }
            return new Response(null, { status: 500 });
        });
        await expect(fetchQueueState()).rejects.toThrow("HTTP 500");
    });

    it("returns an empty array for an empty jobs.tsv", async () => {
        installQueueTablesFetch({ dandisetId: "001697", jobsTsv: "" });
        expect(await fetchQueueState()).toEqual([]);
    });

    it("returns an empty array for a header-only jobs.tsv", async () => {
        installQueueTablesFetch({ dandisetId: "001697", jobsTsv: makeJobsTsv([]) });
        expect(await fetchQueueState()).toEqual([]);
    });

    it("parses RFC4180-quoted cells (paths containing embedded quotes)", async () => {
        const quotedPath = `${CAPSULE_DIRECTORY}/logs/a "with quotes".txt`;
        installQueueTablesFetch({
            dandisetId: "001697",
            jobsTsv: makeJobsTsv([{ ...SAMPLE_JOB, content_id: null, created_at: null }]),
            pathsTsv: makePathsTsv([...SAMPLE_PATHS, { job_id: SAMPLE_JOB.job_id, path: quotedPath, content_id: "q" }]),
        });

        const [result] = await fetchQueueState();

        expect(result.output_paths[quotedPath]).toBe("q");
        expect(result.content_id).toBeNull();
        expect(result.created_at).toBeNull();
    });
});

describe("fetchArchiveState", () => {
    const ARCHIVE_CACHE_KEY = archiveStateCacheKey();

    let originalFetch;

    beforeEach(() => {
        sessionStorage.clear();
        originalFetch = global.fetch;
    });

    afterEach(() => {
        global.fetch = originalFetch;
        sessionStorage.clear();
    });

    it("resolves against the archive Dandiset's assets.jsonld, not the main queue's", async () => {
        const { mock } = installQueueTablesFetch({
            dandisetId: "001873",
            jobsTsv: makeJobsTsv([{ ...SAMPLE_JOB, dandiset_id: "000409", status: "failed" }]),
            pathsTsv: makePathsTsv(SAMPLE_PATHS),
        });

        const result = await fetchArchiveState();

        expect(result).toHaveLength(1);
        expect(result[0].dandiset_id).toBe("000409");

        // Must request the archive Dandiset's manifest, not the main one's.
        const requestedUrls = mock.mock.calls.map(([url]) => String(url));
        expect(requestedUrls).toContain(assetsJsonldUrlFor("001873"));
        expect(requestedUrls).not.toContain(assetsJsonldUrlFor("001697"));

        // Manifest cached under the archive-specific key.
        expect(sessionStorage.getItem(ARCHIVE_CACHE_KEY)).not.toBeNull();
    });

    it("uses a cache key distinct from the main queue state", () => {
        expect(archiveStateCacheKey()).not.toBe(QUEUE_STATE_CACHE_KEY);
    });
});

describe("clearQueueStateCache", () => {
    afterEach(() => {
        sessionStorage.clear();
    });

    it("removes both the main and archive assets.jsonld manifest caches", () => {
        sessionStorage.setItem(queueStateCacheKey(), JSON.stringify({ etag: '"a"', body: "[]" }));
        sessionStorage.setItem(archiveStateCacheKey(), JSON.stringify({ etag: '"b"', body: "[]" }));

        clearQueueStateCache();

        expect(sessionStorage.getItem(queueStateCacheKey())).toBeNull();
        expect(sessionStorage.getItem(archiveStateCacheKey())).toBeNull();
    });
});

describe("pipeline registries", () => {
    let originalFetch;

    beforeEach(() => {
        originalFetch = global.fetch;
        sessionStorage.clear();
    });

    afterEach(() => {
        global.fetch = originalFetch;
        sessionStorage.clear();
    });

    it("normalizes registry entries and assigns fallback priority", () => {
        expect(
            normalizeRegistryEntries({
                deterministic: { path: "name-deterministic.json", md5: "ABCDEF0123" },
                default: { path: "name-deterministic.json", md5: "ABCDEF0123" },
                broken: { path: "missing-md5" },
            })
        ).toEqual([
            {
                alias: "deterministic",
                md5: "abcdef0123",
                path: "name-deterministic.json",
                priority: 1,
            },
            {
                alias: "default",
                md5: "abcdef0123",
                path: "name-deterministic.json",
                priority: 0,
            },
        ]);
    });

    it("loads params and config registries from GitHub registry files", async () => {
        global.fetch = vi
            .fn()
            .mockResolvedValueOnce(new Response(JSON.stringify(REGISTERED_PARAMS_FIXTURE), { status: 200 }))
            .mockResolvedValueOnce(new Response(JSON.stringify(REGISTERED_CONFIGS_FIXTURE), { status: 200 }));

        const registries = await loadAindPipelineRegistries();

        expect(global.fetch).toHaveBeenCalledTimes(2);
        expect(global.fetch.mock.calls[0][0]).toContain(
            "/src/dandi_compute_code/aind_ephys_pipeline/registries/registered_params.json"
        );
        expect(global.fetch.mock.calls[1][0]).toContain(
            "/src/dandi_compute_code/aind_ephys_pipeline/registries/registered_configs.json"
        );
        expect(registries.paramsRegistry).toEqual(
            expect.arrayContaining([expect.objectContaining({ alias: "deterministic" })])
        );
        expect(registries.configRegistry).toEqual(expect.arrayContaining([expect.objectContaining({ alias: "v1" })]));
    });

    it("keeps the last loaded registries when GitHub fetch fails", async () => {
        await loadFixtureRegistries();
        const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
        global.fetch = vi.fn().mockResolvedValue(new Response(null, { status: 500 }));

        const registries = await loadAindPipelineRegistries();

        expect(registries.paramsRegistry).toEqual(
            expect.arrayContaining([expect.objectContaining({ alias: "deterministic" })])
        );
        expect(registries.configRegistry).toEqual(expect.arrayContaining([expect.objectContaining({ alias: "v1" })]));
        expect(warnSpy).toHaveBeenCalled();
        warnSpy.mockRestore();
    });
});

describe("curation page", () => {
    const RUN_PATH =
        "derivatives/dandisets-000/dandiset-000397/sub-Pt01/sub-Pt01_ecephys/pipeline-aind+ephys/job-26070830b5ff";
    const makeRun = (overrides = {}) => ({
        status: "success",
        attempt: 1,
        tasks: [],
        generatedBy: [],
        vizData: null,
        logFiles: [],
        path: RUN_PATH,
        jobId: "job-26070830b5ff",
        dandiPath: "sub-Pt01/sub-Pt01_ecephys.nwb",
        dandisetId: "000397",
        subject: "Pt01",
        session: null,
        pipelineName: "aind+ephys",
        pipelineVersion: "v1.2.4",
        paramsProfile: "1cbdbee",
        configHash: "7940dfd",
        outputPaths: {
            [`${RUN_PATH}/derivatives/postprocessed/block0_acquisition-ElectricalSeriesProbe01AP_recording1.zarr`]:
                "22222222-2222-2222-2222-222222222222",
            [`${RUN_PATH}/derivatives/postprocessed/block0_acquisition-ElectricalSeriesProbe00AP_recording1.zarr`]:
                "11111111-1111-1111-1111-111111111111",
            [`${RUN_PATH}/derivatives/visualization/drift_map.png`]: "77fdae74-59bc-44d3-ba30-5cd70322fd65",
            [`${RUN_PATH}/logs/trace.txt`]: "5be809fd-5534-451c-bca2-d738df07b8ea",
        },
        ...overrides,
    });

    it("lists the run's postprocessed Zarr analyzers with their S3 locations, sorted by recording", () => {
        expect(runPostprocessedAnalyzers(makeRun())).toEqual([
            {
                name: "block0_acquisition-ElectricalSeriesProbe00AP_recording1",
                zarrId: "11111111-1111-1111-1111-111111111111",
                url: "s3://dandiarchive/zarr/11111111-1111-1111-1111-111111111111/",
            },
            {
                name: "block0_acquisition-ElectricalSeriesProbe01AP_recording1",
                zarrId: "22222222-2222-2222-2222-222222222222",
                url: "s3://dandiarchive/zarr/22222222-2222-2222-2222-222222222222/",
            },
        ]);
    });

    it("ignores files outside postprocessed/ and nested or non-Zarr entries", () => {
        const run = makeRun({
            outputPaths: {
                [`${RUN_PATH}/derivatives/postprocessed/rec.zarr/zarr.json`]: "aaaaaaaa",
                [`${RUN_PATH}/derivatives/postprocessed/notes.json`]: "bbbbbbbb",
                [`${RUN_PATH}/derivatives/curated/rec.zarr`]: "cccccccc",
            },
        });
        expect(runPostprocessedAnalyzers(run)).toEqual([]);
        expect(runPostprocessedAnalyzers({ path: RUN_PATH })).toEqual([]);
    });

    it("fills the script with the job's Zarr IDs, capsule path, and a per-job curation file", () => {
        const script = curationScript(curationScriptValues(makeRun()));
        expect(script).toContain("# Curate job-26070830b5ff with SpikeInterface GUI");
        expect(script).toContain(`# Job capsule: ${RUN_PATH}`);
        expect(script).toContain(
            '    "block0_acquisition-ElectricalSeriesProbe00AP_recording1": "s3://dandiarchive/zarr/11111111-1111-1111-1111-111111111111/",'
        );
        expect(script).toContain(
            '    "block0_acquisition-ElectricalSeriesProbe01AP_recording1": "s3://dandiarchive/zarr/22222222-2222-2222-2222-222222222222/",'
        );
        expect(script).toContain("# This job has 2 recordings; pick the one to curate.");
        expect(script).toContain('RECORDING = "block0_acquisition-ElectricalSeriesProbe00AP_recording1"');
        expect(script).toContain('CURATION_FILE = Path(f"job-26070830b5ff_{RECORDING}_curation.json")');
        expect(script).toContain("load_sorting_analyzer(ANALYZERS[RECORDING], load_extensions=False)");
        expect(script).toContain("curation_callback=save_curation");
    });

    it("omits the recording hint for single-recording jobs and falls back to the capsule name for the job", () => {
        const run = makeRun({
            jobId: null,
            outputPaths: {
                [`${RUN_PATH}/derivatives/postprocessed/rec1.zarr`]: "0aca22c2-1af0-496e-a1da-7e34ecd07c18",
            },
        });
        const script = curationScript(curationScriptValues(run));
        expect(script).not.toContain("pick the one to curate");
        expect(script).toContain('RECORDING = "rec1"');
        expect(script).toContain("# Curate job-26070830b5ff with SpikeInterface GUI");
    });

    it("uses placeholders for every job-specific value when no job is given", () => {
        const script = curationScript(curationScriptValues());
        expect(script).toContain("# Curate <JOB_ID> with SpikeInterface GUI");
        expect(script).toContain("# Job capsule: <JOB_CAPSULE_PATH>");
        expect(script).toContain('    "<RECORDING_NAME>": "s3://dandiarchive/zarr/<ZARR_ID>/",');
        expect(script).toContain('RECORDING = "<RECORDING_NAME>"');
        expect(script).toContain('CURATION_FILE = Path(f"<JOB_ID>_{RECORDING}_curation.json")');
    });

    it("fills the export script with the job's analyzers, source asset, and capsule output folder", () => {
        const run = makeRun({ contentHash: "a05ac4e6-030f-49b7-ac62-e1aa74e54dcb" });
        const script = curationExportScript(curationScriptValues(run));
        expect(script).toContain("# Export the curated sorting of job-26070830b5ff to NWB");
        expect(script).toContain('RECORDING = "block0_acquisition-ElectricalSeriesProbe00AP_recording1"');
        expect(script).toContain('CURATION_FILE = Path(f"job-26070830b5ff_{RECORDING}_curation.json")');
        expect(script).toContain('SOURCE_ASSET = "DANDI:000397/sub-Pt01/sub-Pt01_ecephys.nwb"');
        expect(script).toContain(
            'SOURCE_NWB_URL = "https://dandiarchive.s3.amazonaws.com/blobs/a05/ac4/a05ac4e6-030f-49b7-ac62-e1aa74e54dcb"'
        );
        expect(script).toContain('OUTPUT_DIR = Path("curated")');
        expect(script).toContain('nwb_path = OUTPUT_DIR / f"job-26070830b5ff_{RECORDING}_curated.nwb"');
        expect(script).not.toContain("001697");
        expect(script).toContain("apply_curation(analyzer, curation, sparsity_overlap=SPARSITY_OVERLAP)");
        expect(script).toContain('curated.compute("template_metrics")');
        expect(script).toContain("nwbfile.units.resolution = 1 / curated.sampling_frequency");
    });

    it("uses placeholders in the export script when no job is given", () => {
        const script = curationExportScript(curationScriptValues());
        expect(script).toContain('SOURCE_ASSET = "<SOURCE_ASSET>"');
        expect(script).toContain('SOURCE_NWB_URL = "<SOURCE_NWB_URL>"');
        expect(script).toContain('nwb_path = OUTPUT_DIR / f"<JOB_ID>_{RECORDING}_curated.nwb"');
        expect(script).toContain('    "<RECORDING_NAME>": "s3://dandiarchive/zarr/<ZARR_ID>/",');
    });

    it("falls back to source placeholders for a job without a source path or content id", () => {
        const values = curationScriptValues(makeRun({ dandiPath: null, contentHash: null }));
        expect(values.sourceAsset).toBe("<SOURCE_ASSET>");
        expect(values.sourceNwbUrl).toBe("<SOURCE_NWB_URL>");
    });

    it("links successful run cards to the filled-in curation page in a new tab", () => {
        const link = renderCurationLink(makeRun());
        expect(link).toContain('href="?view=curation&amp;job=job-26070830b5ff"');
        expect(link).toContain('target="_blank"');
        expect(renderCurationLink(makeRun({ jobId: null }))).toContain(
            `href="?view=curation&amp;job=${encodeURIComponent(RUN_PATH)}"`
        );
        expect(renderCurationLink(makeRun({ status: "failed" }))).toBe("");
        expect(renderCurationLink(makeRun({ outputPaths: {} }))).toContain("✎ Not curatable");
        expect(renderCurationLink(makeRun({ outputPaths: {} }))).not.toContain("href=");
        expect(renderFlatList([makeRun()])).toContain("run-entry-curate-link");
        expect(renderDandisets([makeRun()])).toContain("run-entry-curate-link");
        expect(renderFlatList([makeRun({ status: "failed" })])).not.toContain("run-entry-curate-link");
    });

    it("counts curatable successful runs in group badges", () => {
        const html = renderGroupBadges([
            makeRun(),
            makeRun({ jobId: "job-b", outputPaths: {} }),
            makeRun({ jobId: "job-c", status: "failed" }),
        ]);
        expect(html).toContain('class="gbadge gbadge-curatable"');
        expect(html).toContain("1/2&thinsp;✎");
        expect(html).toContain('title="1 of 2 successful runs has postprocessed output to curate"');

        const none = renderGroupBadges([makeRun({ outputPaths: {} })]);
        expect(none).toContain("gbadge-curatable-none");
        expect(none).toContain("0/1&thinsp;✎");
        expect(renderGroupBadges([makeRun({ status: "failed" })])).not.toContain("gbadge-curatable");
        expect(renderDandisets([makeRun()])).toContain("gbadge-curatable");
    });

    it("finds a job by its ID or capsule path", () => {
        const run = makeRun();
        const runs = [makeRun({ jobId: "job-other", path: "derivatives/elsewhere/job-other" }), run];
        expect(findCurationRun(runs, "job-26070830b5ff")).toBe(run);
        expect(findCurationRun(runs, RUN_PATH)).toBe(run);
        expect(findCurationRun(runs, "job-missing")).toBeNull();
        expect(findCurationRun(runs, null)).toBeNull();
    });

    it("renders the template page with highlighted placeholders, no job picker, and a collapsible setup card", () => {
        const html = renderCurationPage();
        expect(html).not.toContain("<input");
        expect(html).not.toContain("<select");
        expect(html).toContain('<mark class="code-placeholder">&lt;ZARR_ID&gt;</mark>');
        expect(html).toContain('<mark class="code-placeholder">&lt;JOB_ID&gt;</mark>');
        expect(html).toContain("Curation script template");
        expect(html).toContain("✎ Curate");
        expect(html).toMatch(
            /<details class="params-instructions curation-setup" open>\s*<summary[^>]*>How to curate a run/
        );
        expect(html).toContain("pip install &quot;spikeinterface-gui[desktop]&quot; s3fs");
        expect(html.indexOf("curation-setup")).toBeLessThan(html.indexOf("curation-tip"));
        expect(html.indexOf("curation-setup")).toBeLessThan(html.indexOf("curation-script"));
    });

    it("starts the setup card collapsed when the viewer collapsed it before", () => {
        localStorage.setItem("curationSetupOpen", "0");
        expect(renderCurationPage()).toMatch(/<details class="params-instructions curation-setup">/);
    });

    it("escapes the requested job in the fallback notice", () => {
        const html = renderCurationPage(null, {
            jobKey: '<img src=x onerror="alert(1)">',
            reason: "bogus",
            detail: "<b>",
        });
        expect(html).not.toContain("<img");
        expect(html).not.toContain("<b>");
        expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
        expect(html).toContain("could not be loaded (&lt;b&gt;)");
    });

    it("renders the export script below the curation script and links DANDI's upload instructions", () => {
        const html = renderCurationPage(makeRun());
        expect(html).toContain("Export the curation to NWB");
        expect(html.indexOf("Curation script")).toBeLessThan(html.indexOf("Export script"));
        expect(html).toContain("pip install neuroconv remfile");
        expect(html).toContain("upload the curated file to any Dandiset they own");
        expect(html).toContain('href="https://docs.dandiarchive.org/user-guide-sharing/uploading-data/"');
        expect(html).toContain('href="https://www.youtube.com/watch?v=OGlQtxzip-Q&amp;t=3s"');
        expect(html).not.toContain("Upload commands");
        expect(html).not.toContain("dandi organize");
        expect(renderCurationPage()).toContain('<mark class="code-placeholder">&lt;SOURCE_NWB_URL&gt;</mark>');
    });

    it("highlights a source placeholder a filled-in job falls back to", () => {
        const html = renderCurationPage(makeRun({ contentHash: null }));
        expect(html).toContain('<mark class="code-placeholder">&lt;SOURCE_NWB_URL&gt;</mark>');
        expect(html).not.toContain("&lt;ZARR_ID&gt;");
    });

    it("renders the filled-in page for a job without job placeholders", () => {
        const html = renderCurationPage(makeRun({ contentHash: "a05ac4e6-030f-49b7-ac62-e1aa74e54dcb" }));
        expect(html).toContain("Filled in for <code>job-26070830b5ff</code>");
        expect(html).toContain("Dandiset 000397");
        for (const token of [
            "JOB_ID",
            "JOB_CAPSULE_PATH",
            "RECORDING_NAME",
            "ZARR_ID",
            "SOURCE_ASSET",
            "SOURCE_NWB_URL",
        ]) {
            expect(html).not.toContain(`&lt;${token}&gt;`);
        }
        expect(html).not.toContain("&lt;ZARR_ID&gt;");
        expect(html).toContain("s3://dandiarchive/zarr/11111111-1111-1111-1111-111111111111/");
    });

    describe("initCurationPage", () => {
        const PAGE_IDS = ["loading", "error", "filter-banner", "summary", "layout-bar", "runs"];
        let originalFetch;

        let stubCount = 0;

        // Fresh blob URLs per stub: blob URLs are content-addressed, so a reused
        // one would be served from the page's immutable blob cache.
        function stubQueue(run) {
            stubCount += 1;
            const jobsUrl = `https://dandiarchive.s3.amazonaws.com/blobs/aaa/aaa/aaaaaa-curation-jobs-${stubCount}`;
            const pathsUrl = `https://dandiarchive.s3.amazonaws.com/blobs/bbb/bbb/bbbbbb-curation-paths-${stubCount}`;
            const pathRows = [
                {
                    job_id: run.jobId,
                    path: `${RUN_PATH}/dataset_description.json`,
                    content_id: "d6f79e26-19c9-4cf5-befc-dceb46a9394f",
                },
                ...Object.entries(run.outputPaths).map(([path, id]) => ({ job_id: run.jobId, path, content_id: id })),
            ];
            global.fetch = vi.fn(async (url) => {
                const href = String(url);
                if (href.endsWith("/001697/draft/assets.jsonld")) {
                    return new Response(
                        JSON.stringify([
                            { path: "derivatives/jobs.tsv", contentUrl: [jobsUrl] },
                            { path: "derivatives/paths.tsv", contentUrl: [pathsUrl] },
                        ]),
                        { status: 200 }
                    );
                }
                if (href === jobsUrl) {
                    return new Response(
                        makeJobsTsv([
                            {
                                job_id: run.jobId,
                                dandiset_id: "000397",
                                within_dandiset_path: "sub-Pt01/sub-Pt01_ecephys.nwb",
                                pipeline: "aind+ephys",
                                version: "v1.2.4",
                                params: "1cbdbee",
                                config: "7940dfd",
                                status: "successful",
                            },
                        ]),
                        { status: 200 }
                    );
                }
                if (href === pathsUrl) return new Response(makePathsTsv(pathRows), { status: 200 });
                return new Response("", { status: 404 });
            });
        }

        async function openPage(search) {
            window.history.replaceState(null, "", `/?view=curation${search}`);
            document.body.innerHTML = PAGE_IDS.map((id) => `<div id="${id}"></div>`).join("");
            await initCurationPage();
            return {
                code: document.querySelector(".curation-script code").textContent,
                notice: document.querySelector(".curation-notice")?.textContent ?? null,
            };
        }

        beforeEach(() => {
            originalFetch = global.fetch;
            clearQueueStateCache();
        });

        afterEach(() => {
            global.fetch = originalFetch;
            clearQueueStateCache();
        });

        it("fills the script in for ?job=", async () => {
            stubQueue(makeRun());
            const { code, notice } = await openPage("&job=job-26070830b5ff");
            expect(notice).toBeNull();
            expect(document.querySelector(".curation-filled").textContent).toContain("job-26070830b5ff");
            expect(code).toContain('"s3://dandiarchive/zarr/11111111-1111-1111-1111-111111111111/"');
            expect(code).not.toContain("<ZARR_ID>");
        });

        it("shows placeholders without fetching when no job is given", async () => {
            global.fetch = vi.fn();
            const { code, notice } = await openPage("");
            expect(global.fetch).not.toHaveBeenCalled();
            expect(notice).toBeNull();
            expect(code).toContain("<ZARR_ID>");
        });

        it("falls back to placeholders with a notice for unknown or uncuratable jobs", async () => {
            stubQueue(makeRun());
            let page = await openPage("&job=job-missing");
            expect(page.notice).toContain("job-missing was not found");
            expect(page.code).toContain("<ZARR_ID>");

            clearQueueStateCache();
            stubQueue(makeRun({ outputPaths: { [`${RUN_PATH}/logs/trace.txt`]: "5be809fd" } }));
            page = await openPage("&job=job-26070830b5ff");
            expect(page.notice).toContain("has no derivatives/postprocessed/ output");
            expect(page.code).toContain("<ZARR_ID>");
        });

        it("falls back to placeholders with a notice when the queue can't be loaded", async () => {
            global.fetch = vi.fn(async () => new Response("", { status: 500 }));
            const { code, notice } = await openPage("&job=job-26070830b5ff");
            expect(notice).toContain("Job job-26070830b5ff could not be loaded (Failed to load");
            expect(code).toContain("<ZARR_ID>");
        });

        it("remembers when the setup card is collapsed", async () => {
            global.fetch = vi.fn();
            await openPage("");
            const setup = document.querySelector(".curation-setup");
            setup.open = false;
            setup.dispatchEvent(new Event("toggle"));
            expect(localStorage.getItem("curationSetupOpen")).toBe("0");
        });
    });

    it("copies the code block's plain script to the clipboard and swaps the icon", async () => {
        vi.useFakeTimers();
        const writeText = vi.fn().mockResolvedValue(undefined);
        const originalClipboard = navigator.clipboard;
        Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
        const controller = new AbortController();
        const originalAdd = document.addEventListener.bind(document);
        const addSpy = vi
            .spyOn(document, "addEventListener")
            .mockImplementation((type, fn, opts) => originalAdd(type, fn, { ...opts, signal: controller.signal }));
        try {
            initCopyCodeButtons();
            document.body.innerHTML = `<div id="runs">${renderCurationPage()}</div>`;
            const btn = document.querySelector(".copy-code-btn");
            expect(btn.textContent.trim()).toBe("");
            expect(btn.querySelector("svg")).not.toBeNull();
            btn.click();
            await Promise.resolve();
            await Promise.resolve();
            expect(writeText).toHaveBeenCalledTimes(1);
            expect(writeText.mock.calls[0][0]).toBe(curationScript(curationScriptValues()));
            expect(btn.dataset.state).toBe("copied");
            expect(btn.title).toBe("Copied!");
            vi.advanceTimersByTime(1500);
            expect(btn.dataset.state).toBeUndefined();
            expect(btn.title).toBe("Copy");
        } finally {
            vi.useRealTimers();
            addSpy.mockRestore();
            controller.abort();
            Object.defineProperty(navigator, "clipboard", { value: originalClipboard, configurable: true });
        }
    });
});

describe("renderVisualizationSection", () => {
    it("renders a gallery section with recording and image data", () => {
        const recordings = [
            {
                name: "block0_acquisition-ElectricalSeriesRaw_recording1",
                images: [
                    { name: "drift_map.png", url: "https://cdn.example.com/drift_map.png" },
                    { name: "motion.png", url: "https://cdn.example.com/motion.png" },
                ],
            },
        ];

        const html = renderVisualizationSection(recordings);

        expect(html).toContain("Visualizations");
        expect(html).toContain("2"); // count badge
        expect(html).toContain("block0_acquisition-ElectricalSeriesRaw_recording1");
        expect(html).toContain("viz-recording");
        expect(html).toContain("viz-grid");
        expect(html).toContain("viz-figure");
        expect(html).toContain("viz-img");
        expect(html).toContain("drift_map.png");
        expect(html).toContain("motion.png");
        // images open in a modal, not a new tab
        expect(html).toContain("viz-link");
        expect(html).toContain("data-viz-url=");
        expect(html).toContain("data-viz-label=");
        expect(html).not.toContain('target="_blank"');
    });

    it("renders captions with underscores replaced by spaces", () => {
        const recordings = [
            {
                name: "recording1",
                images: [{ name: "traces_full_seg0.png", url: "https://cdn.example.com/traces_full_seg0.png" }],
            },
        ];

        const html = renderVisualizationSection(recordings);
        expect(html).toContain("traces full seg0");
    });

    it("renders queue priorities with version links and plain params priorities", () => {
        const html = renderQueuePriorities({
            pipelines: {
                ephys: {
                    version_priority: ["v1", "v2"],
                    params_priority: ["fast", "slow"],
                    max_attempts_per_asset: 3,
                },
            },
        });

        expect(html).toContain("Queue priorities");
        expect(html).toContain("pipeline_configs.json ↗");
        expect(html).toContain("Version priority");
        expect(html).toContain("Params priority");
        expect(html).toContain("version=v1");
        // The card is on the Status page, so its links name the dashboard.
        expect(html).toContain("view=dashboard&amp;version=v1");
        expect(html).toContain('<span class="qp-chip-label">fast</span>');
        expect(html).not.toContain('href="?params=');
        expect(html).toContain("Max attempts per asset");
        expect(html).toContain(">3<");
    });

    it("escapes HTML in recording names and image names", () => {
        const recordings = [
            {
                name: '<script>alert("xss")</script>',
                images: [{ name: "evil<img>.png", url: "https://cdn.example.com/evil.png" }],
            },
        ];

        const html = renderVisualizationSection(recordings);
        expect(html).not.toContain("<script>");
        expect(html).toContain("&lt;script&gt;");
    });

    it("sums image counts across multiple recordings", () => {
        const recordings = [
            {
                name: "rec1",
                images: [
                    { name: "a.png", url: "url1" },
                    { name: "b.png", url: "url2" },
                ],
            },
            { name: "rec2", images: [{ name: "c.png", url: "url3" }] },
        ];

        const html = renderVisualizationSection(recordings);
        expect(html).toContain(">3<"); // total image count badge
    });
});

describe("renderQualityControlSection", () => {
    const dropdownMetric = (value) => ({
        name: "Probe noise",
        stage: "Raw data",
        modality: { abbreviation: "ecephys", name: "Extracellular electrophysiology" },
        value: {
            value,
            options: ["Normal", "No spikes", "Noisy"],
            status: ["Pass", "Fail", "Fail"],
            type: "dropdown",
        },
    });

    it("renders only the selected picker value, not the widget's options/status arguments", () => {
        const html = renderQualityControlSection({ metrics: [dropdownMetric("Normal")] });

        expect(html).toContain('<span class="qc-value">Normal</span>');
        expect(html).not.toContain("No spikes");
        expect(html).not.toContain("Noisy");
        expect(html).not.toContain("qc-option");
    });

    it("does not render Pass/Pending evaluation statuses (per-metric or overall)", () => {
        const html = renderQualityControlSection({
            status: { "Raw data": "Pass", "ecephys:Curation": "Pending" },
            metrics: [
                {
                    ...dropdownMetric("Normal"),
                    status_history: [{ evaluator: "automated", status: "Pending", timestamp: "2026-06-01T00:00:00Z" }],
                },
            ],
        });

        expect(html).not.toContain("status-badge");
        expect(html).not.toContain("qc-status-summary");
        expect(html).not.toContain("Pending");
        expect(html).not.toContain("Pass");
    });

    it("renders no value chips when nothing has been selected", () => {
        const html = renderQualityControlSection({ metrics: [dropdownMetric("")] });

        expect(html).not.toContain("qc-value");
        expect(html).not.toContain("Normal");
    });

    it("renders every selection of a multi-select (checkbox) value", () => {
        const html = renderQualityControlSection({
            metrics: [
                {
                    name: "Artifacts",
                    stage: "Raw data",
                    value: {
                        value: ["Line noise", "Drift"],
                        options: ["Line noise", "Drift", "None"],
                        type: "checkbox",
                    },
                },
            ],
        });

        expect(html).toContain('<span class="qc-value">Line noise</span>');
        expect(html).toContain('<span class="qc-value">Drift</span>');
        expect(html).not.toContain(">None<");
    });

    it("does not render the metric's modality abbreviation", () => {
        const html = renderQualityControlSection({ metrics: [dropdownMetric("Normal")] });

        expect(html).not.toContain("qc-metric-modality");
        expect(html).not.toContain("ecephys");
    });

    it("renders each processing stage as its own nested dropdown with a metric count", () => {
        const html = renderQualityControlSection({
            metrics: [
                dropdownMetric("Normal"),
                { ...dropdownMetric(""), name: "PSD" },
                { ...dropdownMetric(""), name: "Unit yield", stage: "Processed data" },
            ],
        });

        expect(html).toContain('<details class="qc-stage" data-section="qc-stage-Raw%20data">');
        expect(html).toContain('<details class="qc-stage" data-section="qc-stage-Processed%20data">');
        expect(html).toContain('<summary class="qc-stage-title">Raw data<span class="count-badge">2</span></summary>');
        expect(html).toContain(
            '<summary class="qc-stage-title">Processed data<span class="count-badge">1</span></summary>'
        );
    });
});

describe("QC section placeholder before hydration", () => {
    const ENTRY = {
        dandiset_id: "000696",
        subject: "subQ",
        session: "sesQ",
        pipeline: "aind+ephys",
        version: "v1.2.4",
        params: "1cbdbee",
        config: "7940dfd",
        attempt: 1,
        has_code: true,
        has_been_submitted: true,
        has_output: true,
        has_logs: true,
    };

    it("renders a collapsed loading QC section for runs with an unfetched quality_control.json", () => {
        const [probe] = parseQueueEntries([ENTRY]);
        const [run] = parseQueueEntries([
            {
                ...ENTRY,
                output_paths: { [`${probe.path}/derivatives/visualization/quality_control.json`]: "abcdef123" },
            },
        ]);
        const builtRun = buildInitialRun(run);

        expect(renderFlatList([builtRun])).toContain('data-section="qc"');
        expect(runSectionRenderers(builtRun).qc()).toContain("Loading quality control");
    });

    it("renders no QC section for runs without a quality_control.json artifact", () => {
        const [run] = parseQueueEntries([ENTRY]);
        const html = renderFlatList([buildInitialRun(run)]);

        expect(html).not.toContain('data-section="qc"');
    });

    it("renders a collapsed loading Provenance section for runs with an unfetched dataset_description.json", () => {
        const [probe] = parseQueueEntries([ENTRY]);
        const [run] = parseQueueEntries([
            {
                ...ENTRY,
                dataset_description_path: { [`${probe.path}/dataset_description.json`]: "abcdef789" },
            },
        ]);
        const builtRun = buildInitialRun(run);

        expect(renderFlatList([builtRun])).toContain('data-section="provenance"');
        expect(runSectionRenderers(builtRun).provenance()).toContain("Loading provenance");
    });

    it("renders no Provenance section for runs without a dataset_description.json artifact", () => {
        const [run] = parseQueueEntries([ENTRY]);
        const html = renderFlatList([buildInitialRun(run)]);

        expect(html).not.toContain('data-section="provenance"');
    });
});

describe("fetchVisualizationData", () => {
    it("returns null when no visualization data is present", async () => {
        const result = await fetchVisualizationData({
            path: "derivatives/dandiset-000001/sub-A/pipeline-test/version-v1/params-abc_attempt-1",
        });
        expect(result).toBeNull();
    });

    it("returns recordings with image data from the GitHub API", async () => {
        const result = await fetchVisualizationData({
            path: "derivatives/dandiset-000001/sub-A/pipeline-test/version-v1/params-abc_attempt-1",
            outputPaths: {
                "derivatives/dandiset-000001/sub-A/pipeline-test/version-v1/params-abc_attempt-1/derivatives/visualization/recording1/drift_map.png":
                    "abcdef123456",
                "derivatives/dandiset-000001/sub-A/pipeline-test/version-v1/params-abc_attempt-1/derivatives/visualization/recording1/motion.png":
                    "123456abcdef",
            },
        });

        expect(result).not.toBeNull();
        expect(result).toHaveLength(1);
        expect(result[0].name).toBe("recording1");
        expect(result[0].images).toHaveLength(2);
        expect(result[0].images[0].name).toBe("drift_map.png");
        expect(result[0].images[1].name).toBe("motion.png");
        expect(result[0].images[0].url).toContain("dandiarchive.s3.amazonaws.com/blobs");
        expect(result[0].images[0].url).toContain("/abc/def/abcdef123456");
    });

    it("falls back to legacy top-level visualization directory when derivatives layout is missing", async () => {
        const result = await fetchVisualizationData({
            path: "derivatives/dandiset-000001/sub-A/pipeline-test/version-v1/params-abc_attempt-1",
            outputPaths: {
                "derivatives/dandiset-000001/sub-A/pipeline-test/version-v1/params-abc_attempt-1/visualization/recording1/drift_map.png":
                    "abcdef123456",
            },
        });

        expect(result).not.toBeNull();
        expect(result[0].images[0].url).toContain("dandiarchive.s3.amazonaws.com/blobs");
        expect(result[0].images[0].url).toContain("/abc/def/abcdef123456");
    });

    it("returns null when all recordings have no PNG images", async () => {
        const result = await fetchVisualizationData({
            path: "derivatives/dandiset-000001/sub-A/pipeline-test/version-v1/params-abc_attempt-1",
            outputPaths: {
                "derivatives/dandiset-000001/sub-A/pipeline-test/version-v1/params-abc_attempt-1/visualization/readme.txt":
                    "abcdef123456",
            },
        });
        expect(result).toBeNull();
    });

    it.each([["derivatives/visualization/quality_control"], ["derivatives/quality_control"]])(
        "keeps the quality control plots of each probe under %s in their own group",
        async (directory) => {
            const runPath = "derivatives/dandiset-000001/sub-A/pipeline-test/version-v1/params-abc_attempt-1";
            const result = await fetchVisualizationData({
                path: runPath,
                outputPaths: {
                    [`${runPath}/${directory}/ProbeA/drift_map.png`]: "aaaaaa111111",
                    [`${runPath}/${directory}/ProbeB/drift_map.png`]: "bbbbbb222222",
                    [`${runPath}/${directory}/ProbeB/traces_raw.pdf`]: "cccccc333333",
                },
            });

            expect(result.map((recording) => recording.name)).toEqual([
                "quality_control/ProbeA",
                "quality_control/ProbeB",
            ]);
            expect(result[0].images.map((image) => image.name)).toEqual(["drift_map.png"]);
            expect(result[0].images[0].url).toContain("aaaaaa111111");
            expect(result[1].images[0].url).toContain("bbbbbb222222");
        }
    );

    it("returns null on network error", async () => {
        const result = await fetchVisualizationData({
            path: "derivatives/dandiset-000001/sub-A/pipeline-test/version-v1/params-abc_attempt-1",
        });
        expect(result).toBeNull();
    });
});

describe("attachQcPlots", () => {
    it.each([
        ["ProbeA", "aaaaaa111111"],
        ["ProbeB", "bbbbbb222222"],
    ])("attaches the plot of %s that its reference names, among plots of the same name", (probe, expectedBlob) => {
        const vizData = [
            { name: "quality_control/ProbeA", images: [{ name: "drift_map.png", url: "https://x/aaaaaa111111" }] },
            { name: "quality_control/ProbeB", images: [{ name: "drift_map.png", url: "https://x/bbbbbb222222" }] },
        ];
        const qc = { metrics: [{ name: "Drift map", reference: `quality_control/${probe}/drift_map.png` }] };

        attachQcPlots(qc, vizData);

        expect(qc.metrics[0].plot.url).toBe(`https://x/${expectedBlob}`);
        expect(vizData.map((recording) => recording.images.length)).toEqual([1, 1]);
    });

    it("falls back to the plot in the group named after the probe when no plot sits at the reference's path", () => {
        const vizData = [
            { name: "ProbeA", images: [{ name: "drift_map.png", url: "https://x/aaaaaa111111" }] },
            { name: "ProbeB", images: [{ name: "drift_map.png", url: "https://x/bbbbbb222222" }] },
        ];
        const qc = { metrics: [{ name: "Drift map", reference: "quality_control/ProbeB/drift_map.png" }] };

        attachQcPlots(qc, vizData);

        expect(qc.metrics[0].plot.url).toBe("https://x/bbbbbb222222");
    });
});

describe("fetchSlurmLogs", () => {
    it("returns empty array when the logs directory fetch fails", async () => {
        const result = await fetchSlurmLogs({
            path: "derivatives/dandiset-001697/sub-A/pipeline-ephys/version-v1_params-abc_config-def_attempt-1",
        });
        expect(result).toEqual([]);
    });

    it("returns empty array when no slurm log files are present", async () => {
        const result = await fetchSlurmLogs({
            path: "derivatives/dandiset-001697/sub-A/pipeline-ephys/version-v1_params-abc_config-def_attempt-1",
            outputPaths: {
                "derivatives/dandiset-001697/sub-A/pipeline-ephys/version-v1_params-abc_config-def_attempt-1/logs/nextflow.log":
                    "abcdef123456",
                "derivatives/dandiset-001697/sub-A/pipeline-ephys/version-v1_params-abc_config-def_attempt-1/logs/trace.txt":
                    "123456abcdef",
            },
        });
        expect(result).toEqual([]);
    });

    it("returns slurm log filenames when present in the logs directory", async () => {
        const result = await fetchSlurmLogs({
            path: "derivatives/dandiset-001697/sub-A/pipeline-ephys/version-v1_params-abc_config-def_attempt-1",
            outputPaths: {
                "derivatives/dandiset-001697/sub-A/pipeline-ephys/version-v1_params-abc_config-def_attempt-1/logs/nextflow.log":
                    "abcdef123456",
                "derivatives/dandiset-001697/sub-A/pipeline-ephys/version-v1_params-abc_config-def_attempt-1/logs/job-14240507_slurm.log":
                    "123456abcdef",
                "derivatives/dandiset-001697/sub-A/pipeline-ephys/version-v1_params-abc_config-def_attempt-1/logs/trace.txt":
                    "fedcba654321",
            },
        });
        expect(result).toEqual(["job-14240507_slurm.log"]);
    });

    it("returns multiple slurm log filenames sorted by name", async () => {
        const result = await fetchSlurmLogs({
            path: "derivatives/dandiset-001697/sub-A/pipeline-ephys/version-v1_params-abc_config-def_attempt-1",
            outputPaths: {
                "derivatives/dandiset-001697/sub-A/pipeline-ephys/version-v1_params-abc_config-def_attempt-1/logs/job-99999999_slurm.log":
                    "abcdef123456",
                "derivatives/dandiset-001697/sub-A/pipeline-ephys/version-v1_params-abc_config-def_attempt-1/logs/job-10000000_slurm.log":
                    "123456abcdef",
                "derivatives/dandiset-001697/sub-A/pipeline-ephys/version-v1_params-abc_config-def_attempt-1/logs/nextflow.log":
                    "fedcba654321",
            },
        });
        expect(result).toEqual(["job-10000000_slurm.log", "job-99999999_slurm.log"]);
    });

    it("ignores directory entries ending with _slurm.log", async () => {
        const result = await fetchSlurmLogs({
            path: "derivatives/dandiset-001697/sub-A/pipeline-ephys/version-v1_params-abc_config-def_attempt-1",
            outputPaths: {
                "derivatives/dandiset-001697/sub-A/pipeline-ephys/version-v1_params-abc_config-def_attempt-1/logs/job-12345_slurm.log/subdir":
                    "abcdef123456",
                "derivatives/dandiset-001697/sub-A/pipeline-ephys/version-v1_params-abc_config-def_attempt-1/logs/job-67890_slurm.log":
                    "123456abcdef",
            },
        });
        expect(result).toEqual(["job-67890_slurm.log"]);
    });

    it("returns empty array on network error", async () => {
        const result = await fetchSlurmLogs({
            path: "derivatives/dandiset-001697/sub-A/pipeline-ephys/version-v1_params-abc_config-def_attempt-1",
        });
        expect(result).toEqual([]);
    });

    it("derives slurm logs directly from the run output paths", async () => {
        const fetchSpy = vi.fn();
        global.fetch = fetchSpy;
        const result = await fetchSlurmLogs({
            path: "derivatives/dandiset-001697/sub-A/pipeline-ephys/version-v1_params-abc_config-def_attempt-1",
            outputPaths: {
                "derivatives/dandiset-001697/sub-A/pipeline-ephys/version-v1_params-abc_config-def_attempt-1/logs/job-12345_slurm.log":
                    "abcdef123456",
            },
        });
        expect(result).toEqual(["job-12345_slurm.log"]);
        expect(fetchSpy).not.toHaveBeenCalled();
    });
});

describe("search terms", () => {
    afterEach(() => window.history.replaceState(null, "", "/"));

    it("splits a search into terms at whitespace outside quotes", () => {
        const terms = parseSearchTerms('Pipeline:lfp  subject:"mouse 1" "a:b" spikes');
        expect(terms.map(({ key, value, raw }) => ({ key, value, raw }))).toEqual([
            { key: "pipeline", value: "lfp", raw: "Pipeline:lfp" },
            { key: "subject", value: "mouse 1", raw: 'subject:"mouse 1"' },
            // A term opening with a quote is literal text, colon and all.
            { key: null, value: "a:b", raw: '"a:b"' },
            { key: null, value: "spikes", raw: "spikes" },
        ]);
        expect(terms[1]).toMatchObject({ start: 14, end: 31 });
    });

    it("maps terms onto the filter URL params, and reports terms it can't use", () => {
        const { params, problems } = searchTermsToParams(
            parseSearchTerms(
                "sub:A version:v1 version:v2 size:>10 size:<100 size:big failurestep:pre-processing ses: verson:v3"
            )
        );
        expect(params).toEqual({
            subject: "A",
            pipelineVersion: "v2",
            assetSize: ">10, <100",
            failureStep: "pre-processing",
            text: "verson:v3",
        });
        expect(problems).toEqual([
            "Of several exact version: values, only the last is used.",
            "Write sizes in GB, like size:>10 or size:<=100.",
            "There is no verson: filter, so it was searched as text. Did you mean version:?",
        ]);
    });

    it.each([
        ["jobs", "job"],
        ["sub-ject", "subject"],
        ["sise", "size"],
        ["sib", "size"],
        ["doi", null],
        ["nwb", null],
    ])("suggests the closest key for %s:, if any (%s)", (typed, expected) => {
        const { problems } = searchTermsToParams(parseSearchTerms(`${typed}:x`));
        const hint = expected ? ` Did you mean ${expected}:?` : "";
        expect(problems).toEqual([`There is no ${typed}: filter, so it was searched as text.${hint}`]);
    });

    it("reads a filter set back as search text", () => {
        expect(
            filterToSearchText({
                dandisetId: "000363",
                pipeline: "aind+ephys",
                assetSize: "> 50, < 100",
                status: "failed",
                text: '"sorting run" x',
            })
        ).toBe('dandiset:000363 pipeline:aind+ephys size:>50 size:<100 status:failed "sorting run" x');
        expect(filterToSearchText({ subject: "mouse 1" })).toBe('subject:"mouse 1"');
        expect(filterToSearchText({})).toBe("");
    });

    it("reads the pipeline and free-text filters from the URL", () => {
        window.history.replaceState(null, "", "/?pipeline=lfp&q=spikes+%22sub-1%22");
        expect(parseFilter()).toMatchObject({ pipeline: "lfp", text: 'spikes "sub-1"' });
    });
});

describe("compareVersionsDescending", () => {
    it("orders versions newest first by semantic version precedence, then anything else", () => {
        const versions = [
            "v1.2.2",
            "abc1234",
            "1.10.0",
            "2.0.0-rc.1",
            "v1",
            "1.5.0",
            "2.0.0",
            "2.0.0-rc.2",
            "2.0.0-alpha",
        ];
        expect([...versions].sort(compareVersionsDescending)).toEqual([
            "2.0.0",
            "2.0.0-rc.2",
            "2.0.0-rc.1",
            "2.0.0-alpha",
            "1.10.0",
            "1.5.0",
            "v1.2.2",
            "v1",
            "abc1234",
        ]);
    });

    it("ties versions that differ only in a v prefix or build metadata", () => {
        expect(compareVersionsDescending("v1.2.4", "1.2.4")).toBe(0);
        expect(compareVersionsDescending("v1.0.1+20abeb6", "1.0.1")).toBe(0);
    });
});

describe("version ranges", () => {
    const versions = ["1.5.0", "1.4.0", "v1.3.2", "v1.2.4", "1.2.4", "abc1234"];
    const runs = versions.map((pipelineVersion) => ({ pipelineVersion, codebase: pipelineVersion }));
    const matching = (filter) => applyFilter(runs, filter).map((run) => run.pipelineVersion);

    it.each([
        ["<1.5", ["1.4.0", "v1.3.2", "v1.2.4", "1.2.4"]],
        ["<=1.4", ["1.4.0", "v1.3.2", "v1.2.4", "1.2.4"]],
        [">v1.3.2", ["1.5.0", "1.4.0"]],
        [">=1.3, <1.5", ["1.4.0", "v1.3.2"]],
        ["=1.2.4", ["v1.2.4", "1.2.4"]],
        ["1.2.4", ["1.2.4"]],
        ["v1.2.4, <1.3", ["v1.2.4"]],
    ])("version:%s", (expression, expected) => {
        expect(matching({ pipelineVersion: expression })).toEqual(expected);
        expect(matching({ dandiCodebaseVersion: expression })).toEqual(expected);
    });

    it("combines ranges, keeps the last exact value, and reports a malformed range", () => {
        const { params, problems } = searchTermsToParams(
            parseSearchTerms("version:>=1.3 version:1.2.4 version:<1.5 version:1.4.0 codebase:<abc")
        );
        expect(params).toEqual({ pipelineVersion: "1.4.0, >=1.3, <1.5" });
        expect(problems).toEqual([
            "Of several exact version: values, only the last is used.",
            "Write codebase ranges like codebase:>=0.4 or codebase:<1.0.0.",
        ]);
    });

    it("reads a range back as its terms", () => {
        expect(filterToSearchText({ pipelineVersion: ">=1.3, <1.5" })).toBe("version:>=1.3 version:<1.5");
    });

    it("applies a range while typing once it is complete", () => {
        expect(liveSearchText("version:<1.5", 12, runs)).toBe("version:<1.5");
        expect(liveSearchText("version:<1.", 11, runs)).toBe("");
        expect(liveSearchText("version:<", 9, runs)).toBe("");
    });
});

describe("liveSearchText", () => {
    const runs = [{ pipelineName: "aind+ephys", pipelineVersion: "1.5.0", status: "failed" }];

    it.each([
        ["keeps finished keyed terms", "pipeline:aind-ephys version:1.5.0", "pipeline:aind-ephys version:1.5.0"],
        ["accepts a pipeline in either spelling", "pipeline:aind+ephys", "pipeline:aind+ephys"],
        ["drops a value no job has yet", "pipeline:aind version:1.5", ""],
        ["drops a key still awaiting its value", "status:", ""],
        ["drops an invalid size", "size:>", ""],
        ["keeps a valid size", "size:>1", "size:>1"],
        ["holds a word at the caret that may become a key", "status:failed vers", "status:failed"],
        ["applies free text that can't become a key", "status:failed 1.5", "status:failed 1.5"],
        ["applies a key-like word once the caret has moved on", "vers status:failed", "vers status:failed"],
    ])("%s", (_, text, expected) => {
        expect(liveSearchText(text, text.length, runs)).toBe(expected);
    });
});

describe("pipeline and free-text filters", () => {
    const runs = [
        {
            jobId: "job-aaa",
            dandisetId: "000363",
            subject: "mouse1",
            pipelineName: "aind+ephys",
            pipelineVersion: "v1.2.4",
            status: "success",
        },
        {
            jobId: "job-bbb",
            dandisetId: "000409",
            subject: "mouse2",
            pipelineName: "lfp",
            pipelineVersion: "v0.1.0",
            status: "failed",
        },
    ];

    it("filters by pipeline, whichever way its name is spelled", () => {
        expect(applyFilter(runs, { pipeline: "lfp" })).toEqual([runs[1]]);
        expect(applyFilter(runs, { pipeline: "aind-ephys" })).toEqual([runs[0]]);
        expect(applyFilter(runs, { pipeline: "aind+ephys" })).toEqual([runs[0]]);
        expect(applyFilter(runs, { pipeline: "other" })).toEqual([]);
    });

    it("matches every free-text word against a job's identifying fields", () => {
        expect(applyFilter(runs, { text: "MOUSE" })).toEqual(runs);
        expect(applyFilter(runs, { text: "mouse 000409" })).toEqual([runs[1]]);
        expect(applyFilter(runs, { text: "job-aaa aind-ephys" })).toEqual([runs[0]]);
        expect(applyFilter(runs, { text: '"v0.1"' })).toEqual([runs[1]]);
        expect(applyFilter(runs, { text: "mouse3" })).toEqual([]);
    });

    it.each([
        ["a job but not its -2 sibling", "job-260704f5e850", ["job-260704f5e850"]],
        ["the sibling alone", "job-260704f5e850-2", ["job-260704f5e850-2"]],
        ["nothing for part of an ID", "job-260704", []],
        ["every job for an empty ID", "", ["job-260704f5e850", "job-260704f5e850-2", null]],
    ])("filters by job ID exactly: %s", (_label, jobId, expected) => {
        const siblings = [{ jobId: "job-260704f5e850" }, { jobId: "job-260704f5e850-2" }, { jobId: null }];
        expect(applyFilter(siblings, { jobId }).map((run) => run.jobId)).toEqual(expected);
    });

    it("displays pipeline names with hyphens", () => {
        expect(pipelineDisplayName("aind+ephys")).toBe("aind-ephys");
        expect(pipelineDisplayName(null)).toBe("");
    });
});

describe("job card tags", () => {
    const run = {
        status: "success",
        attempt: 1,
        tasks: [],
        generatedBy: [],
        logFiles: [],
        outputPaths: {},
        path: "derivatives/dandiset-001697/sub-A/pipeline-aind+ephys/job-1",
        dandisetId: "001697",
        subject: "A",
        session: null,
        pipelineName: "aind+ephys",
        pipelineVersion: "v1",
        paramsProfile: "fast",
        configHash: "abc",
        jobId: "job-1",
    };

    afterEach(() => window.history.replaceState(null, "", "/"));

    it("tags each job card with its pipeline, in both layouts", () => {
        for (const html of [renderFlatList([run]), renderDandisets([run])]) {
            const container = document.createElement("div");
            container.innerHTML = html;
            const tag = container.querySelector(".run-entry .run-tag");
            expect(tag).not.toBeNull();
            expect(tag.className).toContain("run-tag-pipeline-aind-ephys");
            expect(tag.querySelector(".run-tag-key").textContent).toBe("pipeline");
            expect(tag.querySelector(".run-tag-value").textContent).toBe("aind-ephys");
        }
    });

    it("links a tag to the current search with its pipeline term toggled", () => {
        window.history.replaceState(
            null,
            "",
            "/?view=dashboard&layout=flat&sort=created_at&sortDir=desc&status=failed"
        );
        const inactive = document.createElement("div");
        inactive.innerHTML = renderRunTags(run);
        const href = inactive.querySelector(".run-tag").getAttribute("href");
        expect(new URLSearchParams(href.slice(1)).get("pipeline")).toBe("aind-ephys");
        expect(new URLSearchParams(href.slice(1)).get("status")).toBe("failed");
        expect(inactive.querySelector(".run-tag").classList.contains("run-tag-active")).toBe(false);

        window.history.replaceState(null, "", `/${href}`);
        const active = document.createElement("div");
        active.innerHTML = renderRunTags(run);
        const tag = active.querySelector(".run-tag");
        expect(tag.classList.contains("run-tag-active")).toBe(true);
        expect(tag.getAttribute("title")).toBe("Stop filtering by pipeline:aind-ephys");
        const offHref = new URLSearchParams(tag.getAttribute("href").slice(1));
        expect(offHref.get("pipeline")).toBeNull();
        expect(offHref.get("status")).toBe("failed");
    });

    it("leaves jobs without a pipeline untagged", () => {
        expect(renderRunTags({ ...run, pipelineName: null })).toBe("");
    });
});

describe("job links", () => {
    const run = {
        status: "success",
        tasks: [],
        generatedBy: [],
        logFiles: [],
        outputPaths: {},
        path: "derivatives/dandiset-001697/sub-A/pipeline-aind+ephys/job-260704f5e850",
        dandisetId: "001697",
        subject: "A",
        session: null,
        pipelineName: "aind+ephys",
        pipelineVersion: "v1",
        paramsProfile: "fast",
        jobId: "job-260704f5e850",
    };
    const identityOf = (html) => {
        const container = document.createElement("div");
        container.innerHTML = html;
        return container.querySelector(".run-entry .run-attempt");
    };

    afterEach(() => window.history.replaceState(null, "", "/"));

    describe.each([
        ["flat", (item) => renderFlatList([item])],
        ["tree", (item) => renderDandisets([item])],
    ])("on a card in the %s layout", (layout, render) => {
        it("link the job ID to that job alone, dropping the current search", () => {
            window.history.replaceState(null, "", `/?layout=${layout}&sort=created_at&sortDir=asc&status=success&q=A`);
            const link = identityOf(render(run)).querySelector("a");
            expect(link.textContent.replace("\u00a0", " ")).toBe("Job job-260704f5e850");
            expect(link.getAttribute("href")).toBe(
                `?layout=${layout}&sort=created_at&sortDir=asc&job=job-260704f5e850`
            );
        });

        it("keep pointing at the job once it is the one shown", () => {
            const search = `?layout=${layout}&sort=created_at&sortDir=asc&job=job-260704f5e850`;
            window.history.replaceState(null, "", `/${search}`);
            expect(identityOf(render(run)).querySelector("a").getAttribute("href")).toBe(search);
        });

        it("escape the job ID", () => {
            const jobId = 'job-"><img src=x>&view=status';
            const link = identityOf(render({ ...run, jobId })).querySelector("a");
            expect(link.textContent.replace("\u00a0", " ")).toBe(`Job ${jobId}`);
            expect(link.children).toHaveLength(0);
            expect(new URLSearchParams(link.getAttribute("href")).get("job")).toBe(jobId);
        });

        it("are left out for a run without a job ID", () => {
            const identity = identityOf(render({ ...run, jobId: null, attempt: 2 }));
            expect(identity.textContent.replace("\u00a0", " ")).toBe("Attempt 2");
            expect(identity.querySelector("a")).toBeNull();
        });
    });

    it("leave the job term in place in the card's tag links", () => {
        window.history.replaceState(null, "", "/?view=dashboard&layout=flat&job=job-260704f5e850");
        const host = document.createElement("div");
        host.innerHTML = renderRunTags(run);
        const params = new URLSearchParams(host.querySelector(".run-tag-pipeline").getAttribute("href"));
        expect(params.get("pipeline")).toBe("aind-ephys");
        expect(params.get("job")).toBe("job-260704f5e850");
    });
});

describe("renderFlatList", () => {
    const baseRun = {
        status: "success",
        attempt: 1,
        runDate: null,
        tasks: [],
        generatedBy: [],
        vizData: null,
        hasLogs: false,
        hasCode: true,
        hasOutput: true,
        logFiles: [],
        outputPaths: {},
        path: "derivatives/dandiset-001697/sub-A/ses-S1/pipeline-ephys/version-v1/params-fast_config-abc_attempt-1",
        dandiPath: "sourcedata/sub-A/ses-S1/sub-A_ses-S1_ecephys.nwb",
        dandisetId: "001697",
        subject: "A",
        session: "S1",
        pipelineName: "ephys",
        pipelineVersion: "v1",
        paramsProfile: "fast",
        configHash: "abc",
        assetId: null,
        inSourcedata: false,
        failureStep: null,
        assetSizeBytes: 1024,
    };

    it("wraps runs in a flat-list container", () => {
        const html = renderFlatList([baseRun]);
        expect(html).toContain('class="flat-list"');
    });

    it.each([
        ["desc", ["B", "A"]],
        ["asc", ["A", "B"]],
    ])("orders runs by creation time in the %s direction", (sortDirection, expectedSubjects) => {
        const newerRun = { ...baseRun, path: `${baseRun.path}-newer`, createdAt: "2026-05-20T09:15:00Z", subject: "B" };
        const olderRun = { ...baseRun, path: `${baseRun.path}-older`, createdAt: "2026-05-19T09:15:00Z", subject: "A" };

        const sortedRuns = sortRuns([olderRun, newerRun], "created_at", sortDirection);
        expect(sortedRuns.map((run) => run.subject)).toEqual(expectedSubjects);
    });

    it("orders runs created at the same time by path, whatever their attempt numbers", () => {
        const createdAt = "2026-05-20T09:15:00Z";
        const firstPath = { ...baseRun, path: `${baseRun.path}-a`, createdAt, attempt: 1, subject: "A" };
        const secondPath = { ...baseRun, path: `${baseRun.path}-b`, createdAt, attempt: 2, subject: "B" };
        const thirdPath = { ...baseRun, path: `${baseRun.path}-c`, createdAt, attempt: 1, subject: "C" };

        const sortedRuns = sortRuns([secondPath, thirdPath, firstPath], "created_at", "asc");
        expect(sortedRuns.map((run) => run.subject)).toEqual(["A", "B", "C"]);
    });

    it("sorts runs by dandiset ID when requested", () => {
        const higherIdRun = {
            ...baseRun,
            path: `${baseRun.path}-higher`,
            dandisetId: "001698",
            subject: "B",
        };
        const lowerIdRun = {
            ...baseRun,
            path: `${baseRun.path}-lower`,
            dandisetId: "000233",
            subject: "A",
        };

        const sortedRuns = sortRuns([higherIdRun, lowerIdRun], "dandiset_id", "asc");
        expect(sortedRuns.map((run) => run.dandisetId)).toEqual(["000233", "001698"]);
    });

    it("includes dandiset ID in each flat run entry", () => {
        const html = renderFlatList([baseRun]);
        expect(html).toContain("001697");
    });

    it("includes full dandi_path in each flat run entry", () => {
        const html = renderFlatList([baseRun]);
        expect(html).toContain("Path:");
        expect(html).toContain("sourcedata/sub-A/ses-S1/sub-A_ses-S1_ecephys.nwb");
    });

    it("falls back to subject path in flat run entry when dandi_path is absent", () => {
        const run = { ...baseRun, dandiPath: null };
        const html = renderFlatList([run]);
        expect(html).toContain("Path:");
        expect(html).toContain("sub-A");
    });

    it("uses dandi_path directory for flat run link location", () => {
        const html = renderFlatList([baseRun]);
        expect(html).toContain("location=sourcedata%2Fsub-A%2Fses-S1");
    });

    it("renders run date on a separate flat context line", () => {
        const run = { ...baseRun, runDate: "2026-05-29T00:43:50.005026-04:00" };
        const html = renderFlatList([run]);
        expect(html).toContain("flat-ctx-date");
        expect(html).toContain("flat-ctx-break");
        expect(html).not.toContain('class="run-date"');
    });

    it("omits pipeline/version context from flat run header", () => {
        const html = renderFlatList([baseRun]);
        expect(html).not.toContain("flat-ctx-pipeline");
    });

    it("includes params profile in each flat run entry", () => {
        const html = renderFlatList([baseRun]);
        expect(html).toContain("Params:");
        expect(html).toContain("fast");
    });

    it("aliases known params hash to explicit registry name with source link", async () => {
        await loadFixtureRegistries();
        const run = { ...baseRun, paramsProfile: "4af6a25" };
        const html = renderFlatList([run]);
        expect(html).toContain("Params:");
        expect(html).toContain(">deterministic<");
        expect(html).toContain(
            'href="https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/params/name-deterministic.json"'
        );
    });

    it("aliases known config hash to explicit registry name with source link", async () => {
        await loadFixtureRegistries();
        const run = { ...baseRun, configHash: "0d4bf36" };
        const html = renderFlatList([run]);
        const container = document.createElement("div");
        container.innerHTML = html;

        const configLink = [...container.querySelectorAll(".flat-ctx-text .src-link")].find(
            (link) => link.textContent === "v1"
        );

        expect(container.textContent).toContain("Config:");
        expect(configLink).toBeTruthy();
        expect(configLink?.href).toMatch(
            /^https:\/\/github\.com\/dandi-compute\/dandi-compute-core\/blob\/main\/src\/dandi_compute_code\/aind_ephys_pipeline\/configs\/.+\.config$/
        );
    });

    it("shows attempt number", () => {
        const html = renderFlatList([baseRun]);
        expect(html).toContain("Attempt");
        expect(html).toContain("1");
    });

    it("shows the job id in place of an attempt number for job capsules", () => {
        const html = renderFlatList([{ ...baseRun, jobId: "job-26070830b5ff", attempt: null }]);
        const container = document.createElement("div");
        container.innerHTML = html;

        expect(container.querySelector(".run-attempt")?.textContent).toBe("Job job-26070830b5ff");
        expect(html).not.toContain("Attempt&nbsp;null");
    });

    it("shows bytes in each flat run entry when available", () => {
        const html = renderFlatList([baseRun]);
        expect(html).toContain("Asset size:");
        expect(html).toContain("1.02 KB");
    });

    it("renders multiple runs", () => {
        const run2 = { ...baseRun, dandisetId: "000233", subject: "B", attempt: 2 };
        const html = renderFlatList([baseRun, run2]);
        expect(html).toContain("001697");
        expect(html).toContain("000233");
    });

    it("applies correct status class for success", () => {
        const html = renderFlatList([baseRun]);
        expect(html).toContain("status-success");
    });

    it("applies correct status class for failed", () => {
        const run = { ...baseRun, status: "failed" };
        const html = renderFlatList([run]);
        expect(html).toContain("status-failed");
    });

    it("applies correct status class and label for running", () => {
        const run = { ...baseRun, status: "running" };
        const html = renderFlatList([run]);
        expect(html).toContain("status-running");
        expect(html).toContain("▶ Running");
    });

    it("includes slurm log button in Logs section when logFiles is provided", () => {
        const run = {
            ...baseRun,
            hasLogs: true,
            logFiles: ["job-14240507_slurm.log"],
            outputPaths: {
                [`${baseRun.path}/logs/job-14240507_slurm.log`]: "abcdef123456",
            },
        };
        const html = runSectionRenderers(run).logs();
        expect(html).toContain("SLURM Job Log");
        expect(html).toContain('data-log-url="https://dandiarchive.s3.amazonaws.com/blobs/abc/def/abcdef123456"');
    });

    it("shows slurm log button even when hasLogs is false (slurm started before nextflow logs written)", () => {
        const run = {
            ...baseRun,
            hasLogs: false,
            logFiles: ["job-14240507_slurm.log"],
            outputPaths: {
                [`${baseRun.path}/logs/job-14240507_slurm.log`]: "abcdef123456",
            },
        };
        const html = runSectionRenderers(run).logs();
        expect(html).toContain("SLURM Job Log");
        expect(html).toContain('data-log-url="https://dandiarchive.s3.amazonaws.com/blobs/abc/def/abcdef123456"');
        expect(html).not.toContain("Nextflow Log");
    });

    it("renders Nextflow log buttons when logFiles includes nextflow.log", () => {
        const run = {
            ...baseRun,
            hasLogs: true,
            logFiles: ["nextflow.log"],
            outputPaths: {
                [`${baseRun.path}/logs/nextflow.log`]: "abcdef123456",
            },
        };
        const html = runSectionRenderers(run).logs();
        expect(html).toContain("Nextflow Log");
        expect(html).toContain('data-log-url="https://dandiarchive.s3.amazonaws.com/blobs/abc/def/abcdef123456"');
        expect(html).not.toContain("SLURM Job Log");
    });

    it("shows no Logs section when hasLogs is false and logFiles is empty", () => {
        const run = { ...baseRun, hasLogs: false, logFiles: [] };
        const html = renderFlatList([run]);
        expect(html).not.toContain("run-section-title");
    });
});

describe("renderDandisets", () => {
    it("lists jobs directly under a session without version/config nested groups", () => {
        const run1 = {
            status: "success",
            attempt: 1,
            runDate: null,
            tasks: [],
            generatedBy: [],
            vizData: null,
            hasLogs: false,
            hasOutput: true,
            hasCode: true,
            path: "derivatives/dandiset-001697/sub-A/ses-S1/pipeline-ephys/version-v1/params-fast_config-abc_attempt-1",
            dandisetId: "001697",
            subject: "A",
            session: "S1",
            pipelineName: "ephys",
            pipelineVersion: "v1",
            paramsProfile: "fast",
            configHash: "abc",
            assetId: null,
            inSourcedata: false,
            failureStep: null,
            assetSizeBytes: 1024,
        };
        const run2 = {
            ...run1,
            status: "failed",
            attempt: 2,
            path: "derivatives/dandiset-001697/sub-A/ses-S1/pipeline-spike/version-v2/params-slow_config-def_attempt-2",
            pipelineName: "spike",
            pipelineVersion: "v2",
            paramsProfile: "slow",
            configHash: "def",
            assetSizeBytes: 2048,
        };

        const html = renderDandisets([run1, run2]);
        expect(html).toContain("2&nbsp;jobs");
        expect(html).toContain("DATA PROCESSED:");
        expect(html).toContain("Asset size:");
        expect(html).toContain("3.07 KB");
        expect(html).not.toContain("pipeline-version-group");
        expect(html).not.toContain("params-group");
        expect((html.match(/class="run-entry status-/g) || []).length).toBe(2);
    });

    it("counts running and stalled runs in group badges instead of lumping them into unknown", () => {
        const base = {
            attempt: 1,
            runDate: null,
            tasks: [],
            generatedBy: [],
            vizData: null,
            hasLogs: false,
            hasOutput: false,
            hasCode: true,
            dandisetId: "000696",
            subject: "TR15-512ch",
            session: "S1",
            pipelineName: "ephys",
            pipelineVersion: "v1",
            paramsProfile: "fast",
            configHash: "abc",
            assetId: null,
            inSourcedata: false,
            failureStep: null,
        };
        const running = {
            ...base,
            status: "running",
            createdAt: new Date().toISOString(),
            path: "derivatives/dandiset-000696/sub-TR15-512ch/ses-S1/pipeline-ephys/version-v1/params-fast_config-abc_attempt-1",
        };
        const stalled = {
            ...base,
            status: "running",
            createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
            path: "derivatives/dandiset-000696/sub-TR15-512ch/ses-S2/pipeline-ephys/version-v1/params-fast_config-abc_attempt-1",
            session: "S2",
        };

        const html = renderDandisets([running, stalled]);
        expect(html).toContain("gbadge-running");
        expect(html).toContain("1 running run");
        expect(html).toContain("gbadge-stalled");
        expect(html).toContain("1 stalled run");
        expect(html).not.toContain("gbadge-unknown");
        expect(html).not.toContain("unknown run");
    });

    it("orders group badges running → queued → stalled → success, failures furthest right", () => {
        const base = {
            attempt: 1,
            runDate: null,
            tasks: [],
            generatedBy: [],
            vizData: null,
            hasLogs: false,
            hasOutput: false,
            hasCode: true,
            dandisetId: "000696",
            subject: "A",
            session: "S1",
            pipelineName: "ephys",
            pipelineVersion: "v1",
            paramsProfile: "fast",
            configHash: "abc",
            assetId: null,
            inSourcedata: false,
            failureStep: null,
        };
        const runs = [
            { ...base, status: "success", hasOutput: true, session: "S1" },
            { ...base, status: "failed", session: "S2" },
            { ...base, status: "queued", session: "S3" },
            { ...base, status: "running", createdAt: new Date().toISOString(), session: "S4" },
            {
                ...base,
                status: "running",
                createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
                session: "S5",
            },
        ].map((run, i) => ({
            ...run,
            path: `derivatives/dandiset-000696/sub-A/ses-S${i + 1}/pipeline-ephys/version-v1/params-fast_config-abc_attempt-1`,
        }));

        const html = renderDandisets(runs);
        const order = ["gbadge-running", "gbadge-queued", "gbadge-stalled", "gbadge-success", "gbadge-failed"].map(
            (cls) => html.indexOf(cls)
        );
        expect(order.every((idx) => idx !== -1)).toBe(true);
        expect([...order].sort((a, b) => a - b)).toEqual(order);
    });

    it("orders tree groups by dandiset ID when that sort mode is selected", () => {
        document.body.innerHTML = '<div id="layout-bar"></div><div id="runs"></div>';
        initLayoutToggle();
        document.querySelector("[data-sort-direction]").click();
        const select = document.querySelector("[data-sort-mode]");
        select.value = "dandiset_id";
        select.dispatchEvent(new Event("change", { bubbles: true }));

        const lowerIdRun = {
            status: "success",
            attempt: 1,
            runDate: "2026-05-19T09:15:00Z",
            createdAt: "2026-05-19T09:15:00Z",
            tasks: [],
            generatedBy: [],
            vizData: null,
            hasLogs: false,
            hasCode: true,
            hasOutput: true,
            logFiles: [],
            outputPaths: {},
            path: "derivatives/dandiset-000233/sub-A/ses-S1/pipeline-ephys/version-v1/params-fast_config-abc_attempt-1",
            dandiPath: "sourcedata/sub-A/ses-S1/sub-A_ses-S1_ecephys.nwb",
            dandisetId: "000233",
            subject: "A",
            session: "S1",
            pipelineName: "ephys",
            pipelineVersion: "v1",
            paramsProfile: "fast",
            configHash: "abc",
            assetId: null,
            inSourcedata: false,
            failureStep: null,
            assetSizeBytes: 1024,
        };
        const higherIdRun = {
            ...lowerIdRun,
            path: "derivatives/dandiset-001697/sub-B/ses-S2/pipeline-ephys/version-v1/params-fast_config-abc_attempt-1",
            dandisetId: "001697",
            subject: "B",
            session: "S2",
            runDate: "2026-05-20T09:15:00Z",
            createdAt: "2026-05-20T09:15:00Z",
        };

        const html = renderDandisets([higherIdRun, lowerIdRun]);
        expect(html.indexOf("Dandiset&nbsp;000233")).toBeLessThan(html.indexOf("Dandiset&nbsp;001697"));

        const resetSelect = document.querySelector("[data-sort-mode]");
        resetSelect.value = "created_at";
        resetSelect.dispatchEvent(new Event("change", { bubbles: true }));
        document.querySelector("[data-sort-direction]").click();
    });
});

describe("renderParamsGroup", () => {
    it("aliases params and config hashes to explicit registry names with source links", async () => {
        await loadFixtureRegistries();
        const html = renderParamsGroup("4af6a25", "0d4bf36", []);
        expect(html).toContain(">deterministic<");
        expect(html).toContain(">v1<");
        expect(html).toContain(
            'href="https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/params/name-deterministic.json"'
        );
        expect(html).toContain(
            'href="https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/configs/name-mit+engaging_revision-1.config"'
        );
    });
});

describe("renderRegistryLink", () => {
    it("falls back to escaped hash display for unknown entries", () => {
        expect(renderRegistryLink("Params", '<script>alert("xss")</script>', [], "params")).toBe(
            "Params:&nbsp;&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;"
        );
    });
});

describe("diff page helpers", () => {
    it("builds GitHub compare URLs and summaries from expanded pipeline commit refs", async () => {
        const originalFetch = global.fetch;
        try {
            global.fetch = vi
                .fn()
                .mockResolvedValueOnce(
                    new Response(JSON.stringify({ sha: "20abeb66850ec6ce0127c1489c22bd949d9bb642" }), {
                        status: 200,
                        headers: { "Content-Type": "application/json" },
                    })
                )
                .mockResolvedValueOnce(
                    new Response(JSON.stringify({ sha: "b268fd207886905b40a956e7f6a839884ce9835f" }), {
                        status: 200,
                        headers: { "Content-Type": "application/json" },
                    })
                )
                .mockResolvedValueOnce(
                    new Response(
                        JSON.stringify({
                            ahead_by: 1,
                            behind_by: 0,
                            total_commits: 1,
                            commits: [
                                {
                                    sha: "b268fd207886905b40a956e7f6a839884ce9835f",
                                    commit: { message: "Minor 1.1.1 release (#102)" },
                                },
                            ],
                            files: [{ filename: "pyproject.toml", status: "modified" }],
                        }),
                        {
                            status: 200,
                            headers: { "Content-Type": "application/json" },
                        }
                    )
                );

            const pairs = await buildPipelineDiffPairs([
                { pipelineName: "aind+ephys", pipelineVersion: "v1.0.1+20abeb6" },
                { pipelineName: "aind+ephys", pipelineVersion: "v1.0.1+20abeb6" },
                { pipelineName: "aind+ephys", pipelineVersion: "v1.1.1+b268fd2+5d20fd2" },
            ]);

            expect(pairs).toEqual([
                {
                    pipelineName: "aind+ephys",
                    baseVersion: "v1.0.1+20abeb6",
                    headVersion: "v1.1.1+b268fd2+5d20fd2",
                    compareUrl:
                        "https://github.com/AllenNeuralDynamics/aind-ephys-pipeline/compare/20abeb66850ec6ce0127c1489c22bd949d9bb642...b268fd207886905b40a956e7f6a839884ce9835f",
                    modalHtml: expect.stringContaining("Pipeline version"),
                },
            ]);
            expect(pairs[0].modalHtml).toContain("Minor 1.1.1 release (#102)");
            expect(pairs[0].modalHtml).toContain('<th scope="col">v1.0.1-20abeb6</th>');
            expect(pairs[0].modalHtml).toContain('<th scope="col">v1.1.1-b268fd2-5d20fd2</th>');

            expect(global.fetch).toHaveBeenCalledTimes(3);
        } finally {
            global.fetch = originalFetch;
        }
    });

    it("omits pipeline compares when version suffixes resolve to the same pipeline commit", async () => {
        const originalFetch = global.fetch;
        try {
            global.fetch = vi.fn().mockResolvedValue(
                new Response(JSON.stringify({ sha: "b268fd207886905b40a956e7f6a839884ce9835f" }), {
                    status: 200,
                    headers: { "Content-Type": "application/json" },
                })
            );

            const pairs = await buildPipelineDiffPairs([
                { pipelineName: "aind+ephys", pipelineVersion: "v1.1.1+b268fd2" },
                { pipelineName: "aind+ephys", pipelineVersion: "v1.1.1+b268fd2+3fac55c" },
            ]);

            expect(pairs).toEqual([]);
        } finally {
            global.fetch = originalFetch;
        }
    });

    it("lists unique pipeline entries in sorted order", () => {
        expect(
            uniquePipelineEntries([
                { pipelineName: "aind+ephys", pipelineVersion: "v1.1.0+def5678" },
                { pipelineName: "aind+ephys", pipelineVersion: "v1.0.0+abc1234" },
                { pipelineName: "aind+ephys", pipelineVersion: "v1.0.0+abc1234" },
            ])
        ).toEqual([
            { key: "v1.0.0+abc1234", pipelineName: "aind+ephys", pipelineVersion: "v1.0.0+abc1234" },
            { key: "v1.1.0+def5678", pipelineName: "aind+ephys", pipelineVersion: "v1.1.0+def5678" },
        ]);
    });

    it("handles empty and single-entry pipeline grids", () => {
        expect(uniquePipelineEntries([])).toEqual([]);
        expect(uniquePipelineEntries([{ pipelineName: "aind+ephys", pipelineVersion: "v1.0.0+abc1234" }])).toEqual([
            { key: "v1.0.0+abc1234", pipelineName: "aind+ephys", pipelineVersion: "v1.0.0+abc1234" },
        ]);
    });

    it("collects nested JSON differences with stable paths", () => {
        expect(
            collectJsonDiffs(
                { sorter: { detect_sign: false }, streams: ["ap"] },
                { sorter: { detect_sign: true }, streams: ["ap", "lf"] }
            )
        ).toEqual([
            { path: "sorter.detect_sign", left: false, right: true },
            { path: "streams.1", left: undefined, right: "lf" },
        ]);
    });

    it("expands config text diffs to include a +/- 3 line context window", () => {
        expect(
            collectTextDiffs(
                ["line 1", "line 2", "line 3", "line 4", "line 5", "line 6", "line 7", "line 8"].join("\n"),
                ["line 1", "line 2", "line 3", "line 4 changed", "line 5", "line 6", "line 7", "line 8"].join("\n")
            )
        ).toEqual([
            {
                path: "lines 1-7",
                left: [
                    "1   line 1",
                    "2   line 2",
                    "3   line 3",
                    "4 - line 4",
                    "5   line 5",
                    "6   line 6",
                    "7   line 7",
                ].join("\n"),
                right: [
                    "1   line 1",
                    "2   line 2",
                    "3   line 3",
                    "4 + line 4 changed",
                    "5   line 5",
                    "6   line 6",
                    "7   line 7",
                ].join("\n"),
            },
        ]);
    });

    it("handles context windows at boundaries and across multiple changes", () => {
        expect(
            collectTextDiffs(
                ["line 1", "line 2", "line 3", "line 4", "line 5"].join("\n"),
                ["line 1 changed", "line 2", "line 3", "line 4", "line 5 changed"].join("\n")
            )
        ).toEqual([
            {
                path: "lines 1-5",
                left: ["1 - line 1", "2   line 2", "3   line 3", "4   line 4", "5 - line 5"].join("\n"),
                right: ["1 + line 1 changed", "2   line 2", "3   line 3", "4   line 4", "5 + line 5 changed"].join(
                    "\n"
                ),
            },
        ]);
    });

    it("renders pipeline compare links and params diff summaries", () => {
        const html = renderDiffPage({
            pipelineEntries: [
                { key: "v1.0.0+abc1234", pipelineName: "aind+ephys", pipelineVersion: "v1.0.0+abc1234" },
                { key: "v1.1.0+def5678", pipelineName: "aind+ephys", pipelineVersion: "v1.1.0+def5678" },
                { key: "v1.2.0+fedcba9", pipelineName: "aind+ephys", pipelineVersion: "v1.2.0+fedcba9" },
            ],
            pipelinePairs: [
                {
                    pipelineName: "aind+ephys",
                    baseVersion: "v1.0.0+abc1234",
                    headVersion: "v1.1.0+def5678",
                    compareUrl: "https://github.com/CodyCBakerPhD/aind-ephys-pipeline/compare/abc1234...def5678",
                    modalHtml: "<p>1 commit · 1 file</p>",
                },
                {
                    pipelineName: "aind+ephys",
                    baseVersion: "v1.0.0+abc1234",
                    headVersion: "v1.2.0+fedcba9",
                    compareUrl: "https://github.com/CodyCBakerPhD/aind-ephys-pipeline/compare/abc1234...fedcba9",
                    modalHtml: "<p>2 commits · 2 files</p>",
                },
                {
                    pipelineName: "aind+ephys",
                    baseVersion: "v1.1.0+def5678",
                    headVersion: "v1.2.0+fedcba9",
                    compareUrl: "https://github.com/CodyCBakerPhD/aind-ephys-pipeline/compare/def5678...fedcba9",
                    modalHtml: "<p>1 commit · 1 file</p>",
                },
            ],
            pipelinePairMap: new Map([
                [
                    "v1.0.0+abc1234\x00v1.1.0+def5678",
                    {
                        compareUrl: "https://github.com/CodyCBakerPhD/aind-ephys-pipeline/compare/abc1234...def5678",
                        modalHtml: "<p>1 commit · 1 file</p>",
                    },
                ],
                [
                    "v1.0.0+abc1234\x00v1.2.0+fedcba9",
                    {
                        compareUrl: "https://github.com/CodyCBakerPhD/aind-ephys-pipeline/compare/abc1234...fedcba9",
                        modalHtml: "<p>2 commits · 2 files</p>",
                    },
                ],
                [
                    "v1.1.0+def5678\x00v1.2.0+fedcba9",
                    {
                        compareUrl: "https://github.com/CodyCBakerPhD/aind-ephys-pipeline/compare/def5678...fedcba9",
                        modalHtml: "<p>1 commit · 1 file</p>",
                    },
                ],
            ]),
            paramsEntries: [
                {
                    key: "deterministic",
                    alias: "deterministic",
                    sourceUrl:
                        "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/params/name-deterministic.json",
                },
                {
                    key: "original",
                    alias: "original",
                    sourceUrl:
                        "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/params/name-original.json",
                },
            ],
            paramsPairs: [
                {
                    baseAlias: "deterministic",
                    headAlias: "original",
                    baseSourceUrl:
                        "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/params/name-deterministic.json",
                    headSourceUrl:
                        "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/params/name-original.json",
                    changes: [{ path: "sorter.detect_sign", left: false, right: true }],
                },
            ],
            paramsPairMap: new Map([
                [
                    "deterministic\x00original",
                    {
                        baseAlias: "deterministic",
                        headAlias: "original",
                        changes: [{ path: "sorter.detect_sign", left: false, right: true }],
                    },
                ],
            ]),
        });

        expect(html).toContain("Pipeline GitHub compares");
        expect(html).toContain('class="diff-matrix"');
        expect(html).toContain('class="diff-section-banner"');
        expect(html).toContain('class="diff-cell-trigger"');
        expect(html).toContain("Registered params JSON diffs");
        expect(html).not.toContain("Quick links for pipeline GitHub comparisons");
        expect(html).toContain("View 1 change");
        expect(html).not.toContain('<details class="run-section" open>');
        expect(html).toContain('class="diff-matrix-cell diff-matrix-cell-empty"');
        expect(html).not.toContain('class="count-badge"');
        expect((html.match(/class="diff-matrix-col-header"/g) ?? []).length).toBe(3);

        document.body.innerHTML = html;
        const pipelineRows = document.querySelector(".diff-matrix").querySelectorAll("tbody tr");
        expect(pipelineRows[0].querySelectorAll(".diff-matrix-cell-empty")).toHaveLength(2);
        expect(pipelineRows[0].querySelectorAll(".diff-matrix-cell .diff-cell-trigger")).toHaveLength(0);
        expect(pipelineRows[1].querySelectorAll(".diff-matrix-cell-empty")).toHaveLength(1);
        expect(pipelineRows[1].querySelectorAll(".diff-matrix-cell .diff-cell-trigger")).toHaveLength(1);
        expect(pipelineRows[2].querySelectorAll(".diff-matrix-cell-empty")).toHaveLength(0);
        expect(pipelineRows[2].querySelectorAll(".diff-matrix-cell .diff-cell-trigger")).toHaveLength(2);
    });

    it("renders config diff summaries in a comparison matrix", () => {
        const html = renderDiffPage({
            pipelineEntries: [],
            pipelinePairs: [],
            pipelinePairMap: new Map(),
            paramsEntries: [],
            paramsPairs: [],
            paramsPairMap: new Map(),
            configEntries: [
                {
                    key: "v0",
                    alias: "v0",
                    sourceUrl:
                        "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/configs/name-mit+engaging_revision-0.config",
                },
                {
                    key: "v1",
                    alias: "v1",
                    sourceUrl:
                        "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/configs/name-mit+engaging_revision-1.config",
                },
            ],
            configPairs: [
                {
                    baseAlias: "v0",
                    headAlias: "v1",
                    baseSourceUrl:
                        "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/configs/name-mit+engaging_revision-0.config",
                    headSourceUrl:
                        "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/configs/name-mit+engaging_revision-1.config",
                    changes: [
                        {
                            path: "lines 22-26",
                            left: [
                                "22   process {",
                                "23       withName:foo {",
                                "24 -         cpus=4",
                                "25       }",
                                "26   }",
                            ].join("\n"),
                            right: [
                                "22   process {",
                                "23       withName:foo {",
                                "24 +         cpus=1",
                                "25       }",
                                "26   }",
                            ].join("\n"),
                        },
                    ],
                },
            ],
            configPairMap: new Map([
                [
                    "v0\x00v1",
                    {
                        baseAlias: "v0",
                        headAlias: "v1",
                        changes: [
                            {
                                path: "lines 22-26",
                                left: [
                                    "22   process {",
                                    "23       withName:foo {",
                                    "24 -         cpus=4",
                                    "25       }",
                                    "26   }",
                                ].join("\n"),
                                right: [
                                    "22   process {",
                                    "23       withName:foo {",
                                    "24 +         cpus=1",
                                    "25       }",
                                    "26   }",
                                ].join("\n"),
                            },
                        ],
                    },
                ],
            ]),
        });

        expect(html).toContain("Registered config diffs");
        expect(html).toContain("View 1 change");
        expect(html).toContain("No registered params files were found.");
    });

    it("renders every registered params key in the comparison grid", async () => {
        await loadFixtureRegistries();

        const paramsEntries = buildParamsCompareEntries();

        expect(paramsEntries).toEqual([
            {
                key: "default",
                alias: "default",
                path: "name-deterministic.json",
                sourceUrl:
                    "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/params/name-deterministic.json",
            },
            {
                key: "deterministic",
                alias: "deterministic",
                path: "name-deterministic.json",
                sourceUrl:
                    "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/params/name-deterministic.json",
            },
            {
                key: "original",
                alias: "original",
                path: "name-original.json",
                sourceUrl:
                    "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/params/name-original.json",
            },
        ]);

        document.body.innerHTML = renderDiffPage({
            pipelineEntries: [],
            pipelinePairs: [],
            pipelinePairMap: new Map(),
            paramsEntries,
            paramsPairs: [],
            paramsPairMap: new Map(),
            configEntries: [],
            configPairs: [],
            configPairMap: new Map(),
        });

        expect(document.querySelectorAll(".diff-matrix-col-header")).toHaveLength(2);
        expect(document.querySelectorAll(".diff-matrix-row-header")).toHaveLength(3);
        expect(document.body.textContent).toContain("default");
        expect(document.body.textContent).toContain("deterministic");
        expect(document.body.textContent).toContain("original");
    });
});

const LOG_MODAL_HTML = `
    <div id="log-modal" class="log-modal-overlay" hidden>
        <div class="log-modal-box" role="dialog" aria-modal="true" aria-labelledby="log-modal-title">
            <div class="log-modal-header">
                <span id="log-modal-title" class="log-modal-title"></span>
                <div class="log-modal-actions">
                    <a id="log-modal-external" href="#" class="log-modal-btn-external" target="_blank" rel="noopener"
                        >↗ Open</a
                    >
                    <button id="log-modal-share" hidden>🔗 Share link</button>
                    <button id="log-modal-close" class="log-modal-btn-close" aria-label="Close">✕</button>
                </div>
            </div>
            <div id="log-modal-body" class="log-modal-body"></div>
        </div>
    </div>
`;

describe("modal keyboard shortcuts", () => {
    const LOG_TEXT = "first log line\nsecond log line";
    const CTRL_A = { key: "a", code: "KeyA", ctrlKey: true };

    function press(init, target = document.body) {
        const evt = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
        target.dispatchEvent(evt);
        return evt;
    }

    function openLog() {
        openHtmlModal("nextflow.log", '<pre class="log-modal-text"></pre>');
        document.querySelector(".log-modal-text").textContent = LOG_TEXT;
    }

    beforeEach(() => {
        document.body.innerHTML = `
            <h1>Page behind the modal</h1>
            <input class="run-search-input" value="status:failed" />
            <div id="runs"></div>
            ${LOG_MODAL_HTML}
        `;
        window.getSelection().removeAllRanges();
        initModal();
    });

    it.each([
        ["Ctrl+A", CTRL_A],
        ["Cmd+A", { key: "a", code: "KeyA", metaKey: true }],
        ["Ctrl+A with Caps Lock on", { key: "A", code: "KeyA", ctrlKey: true }],
        ["Ctrl+A on a Cyrillic layout", { key: "ф", code: "KeyA", ctrlKey: true }],
        ["Ctrl+A on an AZERTY layout", { key: "a", code: "KeyQ", ctrlKey: true }],
    ])("selects only the open modal's content on %s", (_label, init) => {
        openLog();
        const evt = press(init);
        expect(evt.defaultPrevented).toBe(true);
        expect(window.getSelection().toString()).toBe(LOG_TEXT);
    });

    it.each([
        ["a plain A", { key: "a", code: "KeyA" }],
        ["Ctrl+Shift+A", { ...CTRL_A, shiftKey: true }],
        ["AltGr+A", { ...CTRL_A, altKey: true }],
        ["Ctrl+Q on an AZERTY layout", { key: "q", code: "KeyA", ctrlKey: true }],
        ["Ctrl+C", { key: "c", code: "KeyC", ctrlKey: true }],
    ])("leaves %s to the browser", (_label, init) => {
        openLog();
        const evt = press(init);
        expect(evt.defaultPrevented).toBe(false);
        expect(window.getSelection().toString()).toBe("");
    });

    it("leaves Ctrl+A to the browser while no modal is open", () => {
        const evt = press(CTRL_A);
        expect(evt.defaultPrevented).toBe(false);
        expect(window.getSelection().rangeCount).toBe(0);
    });

    it("selects the modal's content, and takes focus from a field left focused behind it", () => {
        openLog();
        const searchInput = document.querySelector(".run-search-input");
        searchInput.focus();
        const evt = press(CTRL_A, searchInput);
        expect(evt.defaultPrevented).toBe(true);
        expect(window.getSelection().toString()).toBe(LOG_TEXT);
        expect(document.activeElement).not.toBe(searchInput);
    });

    it("selects the rows of a log shown as a table", () => {
        openHtmlModal("Task Trace", "<table><tr><th>name</th></tr><tr><td>preprocessing</td></tr></table>");
        press(CTRL_A);
        const selected = window.getSelection().toString();
        expect(selected).toContain("name");
        expect(selected).toContain("preprocessing");
        expect(selected).not.toContain("Page behind the modal");
    });

    it("closes the modal on Escape", () => {
        openLog();
        press({ key: "Escape" });
        expect(document.getElementById("log-modal").hidden).toBe(true);
    });
});

describe("diff modal interactions", () => {
    beforeEach(() => {
        document.body.innerHTML = `
            <div id="runs"></div>
            ${LOG_MODAL_HTML}
        `;
    });

    it("opens diff cell content inside the shared modal", () => {
        document.getElementById("runs").innerHTML = renderDiffPage({
            pipelineEntries: [
                { key: "v1.0.0+abc1234", pipelineName: "aind+ephys", pipelineVersion: "v1.0.0+abc1234" },
                { key: "v1.1.0+def5678", pipelineName: "aind+ephys", pipelineVersion: "v1.1.0+def5678" },
            ],
            pipelinePairs: [
                {
                    pipelineName: "aind+ephys",
                    baseVersion: "v1.0.0+abc1234",
                    headVersion: "v1.1.0+def5678",
                    compareUrl: "https://github.com/CodyCBakerPhD/aind-ephys-pipeline/compare/abc1234...def5678",
                    modalHtml: "<p>1 commit · 1 file</p>",
                },
            ],
            pipelinePairMap: new Map([
                [
                    "v1.0.0+abc1234\x00v1.1.0+def5678",
                    {
                        compareUrl: "https://github.com/CodyCBakerPhD/aind-ephys-pipeline/compare/abc1234...def5678",
                        modalHtml: "<p>1 commit · 1 file</p>",
                    },
                ],
            ]),
            paramsEntries: [
                {
                    key: "deterministic",
                    alias: "deterministic",
                    sourceUrl:
                        "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/params/name-deterministic.json",
                },
                {
                    key: "original",
                    alias: "original",
                    sourceUrl:
                        "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/params/name-original.json",
                },
            ],
            paramsPairs: [
                {
                    baseAlias: "deterministic",
                    headAlias: "original",
                    baseSourceUrl:
                        "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/params/name-deterministic.json",
                    headSourceUrl:
                        "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/params/name-original.json",
                    changes: [{ path: "sorter.detect_sign", left: false, right: true }],
                },
            ],
            paramsPairMap: new Map([
                [
                    "deterministic\x00original",
                    {
                        baseAlias: "deterministic",
                        headAlias: "original",
                        changes: [{ path: "sorter.detect_sign", left: false, right: true }],
                    },
                ],
            ]),
        });

        initModal();
        document.querySelectorAll(".diff-cell-trigger")[1].click();

        expect(document.getElementById("log-modal").hidden).toBe(false);
        expect(document.getElementById("log-modal-title").hidden).toBe(true);
        expect(document.getElementById("log-modal-body").innerHTML).not.toContain("Registered params");
        expect(document.getElementById("log-modal-body").innerHTML).toContain(
            '<th scope="col"><a class="diff-inline-link" href="https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/params/name-deterministic.json" target="_blank" rel="noopener">deterministic</a></th>'
        );
        expect(document.getElementById("log-modal-body").innerHTML).toContain(
            '<th scope="col"><a class="diff-inline-link" href="https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/params/name-original.json" target="_blank" rel="noopener">original</a></th>'
        );
        expect(document.getElementById("log-modal-body").innerHTML).toContain('<th scope="col">Parameter</th>');
        expect(document.getElementById("log-modal-body").textContent).toContain("sorter.detect_sign");
        expect(document.getElementById("log-modal-body").textContent).not.toContain("− false");
        expect(document.getElementById("log-modal-body").textContent).not.toContain("+ true");
        expect(document.getElementById("log-modal-body").textContent).toContain("false");
        expect(document.getElementById("log-modal-body").textContent).toContain("true");
        expect(document.getElementById("log-modal-body").querySelectorAll("table")).toHaveLength(1);
        expect(document.getElementById("log-modal-external").hidden).toBe(true);
    });

    it("opens config diff content inside the shared modal", () => {
        document.getElementById("runs").innerHTML = renderDiffPage({
            pipelineEntries: [],
            pipelinePairs: [],
            pipelinePairMap: new Map(),
            paramsEntries: [],
            paramsPairs: [],
            paramsPairMap: new Map(),
            configEntries: [
                {
                    key: "v0",
                    alias: "v0",
                    sourceUrl:
                        "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/configs/name-mit+engaging_revision-0.config",
                },
                {
                    key: "v1",
                    alias: "v1",
                    sourceUrl:
                        "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/configs/name-mit+engaging_revision-1.config",
                },
            ],
            configPairs: [
                {
                    baseAlias: "v0",
                    headAlias: "v1",
                    baseSourceUrl:
                        "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/configs/name-mit+engaging_revision-0.config",
                    headSourceUrl:
                        "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/configs/name-mit+engaging_revision-1.config",
                    changes: [
                        {
                            path: "lines 22-26",
                            left: [
                                "22   process {",
                                "23       withName:foo {",
                                "24 -         cpus=4",
                                "25       }",
                                "26   }",
                            ].join("\n"),
                            right: [
                                "22   process {",
                                "23       withName:foo {",
                                "24 +         cpus=1",
                                "25       }",
                                "26   }",
                            ].join("\n"),
                        },
                    ],
                },
            ],
            configPairMap: new Map([
                [
                    "v0\x00v1",
                    {
                        baseAlias: "v0",
                        headAlias: "v1",
                        changes: [
                            {
                                path: "lines 22-26",
                                left: [
                                    "22   process {",
                                    "23       withName:foo {",
                                    "24 -         cpus=4",
                                    "25       }",
                                    "26   }",
                                ].join("\n"),
                                right: [
                                    "22   process {",
                                    "23       withName:foo {",
                                    "24 +         cpus=1",
                                    "25       }",
                                    "26   }",
                                ].join("\n"),
                            },
                        ],
                    },
                ],
            ]),
        });

        initModal();
        document.querySelector(".diff-cell-trigger").click();

        expect(document.getElementById("log-modal").hidden).toBe(false);
        expect(document.getElementById("log-modal-body").innerHTML).toContain('<th scope="col">Config snippet</th>');
        expect(document.getElementById("log-modal-body").textContent).toContain("lines 22-26");
        expect(document.getElementById("log-modal-body").textContent).toContain("cpus=4");
        expect(document.getElementById("log-modal-body").textContent).toContain("cpus=1");
        expect(document.getElementById("log-modal-body").querySelectorAll(".diff-config-line-changed")).toHaveLength(2);
        expect(
            document
                .getElementById("log-modal-body")
                .querySelectorAll(".diff-config-line:not(.diff-config-line-changed)").length
        ).toBeGreaterThan(0);
    });

    it("pretty-prints JSON object values in params diff modal cells", () => {
        document.getElementById("runs").innerHTML = renderDiffPage({
            pipelineEntries: [],
            pipelinePairs: [],
            pipelinePairMap: new Map(),
            paramsEntries: [
                {
                    key: "all+channels",
                    alias: "all+channels",
                    sourceUrl:
                        "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/params/name-all+channels.json",
                },
                {
                    key: "deterministic",
                    alias: "deterministic",
                    sourceUrl:
                        "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/params/name-deterministic.json",
                },
            ],
            paramsPairs: [
                {
                    baseAlias: "all+channels",
                    headAlias: "deterministic",
                    baseSourceUrl:
                        "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/params/name-all+channels.json",
                    headSourceUrl:
                        "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/params/name-deterministic.json",
                    changes: [
                        {
                            path: "postprocessing.correlograms",
                            left: { window_ms: 50, bin_ms: 1 },
                            right: { window_ms: 100, bin_ms: 5 },
                        },
                    ],
                },
            ],
            paramsPairMap: new Map([
                [
                    "all+channels\x00deterministic",
                    {
                        baseAlias: "all+channels",
                        headAlias: "deterministic",
                        changes: [
                            {
                                path: "postprocessing.correlograms",
                                left: { window_ms: 50, bin_ms: 1 },
                                right: { window_ms: 100, bin_ms: 5 },
                            },
                        ],
                    },
                ],
            ]),
            configEntries: [],
            configPairs: [],
            configPairMap: new Map(),
        });

        initModal();
        document.querySelector(".diff-cell-trigger").click();

        const prettyValues = document.getElementById("log-modal-body").querySelectorAll(".diff-detail-chip-pretty");
        expect(prettyValues).toHaveLength(2);
        expect(prettyValues[0].tagName).toBe("PRE");
        expect(prettyValues[0].textContent).toBe('{\n  "window_ms": 50,\n  "bin_ms": 1\n}');
        expect(prettyValues[1].textContent).toBe('{\n  "window_ms": 100,\n  "bin_ms": 5\n}');
    });

    it("pretty-prints long JSON array values in params diff modal cells", () => {
        document.getElementById("runs").innerHTML = renderDiffPage({
            pipelineEntries: [],
            pipelinePairs: [],
            pipelinePairMap: new Map(),
            paramsEntries: [
                {
                    key: "all+channels",
                    alias: "all+channels",
                    sourceUrl:
                        "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/params/name-all+channels.json",
                },
                {
                    key: "deterministic",
                    alias: "deterministic",
                    sourceUrl:
                        "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/params/name-deterministic.json",
                },
            ],
            paramsPairs: [
                {
                    baseAlias: "all+channels",
                    headAlias: "deterministic",
                    baseSourceUrl:
                        "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/params/name-all+channels.json",
                    headSourceUrl:
                        "https://github.com/dandi-compute/dandi-compute-core/blob/main/src/dandi_compute_code/aind_ephys_pipeline/params/name-deterministic.json",
                    changes: [
                        {
                            path: "preprocessing.filters",
                            left: ["highpass", "car", "phase_shift", "artifact_removal", "qc_metrics"],
                            right: ["highpass", "phase_shift", "artifact_removal", "qc_metrics", "spike_sort"],
                        },
                    ],
                },
            ],
            paramsPairMap: new Map([
                [
                    "all+channels\x00deterministic",
                    {
                        baseAlias: "all+channels",
                        headAlias: "deterministic",
                        changes: [
                            {
                                path: "preprocessing.filters",
                                left: ["highpass", "car", "phase_shift", "artifact_removal", "qc_metrics"],
                                right: ["highpass", "phase_shift", "artifact_removal", "qc_metrics", "spike_sort"],
                            },
                        ],
                    },
                ],
            ]),
            configEntries: [],
            configPairs: [],
            configPairMap: new Map(),
        });

        initModal();
        document.querySelector(".diff-cell-trigger").click();

        const prettyValues = document.getElementById("log-modal-body").querySelectorAll(".diff-detail-chip-pretty");
        expect(prettyValues).toHaveLength(2);
        expect(prettyValues[0].tagName).toBe("PRE");
        expect(prettyValues[0].textContent).toContain('[\n  "highpass"');
        expect(prettyValues[1].textContent).toContain('[\n  "highpass"');
    });

    it("shows pipeline compare modal details in tables", () => {
        document.getElementById("runs").innerHTML = renderDiffPage({
            pipelineEntries: [
                { key: "v1.0.0+abc1234", pipelineName: "aind+ephys", pipelineVersion: "v1.0.0+abc1234" },
                { key: "v1.1.0+def5678", pipelineName: "aind+ephys", pipelineVersion: "v1.1.0+def5678" },
            ],
            pipelinePairs: [
                {
                    pipelineName: "aind+ephys",
                    baseVersion: "v1.0.0+abc1234",
                    headVersion: "v1.1.0+def5678",
                    compareUrl: "https://github.com/CodyCBakerPhD/aind-ephys-pipeline/compare/abc1234...def5678",
                    modalHtml: "",
                },
            ],
            pipelinePairMap: new Map([
                [
                    "v1.0.0+abc1234\x00v1.1.0+def5678",
                    {
                        compareUrl: "https://github.com/CodyCBakerPhD/aind-ephys-pipeline/compare/abc1234...def5678",
                        modalHtml:
                            '<div class="diff-pair-card"><table class="diff-detail-table diff-detail-table-pair"><thead><tr><th class="diff-detail-corner" aria-hidden="true"></th><th scope="col">v1.0.0-abc1234</th><th scope="col">v1.1.0-def5678</th></tr></thead><tbody><tr><th scope="row" class="diff-detail-key">Pipeline version</th><td>v1.0.0-abc1234</td><td>v1.1.0-def5678</td></tr></tbody></table><table class="diff-detail-table"><thead><tr><th scope="col">Metric</th><th scope="col">Value</th></tr></thead><tbody><tr><th scope="row" class="diff-detail-key">Commits</th><td>1 commit</td></tr></tbody></table></div>',
                    },
                ],
            ]),
            paramsEntries: [],
            paramsPairs: [],
            paramsPairMap: new Map(),
        });

        initModal();
        document.querySelector(".diff-cell-trigger").click();

        expect(document.getElementById("log-modal").hidden).toBe(false);
        expect(document.getElementById("log-modal-title").hidden).toBe(true);
        expect(document.getElementById("log-modal-body").innerHTML).toContain("diff-detail-table");
        expect(document.getElementById("log-modal-body").innerHTML).toContain("v1.0.0-abc1234");
        expect(document.getElementById("log-modal-body").innerHTML).toContain("v1.1.0-def5678");
        expect(document.getElementById("log-modal-body").textContent).toContain("Commits");
    });

    it("hides the external action when opening inline-only modal content", () => {
        openHtmlModal("Params diff", "<p>Only modal content</p>");

        expect(document.getElementById("log-modal").hidden).toBe(false);
        expect(document.getElementById("log-modal-body").innerHTML).toContain("Only modal content");
        expect(document.getElementById("log-modal-external").hidden).toBe(true);
    });
});

describe("initLayoutToggle", () => {
    beforeEach(() => {
        document.body.innerHTML = '<div id="layout-bar"></div><div id="runs"></div>';
        window.history.replaceState(null, "", "/?view=archive&dandiset=001697");
    });

    it("updates URL layout query param while preserving other URL state", () => {
        initLayoutToggle();
        document.querySelector('[data-layout="tree"]').click();
        document.querySelector('[data-layout="flat"]').click();

        const params = new URLSearchParams(window.location.search);
        expect(params.get("layout")).toBe("flat");
        expect(params.get("view")).toBe("archive");
        expect(params.get("dandiset")).toBe("001697");
        expect(localStorage.getItem("layoutMode")).toBe("flat");
    });

    it("updates URL sort query param while preserving other URL state", () => {
        initLayoutToggle();
        const select = document.querySelector("[data-sort-mode]");
        select.value = "dandiset_id";
        select.dispatchEvent(new Event("change", { bubbles: true }));

        const params = new URLSearchParams(window.location.search);
        expect(params.get("sort")).toBe("dandiset_id");
        expect(params.get("view")).toBe("archive");
        expect(params.get("dandiset")).toBe("001697");
        expect(localStorage.getItem("sortMode")).toBe("dandiset_id");
    });

    it("updates URL sort direction query param while preserving other URL state", () => {
        initLayoutToggle();
        document.querySelector("[data-sort-direction]").click();

        const params = new URLSearchParams(window.location.search);
        expect(params.get("sortDir")).toBe("asc");
        expect(params.get("view")).toBe("archive");
        expect(params.get("dandiset")).toBe("001697");
        expect(localStorage.getItem("sortDirection")).toBe("asc");
    });

    it("offers sorting by creation time and by Dandiset ID only", () => {
        initLayoutToggle();
        const options = [...document.querySelectorAll("[data-sort-mode] option")];
        expect(options.map((option) => [option.value, option.textContent])).toEqual([
            ["created_at", "Created"],
            ["dandiset_id", "Dandiset ID"],
        ]);
    });

    it("renders a refresh button in the layout bar", () => {
        initLayoutToggle();
        const refreshBtn = document.querySelector("[data-refresh-queue]");
        expect(refreshBtn).not.toBeNull();
        expect(refreshBtn.textContent).toMatch(/Refresh/);
    });

    it("lists the flat layout before the tree layout", () => {
        initLayoutToggle();
        expect([...document.querySelectorAll("[data-layout]")].map((btn) => btn.dataset.layout)).toEqual([
            "flat",
            "tree",
        ]);
    });

    it("does not break when called multiple times", () => {
        initLayoutToggle();
        initLayoutToggle();
        // All controls should still be present after two calls
        expect(document.querySelector("[data-refresh-queue]")).not.toBeNull();
        expect(document.querySelector("[data-layout='tree']")).not.toBeNull();
        expect(document.querySelector("[data-layout='flat']")).not.toBeNull();
        expect(document.querySelector("[data-sort-direction]")).not.toBeNull();
        expect(document.querySelector("[data-sort-mode]")).not.toBeNull();
    });
});

describe("clearQueueStateCache", () => {
    beforeEach(() => {
        sessionStorage.clear();
    });

    afterEach(() => {
        sessionStorage.clear();
    });

    it("removes the queue state ETag cache entry from sessionStorage", () => {
        sessionStorage.setItem(QUEUE_STATE_CACHE_KEY, JSON.stringify({ etag: '"v1"', body: "test" }));
        clearQueueStateCache();
        expect(sessionStorage.getItem(QUEUE_STATE_CACHE_KEY)).toBeNull();
    });

    it("does not throw when the cache entry is absent", () => {
        expect(() => clearQueueStateCache()).not.toThrow();
    });

    it("only removes the queue state entry, leaving other sessionStorage keys intact", () => {
        sessionStorage.setItem(QUEUE_STATE_CACHE_KEY, JSON.stringify({ etag: '"v1"', body: "test" }));
        sessionStorage.setItem("other-key", "other-value");
        clearQueueStateCache();
        expect(sessionStorage.getItem(QUEUE_STATE_CACHE_KEY)).toBeNull();
        expect(sessionStorage.getItem("other-key")).toBe("other-value");
    });
});

describe("cachedFetch immutable blob cache", () => {
    // Each test uses a unique blob id so the module-level in-memory blob cache
    // never leaks state between tests.
    let blobCounter = 0;
    function uniqueBlobUrl() {
        const id = `abcdef${String(blobCounter++).padStart(34, "0")}`;
        return `https://dandiarchive.s3.amazonaws.com/blobs/${id.slice(0, 3)}/${id.slice(3, 6)}/${id}`;
    }

    let originalFetch;

    beforeEach(() => {
        sessionStorage.clear();
        originalFetch = global.fetch;
    });

    afterEach(() => {
        global.fetch = originalFetch;
        delete global.caches;
        sessionStorage.clear();
    });

    it("recognizes S3 blob URLs as immutable", () => {
        expect(isImmutableBlobUrl("https://dandiarchive.s3.amazonaws.com/blobs/abc/def/abcdef123")).toBe(true);
        expect(
            isImmutableBlobUrl("https://raw.githubusercontent.com/dandi-compute/dandi-compute-core/main/x.json")
        ).toBe(false);
        expect(isImmutableBlobUrl(null)).toBe(false);
    });

    it("fetches a blob once and serves repeat requests from cache without network", async () => {
        const url = uniqueBlobUrl();
        global.fetch = vi
            .fn()
            .mockResolvedValue(new Response("blob-body", { status: 200, headers: { "Content-Type": "text/plain" } }));

        const first = await cachedFetch(url);
        expect(await first.text()).toBe("blob-body");
        expect(global.fetch).toHaveBeenCalledTimes(1);
        // Plain GET: no If-None-Match revalidation header on blob requests.
        const init = global.fetch.mock.calls[0][1];
        expect(init?.headers?.get?.("If-None-Match") ?? null).toBeNull();

        const second = await cachedFetch(url);
        expect(await second.text()).toBe("blob-body");
        expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it("serves a blob from a pre-existing sessionStorage entry without any fetch", async () => {
        const url = uniqueBlobUrl();
        sessionStorage.setItem(
            "aind_etag:" + url,
            JSON.stringify({ etag: '"v1"', body: "warm-body", contentType: "text/plain", status: 200 })
        );
        global.fetch = vi.fn();

        const resp = await cachedFetch(url);

        expect(await resp.text()).toBe("warm-body");
        expect(global.fetch).not.toHaveBeenCalled();
    });

    it("still revalidates non-blob URLs with If-None-Match", async () => {
        const url = "https://raw.githubusercontent.com/dandi-compute/dandi-compute-core/main/some.json";
        sessionStorage.setItem(
            "aind_etag:" + url,
            JSON.stringify({ etag: '"v1"', body: '{"a":1}', contentType: "application/json", status: 200 })
        );
        global.fetch = vi.fn().mockResolvedValue(new Response(null, { status: 304 }));

        const resp = await cachedFetch(url);

        expect(await resp.json()).toEqual({ a: 1 });
        expect(global.fetch).toHaveBeenCalledTimes(1);
        const [, init] = global.fetch.mock.calls[0];
        expect(init.headers.get("If-None-Match")).toBe('"v1"');
    });

    it("stores fetched blobs in the Cache API when available", async () => {
        const url = uniqueBlobUrl();
        const fakeCache = { match: vi.fn().mockResolvedValue(undefined), put: vi.fn().mockResolvedValue(undefined) };
        global.caches = { open: vi.fn().mockResolvedValue(fakeCache) };
        global.fetch = vi.fn().mockResolvedValue(new Response("api-body", { status: 200 }));

        const resp = await cachedFetch(url);
        expect(await resp.text()).toBe("api-body");

        // The Cache API write is fire-and-forget; allow it to settle.
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(fakeCache.put).toHaveBeenCalledTimes(1);
        expect(fakeCache.put.mock.calls[0][0]).toBe(url);
        // Cache API path is used instead of sessionStorage.
        expect(sessionStorage.getItem("aind_etag:" + url)).toBeNull();
    });

    it("serves a blob from the Cache API without any fetch", async () => {
        const url = uniqueBlobUrl();
        const cachedResp = new Response("cached-api-body", {
            status: 200,
            headers: { "Content-Type": "text/plain" },
        });
        const fakeCache = { match: vi.fn().mockResolvedValue(cachedResp), put: vi.fn() };
        global.caches = { open: vi.fn().mockResolvedValue(fakeCache) };
        global.fetch = vi.fn();

        const resp = await cachedFetch(url);

        expect(await resp.text()).toBe("cached-api-body");
        expect(global.fetch).not.toHaveBeenCalled();
    });

    it("falls back to the network when Cache API operations fail", async () => {
        const url = uniqueBlobUrl();
        global.caches = { open: vi.fn().mockRejectedValue(new Error("denied")) };
        global.fetch = vi.fn().mockResolvedValue(new Response("net-body", { status: 200 }));

        const resp = await cachedFetch(url);
        expect(await resp.text()).toBe("net-body");

        const url2 = uniqueBlobUrl();
        global.caches = {
            open: vi.fn().mockResolvedValue({ match: vi.fn().mockRejectedValue(new Error("boom")), put: vi.fn() }),
        };
        global.fetch = vi.fn().mockResolvedValue(new Response("net-body-2", { status: 200 }));
        const resp2 = await cachedFetch(url2);
        expect(await resp2.text()).toBe("net-body-2");
    });

    it("returns non-ok blob responses as-is without caching them", async () => {
        const url = uniqueBlobUrl();
        global.fetch = vi
            .fn()
            .mockResolvedValueOnce(new Response(null, { status: 404 }))
            .mockResolvedValueOnce(new Response("late-body", { status: 200 }));

        const first = await cachedFetch(url);
        expect(first.ok).toBe(false);
        expect(first.status).toBe(404);

        const second = await cachedFetch(url);
        expect(await second.text()).toBe("late-body");
        expect(global.fetch).toHaveBeenCalledTimes(2);
    });
});

describe("fetchQueueConfig", () => {
    let originalFetch;

    beforeEach(() => {
        sessionStorage.clear();
        originalFetch = global.fetch;
    });

    afterEach(() => {
        global.fetch = originalFetch;
        sessionStorage.clear();
    });

    it("fetches and parses the queue config through cachedFetch (no cache: no-cache opt-out)", async () => {
        global.fetch = vi.fn().mockResolvedValue(
            new Response(JSON.stringify({ priorities: ["000409"] }), {
                status: 200,
                headers: { "Content-Type": "application/json", ETag: '"cfg-v1"' },
            })
        );

        const config = await fetchQueueConfig();

        expect(config).toEqual({ priorities: ["000409"] });
        const [url, init] = global.fetch.mock.calls[0];
        expect(init.cache).toBeUndefined();
        // ETag-cached like other mutable sources, enabling 304 revalidation.
        expect(JSON.parse(sessionStorage.getItem("aind_etag:" + url)).etag).toBe('"cfg-v1"');
    });

    it("returns null on fetch failure", async () => {
        global.fetch = vi.fn().mockRejectedValue(new Error("network down"));
        expect(await fetchQueueConfig()).toBeNull();
    });
});

describe("ensureRegistriesLoaded", () => {
    it("memoizes the registry load across concurrent callers", async () => {
        const originalFetch = global.fetch;
        global.fetch = vi
            .fn()
            .mockResolvedValue(new Response(JSON.stringify(REGISTERED_PARAMS_FIXTURE), { status: 200 }));
        try {
            const [first, second] = await Promise.all([ensureRegistriesLoaded(), ensureRegistriesLoaded()]);
            expect(first).toBe(second);
            // One params + one config fetch in total, not per caller.
            expect(global.fetch.mock.calls.length).toBeLessThanOrEqual(2);

            await ensureRegistriesLoaded();
            expect(global.fetch.mock.calls.length).toBeLessThanOrEqual(2);
        } finally {
            global.fetch = originalFetch;
        }
    });
});

describe("progressive hydration helpers", () => {
    const BASE_ENTRY = {
        dandiset_id: "000777",
        subject: "sub1",
        session: "ses1",
        pipeline: "aind+ephys",
        version: "v1.2.4",
        params: "1cbdbee",
        config: "7940dfd",
        attempt: 1,
        has_code: true,
        has_been_submitted: true,
        has_output: true,
        has_logs: true,
    };

    it("derives flag-only status from JSONL flags", () => {
        expect(deriveFlagStatus({ hasOutput: true })).toBe("success");
        expect(deriveFlagStatus({ hasOutput: false, hasBeenSubmitted: true, hasLogs: false })).toBe("running");
        expect(deriveFlagStatus({ hasOutput: false, hasBeenSubmitted: false, hasLogs: false, hasCode: true })).toBe(
            "queued"
        );
        expect(deriveFlagStatus({ hasOutput: false, hasBeenSubmitted: true, hasLogs: true })).toBe("failed");
    });

    it("prefers an explicit upstream status over flag derivation", () => {
        expect(deriveFlagStatus({ stateStatus: "failed", hasOutput: true })).toBe("failed");
    });

    it("surfaces upstream status/failure_step fields from state entries", () => {
        const [run] = parseQueueEntries([{ ...BASE_ENTRY, status: "failed", failure_step: "pre-processing" }]);
        expect(run.stateStatus).toBe("failed");
        expect(run.stateFailureStep).toBe("pre-processing");
        const [plain] = parseQueueEntries([BASE_ENTRY]);
        expect(plain.stateStatus).toBeNull();
        expect(plain.stateFailureStep).toBeNull();
    });

    it("builds an initial run skeleton with sync-derived data and unknown failureStep", () => {
        // Two-step: parse once to learn the computed run path, then attach
        // output_paths keyed under that path.
        const [pathProbe] = parseQueueEntries([BASE_ENTRY]);
        const entry = {
            ...BASE_ENTRY,
            output_paths: {
                [`${pathProbe.path}/logs/trace.txt`]: "aaabbbccc111",
                [`${pathProbe.path}/derivatives/visualization/summary/psd.png`]: "aaabbbccc222",
            },
        };
        const [run] = parseQueueEntries([entry]);
        const initial = buildInitialRun(run);
        expect(initial.status).toBe("success"); // has_output flag only
        expect(initial.failureStep).toBeNull(); // unknown until hydration
        expect(initial.traceLoaded).toBe(false);
        expect(initial.detailsLoaded).toBe(false);
        expect(initial.qcLoaded).toBe(false);
        expect(initial.tasks).toEqual([]);
        expect(initial.generatedBy).toEqual([]);
        expect(initial.qualityControl).toBeNull();
        expect(initial.logFiles).toContain("trace.txt");
        expect(initial.vizData).toHaveLength(1);
        expect(initial.vizData[0].images[0].name).toBe("psd.png");
    });

    it("marks only trace-refinable successes as provisional", () => {
        // Output + logs: the ✓ could flip once the trace lands.
        const [refinable] = parseQueueEntries([BASE_ENTRY]);
        expect(buildInitialRun(refinable).statusProvisional).toBe(true);
        // An explicit upstream status is already authoritative.
        const [authoritative] = parseQueueEntries([{ ...BASE_ENTRY, status: "success" }]);
        expect(buildInitialRun(authoritative).statusProvisional).toBe(false);
        // No logs → no trace exists to refine anything.
        const [running] = parseQueueEntries([{ ...BASE_ENTRY, has_output: false, has_logs: false }]);
        expect(buildInitialRun(running).statusProvisional).toBe(false);
        // Failed-by-flags runs can only gain detail, never flip optimistically.
        const [failed] = parseQueueEntries([{ ...BASE_ENTRY, has_output: false, has_logs: true }]);
        expect(buildInitialRun(failed).statusProvisional).toBe(false);
    });

    it.each([
        ["derivatives/quality_control.json"],
        ["derivatives/visualization/quality_control.json"],
        ["visualization/quality_control.json"],
    ])("detects %s from output_paths", (qcPath) => {
        const [probe] = parseQueueEntries([BASE_ENTRY]);
        const withQc = parseQueueEntries([
            {
                ...BASE_ENTRY,
                output_paths: { [`${probe.path}/${qcPath}`]: "abcdef123" },
            },
        ])[0];
        const withoutQc = parseQueueEntries([
            { ...BASE_ENTRY, output_paths: { [`${probe.path}/logs/trace.txt`]: "abcdef456" } },
        ])[0];
        expect(runHasQualityControl(withQc)).toBe(true);
        expect(runHasQualityControl(withoutQc)).toBe(false);
        expect(runHasQualityControl({ ...withQc, hasOutput: false })).toBe(false);
    });
});

describe("live squeue monitor", () => {
    const RAW = "https://raw.githubusercontent.com/dandi-compute/dandi-compute-global-logs/refs/heads";
    // One line of `squeue --me --format=%.30i %15P %40j %.2t %.10M %.6D %.2C %.10m %30R`.
    const squeueLine = (id, partition, name, state, time, nodes, cpus, memory, reason) =>
        [
            id.padStart(30),
            partition.padEnd(15),
            name.padEnd(40),
            state.padStart(2),
            time.padStart(10),
            nodes.padStart(6),
            cpus.padStart(2),
            memory.padStart(10),
            reason.padEnd(30),
        ].join(" ");
    const SQUEUE_HEADER = squeueLine(
        "JOBID",
        "PARTITION",
        "NAME",
        "ST",
        "TIME",
        "NODES",
        "CP",
        "MIN_MEMORY",
        "NODELIST(REASON)"
    );
    const SQUEUE_STDOUT = [
        SQUEUE_HEADER,
        squeueLine("28006829", "mit_preemptable", "dc-man", "R", "0:52", "1", "1", "1G", "node1409"),
        squeueLine("28006900", "mit_preemptable", "aind <ephys>", "R", "12:01", "1", "8", "64G", "node1410"),
        // A pending job array, whose ID names its task range and throttle.
        squeueLine(
            "28006901_[5-1000%10]",
            "mit_preemptable",
            "aind-ephys",
            "PD",
            "0:00",
            "1",
            "8",
            "64G",
            "(Priority)"
        ),
        "",
    ].join("\n");

    // What launcher/disk.sh records: df of the project filesystems, then the home directory's quota report.
    const DISK_DF_STDOUT = [
        "Mounted               Size  Used Avail Use%",
        "/orcd/data/dandi/001  968T  792T  176T  72%",
        "/orcd/data/dandi/002  682T  634T   48T  93%",
    ].join("\n");
    const DISK_STDOUT = [
        DISK_DF_STDOUT,
        "",
        "                               QUOTA REPORT",
        " Space   | Usage (GB) | Limit (GB) | % Used | Files | Limit | % Used",
        "---------+------------+------------+--------+-------+-------+--------",
        " HOME    |      170.7 |      200.0 |  85.36 |  1.0M |  1.0M | 100.00",
        " SCRATCH |        0.0 |     1024.0 |   0.00 |     1 |  1.0M |   0.00",
        " POOL    |        0.0 |     1024.0 |   0.00 |     1 |  1.1M |   0.00",
        "Last updated: Thu Nov 05 14:28:05 EST 2026",
        "",
    ].join("\n");

    // Serve `files` (branch → path → text) for the global logs repository; anything else is a 404.
    // `branches`, when given, is what the GitHub API lists as the repository's monitor* branches.
    // `branches` is a list for the monitor/ branches, or { monitor, disk } lists per kind.
    const BRANCHES_API =
        "https://api.github.com/repos/dandi-compute/dandi-compute-global-logs/git/matching-refs/heads/monitor";
    const DISK_BRANCHES_API =
        "https://api.github.com/repos/dandi-compute/dandi-compute-global-logs/git/matching-refs/heads/disk";
    function serveGlobalLogs(files, branches = undefined) {
        const listed = Array.isArray(branches) || branches instanceof Error ? { monitor: branches } : (branches ?? {});
        return vi.fn(async (url) => {
            const kind = url === BRANCHES_API ? "monitor" : url === DISK_BRANCHES_API ? "disk" : null;
            if (kind) {
                const names = listed[kind];
                if (names instanceof Error) throw names;
                if (names === undefined) return new Response("{}", { status: 404 });
                const refs = names.map((name) => ({ ref: `refs/heads/${name}`, object: { sha: "0".repeat(40) } }));
                return new Response(JSON.stringify(refs), { status: 200 });
            }
            for (const [branch, paths] of Object.entries(files)) {
                const prefix = `${RAW}/${branch}/`;
                if (!url.startsWith(prefix)) continue;
                const body = paths[url.slice(prefix.length)];
                if (body instanceof Error) throw body;
                if (typeof body === "number") return new Response("", { status: body });
                if (body !== undefined) return new Response(body, { status: 200 });
            }
            return new Response("404: Not Found", { status: 404 });
        });
    }
    const snapshotFiles = (record, extra = {}) => ({
        "monitor/LATEST": `${record}\n`,
        [`monitor/${record}/stdout`]: SQUEUE_STDOUT,
        [`monitor/${record}/stderr`]: "",
        [`monitor/${record}/exit_status`]: "0\n",
        ...extra,
    });
    const diskSnapshotFiles = (record) => ({
        "disk/LATEST": `${record}\n`,
        [`disk/${record}/stdout`]: DISK_STDOUT,
        [`disk/${record}/stderr`]: "",
        [`disk/${record}/exit_status`]: "0\n",
    });

    // 2026-11-05 14:48:02 EST, three minutes after the 14:45:02 snapshot.
    const NOW = new Date("2026-11-05T19:48:02Z");
    let originalFetch;

    beforeEach(() => {
        originalFetch = global.fetch;
    });

    afterEach(() => {
        global.fetch = originalFetch;
        stopMonitors();
        vi.useRealTimers();
        document.body.innerHTML = "";
    });

    it("names today's day branch by the cluster's US Eastern date", () => {
        // 22:30 EST on Nov 5 is already Nov 6 in UTC.
        expect(monitorDayBranch(new Date("2026-11-06T03:30:00Z"))).toBe("monitor/2026-11-05");
        expect(monitorDayBranch(new Date("2026-11-06T05:00:00Z"))).toBe("monitor/2026-11-06");
        // Daylight time: 23:00 EDT on Jun 30.
        expect(monitorDayBranch(new Date("2026-07-01T03:00:00Z"))).toBe("monitor/2026-06-30");
        expect(monitorDayBranch(new Date("2026-07-01T03:00:00Z"), "disk")).toBe("disk/2026-06-30");
    });

    it("reads a snapshot's time from its record name as US Eastern wall time", () => {
        expect(monitorRecordTime("14/20261105T144502-squeue")).toBe(Date.parse("2026-11-05T19:45:02Z"));
        expect(monitorRecordTime("14/20261105T143001-usage")).toBe(Date.parse("2026-11-05T19:30:01Z"));
        expect(monitorRecordTime("06/20260701T060000-squeue")).toBe(Date.parse("2026-07-01T10:00:00Z"));
        expect(monitorRecordTime("20261105T144502-squeue")).toBeNull();
        expect(monitorRecordTime(undefined)).toBeNull();
    });

    it("tallies jobs by the ST column of squeue's table", () => {
        expect(summarizeSqueueJobs(SQUEUE_STDOUT)).toEqual({
            jobs: 3,
            states: [
                ["R", 2],
                ["PD", 1],
            ],
        });
        // Codes the tally doesn't know go last, alphabetically.
        const unusual = [
            SQUEUE_HEADER,
            squeueLine("1", "p", "a", "SE", "0:00", "1", "1", "1G", "(None)"),
            squeueLine("2", "p", "b", "PD", "0:00", "1", "1", "1G", "(Priority)"),
            squeueLine("3", "p", "c", "BF", "0:00", "1", "1", "1G", "(None)"),
        ].join("\n");
        expect(summarizeSqueueJobs(unusual).states).toEqual([
            ["PD", 1],
            ["BF", 1],
            ["SE", 1],
        ]);
        expect(summarizeSqueueJobs(`${SQUEUE_HEADER}\n`)).toEqual({ jobs: 0, states: [] });
        expect(summarizeSqueueJobs("")).toBeNull();
        expect(summarizeSqueueJobs("slurm_load_jobs error: Socket timed out\n")).toBeNull();
    });

    // An excerpt of monitor/2026-12-13's 19/20261213T193003-squeue snapshot,
    // whose reasons with spaces leave blank gaps in the NODELIST(REASON) column.
    const MAINTENANCE_SQUEUE_STDOUT = [
        "                         JOBID PARTITION       NAME                                     ST       TIME  NODES CP MIN_MEMORY   PRIORITY QOS        NODELIST(REASON)",
        "                   32282421_39 mit_preemptable dc-dispatch-aind-ephys                   PD       0:00      1  1         1G      48301 normal     (ReqNodeNotAvail)",
        "                    32282421_6 mit_preemptable dc-dispatch-aind-ephys                   PD       0:00      1  1         1G      48301 normal     (ReqNodeNotAvail, Reserved for",
        "                   30967997_23 mit_preemptable dandicompute-dispatch-aind-ephys         PD       0:00      1  1         1G      42378 normal     (ReqNodeNotAvail, Reserved for",
        "                    32316583_9 mit_preemptable dc-Backup-Blobs                           R 1-04:51:12      1  1         1G      41099 normal     node1380",
    ].join("\n");

    it.each([
        ["cut at 30 characters", MAINTENANCE_SQUEUE_STDOUT, "(ReqNodeNotAvail, Reserved for"],
        [
            "in full",
            MAINTENANCE_SQUEUE_STDOUT.replaceAll("Reserved for", "Reserved for maintenance)"),
            "(ReqNodeNotAvail, Reserved for maintenance)",
        ],
    ])("parses a squeue table whose reasons have spaces, %s", (_, stdout, reason) => {
        const table = parseSqueueTable(stdout);
        expect(table.columns.map(({ label }) => label)).toEqual([
            "JOBID",
            "PARTITION",
            "NAME",
            "ST",
            "TIME",
            "NODES",
            "CP",
            "MIN_MEMORY",
            "PRIORITY",
            "QOS",
            "NODELIST(REASON)",
        ]);
        expect(table.rows.map((row) => row[10])).toEqual(["(ReqNodeNotAvail)", reason, reason, "node1380"]);
        expect(summarizeSqueueJobs(stdout)).toEqual({
            jobs: 4,
            states: [
                ["R", 1],
                ["PD", 3],
            ],
        });
    });

    it("reads the newest snapshot from today's day branch", async () => {
        global.fetch = serveGlobalLogs({ "monitor/2026-11-05": snapshotFiles("14/20261105T144502-squeue") });

        const snapshot = await fetchLatestSqueueSnapshot(NOW);

        expect(snapshot).toEqual({
            branch: "monitor/2026-11-05",
            recordName: "14/20261105T144502-squeue",
            takenAt: Date.parse("2026-11-05T19:45:02Z"),
            stdout: SQUEUE_STDOUT,
            stderr: "",
            exitStatus: "0",
            sourceUrl:
                "https://github.com/dandi-compute/dandi-compute-global-logs/blob/monitor/2026-11-05/monitor/14/20261105T144502-squeue/stdout",
            // A snapshot without the tables launcher/monitor.sh records beside it.
            files: {
                "priority.txt": null,
                "fairshare.txt": null,
                "limits.txt": null,
                "priority_all.txt": null,
                "fairshare_all.txt": null,
                "reservations.txt": null,
            },
        });
        const urls = global.fetch.mock.calls.map(([url]) => url);
        expect(urls[0]).toBe(`${RAW}/monitor/2026-11-05/monitor/LATEST`);
        // The pointer is only needed when today has no branch.
        expect(urls.some((url) => url.includes("monitor/latest"))).toBe(false);
    });

    it("follows monitor/latest when today has no day branch", async () => {
        global.fetch = serveGlobalLogs({
            "monitor/latest": { LATEST: "monitor/2026-11-02\n" },
            "monitor/2026-11-02": snapshotFiles("06/20261102T065502-squeue"),
        });

        const snapshot = await fetchLatestSqueueSnapshot(NOW);

        expect(snapshot.branch).toBe("monitor/2026-11-02");
        expect(snapshot.recordName).toBe("06/20261102T065502-squeue");
        expect(snapshot.takenAt).toBe(Date.parse("2026-11-02T11:55:02Z"));
        expect(global.fetch.mock.calls.map(([url]) => url).slice(0, 3)).toEqual([
            `${RAW}/monitor/2026-11-05/monitor/LATEST`,
            `${RAW}/monitor/latest/LATEST`,
            `${RAW}/monitor/2026-11-02/monitor/LATEST`,
        ]);
    });

    it("falls back to the newest day branch GitHub lists when there is no usable pointer", async () => {
        const listed = [
            "monitor/2026-09-28",
            "monitor/latest",
            "monitor/2026-11-02",
            "monitor-notes",
            "monitor/2026-10-31",
        ];
        const files = { "monitor/2026-11-02": snapshotFiles("06/20261102T065502-squeue") };

        // No pointer at all.
        global.fetch = serveGlobalLogs(files, listed);
        let snapshot = await fetchLatestSqueueSnapshot(NOW);
        expect(snapshot.branch).toBe("monitor/2026-11-02");
        expect(snapshot.recordName).toBe("06/20261102T065502-squeue");

        // A pointer naming a day whose branch has since been deleted.
        stopMonitors(); // forget the listing kept from the call above
        global.fetch = serveGlobalLogs({ ...files, "monitor/latest": { LATEST: "monitor/2026-11-01\n" } }, listed);
        snapshot = await fetchLatestSqueueSnapshot(NOW);
        expect(snapshot.branch).toBe("monitor/2026-11-02");
        expect(global.fetch.mock.calls.map(([url]) => url).slice(0, 5)).toEqual([
            `${RAW}/monitor/2026-11-05/monitor/LATEST`,
            `${RAW}/monitor/latest/LATEST`,
            `${RAW}/monitor/2026-11-01/monitor/LATEST`,
            BRANCHES_API,
            `${RAW}/monitor/2026-11-02/monitor/LATEST`,
        ]);
    });

    it("reads the disk snapshot from its own day branches, pointer branch and listing", async () => {
        const record = "14/20261105T143001-usage";
        global.fetch = serveGlobalLogs({
            "monitor/2026-11-05": snapshotFiles("14/20261105T144502-squeue"),
            "disk/2026-11-05": diskSnapshotFiles(record),
        });
        const disk = await fetchLatestDiskSnapshot(NOW);
        expect(disk).toEqual({
            branch: "disk/2026-11-05",
            recordName: record,
            takenAt: Date.parse("2026-11-05T19:30:01Z"),
            stdout: DISK_STDOUT,
            stderr: "",
            exitStatus: "0",
            sourceUrl:
                "https://github.com/dandi-compute/dandi-compute-global-logs/blob/disk/2026-11-05/disk/14/20261105T143001-usage/stdout",
        });
        expect(global.fetch.mock.calls.map(([url]) => url)[0]).toBe(`${RAW}/disk/2026-11-05/disk/LATEST`);
        // The queue's branches never stand in for the disk's.
        expect((await fetchLatestSqueueSnapshot(NOW)).recordName).toBe("14/20261105T144502-squeue");

        // No disk branch today: disk/latest, then the listing of disk/ branches, each kept apart from
        // the monitor's.
        stopMonitors();
        global.fetch = serveGlobalLogs(
            {
                "monitor/2026-11-05": snapshotFiles("14/20261105T144502-squeue"),
                "disk/latest": { LATEST: "disk/2026-11-02\n" },
                "disk/2026-11-02": diskSnapshotFiles("06/20261102T063001-usage"),
            },
            ["monitor/2026-11-05"]
        );
        expect((await fetchLatestDiskSnapshot(NOW)).branch).toBe("disk/2026-11-02");
        stopMonitors();
        global.fetch = serveGlobalLogs(
            { "disk/2026-11-02": diskSnapshotFiles("06/20261102T063001-usage") },
            { monitor: ["monitor/2026-11-05"], disk: ["disk/2026-11-02", "disk/latest"] }
        );
        expect((await fetchLatestDiskSnapshot(NOW)).branch).toBe("disk/2026-11-02");
        expect(global.fetch.mock.calls.map(([url]) => url)).toContain(DISK_BRANCHES_API);
        expect(await fetchLatestSqueueSnapshot(NOW)).toBeNull();
    });

    it("tolerates a missing stderr or exit status but not an unreachable repository", async () => {
        const record = "14/20261105T144502-squeue";
        global.fetch = serveGlobalLogs({
            "monitor/2026-11-05": snapshotFiles(record, {
                [`monitor/${record}/stderr`]: new TypeError("Failed to fetch"),
                [`monitor/${record}/exit_status`]: undefined,
            }),
        });
        const snapshot = await fetchLatestSqueueSnapshot(NOW);
        expect(snapshot.stderr).toBe("");
        expect(snapshot.exitStatus).toBeNull();

        global.fetch = serveGlobalLogs({ "monitor/2026-11-05": { "monitor/LATEST": 503 } });
        await expect(fetchLatestSqueueSnapshot(NOW)).rejects.toThrow("HTTP 503");
    });

    it("renders a fresh snapshot as a live terminal", () => {
        const html = renderSqueueMonitor(
            {
                snapshot: {
                    branch: "monitor/2026-11-05",
                    recordName: "14/20261105T144502-squeue",
                    takenAt: Date.parse("2026-11-05T19:45:02Z"),
                    stdout: SQUEUE_STDOUT,
                    stderr: "",
                    exitStatus: "0",
                    sourceUrl: "https://github.com/dandi-compute/dandi-compute-global-logs/blob/x/stdout",
                },
            },
            NOW.getTime()
        );
        const root = document.createElement("div");
        root.innerHTML = html;

        expect(root.querySelector(".squeue-status").textContent).toBe("live");
        expect(root.querySelector(".squeue-status").className).toContain("squeue-status-live");
        expect(root.querySelector(".squeue-age").textContent).toBe("3 min ago");
        expect(root.querySelector(".squeue-age").getAttribute("datetime")).toBe("2026-11-05T19:45:02.000Z");
        // The bar holds one chip per state, with no title or job count.
        const chips = [...root.querySelectorAll(".squeue-tally .squeue-st")];
        expect(chips.map((chip) => [chip.textContent, chip.title, chip.className])).toEqual([
            ["R 2", "running", "squeue-st squeue-st-running"],
            ["PD 1", "pending", "squeue-st squeue-st-pending"],
        ]);
        expect(root.querySelector(".squeue-bar").textContent).not.toMatch(/jobs?\b|MIT Engaging/);
        expect(root.querySelector(".squeue-source").textContent).toBe("monitor/2026-11-05 ↗");

        // squeue's output is a table: no prompt, no cursor, no padding.
        const screen = root.querySelector(".squeue-screen");
        expect(screen.textContent).not.toContain("$");
        expect(screen.querySelector(".squeue-cursor")).toBeNull();
        const headers = [...screen.querySelectorAll("thead th")];
        expect(headers.map((th) => th.textContent)).toEqual([
            "JOBID",
            "PARTITION",
            "NAME",
            "ST",
            "TIME",
            "NODES",
            "CP",
            "MIN_MEMORY",
            "NODELIST(REASON)",
        ]);
        // Right-aligned in squeue, right-aligned here.
        expect(headers.filter((th) => th.className === "squeue-num").map((th) => th.textContent)).toEqual([
            "JOBID",
            "ST",
            "TIME",
            "NODES",
            "CP",
            "MIN_MEMORY",
        ]);
        const rows = [...screen.querySelectorAll("tbody tr")].map((tr) => [...tr.cells]);
        expect(rows.map((cells) => cells.map((td) => td.textContent))).toEqual([
            ["28006829", "mit_preemptable", "dc-man", "R", "0:52", "1", "1", "1G", "node1409"],
            ["28006900", "mit_preemptable", "aind <ephys>", "R", "12:01", "1", "8", "64G", "node1410"],
            // The whole array ID, not clipped to squeue's old 10-character JOBID field.
            ["28006901_[5-1000%10]", "mit_preemptable", "aind-ephys", "PD", "0:00", "1", "8", "64G", "(Priority)"],
        ]);
        // Job names are text, never markup.
        expect(screen.innerHTML).toContain("aind &lt;ephys&gt;");
        expect(rows[2][3].querySelector(".squeue-st").className).toBe("squeue-st squeue-st-pending");
        expect(rows[2][3].querySelector(".squeue-st").title).toBe("pending");
        // A pending job's reason is set apart from a node list.
        expect(rows[2][8].className).toBe("squeue-reason");
        expect(rows[0][8].className).toBe("");
        expect(screen.querySelector(".squeue-stderr")).toBeNull();
    });

    it("shows an empty queue, the older format with USER, and output that is not a table", () => {
        const screenOf = (stdout) => {
            const root = document.createElement("div");
            const snapshot = { branch: "b", sourceUrl: "u", stdout, stderr: "", exitStatus: "0", takenAt: 0 };
            root.innerHTML = renderSqueueMonitor({ snapshot }, 0);
            return root.querySelector(".squeue-screen");
        };

        const empty = screenOf(`${SQUEUE_HEADER}\n`);
        expect(empty.querySelectorAll("thead th")).toHaveLength(9);
        expect(empty.querySelector("tbody td.squeue-empty").textContent).toBe("No jobs in the queue.");
        expect(empty.querySelector("tbody td.squeue-empty").colSpan).toBe(9);

        // Snapshots recorded before USER was dropped from the format still render as a table.
        const older = [
            "     JOBID PARTITION       NAME                                     USER       ST       TIME  NODES CP MIN_MEMORY NODELIST(REASON)              ",
            "  28006829 mit_preemptable DANDI-Compute-Submitter                  cb239       R       0:52      1  1         1G node1409                      ",
        ].join("\n");
        const olderScreen = screenOf(older);
        expect([...olderScreen.querySelectorAll("thead th")].map((th) => th.textContent)).toContain("USER");
        expect([...olderScreen.querySelectorAll("tbody td")].map((td) => td.textContent)).toContain("cb239");

        // Columns that don't line up with the header words fall back to the text as it is.
        const ragged = screenOf("JOBID STATE\n12 running late\n");
        expect(ragged.querySelector("table")).toBeNull();
        expect(ragged.querySelector("pre.squeue-text .squeue-head").textContent).toBe("JOBID STATE");
        expect(ragged.querySelector("pre.squeue-text").textContent).toBe("JOBID STATE\n12 running late");
    });

    it("marks an old snapshot stale and shows a failed squeue's stderr and exit status", () => {
        const root = document.createElement("div");
        root.innerHTML = renderSqueueMonitor(
            {
                snapshot: {
                    branch: "monitor/2026-11-02",
                    recordName: "06/20261102T065502-squeue",
                    takenAt: Date.parse("2026-11-02T11:55:02Z"),
                    stdout: "",
                    stderr: "slurm_load_jobs error: Socket timed out on send/recv operation\n",
                    exitStatus: "1",
                    sourceUrl: "https://example.org/stdout",
                },
                error: "Could not load the latest squeue snapshot: Failed to fetch",
            },
            NOW.getTime()
        );

        expect(root.querySelector(".squeue-status").textContent).toBe("stale");
        expect(root.querySelector(".squeue-age").textContent).toBe("3 days ago");
        expect(root.querySelector(".squeue-refresh-failed").title).toContain("Failed to fetch");
        expect(root.querySelector(".squeue-tally")).toBeNull();
        expect(root.querySelector(".squeue-screen table")).toBeNull();
        expect([...root.querySelectorAll(".squeue-stderr")].map((el) => el.textContent)).toEqual([
            "slurm_load_jobs error: Socket timed out on send/recv operation\n[exit status 1]",
        ]);
    });

    it("words a snapshot's age by minutes, hours or days, and titles only known states", () => {
        const render = (agoMs, stdout = SQUEUE_STDOUT) => {
            const root = document.createElement("div");
            const snapshot = { branch: "b", sourceUrl: "u", stdout, stderr: "", exitStatus: "0", takenAt: 0 };
            root.innerHTML = renderSqueueMonitor({ snapshot }, agoMs);
            return root;
        };
        expect(render(30 * 1000).querySelector(".squeue-age").textContent).toBe("just now");
        // A snapshot from a skewed clock's future is "just now" too, not a negative age.
        expect(render(-5 * 60 * 1000).querySelector(".squeue-age").textContent).toBe("just now");
        expect(render(14 * 60 * 1000).querySelector(".squeue-status").textContent).toBe("live");
        expect(render(16 * 60 * 1000).querySelector(".squeue-status").textContent).toBe("stale");
        expect(render(5 * 3600 * 1000 + 59 * 60 * 1000).querySelector(".squeue-age").textContent).toBe("5 h ago");
        expect(render(47 * 3600 * 1000).querySelector(".squeue-age").textContent).toBe("47 h ago");
        expect(render(48 * 3600 * 1000).querySelector(".squeue-age").textContent).toBe("2 days ago");

        const states = render(
            0,
            [SQUEUE_HEADER, squeueLine("1", "p", "a", "XX", "0", "1", "1", "1G", "")].join("\n")
        ).querySelectorAll(".squeue-tally .squeue-st");
        expect([...states].map((el) => [el.textContent, el.hasAttribute("title")])).toEqual([["XX 1", false]]);
    });

    it("trims blank lines around the output in linear time", () => {
        const root = document.createElement("div");
        const snapshot = {
            branch: "b",
            sourceUrl: "u",
            // The quadratic regex trim this replaced took ~48 s here (newlines run after text).
            stdout: `\n\n${SQUEUE_HEADER}\n${"\n".repeat(200000)}x\n\n`,
            stderr: `${"\n".repeat(200000)}boom`,
            exitStatus: "1",
            takenAt: NOW.getTime(),
        };
        const started = performance.now();
        root.innerHTML = renderSqueueMonitor({ snapshot }, NOW.getTime());
        expect(performance.now() - started).toBeLessThan(2000);
        const [output, messages] = root.querySelectorAll(".squeue-screen pre.squeue-text");
        expect(output.textContent.startsWith(`${SQUEUE_HEADER.trimEnd()}\n`)).toBe(true);
        expect(output.textContent.endsWith("\nx")).toBe(true);
        expect(messages.textContent).toBe("boom\n[exit status 1]");
    });

    it("renders the connecting, missing and unavailable states", () => {
        const statusOf = (state) => {
            const root = document.createElement("div");
            root.innerHTML = renderSqueueMonitor(state, NOW.getTime());
            return [
                root.querySelector(".squeue-status").textContent,
                root.querySelector(".squeue-stderr")?.textContent,
            ];
        };
        expect(statusOf({ snapshot: undefined })).toEqual(["connecting", undefined]);
        expect(statusOf({ snapshot: null })).toEqual([
            "no snapshots",
            "No squeue snapshot found in dandi-compute-global-logs.",
        ]);
        expect(statusOf({ snapshot: undefined, error: "Could not load <it>" })).toEqual([
            "unavailable",
            "Could not load <it>",
        ]);
    });

    it("hides the infrastructure jobs by the NAME column and leaves other output alone", () => {
        expect(SQUEUE_INFRASTRUCTURE_JOB_NAMES.has("dc-man")).toBe(true);
        // The former name is still matched so both drain cleanly during the rename.
        expect(SQUEUE_INFRASTRUCTURE_JOB_NAMES.has("DANDI-Compute-Submitter")).toBe(true);
        const hidden = hideSqueueJobs(SQUEUE_STDOUT, SQUEUE_INFRASTRUCTURE_JOB_NAMES);
        const lines = hidden.split("\n");
        expect(lines).toHaveLength(3);
        expect(lines[0]).toBe(SQUEUE_HEADER.trimEnd());
        expect(hidden).not.toContain("dc-man");
        expect(hidden).toContain("aind <ephys>");
        expect(hidden).toContain("aind-ephys");
        // Only an exact name matches; a pipeline job is never a submitter.
        expect(hideSqueueJobs(SQUEUE_STDOUT, new Set(["aind"]))).toBe(squeueScreenTextOf(SQUEUE_STDOUT));
        // Nothing to hide, or output that is not a table with a NAME column, passes through.
        expect(hideSqueueJobs(SQUEUE_STDOUT, null)).toBe(SQUEUE_STDOUT);
        expect(hideSqueueJobs(SQUEUE_STDOUT, new Set())).toBe(SQUEUE_STDOUT);
        expect(hideSqueueJobs("JOBID STATE\n12 running late\n", SQUEUE_INFRASTRUCTURE_JOB_NAMES)).toBe(
            "JOBID STATE\n12 running late\n"
        );
        expect(hideSqueueJobs("", SQUEUE_INFRASTRUCTURE_JOB_NAMES)).toBe("");
        // Hiding the only job leaves the header, which renders as an empty queue.
        const onlySubmitter = [
            SQUEUE_HEADER,
            squeueLine("1", "p", "dc-man", "R", "0:52", "1", "1", "1G", "node1409"),
        ].join("\n");
        expect(hideSqueueJobs(onlySubmitter, SQUEUE_INFRASTRUCTURE_JOB_NAMES)).toBe(SQUEUE_HEADER.trimEnd());
        // During the rename the feed can carry both the old- and new-named submitter; both are hidden.
        const bothNames = [
            SQUEUE_HEADER,
            squeueLine("1", "p", "dc-man", "R", "0:52", "1", "1", "1G", "node1409"),
            squeueLine("2", "p", "DANDI-Compute-Submitter", "R", "1:00", "1", "1", "1G", "node1410"),
        ].join("\n");
        expect(hideSqueueJobs(bothNames, SQUEUE_INFRASTRUCTURE_JOB_NAMES)).toBe(SQUEUE_HEADER.trimEnd());
    });
    const squeueScreenTextOf = (text) =>
        text
            .split("\n")
            .map((l) => l.trimEnd())
            .join("\n")
            .replace(/\n+$/, "");

    it("renders the dashboard snapshot without the submitter but the Status page with it", () => {
        const snapshot = {
            branch: "monitor/2026-11-05",
            recordName: "14/20261105T144502-squeue",
            takenAt: Date.parse("2026-11-05T19:45:02Z"),
            stdout: SQUEUE_STDOUT,
            stderr: "",
            exitStatus: "0",
            sourceUrl: "https://example.org/stdout",
        };
        const dashboard = document.createElement("div");
        dashboard.innerHTML = renderSqueueMonitor({ snapshot }, NOW.getTime(), {
            hiddenJobNames: SQUEUE_INFRASTRUCTURE_JOB_NAMES,
        });
        const names = (root) => [...root.querySelectorAll("tbody tr")].map((tr) => tr.cells[2].textContent);
        expect(names(dashboard)).toEqual(["aind <ephys>", "aind-ephys"]);
        // The tally counts only what is shown.
        expect([...dashboard.querySelectorAll(".squeue-tally .squeue-st")].map((chip) => chip.textContent)).toEqual([
            "R 1",
            "PD 1",
        ]);
        // The snapshot itself is untouched, so a later unfiltered draw still has every job.
        expect(snapshot.stdout).toBe(SQUEUE_STDOUT);

        const status = document.createElement("div");
        status.innerHTML = renderSqueueMonitor({ snapshot }, NOW.getTime());
        expect(names(status)).toEqual(["dc-man", "aind <ephys>", "aind-ephys"]);
        expect([...status.querySelectorAll(".squeue-tally .squeue-st")].map((chip) => chip.textContent)).toEqual([
            "R 2",
            "PD 1",
        ]);
    });

    it("mounts into a given container with every job shown (the Status page)", async () => {
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
        vi.setSystemTime(NOW);
        document.body.innerHTML = `<div class="page-content"><h1>Cluster Status</h1><div id="runs"></div></div>`;
        global.fetch = serveGlobalLogs({ "monitor/2026-11-05": snapshotFiles("14/20261105T144502-squeue") });

        await initSqueueMonitor({ container: document.getElementById("runs") });
        const monitor = document.getElementById("squeue-monitor");
        expect(monitor.parentElement).toBe(document.getElementById("runs"));
        expect(document.querySelector(".page-content").firstElementChild.tagName).toBe("H1");
        expect(monitor.querySelector(".squeue-status").textContent).toBe("live");
        expect(monitor.querySelectorAll("tbody tr")).toHaveLength(3);
        expect(monitor.querySelector(".squeue-screen").textContent).toContain("dc-man");
    });

    it("hides the submitter on the dashboard across refreshes", async () => {
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
        vi.setSystemTime(NOW);
        document.body.innerHTML = `<div class="page-content"><h1>AIND Ephys Pipeline Results</h1></div>`;
        global.fetch = serveGlobalLogs({ "monitor/2026-11-05": snapshotFiles("14/20261105T144502-squeue") });

        await initSqueueMonitor({ hiddenJobNames: SQUEUE_INFRASTRUCTURE_JOB_NAMES });
        const monitor = document.getElementById("squeue-monitor");
        expect(document.querySelector(".page-content").firstElementChild).toBe(monitor);
        expect(monitor.querySelectorAll("tbody tr")).toHaveLength(2);
        expect(monitor.querySelector(".squeue-screen").textContent).not.toContain("dc-man");

        await refreshSqueueMonitor();
        expect(monitor.querySelectorAll("tbody tr")).toHaveLength(2);
        expect(monitor.querySelector(".squeue-screen").textContent).not.toContain("dc-man");
    });

    it("renders the disk snapshot's filesystems and quota as meters, with chips coloured by how full", () => {
        const snapshot = {
            branch: "monitor/2026-11-05",
            recordName: "14/20261105T143001-usage",
            takenAt: Date.parse("2026-11-05T19:30:01Z"),
            stdout: DISK_STDOUT,
            stderr: "",
            exitStatus: "0",
            sourceUrl: "https://example.org/stdout",
        };
        const root = document.createElement("div");
        root.innerHTML = renderDiskMonitor({ snapshot }, NOW.getTime());

        expect(root.querySelector(".squeue-status").textContent).toBe("live");
        expect(root.querySelector(".squeue-age").textContent).toBe("18 min ago");
        // One chip per filesystem (its mount point and how full it is), then the home quota on space and on files.
        const chips = [...root.querySelectorAll(".squeue-tally .disk-pct")];
        expect(chips.map((chip) => [chip.textContent, chip.className, chip.title])).toEqual([
            ["/orcd/data/dandi/001 72%", "disk-pct disk-pct-ok", "/orcd/data/dandi/001"],
            ["/orcd/data/dandi/002 93%", "disk-pct disk-pct-critical", "/orcd/data/dandi/002"],
            ["home 85.36%", "disk-pct disk-pct-warn", "Home directory: 170.7 of 200.0 GB"],
            ["home files 100.00%", "disk-pct disk-pct-critical", "Home directory: 1.0M of 1.0M files"],
        ]);

        // One grid of meters, no tables: the df filesystems, then the quota report with when it was updated.
        const screen = root.querySelector(".squeue-screen");
        expect(screen.querySelectorAll("table")).toHaveLength(0);
        expect(screen.querySelectorAll(".disk-meters")).toHaveLength(1);
        expect([...screen.querySelectorAll(".disk-meters .disk-meters-caption")].map((c) => c.textContent)).toEqual([
            "Filesystems",
            "Quotaupdated Thu Nov 05 14:28:05 EST 2026",
        ]);
        const meters = [...screen.querySelectorAll(".disk-meter")];
        expect(
            meters.map((m) => [
                m.querySelector(".disk-meter-label").textContent,
                m.querySelector(".disk-meter-text").textContent,
                m.querySelector(".disk-pct").textContent,
                m.className,
            ])
        ).toEqual([
            ["/orcd/data/dandi/001", "792T / 968T", "72%", "disk-meter disk-meter-ok"],
            ["/orcd/data/dandi/002", "634T / 682T", "93%", "disk-meter disk-meter-critical"],
            // A space's files sit under its space, without its name again.
            ["HOMEspace", "170.7 / 200.0 GB", "85.36%", "disk-meter disk-meter-warn"],
            ["files", "1.0M / 1.0M", "100.00%", "disk-meter disk-meter-critical disk-meter-continued"],
        ]);
        // What a filesystem has left is in its tooltip.
        expect(meters[0].title).toBe("176T available");
        // Each bar is a meter as full as its row says.
        const bars = meters.map((m) => m.querySelector(".disk-meter-bar"));
        expect(bars.map((bar) => bar.getAttribute("role"))).toEqual(Array(4).fill("meter"));
        expect(bars.map((bar) => bar.getAttribute("aria-valuenow"))).toEqual(["72", "93", "85.36", "100"]);
        expect(bars[3].getAttribute("aria-label")).toBe("HOME files: 100.00% used");
        expect(bars.map((bar) => bar.querySelector(".disk-meter-fill").style.width)).toEqual([
            "72%",
            "93%",
            "85.36%",
            "100%",
        ]);
        // Neither the report's title, its rule, its update line nor the unused SCRATCH and POOL spaces show.
        expect(screen.textContent).not.toContain("QUOTA REPORT");
        expect(screen.textContent).not.toContain("---");
        expect(screen.textContent).not.toContain("Last updated:");
        expect(screen.textContent).not.toContain("SCRATCH");
        expect(screen.textContent).not.toContain("POOL");

        // A report without its update line, without a unit on its usage, or with a cell that is not a
        // percentage, still reads.
        const odd = document.createElement("div");
        odd.innerHTML = renderDiskMonitor(
            {
                snapshot: {
                    ...snapshot,
                    stdout: DISK_STDOUT.replace("Last updated: Thu Nov 05 14:28:05 EST 2026\n", "")
                        .replace("Usage (GB)", "Usage")
                        .replace("|  85.36 |  1.0M |  1.0M | 100.00", "|      - |  1.0M |  1.0M | 100.00"),
                },
            },
            NOW.getTime()
        );
        expect(odd.querySelectorAll(".disk-meters-caption")[1].textContent).toBe("Quota");
        const homeSpace = odd.querySelectorAll(".disk-meter")[2];
        expect(homeSpace.querySelector(".disk-meter-text").textContent).toBe("170.7 / 200.0");
        expect(homeSpace.className).toBe("disk-meter disk-meter-unknown");
        expect(homeSpace.querySelector(".disk-pct")).toBeNull();
        expect(homeSpace.querySelector(".disk-meter-bar").getAttribute("role")).toBeNull();
        expect(homeSpace.querySelector(".disk-meter-fill")).toBeNull();

        // A report of only SCRATCH and POOL draws no quota meters, not even their caption.
        const hiddenOnly = document.createElement("div");
        hiddenOnly.innerHTML = renderDiskMonitor(
            { snapshot: { ...snapshot, stdout: DISK_STDOUT.replace(/^ HOME .*\n/m, "") } },
            NOW.getTime()
        );
        expect([...hiddenOnly.querySelectorAll(".disk-meters .disk-meters-caption")].map((c) => c.textContent)).toEqual(
            ["Filesystems"]
        );
        expect(hiddenOnly.querySelectorAll(".squeue-screen .disk-meter")).toHaveLength(2);

        // Without a quota report (~/orcd/.quota missing), the du line stands in for it, without home chips.
        const fallback = document.createElement("div");
        fallback.innerHTML = renderDiskMonitor(
            { snapshot: { ...snapshot, stdout: `${DISK_DF_STDOUT}\n\nUsed       Path\n142G       /home/cb239\n` } },
            NOW.getTime()
        );
        expect([...fallback.querySelectorAll(".squeue-tally .disk-pct")].map((chip) => chip.textContent)).toEqual([
            "/orcd/data/dandi/001 72%",
            "/orcd/data/dandi/002 93%",
        ]);
        // The filesystems stay meters; the du line is a table after them.
        expect(fallback.querySelectorAll(".squeue-screen .disk-meter")).toHaveLength(2);
        const duTable = fallback.querySelector(".squeue-screen .disk-meters + table.disk-table");
        expect([...duTable.querySelectorAll("thead th")].map((th) => th.textContent)).toEqual(["Used", "Path"]);
        expect([...duTable.querySelectorAll("tbody td")].map((td) => td.textContent)).toEqual(["142G", "/home/cb239"]);

        // Three missed half-hourly snapshots are stale; output that is not a table stays text.
        const later = document.createElement("div");
        later.innerHTML = renderDiskMonitor(
            {
                snapshot: {
                    ...snapshot,
                    stdout: "df: /orcd/data/dandi/002: No such file or directory",
                    exitStatus: "1",
                },
            },
            snapshot.takenAt + 91 * 60 * 1000
        );
        expect(later.querySelector(".squeue-status").textContent).toBe("stale");
        expect(later.querySelector(".squeue-tally")).toBeNull();
        expect(later.querySelector(".squeue-screen pre.squeue-text").textContent).toBe(
            "df: /orcd/data/dandi/002: No such file or directory"
        );
        expect(later.querySelector(".squeue-stderr").textContent).toBe("[exit status 1]");

        const none = document.createElement("div");
        none.innerHTML = renderDiskMonitor({ snapshot: null }, NOW.getTime());
        expect(none.querySelector(".squeue-status").textContent).toBe("no snapshots");
        expect(none.querySelector(".squeue-stderr").textContent).toBe(
            "No disk snapshot found in dandi-compute-global-logs."
        );
    });

    it("renders each filesystem's inode use and limit beside its space when the snapshot has them", () => {
        const stdout = DISK_STDOUT.replace(
            DISK_DF_STDOUT,
            [
                "Mounted               Size  Used Avail Use% Inodes IUsed IFree IUse%",
                "/orcd/data/dandi/001  968T  792T  176T  72%   2.0G  1.3G  700M   65%",
                "/orcd/data/dandi/002  682T  634T   48T  93%   1.5G  1.4G  100M   94%",
            ].join("\n")
        );
        const snapshot = {
            branch: "disk/2026-11-05",
            recordName: "14/20261105T143001-usage",
            takenAt: Date.parse("2026-11-05T19:30:01Z"),
            stdout,
            stderr: "",
            exitStatus: "0",
            sourceUrl: "https://example.org/stdout",
        };
        const root = document.createElement("div");
        root.innerHTML = renderDiskMonitor({ snapshot }, NOW.getTime());

        const chips = [...root.querySelectorAll(".squeue-tally .disk-pct")];
        expect(chips.map((chip) => [chip.textContent, chip.className, chip.title])).toEqual([
            ["/orcd/data/dandi/001 72%", "disk-pct disk-pct-ok", "/orcd/data/dandi/001"],
            ["/orcd/data/dandi/001 files 65%", "disk-pct disk-pct-ok", "/orcd/data/dandi/001: 1.3G of 2.0G files"],
            ["/orcd/data/dandi/002 93%", "disk-pct disk-pct-critical", "/orcd/data/dandi/002"],
            [
                "/orcd/data/dandi/002 files 94%",
                "disk-pct disk-pct-critical",
                "/orcd/data/dandi/002: 1.4G of 1.5G files",
            ],
            ["home 85.36%", "disk-pct disk-pct-warn", "Home directory: 170.7 of 200.0 GB"],
            ["home files 100.00%", "disk-pct disk-pct-critical", "Home directory: 1.0M of 1.0M files"],
        ]);

        // Each filesystem gets a space meter and, under it, a files meter, as the home quota does.
        const screen = root.querySelector(".squeue-screen");
        expect(screen.querySelectorAll("table")).toHaveLength(0);
        const meters = [...screen.querySelectorAll(".disk-meter")];
        expect(
            meters.map((m) => [
                m.querySelector(".disk-meter-label").textContent,
                m.querySelector(".disk-meter-text").textContent,
                m.querySelector(".disk-pct").textContent,
                m.className,
                m.title,
            ])
        ).toEqual([
            ["/orcd/data/dandi/001space", "792T / 968T", "72%", "disk-meter disk-meter-ok", "176T available"],
            ["files", "1.3G / 2.0G", "65%", "disk-meter disk-meter-ok disk-meter-continued", "700M files available"],
            ["/orcd/data/dandi/002space", "634T / 682T", "93%", "disk-meter disk-meter-critical", "48T available"],
            [
                "files",
                "1.4G / 1.5G",
                "94%",
                "disk-meter disk-meter-critical disk-meter-continued",
                "100M files available",
            ],
            ["HOMEspace", "170.7 / 200.0 GB", "85.36%", "disk-meter disk-meter-warn", ""],
            ["files", "1.0M / 1.0M", "100.00%", "disk-meter disk-meter-critical disk-meter-continued", ""],
        ]);
        expect(meters[1].querySelector(".disk-meter-bar").getAttribute("aria-label")).toBe(
            "/orcd/data/dandi/001 files: 65% used"
        );

        // A filesystem that reports no inodes ("-") keeps its files meter, without a bar or a chip.
        const noInodes = document.createElement("div");
        noInodes.innerHTML = renderDiskMonitor(
            {
                snapshot: {
                    ...snapshot,
                    stdout: stdout.replace("1.5G  1.4G  100M   94%", "   -     -     -     -"),
                },
            },
            NOW.getTime()
        );
        const unknown = noInodes.querySelectorAll(".disk-meter")[3];
        expect(unknown.className).toBe("disk-meter disk-meter-unknown disk-meter-continued");
        expect(unknown.querySelector(".disk-meter-bar").getAttribute("role")).toBeNull();
        expect([...noInodes.querySelectorAll(".squeue-tally .disk-pct")].map((chip) => chip.textContent)).not.toContain(
            "/orcd/data/dandi/002 files -"
        );
    });

    // The S3 backup's partitions.json and its dashboard job's blob_heads.json.
    const T = 1024 ** 4;
    const BLOB_SPEC = {
        mirror_root: "/orcd/data/dandi",
        partitions: ["001", "002"],
        blobs: Object.fromEntries([..."0123456789abcdef"].map((head) => [head, /\d/.test(head) ? "001" : "002"])),
        zarr: Object.fromEntries([..."0123456789abcdef"].map((head) => [head, "002"])),
    };
    // 50T per head on 001 and 60T per head on 002; head c also has 12 directories
    // on 001, head 7 none anywhere, and head f was measured when the spec put it on 001.
    function blobHeadsData() {
        const heads = Object.entries(BLOB_SPEC.blobs).map(([head, partition]) => ({
            head,
            partition: head === "f" ? "001" : partition,
            remote_bytes: (partition === "001" ? 50 : 60) * T,
            remote_objects: partition === "001" ? 500000 : 600000,
            subdirectories: { "001": partition === "001" ? 256 : 0, "002": partition === "002" ? 256 : 0 },
        }));
        heads[7].subdirectories = { "001": 0, "002": 0 };
        heads[12].subdirectories = { "001": 12, "002": 256 };
        return {
            updated: "2026-11-05T03:12:00-05:00",
            partitions: {
                "001": { size_bytes: 900 * T, used_bytes: 700 * T },
                "002": { size_bytes: 700 * T, used_bytes: 650 * T },
            },
            heads,
        };
    }
    const DF_TABLE = parseSqueueTable(DISK_DF_STDOUT);
    const blobHeadsRoot = (blobHeads, dfTable = DF_TABLE, moved = new Set()) => {
        const root = document.createElement("div");
        root.innerHTML = renderBlobHeads(blobHeads, dfTable, moved);
        return root;
    };
    const barTexts = (root) =>
        [...root.querySelectorAll(".blob-heads-row .disk-meter-text")].map((el) => el.textContent);
    const tableRow = (root, head) =>
        [...root.querySelectorAll("tbody tr")].find((tr) => tr.cells[0].textContent === head);

    it.each([
        ["001", 500, 292, 176, (792 / 968) * 100],
        ["002", 360, 274, 48, (634 / 682) * 100],
    ])("expects %s to hold %iT of blobs, %iT of other data and %iT free", (partition, blobs, other, free, percent) => {
        const plan = planBlobHeads(BLOB_SPEC, blobHeadsData(), DF_TABLE);
        const actual = plan.partitions.find((p) => p.partition === partition);
        expect([actual.expected / T, actual.other / T, actual.free / T, actual.unfinished]).toEqual([
            blobs,
            other,
            free,
            null,
        ]);
        expect(actual.percent).toBeCloseTo(percent);
    });

    it("falls back to blob_heads.json's partition sizes without a df table", () => {
        const plan = planBlobHeads(BLOB_SPEC, blobHeadsData(), null);
        expect(plan.partitions.map(({ size, other }) => [size / T, other / T])).toEqual([
            [900, 200],
            [700, 290],
        ]);
    });

    it("draws each partition's expected heads, then other, then free, with aria labels", () => {
        const root = blobHeadsRoot({ spec: BLOB_SPEC, data: blobHeadsData(), error: null });
        expect(barTexts(root)).toEqual([
            "expected blobs 500T · other 292T · free 176T · of 968T",
            "expected blobs 360T · other 274T · free 48T · of 682T",
        ]);
        const bars = [...root.querySelectorAll(".blob-heads-bar")];
        expect(bars[1].getAttribute("aria-label")).toBe(
            "002: expected blobs 360T · other 274T · free 48T · of 682T, 93% full"
        );
        const segments = [...bars[0].children];
        expect(segments.map((segment) => segment.textContent)).toEqual([..."0123456789", ""]);
        expect(segments[0].tagName).toBe("BUTTON");
        expect(segments[0].style.width).toBe(`${(50 / 968) * 100}%`);
        expect(segments[0].getAttribute("aria-label")).toBe("Move head 0 to 002");
        expect(segments[10].className).toBe("blob-head-segment blob-head-other");
        expect(
            [...root.querySelectorAll(".blob-heads-row .disk-pct")].map((el) => [el.textContent, el.className])
        ).toEqual([
            ["82%", "disk-pct disk-pct-warn"],
            ["93%", "disk-pct disk-pct-critical"],
        ]);
        expect(root.querySelector(".disk-meters-caption time").getAttribute("datetime")).toBe(
            "2026-11-05T08:12:00.000Z"
        );
        expect(root.querySelector(".disk-meters-caption").textContent).toContain("updated ");
    });

    it("says the backup has not finished when the expected blobs exceed what df says is used", () => {
        const df = parseSqueueTable(
            ["Mounted               Size  Used Avail Use%", "/orcd/data/dandi/001  968T  400T  568T  41%"].join("\n")
        );
        const root = blobHeadsRoot({ spec: BLOB_SPEC, data: blobHeadsData(), error: null }, df);
        expect(barTexts(root)[0]).toBe("expected blobs 500T · other 0 · free 468T · of 968T");
        expect(root.querySelector(".blob-heads-unfinished").textContent).toBe(
            "expected blobs exceed what df says is used by 100T: the backup has not finished"
        );
        expect(root.querySelectorAll(".blob-heads-unfinished")).toHaveLength(1);
    });

    it("tabulates every head's bucket size and its share of either partition", () => {
        const root = blobHeadsRoot({ spec: BLOB_SPEC, data: blobHeadsData(), error: null });
        expect([...root.querySelectorAll("th")].map((th) => th.textContent)).toEqual([
            "Head",
            "Assigned",
            "Bucket size",
            "Objects",
            "% of 001",
            "% of 002",
            "Placement",
        ]);
        expect([...tableRow(root, "0").cells].map((td) => td.textContent)).toEqual([
            "0",
            "001",
            "50T",
            "500,000",
            "5.2%",
            "7.3%",
            "ok",
        ]);
        // The share of the other partition is what the head would take there.
        expect(tableRow(root, "0").cells[5].className).toBe("squeue-num blob-heads-elsewhere");
    });

    it.each([
        ["0", "ok", "disk-pct-ok"],
        ["c", "misplaced: also on 001 (12 dirs)", "disk-pct-warn"],
        ["7", "missing", "disk-pct-critical"],
    ])("places head %s as %s", (head, label, kind) => {
        const placement = tableRow(blobHeadsRoot({ spec: BLOB_SPEC, data: blobHeadsData(), error: null }), head)
            .cells[6].firstElementChild;
        expect([placement.textContent, placement.classList.contains(kind)]).toEqual([label, true]);
    });

    it("notes a head the spec has moved since it was measured", () => {
        const root = blobHeadsRoot({ spec: BLOB_SPEC, data: blobHeadsData(), error: null });
        expect(tableRow(root, "f").cells[1].textContent).toBe("002 measured as 001");
        expect(tableRow(root, "e").cells[1].textContent).toBe("002");
    });

    it("projects a moved head onto the other partition", () => {
        const root = blobHeadsRoot({ spec: BLOB_SPEC, data: blobHeadsData(), error: null }, DF_TABLE, new Set(["0"]));
        expect(barTexts(root)).toEqual([
            "projected blobs 450T · other 292T · free 226T · of 968T",
            "projected blobs 410T · other 274T · over by 2.0T · of 682T",
        ]);
        expect([...root.querySelectorAll(".blob-heads-row .disk-pct")].map((el) => el.textContent)).toEqual([
            "77%",
            "100%",
        ]);
        const moved = root.querySelectorAll(".blob-heads-bar")[1].querySelector(".blob-head-moved");
        expect([moved.textContent, moved.getAttribute("aria-pressed"), moved.getAttribute("aria-label")]).toEqual([
            "0",
            "true",
            "Move head 0 back to 001",
        ]);
        expect(tableRow(root, "0").cells[1].textContent).toBe("001 → 002");
        expect(tableRow(root, "0").cells[4].className).toBe("squeue-num blob-heads-elsewhere");
        expect(root.querySelector(".blob-heads-reset").textContent).toBe("reset 1 moved head");
    });

    it.each([
        [undefined, "Loading the partitions spec and the bucket sizes…"],
        [{ error: "Could not load blob_heads.json (HTTP 404)." }, "Could not load blob_heads.json (HTTP 404)."],
    ])("shows a message instead of the heads for %o", (blobHeads, message) => {
        const root = blobHeadsRoot(blobHeads);
        expect([root.querySelector(".blob-heads-message").textContent, root.querySelector("table")]).toEqual([
            message,
            null,
        ]);
    });

    it("toggles moved heads and resets them", () => {
        const moves = createBlobHeadMoves();
        const root = blobHeadsRoot({ spec: BLOB_SPEC, data: blobHeadsData(), error: null });
        const click = (el) => moves.handleClick({ target: el });
        expect(click(root.querySelector('[data-blob-head="a"][data-blob-head-place="bar"]'))).toBe(
            '[data-blob-head="a"][data-blob-head-place="bar"]'
        );
        click(root.querySelector('[data-blob-head="3"][data-blob-head-place="row"]'));
        expect([...moves.moved]).toEqual(["a", "3"]);
        click(root.querySelector('[data-blob-head="a"][data-blob-head-place="row"]'));
        expect([...moves.moved]).toEqual(["3"]);
        expect(click(root.querySelector(".blob-heads-bar"))).toBeNull();
        const reset = document.createElement("button");
        reset.setAttribute("data-blob-heads-reset", "");
        click(reset);
        expect(moves.moved.size).toBe(0);
    });

    // The global logs, plus the blob heads files (bodies, or a status to fail with).
    function serveDiskAndBlobHeads(spec, data) {
        const logs = serveGlobalLogs({ "disk/2026-11-05": diskSnapshotFiles("14/20261105T143001-usage") });
        const files = { [PARTITIONS_SPEC_URL]: spec, [BLOB_HEADS_URL]: data };
        return vi.fn(async (url) => {
            if (!(url in files)) return logs(url);
            const body = files[url];
            return typeof body === "number"
                ? new Response("", { status: body })
                : new Response(JSON.stringify(body), { status: 200 });
        });
    }

    it("moves a head on the Status page when its button is clicked, and resets", async () => {
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
        vi.setSystemTime(NOW);
        document.body.innerHTML = `<div class="page-content"><div id="status-disk"></div></div>`;
        global.fetch = serveDiskAndBlobHeads(BLOB_SPEC, blobHeadsData());
        await initDiskMonitor({ container: document.getElementById("status-disk") });
        const monitor = document.getElementById("disk-monitor");
        expect(barTexts(monitor)[0]).toBe("expected blobs 500T · other 292T · free 176T · of 968T");

        monitor.querySelector('[data-blob-head="0"][data-blob-head-place="row"]').click();
        expect(barTexts(monitor)[0]).toBe("projected blobs 450T · other 292T · free 226T · of 968T");
        expect(document.activeElement.getAttribute("data-blob-head")).toBe("0");
        // A poll keeps the move.
        await refreshDiskMonitor();
        expect(monitor.querySelectorAll(".blob-heads-bar")[1].querySelector(".blob-head-moved").textContent).toBe("0");

        monitor.querySelector(".blob-heads-reset").click();
        expect(barTexts(monitor)[0]).toBe("expected blobs 500T · other 292T · free 176T · of 968T");
        expect(monitor.querySelector(".blob-heads-reset")).toBeNull();
    });

    it("shows the blob heads without a disk snapshot, against blob_heads.json's partitions", () => {
        const extra = { spec: BLOB_SPEC, data: blobHeadsData() };
        for (const state of [
            { snapshot: null, extra },
            { snapshot: undefined, error: "HTTP 500", extra },
        ]) {
            const root = document.createElement("div");
            root.innerHTML = renderDiskMonitor(state, NOW.getTime());
            expect(root.querySelector(".squeue-stderr")).not.toBeNull();
            expect(barTexts(root)).toHaveLength(2);
            expect(root.querySelectorAll(".blob-heads tbody tr")).toHaveLength(16);
        }
        const connecting = document.createElement("div");
        connecting.innerHTML = renderDiskMonitor({}, NOW.getTime());
        expect(connecting.querySelector(".squeue-status").textContent).toBe("connecting");
        expect(connecting.querySelector(".blob-heads-message").textContent).toBe(
            "Loading the partitions spec and the bucket sizes…"
        );
    });

    it("keeps the rest of the disk monitor when the blob heads files fail to load", async () => {
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
        vi.setSystemTime(NOW);
        document.body.innerHTML = `<div class="page-content"><div id="status-disk"></div></div>`;
        global.fetch = serveDiskAndBlobHeads(BLOB_SPEC, 404);
        await initDiskMonitor({ container: document.getElementById("status-disk") });
        const monitor = document.getElementById("disk-monitor");
        expect(monitor.querySelector(".squeue-status").textContent).toBe("live");
        expect(monitor.querySelectorAll(".disk-meter")).toHaveLength(4);
        expect(monitor.querySelector(".blob-heads-message").textContent).toBe(
            "Could not load blob_heads.json (HTTP 404)."
        );

        // Once loaded, a failed refresh keeps the last heads and says so.
        global.fetch = serveDiskAndBlobHeads(BLOB_SPEC, blobHeadsData());
        await refreshDiskMonitor();
        expect(monitor.querySelector(".blob-heads .squeue-refresh-failed")).toBeNull();
        global.fetch = serveDiskAndBlobHeads(500, blobHeadsData());
        await refreshDiskMonitor();
        expect(barTexts(monitor)).toHaveLength(2);
        expect(monitor.querySelector(".blob-heads .squeue-refresh-failed").title).toBe(
            "Could not load partitions.json (HTTP 500)."
        );
    });

    it.each([
        ["968T", 968 * 1024 ** 4],
        ["1.5P", 1.5 * 1024 ** 5],
        ["0", 0],
        ["-", null],
    ])("parses the df size %s", (cell, expected) => {
        expect(parseDfSize(cell)).toBe(expected);
    });

    it.each([
        [109951162777600, "100T"],
        [1.5 * 1024 ** 5, "1.5P"],
        [4096, "4.0K"],
        [null, "?"],
    ])("formats %s bytes", (bytes, expected) => {
        expect(formatDfSize(bytes)).toBe(expected);
    });

    it("mounts the disk monitor into its container and polls it on its own", async () => {
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
        vi.setSystemTime(NOW);
        document.body.innerHTML = `<div class="page-content"><h1>Cluster Status</h1><div id="status-disk"></div></div>`;
        global.fetch = serveGlobalLogs({ "disk/2026-11-05": diskSnapshotFiles("14/20261105T143001-usage") });

        await initDiskMonitor({ container: document.getElementById("status-disk") });
        const monitor = document.getElementById("disk-monitor");
        expect(monitor.parentElement.id).toBe("status-disk");
        expect(monitor.getAttribute("aria-label")).toBe("Latest disk usage snapshot from MIT Engaging");
        expect(monitor.querySelector(".squeue-status").textContent).toBe("live");
        expect(monitor.querySelectorAll(".squeue-tally .disk-pct")).toHaveLength(4);
        expect(document.getElementById("squeue-monitor")).toBeNull();

        // Polled every 5 minutes, not every minute like the queue.
        const loads = global.fetch.mock.calls.length;
        vi.advanceTimersByTime(60 * 1000);
        expect(global.fetch.mock.calls.length).toBe(loads);
        vi.advanceTimersByTime(4 * 60 * 1000);
        expect(global.fetch.mock.calls.length).toBeGreaterThan(loads);
        await refreshDiskMonitor();
        expect(monitor.querySelector(".squeue-age").textContent).toBe("23 min ago");
    });

    it("does nothing on a page without the page content container", async () => {
        global.fetch = vi.fn();
        await initSqueueMonitor();
        expect(document.getElementById("squeue-monitor")).toBeNull();
        expect(global.fetch).not.toHaveBeenCalled();
    });

    it("mounts above the dashboard title, polls, and keeps the last snapshot when a refresh fails", async () => {
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
        vi.setSystemTime(NOW);
        document.body.innerHTML = `<div class="page-content"><h1>AIND Ephys Pipeline Results</h1></div>`;
        global.fetch = serveGlobalLogs({ "monitor/2026-11-05": snapshotFiles("14/20261105T144502-squeue") });

        const first = initSqueueMonitor();
        const monitor = document.getElementById("squeue-monitor");
        expect(document.querySelector(".page-content").firstElementChild).toBe(monitor);
        expect(monitor.querySelector(".squeue-status").textContent).toBe("connecting");
        await first;
        expect(monitor.querySelector(".squeue-status").textContent).toBe("live");
        expect(monitor.querySelector(".squeue-age").textContent).toBe("3 min ago");

        // Calling init again neither remounts nor starts a second poller.
        await initSqueueMonitor();
        expect(document.querySelectorAll("#squeue-monitor")).toHaveLength(1);

        global.fetch = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
        vi.advanceTimersByTime(60 * 1000);
        expect(global.fetch).toHaveBeenCalledTimes(1);
        await refreshSqueueMonitor();
        expect(monitor.querySelector(".squeue-status").textContent).toBe("live");
        expect(monitor.querySelector(".squeue-age").textContent).toBe("4 min ago");
        expect(monitor.querySelector(".squeue-refresh-failed")).not.toBeNull();
        expect(monitor.querySelector(".squeue-screen").textContent).toContain("dc-man");
    });

    it("pauses polling while the tab is hidden and catches up when it is shown", async () => {
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
        vi.setSystemTime(NOW);
        document.body.innerHTML = `<div class="page-content"></div>`;
        global.fetch = serveGlobalLogs({ "monitor/2026-11-05": snapshotFiles("14/20261105T144502-squeue") });
        let visibility = "hidden";
        const visibilityState = vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
        try {
            await initSqueueMonitor();
            const loadCalls = global.fetch.mock.calls.length;

            vi.advanceTimersByTime(5 * 60 * 1000);
            expect(global.fetch).toHaveBeenCalledTimes(loadCalls);

            visibility = "visible";
            document.dispatchEvent(new Event("visibilitychange"));
            expect(global.fetch.mock.calls.length).toBeGreaterThan(loadCalls);
            await refreshSqueueMonitor();
            // Five minutes passed while hidden: the 3-minute-old snapshot is now 8 minutes old.
            expect(document.querySelector("#squeue-monitor .squeue-age").textContent).toBe("8 min ago");
        } finally {
            visibilityState.mockRestore();
        }
    });
});

describe("common issues extraction", () => {
    const { extractLogFailure, normalizeIssueSignature, groupIssues, issueRecordFromLog } = require("./app");

    const FAILED_BLOCK = [
        "Oct-03 23:47:23.206 [Task monitor] DEBUG n.processor.TaskPollingMonitor - Task completed > TaskHandler[jobId: 1; name: validate_params (validate_params); status: COMPLETED; exit: 0; error: -]",
        "Oct-03 23:55:01.001 [TaskFinalizer-1] ERROR nextflow.processor.TaskProcessor - Error executing process > 'postprocessing (postprocessing)'",
        "",
        "Caused by:",
        "  Process `postprocessing (postprocessing)` terminated with an error exit status (1)",
        "",
        "Command executed:",
        "",
        "  #!/usr/bin/env bash",
        '  ./run --params \'{"error_strategy": "raise"}\'',
        "",
        "Command exit status:",
        "  1",
        "",
        "Command output:",
        "  [postprocessing] running capsule...",
        "",
        "Command error:",
        "  Cloning into 'capsule-repo'...",
        "  + python -u run_capsule.py --params '{}'",
        "  Traceback (most recent call last):",
        '    File "capsule/code/run_capsule.py", line 336, in <module>',
        "      sorting_analyzer.set_temporary_recording(recording_tmp)",
        "  ValueError: Recording channel locations do not match.",
        "  Exception ignored in: <function _BaseNWBExtractor.__del__ at 0x153bcfa893a0>",
        "  ImportError: sys.meta_path is None, Python is likely shutting down",
        "",
        "Work dir:",
        "  /orcd/data/dandi/001/dandi-compute/work/1c/5f46684efd88c8735fc1420dbd648a",
        "",
        "Oct-03 23:55:02.000 [main] DEBUG nextflow.Session - Session aborted -- Cause: Process `postprocessing (postprocessing)` terminated with an error exit status (1)",
    ].join("\n");

    it("extracts the failing process, exit status, and the real exception line", () => {
        const failure = extractLogFailure(FAILED_BLOCK);
        expect(failure.process).toBe("postprocessing");
        expect(failure.exitStatus).toBe(1);
        // The shutdown-time "Exception ignored in" ImportError is noise, not the cause.
        expect(failure.message).toBe("ValueError: Recording channel locations do not match.");
    });

    it("labels signal kills and time limits by exit status when stderr has no exception", () => {
        const killed = FAILED_BLOCK.replace("  1\n\nCommand output", "  137\n\nCommand output").replace(
            /Command error:[\s\S]*?Work dir:/,
            'Command error:\n  ./run: line 5:   237 Killed                  python -u run_capsule.py "$@"\n\nWork dir:'
        );
        expect(extractLogFailure(killed)).toMatchObject({
            process: "postprocessing",
            exitStatus: 137,
            message: "Killed (exit status 137 — likely out of memory)",
        });
        const timedOut = FAILED_BLOCK.replace("  1\n\nCommand output", "  140\n\nCommand output").replace(
            /Command error:[\s\S]*?Work dir:/,
            "Command error:\n  100%|██████████| 1/1 [33:40<00:00, 2020.59s/it]\n\nWork dir:"
        );
        expect(extractLogFailure(timedOut).message).toBe("Time limit exceeded (exit status 140)");
    });

    it("falls back to a generic error line, then to the exit status, when no exception is printed", () => {
        const gitError = FAILED_BLOCK.replace(
            /Command error:[\s\S]*?Work dir:/,
            "Command error:\n  error: pathspec 'v1.2.4' did not match any file(s) known to git\n\nWork dir:"
        );
        expect(extractLogFailure(gitError).message).toBe(
            "error: pathspec 'v1.2.4' did not match any file(s) known to git"
        );
        const silent = FAILED_BLOCK.replace(
            /Command error:[\s\S]*?Work dir:/,
            "Command error:\n  (empty)\n\nWork dir:"
        );
        expect(extractLogFailure(silent).message).toBe("Exit status 1 (no error message in log)");
    });

    it("uses the last exception or ERROR line when Nextflow aborted before any process ran", () => {
        const aborted = [
            "Jun-22 10:00:00.000 [main] DEBUG nextflow.cli.Launcher - $> nextflow run ...",
            "Jun-22 10:00:01.000 [main] ERROR nextflow.cli.Launcher - @unknown",
            "nextflow.exception.AbortOperationException: Remote resource not found: https://api.github.com/repos/x/y/contents/main.nf",
            "\tat nextflow.scm.AssetManager.readManifest(AssetManager.groovy:100)",
        ].join("\n");
        expect(extractLogFailure(aborted)).toEqual({
            process: null,
            exitStatus: null,
            message:
                "nextflow.exception.AbortOperationException: Remote resource not found: https://api.github.com/repos/x/y/contents/main.nf",
        });
        expect(extractLogFailure("")).toEqual({ process: null, exitStatus: null, message: null });
        expect(extractLogFailure(null)).toEqual({ process: null, exitStatus: null, message: null });
    });

    it("strips terminal color codes from error lines", () => {
        const colored = FAILED_BLOCK.replace(
            /Command error:[\s\S]*?Work dir:/,
            "Command error:\n  \x1b[91mERROR  : Failed to create user namespace\x1b[0m\n\nWork dir:"
        );
        expect(extractLogFailure(colored).message).toBe("ERROR  : Failed to create user namespace");
    });

    it("normalizes volatile message parts into a stable signature", () => {
        expect(
            normalizeIssueSignature(
                "RuntimeError: File /orcd/data/dandi/001/s3dandiarchive/blobs/2e3/a4e/2e3a4ea6-f5d0-4bc5-a564-aa35f7415553 is not an existing file or folder!"
            )
        ).toBe("RuntimeError: File <path> is not an existing file or folder!");
        expect(
            normalizeIssueSignature(
                "ValueError: Found array with 0 sample(s) (shape=(0, 61)) while a minimum of 1 is required"
            )
        ).toBe("ValueError: Found array with <n> sample(s) (shape=(<n>, <n>)) while a minimum of <n> is required");
        expect(
            normalizeIssueSignature("AbortOperationException: Remote resource not found: https://api.github.com/a/b")
        ).toBe("AbortOperationException: Remote resource not found: <url>");
        expect(
            normalizeIssueSignature("Exception ignored in: <function f at 0x153bcfa893a0> commit e8823a8a6637c7ea")
        ).toBe("Exception ignored in: <function f at <addr>> commit <hash>");
        // Labels this page synthesizes stay as-is (their numbers are the point).
        expect(normalizeIssueSignature("Killed (exit status 137 — likely out of memory)")).toBe(
            "Killed (exit status 137 — likely out of memory)"
        );
        expect(normalizeIssueSignature(null)).toBeNull();
    });

    it("groups scanned runs by signature, most frequent first, with jobs lacking details last", () => {
        const record = (message, process = "preprocessing", exitStatus = 1) => ({
            ...issueRecordFromLog(null),
            process,
            exitStatus,
            message,
            signature: normalizeIssueSignature(message),
        });
        const runs = [
            {
                pipelineVersion: "1.3.3",
                source: "main",
                dandisetId: "000001",
                createdAt: "2026-10-02T00:00:00Z",
                issue: record("ValueError: boom 1"),
            },
            {
                pipelineVersion: "1.4.0",
                source: "archive",
                dandisetId: "000002",
                createdAt: "2026-10-01T00:00:00Z",
                issue: record("ValueError: boom 2"),
            },
            {
                pipelineVersion: "1.4.0",
                source: "main",
                dandisetId: "000001",
                createdAt: "2026-10-03T00:00:00Z",
                issue: record("ValueError: boom 3", "job_dispatch"),
            },
            {
                pipelineVersion: "1.3.3",
                source: "main",
                dandisetId: "000001",
                createdAt: null,
                issue: record(null, null, null),
            },
            {
                pipelineVersion: "1.3.3",
                source: "main",
                dandisetId: "000001",
                createdAt: null,
                issue: record("Exception: rare"),
            },
            { pipelineVersion: "1.3.3", source: "main", dandisetId: "000001", createdAt: null, issue: null }, // not scanned yet
        ];
        const groups = groupIssues(runs);
        expect(groups.map((group) => [group.signature, group.count])).toEqual([
            ["ValueError: boom <n>", 3],
            ["Exception: rare", 1],
            [null, 1],
        ]);
        const [top] = groups;
        expect(top.example).toBe("ValueError: boom 1");
        expect([...top.processes.entries()]).toEqual([
            ["preprocessing", 2],
            ["job_dispatch", 1],
        ]);
        expect([...top.versions.entries()].sort()).toEqual([
            ["1.3.3", 1],
            ["1.4.0", 2],
        ]);
        expect([...top.sources.entries()].sort()).toEqual([
            ["archive", 1],
            ["main", 2],
        ]);
        expect(top.firstSeen).toBe("2026-10-01T00:00:00Z");
        expect(top.lastSeen).toBe("2026-10-03T00:00:00Z");
    });
});

describe("common issue summary card", () => {
    const { groupIssues, issueRecordFromLog, issuesPageHref, renderIssueGroup } = require("./app");
    const run = (source, message) => ({
        source,
        pipelineVersion: "1.4.0",
        dandisetId: "000001",
        createdAt: "2026-10-01T00:00:00Z",
        issue: { ...issueRecordFromLog(null), process: "preprocessing", message, signature: message },
    });
    const [group] = groupIssues([run("main", "ValueError: boom"), run("archive", "ValueError: boom")]);
    const render = (rank, options) => {
        const tpl = document.createElement("template");
        tpl.innerHTML = renderIssueGroup(group, rank, 4, 2, parseFilter(""), options);
        return tpl.content.firstElementChild;
    };

    it.each([
        ["the Common Issues page", 1, {}, "#1", "2", "jobs · 50%", true, null],
        ["a settled card", 1, { embedded: true }, "#1", "2", "jobs · 50%", false, "issue"],
        ["a provisional card", null, { embedded: true, provisional: true }, null, "≥2", "jobs so far", false, "issue"],
    ])("renders for %s", (_label, rank, options, rankText, countText, countLabel, hasSource, section) => {
        const li = render(rank, options);
        expect(li.querySelector(".issue-rank")?.textContent ?? null).toBe(rankText);
        expect(li.querySelector(".issue-count-value").textContent).toBe(countText);
        expect(li.querySelector(".issue-count-label").textContent).toBe(countLabel);
        const chipLabels = [...li.querySelectorAll(".issue-chip-label")].map((el) => el.textContent);
        expect(chipLabels.includes("Source")).toBe(hasSource);
        expect(li.querySelector("details").dataset.section ?? null).toBe(section);
    });

    it.each([
        ["a main queue job", { source: "main", jobId: "job-1" }, "dashboard", { jobId: "job-1" }],
        ["an archived job", { source: "archive", jobId: "job-1" }, "archive", { jobId: "job-1" }],
        [
            "a run without a job ID, by its session",
            { source: "archive", jobId: null, attempt: 2 },
            "archive",
            { dandisetId: "000001", subject: "A", session: "s1", status: "failed" },
        ],
    ])("links its jobs table to %s", (_label, overrides, expectedView, expectedFilter) => {
        window.history.replaceState(null, "", "/?view=issues&layout=tree");
        const [linked] = groupIssues([
            { ...run("main", "ValueError: boom"), subject: "A", session: "s1", ...overrides },
        ]);
        const tpl = document.createElement("template");
        tpl.innerHTML = renderIssueGroup(linked, 1, 1, 1, parseFilter(""));
        window.history.replaceState(null, "", tpl.content.querySelector(".issue-job-link").getAttribute("href"));
        expect(parseViewMode()).toBe(expectedView);
        expect(parseLayoutMode()).toBe("flat");
        expect(parseFilter()).toEqual({ ...parseFilter(`?view=${expectedView}`), ...expectedFilter });
    });

    it("links to the Common Issues page at one signature", () => {
        const href = issuesPageHref("ValueError: x (<n> found) & more", "archive");
        const params = new URLSearchParams(href);
        expect(Object.fromEntries(params)).toEqual({
            view: "issues",
            source: "archive",
            issue: "ValueError: x (<n> found) & more",
        });
    });
});

describe("Status page", () => {
    it("lays the Status page out as queue, queue history, job coverage, disk, checksum and eviction sections with their containers", () => {
        const root = document.createElement("div");
        root.innerHTML = renderStatusPage();
        expect([...root.querySelectorAll(".status-heading")].map((h) => h.textContent)).toEqual([
            "SLURM Queue",
            "Queue History",
            "Job Coverage",
            "Disk Usage",
            "Checksum Coverage",
            "Blob Evictions",
        ]);
        expect(
            root
                .querySelector("#status-checksums-heading")
                .closest(".status-section")
                .querySelector("#status-checksums")
        ).not.toBeNull();
        expect(
            root
                .querySelector("#status-evictions-heading")
                .closest(".status-section")
                .querySelector("#status-evictions")
        ).not.toBeNull();
        expect(
            root.querySelector("#status-history-heading").closest(".status-section").querySelector("#status-history")
        ).not.toBeNull();
        const queue = root.querySelector("#status-queue-heading").closest(".status-section");
        // The queue priorities card follows the live queue.
        expect([...queue.querySelectorAll("#status-queue, #queue-priorities")].map((d) => d.id)).toEqual([
            "status-queue",
            "queue-priorities",
        ]);
        const disk = root.querySelector("#status-disk-heading").closest(".status-section");
        expect(disk.querySelector("#status-disk")).not.toBeNull();
        // Just the headings and the monitors: no notes under the headings.
        expect(root.querySelectorAll("p")).toHaveLength(0);
    });
});

describe("scheduling panel", () => {
    // squeue as launcher/monitor.sh formats it, PRIORITY and QOS included.
    const line = (id, partition, name, state, nodes, cpus, memory, priority, qos, reason) =>
        [
            id.padStart(30),
            partition.padEnd(15),
            name.padEnd(40),
            state.padStart(2),
            "0:00".padStart(10),
            nodes.padStart(6),
            cpus.padStart(2),
            memory.padStart(10),
            priority.padStart(10),
            qos.padEnd(10),
            reason.padEnd(30),
        ].join(" ");
    const STDOUT = [
        line("JOBID", "PARTITION", "NAME", "ST", "NODES", "CP", "MIN_MEMORY", "PRIORITY", "QOS", "NODELIST(REASON)"),
        line("100", "mit_normal", "nf-preprocessing", "R", "1", "16", "256G", "12000", "normal", "node1"),
        line("101", "mit_normal", "nf-nwb_ecephys", "PD", "1", "4", "256G", "11000", "normal", "(QOSMaxMemoryPerUser)"),
        line("102", "mit_normal", "nf-postprocessing", "PD", "1", "16", "64G", "10000", "normal", "(Priority)"),
        line("103", "mit_normal", "nf-curation", "PD", "1", "4", "8000Mc", "9000", "normal", "(QOSMaxMemoryPerUser)"),
        line("104", "mit_normal_gpu", "nf-kilosort4", "R", "1", "16", "64G", "15000", "gpu", "node2"),
    ].join("\n");
    const LIMITS = [
        "PARTITION|QOS|MAXTIME|MAXNODES|MAXMEMPERNODE|MAXCPUSPERNODE|DEFMEMPERCPU|TRES",
        "mit_normal|part_normal|12:00:00|UNLIMITED|UNLIMITED|UNLIMITED|4000|cpu=1000,mem=8000G,node=20",
        "",
        "Name|Priority|MaxTRESPU|MaxJobsPU|MaxSubmitPU|MaxTRES|MaxWall|GrpTRES|GrpJobs",
        "part_normal|0|cpu=512,mem=500G||||||",
        "normal|0|cpu=256,mem=1T||||||",
        "",
    ].join("\n");
    const PRIORITY = [
        "JOBID|PARTITION|PRIORITY|AGE|FAIRSHARE|JOBSIZE|PARTITION_FACTOR|QOS|NICE",
        "101|mit_normal|11000|500|8000|100|1000|1400|0",
        "",
    ].join("\n");
    const FAIRSHARE = [
        "Account|User|RawShares|NormShares|RawUsage|NormUsage|EffectvUsage|FairShare|LevelFS",
        "dandi||1|0.01|123456|0.02|0.02||",
        "dandi|dandiuser|parent|0.01|123456|0.02|0.02|0.400000|0.5",
    ].join("\n");

    it.each([
        ["256G", 256],
        ["4000M", 4000 / 1024],
        ["1T", 1024],
        ["1.5t", 1536],
        ["2048", 2],
        ["512K", 512 / (1024 * 1024)],
        ["", null],
        ["UNLIMITED", null],
    ])("reads the size %j as %j GB", (value, gb) => {
        expect(parseSlurmMemoryGb(value)).toBe(gb);
    });

    it("reads the parts of a TRES list it uses", () => {
        expect(parseTres("cpu=512,mem=4000G,gres/gpu=8,node=10,billing=99")).toEqual({
            cpu: 512,
            memGb: 4000,
            gpu: 8,
            node: 10,
        });
        expect(parseTres("")).toEqual({});
    });

    it("reads blank-line-separated pipe tables and marks numeric columns", () => {
        const [partitions, qos] = parsePipeTables(LIMITS);
        expect(partitions.columns.map(({ label }) => label)).toEqual([
            "PARTITION",
            "QOS",
            "MAXTIME",
            "MAXNODES",
            "MAXMEMPERNODE",
            "MAXCPUSPERNODE",
            "DEFMEMPERCPU",
            "TRES",
        ]);
        expect(partitions.columns.filter(({ right }) => right).map(({ label }) => label)).toEqual(["DEFMEMPERCPU"]);
        expect(qos.rows).toHaveLength(2);
        expect(parsePipeTables("only a header|x\n")).toEqual([]);
        expect(parsePipeTables(null)).toEqual([]);
    });

    it("reads squeue's jobs, with memory per node or per CPU", () => {
        const jobs = squeueJobs(STDOUT);
        expect(jobs.map(({ state, cpus, memGb, reason }) => [state, cpus, memGb, reason])).toEqual([
            ["R", 16, 256, null],
            ["PD", 4, 256, "QOSMaxMemoryPerUser"],
            ["PD", 16, 64, "Priority"],
            ["PD", 4, (8000 / 1024) * 4, "QOSMaxMemoryPerUser"],
            ["R", 16, 64, null],
        ]);
        expect(squeueJobs("")).toBeNull();
    });

    it("counts pending jobs per reason, most first", () => {
        expect(summarizePendingReasons(squeueJobs(STDOUT))).toEqual([
            ["QOSMaxMemoryPerUser", 2],
            ["Priority", 1],
        ]);
    });

    it("counts each job against every capped QOS that holds it, across partitions", () => {
        const { capped, uncapped } = qosUsage(squeueJobs(STDOUT), parseLimits(LIMITS));
        expect(capped).toEqual([
            {
                qos: "normal",
                partitions: ["mit_normal"],
                caps: { cpu: 256, memGb: 1024 },
                used: { memGb: 256, cpu: 16 },
                asked: { memGb: 256 + 64 + (8000 / 1024) * 4, cpu: 24 },
            },
            {
                qos: "part_normal",
                partitions: ["mit_normal"],
                caps: { cpu: 512, memGb: 500 },
                used: { memGb: 256, cpu: 16 },
                asked: { memGb: 256 + 64 + (8000 / 1024) * 4, cpu: 24 },
            },
        ]);
        // The gpu QOS has no recorded cap.
        expect(uncapped).toEqual([
            { partition: "mit_normal_gpu", used: { memGb: 64, cpu: 16 }, asked: { memGb: 0, cpu: 0 } },
        ]);
    });

    it("draws reasons, usage against the caps, the priority breakdown and the limits", () => {
        const root = document.createElement("div");
        root.innerHTML = renderSchedulingPanel({
            stdout: STDOUT,
            files: { "priority.txt": PRIORITY, "fairshare.txt": FAIRSHARE, "limits.txt": LIMITS },
        });

        const reasons = [...root.querySelectorAll(".sched-reason")];
        expect(reasons.map((chip) => chip.textContent)).toEqual(["QOSMaxMemoryPerUser 2", "Priority 1"]);
        expect(reasons[0].title).toContain("memory");

        const meters = [...root.querySelectorAll(".disk-meter")].map(
            (meter) => meter.querySelector(".disk-meter-text").textContent
        );
        expect(meters).toEqual([
            "256 GB / 1 TB",
            "16 / 256",
            "256 GB / 500 GB",
            "16 / 512",
            "64 GB / no per-user cap recorded",
            "16 / no per-user cap recorded",
        ]);
        expect(root.querySelector(".disk-meter").title).toContain("Jobs in mit_normal.");

        expect(root.querySelector(".sched-facts").textContent).toContain("Fair-share factor 0.400000");
        const priority = root.querySelectorAll(".sched-panel > .sched-table tbody tr");
        expect(priority).toHaveLength(1);
        expect(root.querySelectorAll(".sched-limits table")).toHaveLength(2);
    });

    it("lists the cluster's reservations", () => {
        const reservations = [
            "NAME|STATE|STARTTIME|ENDTIME|DURATION|PARTITION|NODECNT|NODES|FLAGS",
            "maint_dec|INACTIVE|2026-12-16T06:00:00|2026-12-16T18:00:00|12:00:00|(null)|412|node[1300-1711]|MAINT,SPEC_NODES",
        ].join("\n");
        const root = document.createElement("div");
        root.innerHTML = renderSchedulingPanel({ stdout: STDOUT, files: { "reservations.txt": reservations } });

        const captions = [...root.querySelectorAll(".sched-caption > span:first-child")].map((c) => c.textContent);
        expect(captions).toContain("Reservations");
        const cells = [...root.querySelectorAll(".sched-panel > .sched-table tbody td")].map((td) => td.textContent);
        expect(cells.slice(0, 2)).toEqual(["maint_dec", "INACTIVE"]);
    });

    it("follows the squeue terminal only when asked for", () => {
        const snapshot = {
            branch: "monitor/2026-11-05",
            recordName: "14/20261105T144502-squeue",
            takenAt: 0,
            stdout: STDOUT,
            stderr: "",
            exitStatus: "0",
            sourceUrl: "https://example.org",
        };
        const root = document.createElement("div");
        root.innerHTML = renderSqueueMonitor({ snapshot }, 0, { scheduling: true });
        expect(root.querySelector(".squeue-screen + .sched-panel")).not.toBeNull();

        root.innerHTML = renderSqueueMonitor({ snapshot }, 0);
        expect(root.querySelector(".sched-panel")).toBeNull();
        root.innerHTML = renderSqueueMonitor({ snapshot: null }, 0, { scheduling: true });
        expect(root.querySelector(".sched-panel")).toBeNull();
    });

    it("shows the reasons alone for a snapshot without the tables", () => {
        const root = document.createElement("div");
        root.innerHTML = renderSchedulingPanel({ stdout: STDOUT });

        expect(root.querySelectorAll(".sched-reason")).toHaveLength(2);
        expect(root.querySelector(".disk-meters-caption").textContent).toContain("caps not recorded");
        expect(root.querySelector(".sched-facts")).toBeNull();
        expect(root.querySelector(".sched-limits")).toBeNull();
        expect(renderSchedulingPanel({ stdout: "" })).toBe("");
    });
});

describe("fair-share explanation", () => {
    const line = (id, partition, name, state) =>
        [id.padStart(30), partition.padEnd(15), name.padEnd(40), state.padStart(2)].join(" ");
    const STDOUT = [
        line("JOBID", "PARTITION", "NAME", "ST"),
        line("201", "mit_preemptable", "dc-man", "PD"),
        line("202_[1-5%2]", "mit_normal", "nf-preprocessing", "PD"),
    ].join("\n");
    const FAIRSHARE = [
        "Account|User|RawShares|NormShares|RawUsage|NormUsage|EffectvUsage|FairShare|LevelFS",
        "mit_general|dandiuser|1|0.000092|5000|0.0004|0.000446|0.027|0.2",
    ].join("\n");
    const PRIORITY = [
        "JOBID|PARTITION|PRIORITY|AGE|FAIRSHARE|JOBSIZE|PARTITION_FACTOR|QOS|NICE",
        "201|mit_preemptable|34100|60|4040|0|30000|0|0",
        "202|mit_normal|364100|60|4040|0|360000|0|0",
    ].join("\n");
    const FAIRSHARE_ALL = [
        "Account|User|NormShares|RawUsage|EffectvUsage|FairShare",
        "mit_general|dandiuser|0.000092|5000|0.000446|0.027",
        "mit_general|u0000000001|0.000092|10|0.00001|0.9",
        "mit_general|u0000000002|0.000092|90000|0.01|0.001",
        "mit_general|u0000000003|0.000092|200|0.0001|0.5",
        "mit_general|u0000000004|0.000092|80000|0.009|0.002",
    ].join("\n");
    const PRIORITY_ALL = [
        "JOBID|USER|PARTITION|PRIORITY|AGE|FAIRSHARE|JOBSIZE|PARTITION_FACTOR|QOS",
        "201|dandiuser|mit_preemptable|34100|60|4040|0|30000|0",
        "301|u0000000001|mit_preemptable|150000|60|120000|0|30000|0",
        "302|u0000000003|mit_preemptable|90000|60|60000|0|30000|0",
        "303|u0000000002|mit_preemptable|30200|60|150|0|30000|0",
        "202|dandiuser|mit_normal|364100|60|4040|0|360000|0",
        "304|u0000000003|mit_normal|420000|60|60000|0|360000|0",
    ].join("\n");
    const jobs = squeueJobs(STDOUT);

    it("explains this user's fair-share in plain language from sshare and sprio", () => {
        const sentences = explainFairShare({ "fairshare.txt": FAIRSHARE, "priority.txt": PRIORITY }, jobs);
        expect(sentences).toEqual([
            "Our fair-share factor is ~0.027 on a 0–1 scale (1 = little recent usage).",
            "We're one of many users in mit_general (normalized share 0.000092) and used about 4.8× that share (effective usage 0.000446).",
            "In sprio, fair-share adds ~4,040 points against a maximum of roughly 150,000 (derived: points ÷ factor).",
            "The partition factor (360,000 on mit_normal; 30,000 on mit_preemptable) is the same for everyone in a partition, so fair-share is what separates us from other users, and ours is close to the minimum.",
        ]);
    });

    it.each([
        [0.95, "ours is close to the maximum"],
        [0.5, "ours is 0.5 of the way to the maximum"],
    ])("places a factor of %j against the range", (factor, phrase) => {
        const fairShare = FAIRSHARE.replace("0.027|0.2", `${factor}|0.2`);
        const sentences = explainFairShare({ "fairshare.txt": fairShare, "priority.txt": PRIORITY }, jobs);
        expect(sentences.at(-1)).toContain(phrase);
    });

    it("gives usage under the share as a percentage", () => {
        const fairShare = FAIRSHARE.replace("0.000446", "0.000046");
        const sentences = explainFairShare({ "fairshare.txt": fairShare }, jobs);
        expect(sentences).toHaveLength(2);
        expect(sentences[1]).toContain("used about 50% of that share");
    });

    it("adds where this user stands among the others when the tables of every user hold them", () => {
        const files = {
            "fairshare.txt": FAIRSHARE,
            "priority.txt": PRIORITY,
            "fairshare_all.txt": FAIRSHARE_ALL,
            "priority_all.txt": PRIORITY_ALL,
        };
        expect(queueStanding(files, jobs, "dandiuser")).toEqual({
            fairShare: { users: 4, percentile: 50 },
            runner: { partition: "mit_preemptable", rank: 3, of: 4 },
            best: [
                { partition: "mit_normal", rank: 2, of: 2 },
                { partition: "mit_preemptable", rank: 3, of: 4 },
            ],
        });
        expect(explainFairShare(files, jobs).slice(4)).toEqual([
            "Among 4 other users of mit_general with recent usage, ours is higher than 50% of theirs.",
            "The runner's own job is pending at rank 3 of 4 in mit_preemptable.",
            "Our highest-priority pending job in mit_normal ranks 2 of 2.",
            "Our highest-priority pending job in mit_preemptable ranks 3 of 4.",
        ]);
    });

    it("adds nothing about other users when the tables hold this user's rows only", () => {
        const own = (text) =>
            text
                .split("\n")
                .filter((row, index) => index === 0 || !row.includes("|u000"))
                .join("\n");
        const files = {
            "fairshare.txt": FAIRSHARE,
            "priority.txt": PRIORITY,
            "fairshare_all.txt": own(FAIRSHARE_ALL),
            "priority_all.txt": own(PRIORITY_ALL),
        };
        expect(queueStanding(files, jobs, "dandiuser")).toEqual({ fairShare: null, runner: null, best: [] });
        expect(explainFairShare(files, jobs)).toHaveLength(4);
    });

    it("explains nothing without this user's fair-share factor", () => {
        expect(explainFairShare({}, jobs)).toEqual([]);
        expect(explainFairShare({ "fairshare.txt": "Account|User|FairShare\nmit_general|dandiuser|\n" }, jobs)).toEqual(
            []
        );
    });

    it("shows the explanation in the scheduling panel beside the sprio table", () => {
        const root = document.createElement("div");
        root.innerHTML = renderSchedulingPanel({
            stdout: STDOUT,
            files: { "fairshare.txt": FAIRSHARE, "priority.txt": PRIORITY },
        });
        const explanation = root.querySelector(".sched-facts + .sched-explain");
        expect(explanation.textContent).toContain("Our fair-share factor is ~0.027");
        expect(explanation.nextElementSibling.matches(".sched-table")).toBe(true);
    });
});

describe("blob evictions", () => {
    const PLAN_TSV = [
        "key\tpartition\taction\tsize\tlast_modified\taccesses\tscore",
        "blobs/aaa/aaa/aaaaaaaa-1111\t001\tevict\t200000000000\t2021-06-01T00:00:00.000Z\t0\t1100",
        "blobs/bbb/bbb/bbbbbbbb-2222\t001\tevict\t50000000000\t2022-01-01T00:00:00.000Z\t3\t60",
        "blobs/ccc/ccc/cccccccc-3333\t001\tskip\t10000000000\t2022-05-01T00:00:00.000Z\t0\t45",
        "blobs/ddd/ddd/dddddddd-4444\t002\tevict\t30000000000\t2023-01-01T00:00:00.000Z\t1\t40",
    ].join("\n");
    const EVICTED_TSV = [
        "time\tevent\tkey\tpath\tsize\tjob",
        "2026-12-14T01:00:00Z\tevicted\tblobs/eee/eee/eeeeeeee-5555\t/orcd/data/dandi/001/s3dandiarchive/blobs/eee/eee/eeeeeeee-5555\t70000000000\t123",
        "2026-12-14T02:00:00Z\tevicted\tblobs/fff/fff/ffffffff-6666\t/orcd/data/dandi/001/s3dandiarchive/blobs/fff/fff/ffffffff-6666\t30000000000\t123",
    ].join("\n");
    const loaded = () => ({ plan: parseTsvRecords(PLAN_TSV), evicted: parseTsvRecords(EVICTED_TSV), error: null });
    const root = (state) => {
        const element = document.createElement("div");
        element.innerHTML = renderEvictions(state);
        return element;
    };
    const cells = (table) =>
        [...table.querySelectorAll("tbody tr")].map((tr) => [...tr.cells].map((c) => c.textContent));

    afterEach(() => {
        stopMonitors();
        vi.restoreAllMocks();
        sessionStorage.clear();
    });

    it("tallies each partition's planned, never copied and evicted blobs", () => {
        const summary = summarizeEvictions(loaded());
        const tallies = summary.partitions.map((p) => [p.partition, p.evict.count, p.skip.count, p.evicted.count]);
        expect(tallies).toEqual([
            ["001", 2, 1, 2],
            ["002", 1, 0, 0],
        ]);
        expect(summary.partitions[0].evicted.bytes).toBe(100000000000);
        expect(summary.partitions[0].last).toBe("2026-12-14T02:00:00Z");
        expect(summary.next.map((row) => row.score)).toEqual(["1100", "60", "40"]);
        expect(summary.recent.map((row) => row.time)).toEqual(["2026-12-14T02:00:00Z", "2026-12-14T01:00:00Z"]);
    });

    it("shows the partitions, the next blobs to evict by score and the latest evictions", () => {
        const [partitions, next, recent] = root(loaded()).querySelectorAll(".eviction-table");
        expect(cells(partitions).map((row) => row[0])).toEqual(["001", "002"]);
        expect(cells(partitions)[1][4]).toBe("never");
        expect(next.querySelector("caption").textContent).toBe("Next to evict: the 3 highest scores of 3");
        expect(cells(next)[0]).toEqual(["aaaaaaaa…", "001", "186G", "2021-06-01", "0", "1,100"]);
        expect(next.querySelector("a").getAttribute("href")).toBe(
            "https://dandiarchive.s3.amazonaws.com/blobs/aaa/aaa/aaaaaaaa-1111"
        );
        expect(cells(recent).map((row) => row.slice(0, 3))).toEqual([
            ["2026-12-14", "ffffffff…", "001"],
            ["2026-12-14", "eeeeeeee…", "001"],
        ]);
    });

    it.each([
        [undefined, "loading", null],
        [{ plan: null, evicted: null, error: null }, null, "No eviction plan has been published yet."],
        [{ plan: [], evicted: [], error: null }, null, "The plan evicts nothing."],
    ])("shows %j as status %s and message %s", (state, status, message) => {
        const element = root(state);
        expect(element.querySelector(".squeue-status")?.textContent ?? null).toBe(status);
        expect(element.querySelector(".eviction-empty")?.textContent ?? null).toBe(message);
    });

    it("loads both tables from the evictions branch, a missing one as not published", async () => {
        global.fetch = vi.fn(async (url) =>
            url.endsWith("/evictions/eviction_plan.tsv")
                ? new Response(PLAN_TSV, { status: 200 })
                : new Response("", { status: 404 })
        );
        const actual = await fetchEvictions();
        expect([actual.plan.length, actual.evicted, actual.error]).toEqual([4, null, null]);
    });

    it("mounts in its container and keeps the last tables when a refresh fails", async () => {
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
        document.body.innerHTML = `<div id="status-evictions"></div>`;
        global.fetch = vi.fn(
            async (url) => new Response(url.endsWith("eviction_plan.tsv") ? PLAN_TSV : EVICTED_TSV, { status: 200 })
        );
        await initEvictions({ container: document.getElementById("status-evictions") });
        const view = document.getElementById("blob-evictions");
        expect(view.querySelectorAll(".eviction-table")).toHaveLength(3);

        global.fetch = vi.fn(async () => new Response("", { status: 500 }));
        sessionStorage.clear();
        await vi.advanceTimersByTimeAsync(15 * 60 * 1000);
        expect(view.querySelectorAll(".eviction-table")).toHaveLength(3);
        expect(view.querySelector(".squeue-refresh-failed")).not.toBeNull();
    });
});

describe("job coverage", () => {
    const NOW = Date.parse("2027-01-02T06:00:00Z");
    const coverage = (pipeline, extra = {}) => ({
        generated_at: "2027-01-02T02:48:51.899548+00:00",
        pipeline,
        params: ["default"],
        total: { qualifying: 1607, successful: 159, successful_by_params: { default: 23 } },
        dandisets: [
            { dandiset_id: "000397", qualifying: 3, successful: 3, successful_by_params: { default: 1 } },
            { dandiset_id: "000409", qualifying: 1604, successful: 156, successful_by_params: { default: 22 } },
        ],
        ...extra,
    });
    const root = (pipelines) => {
        const element = document.createElement("div");
        element.innerHTML = renderJobCoverage(pipelines, NOW);
        return element;
    };
    const text = (element) => element.textContent.replace(/\s+/g, " ").trim();
    const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });

    beforeEach(() => sessionStorage.clear());
    afterEach(() => {
        stopMonitors();
        vi.useRealTimers();
        vi.restoreAllMocks();
        sessionStorage.clear();
    });

    it("shows how many of a pipeline's qualifying assets are done", () => {
        const element = root([{ pipeline: "aind+ephys", data: coverage("aind+ephys"), error: null }]);
        expect(text(element.querySelector("summary"))).toBe(
            "aind-ephys 9.8% 159 of 1,607 qualifying assets done counted 3 h ago"
        );
        expect(element.querySelector("summary .coverage-bar").getAttribute("aria-label")).toBe("9.8% done");
    });

    it("lists the Dandisets, each linking to the pipeline's jobs for it", () => {
        const element = root([{ pipeline: "aind+ephys", data: coverage("aind+ephys"), error: null }]);
        const rows = [...element.querySelectorAll("tbody tr")].map((tr) => [...tr.cells].map((c) => c.textContent));
        expect(rows).toEqual([
            ["000397", "3", "3", "100%", ""],
            ["000409", "156", "1,604", "9.7%", ""],
        ]);
        expect(element.querySelector("tbody a").getAttribute("href")).toBe(
            "?view=dashboard&dandiset=000397&pipeline=aind-ephys"
        );
    });

    it.each([
        ["2027-01-01T18:00:00+00:00", false],
        ["2027-01-01T17:59:00+00:00", true],
        [undefined, true],
    ])("marks figures counted at %s as stale: %s", (generatedAt, stale) => {
        const data = coverage("lfp", { generated_at: generatedAt });
        const element = root([{ pipeline: "lfp", data, error: null }]);
        expect(element.querySelector(".job-coverage-stale") !== null).toBe(stale);
    });

    it("says what is missing for each pipeline on its own", () => {
        const element = root([
            { pipeline: "aind+ephys", data: null, error: null },
            { pipeline: "lfp", data: null, error: "Could not load lfp.json (HTTP 500)." },
        ]);
        expect([...element.querySelectorAll(".job-coverage-row")].map(text)).toEqual([
            "aind-ephysnot published yet",
            "lfpCould not load lfp.json (HTTP 500).",
        ]);
    });

    it.each([
        [404, {}, null],
        [500, {}, "HTTP 500"],
        [200, {}, "unreadable"],
        [200, coverage("lfp", { dandisets: [{ dandiset_id: "000397" }] }), "unreadable"],
        [200, coverage("lfp", { total: undefined }), "unreadable"],
    ])("loads nothing on HTTP %d with %o", async (status, body, problem) => {
        global.fetch = vi.fn(async () => reply(body, status));
        const loaded = await fetchJobCoverage();
        expect(loaded).toEqual(
            ["aind+ephys", "lfp"].map((pipeline) => ({
                pipeline,
                data: null,
                error: problem && `Could not load ${pipeline}.json (${problem}).`,
            }))
        );
    });

    it("reads the job-coverage branch, and keeps the figures and the place in an open list when a refresh fails", async () => {
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
        document.body.innerHTML = `<div id="status-coverage"></div>`;
        global.fetch = vi.fn(async (url) => reply(coverage(url.includes("lfp") ? "lfp" : "aind+ephys")));
        await initJobCoverage({ container: document.getElementById("status-coverage") });
        const base =
            "https://raw.githubusercontent.com/dandi-compute/dandi-compute-global-logs/refs/heads/job-coverage";
        expect(global.fetch.mock.calls.map(([url]) => url)).toEqual([`${base}/aind%2Bephys.json`, `${base}/lfp.json`]);

        const view = document.getElementById("job-coverage");
        view.querySelector("details[data-pipeline='lfp']").open = true;
        view.querySelector("details[data-pipeline='lfp'] .job-coverage-scroll").scrollTop = 30;
        global.fetch = vi.fn(async (url) => (url.includes("lfp") ? reply({}, 500) : reply(coverage("aind+ephys"))));
        sessionStorage.clear();
        await vi.advanceTimersByTimeAsync(15 * 60 * 1000);
        const state = [...view.querySelectorAll("details")].map((details) => [
            details.dataset.pipeline,
            details.open,
            details.querySelectorAll("tbody tr").length,
            details.querySelector(".job-coverage-scroll").scrollTop,
            details.querySelector(".squeue-refresh-failed")?.title,
        ]);
        expect(state).toEqual([
            ["aind+ephys", false, 2, 0, undefined],
            ["lfp", true, 2, 30, "Could not load lfp.json (HTTP 500)."],
        ]);

        // Coming back to the tab refreshes too. A file gone missing keeps its figures as well.
        global.fetch = vi.fn(async () => reply({}, 404));
        document.dispatchEvent(new Event("visibilitychange"));
        await vi.waitFor(() => expect(view.querySelectorAll(".squeue-refresh-failed")).toHaveLength(2));
        expect(view.querySelector(".squeue-refresh-failed").title).toBe("aind+ephys.json is missing.");
        expect(view.querySelectorAll("details")).toHaveLength(2);
    });
});

describe("checksum coverage", () => {
    const TB = 1e12;
    const head = (name, extra = {}) => ({
        head: name,
        recorded: true,
        stale: false,
        ended: "2026-12-15T12:00:00+00:00",
        finished: true,
        listed: true,
        mirrored_blobs: 100,
        mirrored_bytes: 50 * TB,
        current_blobs: 90,
        current_bytes: 40 * TB,
        never_read_blobs: 4,
        never_read_bytes: 2 * TB,
        overdue_blobs: 6,
        overdue_bytes: 8 * TB,
        unverifiable_blobs: 1,
        mismatched_blobs: 0,
        oldest_checksum: "2026-08-01T00:00:00+00:00",
        ...extra,
    });
    const COVERAGE = {
        updated: "2026-12-16T06:07:00-05:00",
        stale_days: 7,
        heads: [
            head("0"),
            head("1", { finished: false, stopped_by: "SIGTERM" }),
            head("e", { stale: true, ended: "2026-12-08T12:00:00+00:00" }),
            { head: "f", recorded: false, stale: true },
        ],
        total: {
            mirrored_blobs: 300,
            mirrored_bytes: 150 * TB,
            current_blobs: 270,
            current_bytes: 120 * TB,
            never_read_blobs: 12,
            never_read_bytes: 6 * TB,
            overdue_blobs: 18,
            overdue_bytes: 24 * TB,
            oldest_checksum: "2026-08-01T00:00:00+00:00",
            last_run: "2026-12-15T12:00:00+00:00",
            stale_heads: ["e", "f"],
            stale_days: 7,
        },
    };
    const root = (state) => {
        const element = document.createElement("div");
        element.innerHTML = renderChecksumCoverage(state);
        return element;
    };
    const cells = (element) =>
        [...element.querySelectorAll(".checksum-table tbody tr")].map((tr) => [...tr.cells].map((c) => c.textContent));

    afterEach(() => {
        stopMonitors();
        vi.restoreAllMocks();
        sessionStorage.clear();
    });

    it.each([
        [40, 50, 80],
        [2, 3, 66.6],
        [3, 3, 100],
        [0, 0, null],
    ])("rounds %d of %d down to %s%%", (current, total, expected) => {
        expect(coveragePercent(current, total)).toBe(expected);
    });

    it("shows the total current with what is left, and flags the heads with no run lately", () => {
        const element = root({ data: COVERAGE, error: null });
        expect(element.querySelector(".checksum-percent").textContent).toBe("80% current");
        expect(element.querySelector(".checksum-detail").textContent).toContain("90% of blobs");
        expect(element.querySelector(".checksum-detail").textContent).toContain("oldest 2026-08-01");
        expect(element.querySelector(".checksum-stale-note").textContent).toBe(
            "⚠️ No run recorded in 7 days for heads e, f."
        );
    });

    it("lists each head with its share current and its last run", () => {
        const rows = cells(root({ data: COVERAGE, error: null }));
        expect(rows.map((row) => [row[0], row[1], row.at(-1)])).toEqual([
            ["0", "80%", "2026-12-15 12:00"],
            ["1", "80%", "2026-12-15 12:00 (stopped)"],
            ["e", "80%", "⚠️ 2026-12-08 12:00"],
            ["f", "—", "⚠️ no run recorded"],
        ]);
    });

    it.each([
        [undefined, null],
        [{ data: null, error: null }, "No checksum coverage has been published yet."],
        [
            { data: { ...COVERAGE, total: { ...COVERAGE.total, mirrored_bytes: 0 } }, error: null },
            "No checksum run has recorded its coverage yet.",
        ],
    ])("says when there is nothing to show (%#)", (state, message) => {
        expect(root(state).querySelector(".eviction-empty")?.textContent ?? null).toBe(message);
    });

    it.each([
        [404, "", { data: null, error: null }],
        [500, "", { data: null, error: "Could not load checksums.json (HTTP 500)." }],
        [200, "{}", { data: null, error: "Could not load checksums.json (unreadable)." }],
    ])("loads nothing on HTTP %d", async (status, body, expected) => {
        global.fetch = vi.fn(async () => new Response(body, { status }));
        expect(await fetchChecksumCoverage()).toEqual(expected);
    });

    it("mounts in its container from the backup-status branch and keeps the last coverage when a refresh fails", async () => {
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
        document.body.innerHTML = `<div id="status-checksums"></div>`;
        global.fetch = vi.fn(async () => new Response(JSON.stringify(COVERAGE), { status: 200 }));
        await initChecksumCoverage({ container: document.getElementById("status-checksums") });
        expect(global.fetch.mock.calls[0][0]).toBe(
            "https://raw.githubusercontent.com/dandi-compute/dandi-compute-global-logs/refs/heads/backup-status/data/checksums.json"
        );
        const view = document.getElementById("checksum-coverage");
        expect(view.querySelectorAll(".checksum-table tbody tr")).toHaveLength(4);

        global.fetch = vi.fn(async () => new Response("", { status: 500 }));
        sessionStorage.clear();
        await vi.advanceTimersByTimeAsync(15 * 60 * 1000);
        expect(view.querySelectorAll(".checksum-table tbody tr")).toHaveLength(4);
        expect(view.querySelector(".squeue-refresh-failed")).not.toBeNull();
    });
});

describe("queue history", () => {
    const RAW = "https://raw.githubusercontent.com/dandi-compute/dandi-compute-global-logs/refs/heads";
    // 2026-11-05 14:50 US Eastern.
    const NOW = new Date("2026-11-05T19:50:00Z");
    const line = (t, extra = {}) =>
        JSON.stringify({
            t,
            jobs: { R: 2, PD: 3 },
            pending: { Priority: 1, QOSMaxMemoryPerUser: 2 },
            partitions: { mit_normal: { mem: 256, cpu: 16 } },
            ...extra,
        });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("lists the US Eastern dates of the range, today last", () => {
        expect(historyDays(3, NOW)).toEqual(["2026-11-03", "2026-11-04", "2026-11-05"]);
        // 03:00 UTC on Nov 6 is still Nov 5 in the East.
        expect(historyDays(1, new Date("2026-11-06T03:00:00Z"))).toEqual(["2026-11-05"]);
    });

    it("reads line times as US Eastern wall-clock times", () => {
        expect(historyLineTime("2026-11-05T14:45:02")).toBe(Date.parse("2026-11-05T19:45:02Z"));
        expect(historyLineTime("2026-07-05T14:45:02")).toBe(Date.parse("2026-07-05T18:45:02Z"));
        expect(historyLineTime("nonsense")).toBeNull();
    });

    it("skips torn and timeless lines", () => {
        const points = parseHistoryLines(`${line("2026-11-05T14:00:01")}\n{"t":"bad"}\n{torn\n\n`);
        expect(points.map((p) => p.at)).toEqual([Date.parse("2026-11-05T19:00:01Z")]);
    });

    it("fetches each day of the range and keeps the points inside it, oldest first", async () => {
        global.fetch = vi.fn(async (url) => {
            if (url === `${RAW}/monitor-history/history/2026-11-05.jsonl`)
                return new Response(`${line("2026-11-05T14:00:01")}\n${line("2026-11-05T09:00:01")}\n`);
            if (url === `${RAW}/monitor-history/history/2026-11-04.jsonl`)
                return new Response(`${line("2026-11-04T10:00:01")}\n${line("2026-11-04T16:00:01")}\n`);
            return new Response("404: Not Found", { status: 404 });
        });
        const points = await fetchMonitorHistory(1, NOW);
        // 24 hours back from 14:50 on Nov 5 drops the morning of Nov 4.
        expect(points.map((p) => p.t)).toEqual(["2026-11-04T16:00:01", "2026-11-05T09:00:01", "2026-11-05T14:00:01"]);
        expect(global.fetch.mock.calls.map(([url]) => url)).toEqual([
            `${RAW}/monitor-history/history/2026-11-04.jsonl`,
            `${RAW}/monitor-history/history/2026-11-05.jsonl`,
        ]);
    });

    it("charts the commonest reasons and folds the rest into Other", () => {
        const points = [{ pending: { A: 5, B: 4, C: 3, D: 2, E: 1, F: 1 } }, { pending: { A: 1, F: 2 } }];
        const series = historyReasonSeries(points);
        // C and F tie on 3, so they go alphabetically.
        expect(series.map((s) => s.name)).toEqual(["A", "B", "C", "F", "Other"]);
        expect(series.find((s) => s.name === "Other").values).toEqual([3, 0]);
        // Five reasons fit without folding.
        expect(historyReasonSeries([{ pending: { A: 1, B: 1, C: 1, D: 1, E: 1 } }]).map((s) => s.name)).toHaveLength(5);
    });

    it.each([
        [0, 1],
        [0.8, 1],
        [3, 5],
        [130, 200],
        [512, 1000],
        [2400, 2500],
    ])("rounds an axis top of %j up to %j", (value, expected) => {
        expect(niceCeiling(value)).toBe(expected);
    });

    it("draws a chart per measure, QOS memory against its cap, and an hourly table", () => {
        const points = parseHistoryLines(
            [
                line("2026-11-05T13:00:01", {
                    qos: { normal: { mem: 256, cpu: 16, mem_cap: 500, cpu_cap: 256 } },
                    fairshare: 0.4,
                    priority: { min: 9000, median: 10000, max: 11000 },
                }),
                line("2026-11-05T13:05:01", {
                    qos: { normal: { mem: 320, cpu: 32, mem_cap: 500, cpu_cap: 256 } },
                    fairshare: 0.39,
                    priority: { min: 9000, median: 10100, max: 11000 },
                }),
                line("2026-11-05T14:00:01", { qos: {}, fairshare: 0.38 }),
            ].join("\n")
        );
        const root = document.createElement("div");
        root.innerHTML = renderHistoryCharts(points, 1, NOW.getTime());
        expect([...root.querySelectorAll(".history-title > span:first-child")].map((t) => t.textContent)).toEqual([
            "Pending jobs by reason",
            "Memory held under QOS normal (GB)",
            "Fair-share factor",
            "Median priority of pending jobs",
        ]);
        expect([...root.querySelectorAll(".history-legend")][0].textContent).toContain("QOSMaxMemoryPerUser");
        // The cap is one line held to the end of the range.
        const cap = root.querySelector(".history-reference");
        expect(cap.getAttribute("d").match(/M/g)).toHaveLength(1);
        expect(Number(cap.getAttribute("d").split("L").pop().split(",")[0])).toBe(640 - 12);
        // The hour-long silence between 13:05 and 14:00 breaks the line, and the lone 14:00 value is a marker.
        const fairShare = [...root.querySelectorAll(".history-chart")][2];
        expect(fairShare.querySelectorAll(".history-line")).toHaveLength(1);
        expect(fairShare.querySelectorAll(".history-point")).toHaveLength(1);
        const rows = root.querySelectorAll(".history-table tbody tr");
        expect(rows).toHaveLength(2);
        expect(rows[0].textContent).toContain("0.38");
    });

    it("falls back to memory per partition for a history without caps", () => {
        const root = document.createElement("div");
        root.innerHTML = renderHistoryCharts(parseHistoryLines(line("2026-11-05T13:00:01")), 7, NOW.getTime());
        const titles = [...root.querySelectorAll(".history-title")].map((t) => t.textContent);
        expect(titles[1]).toContain("Memory held in mit_normal (GB)");
        expect(titles[1]).toContain("caps not recorded");
        expect(titles).toHaveLength(2);
    });

    it("loads the history, switches ranges and reads out the snapshot under the pointer", async () => {
        const day = (date) =>
            [line(`${date}T13:00:01`), line(`${date}T13:05:01`, { pending: { Priority: 4 } })].join("\n");
        global.fetch = vi.fn(async (url) => {
            const match = /history\/(\d{4}-\d{2}-\d{2})\.jsonl$/.exec(url);
            return match ? new Response(day(match[1])) : new Response("", { status: 404 });
        });
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(NOW);
        const container = document.createElement("div");
        document.body.appendChild(container);
        try {
            await initQueueHistory({ container });
            const section = container.querySelector("#queue-history");
            expect(section.querySelectorAll(".history-chart").length).toBeGreaterThan(0);
            expect(global.fetch).toHaveBeenCalledTimes(8);

            section.querySelector('[data-history-range="1"]').dispatchEvent(new MouseEvent("click", { bubbles: true }));
            expect(section.querySelector(".squeue-status").textContent).toBe("loading");
            await vi.waitFor(() => expect(section.querySelector(".history-chart")).not.toBeNull());
            expect(section.querySelector('[data-history-range="1"]').getAttribute("aria-pressed")).toBe("true");

            const plot = section.querySelector(".history-chart");
            plot.querySelector("svg").dispatchEvent(new MouseEvent("pointermove", { bubbles: true, clientX: 0 }));
            const tooltip = plot.querySelector(".history-tooltip");
            expect(tooltip.hidden).toBe(false);
            expect(tooltip.querySelectorAll(".history-tooltip-row").length).toBeGreaterThan(0);
            expect(plot.querySelector(".history-crosshair").getAttribute("visibility")).toBe("visible");
            plot.querySelector("svg").dispatchEvent(new MouseEvent("pointerleave", { bubbles: true }));
            section.dispatchEvent(new MouseEvent("pointerleave"));
            expect(tooltip.hidden).toBe(true);
        } finally {
            stopMonitors();
            vi.useRealTimers();
            container.remove();
        }
    });

    it("keeps the charts and says so when a refresh fails", async () => {
        global.fetch = vi.fn(async () => {
            throw new TypeError("Failed to fetch");
        });
        const container = document.createElement("div");
        try {
            await initQueueHistory({ container });
            // Every day failing reads as no history rather than an error.
            expect(container.querySelector(".history-screen").textContent).toContain("No history");
        } finally {
            stopMonitors();
        }
    });

    it("says when there is no history, and marks the chosen range", () => {
        const root = document.createElement("div");
        root.innerHTML = renderQueueHistory({ days: 30, points: [] });
        expect(root.querySelector(".history-screen").textContent).toContain("No history for the last 30 days");
        expect(root.querySelector('[data-history-range="30"]').getAttribute("aria-pressed")).toBe("true");
        expect(root.querySelector('[data-history-range="7"]').getAttribute("aria-pressed")).toBe("false");
        // A range or width that is not one of the page's own falls back to the defaults.
        root.innerHTML = renderQueueHistory({ days: '7"><img src=x onerror=alert(1)>', points: [] }, "<b>");
        expect(root.querySelector("img")).toBeNull();
        expect(root.querySelector('[data-history-range="7"]').getAttribute("aria-pressed")).toBe("true");
        root.innerHTML = renderQueueHistory({ days: 7, error: "boom" });
        expect(root.querySelector(".squeue-status").textContent).toBe("unavailable");
    });
});

// squeue's fixed-width table: JOBID and ST right-aligned, the rest left-aligned.
const claimSqueueLine = (jobId, name, state) => `${jobId.padStart(20)} ${name.padEnd(32)} ${state.padStart(2)}`;
const CLAIM_SQUEUE_HEADER = claimSqueueLine("JOBID", "NAME", "ST");
const claimSqueueRow = (jobId, state) => claimSqueueLine(jobId, "dandicompute-dispatch-lfp", state);
const squeueSnapshot = (rows, { takenAt = Date.now(), exitStatus = "0" } = {}) => ({
    takenAt,
    exitStatus,
    stdout: [CLAIM_SQUEUE_HEADER, ...rows.map(([jobId, state]) => claimSqueueRow(jobId, state))].join("\n"),
});

describe("squeueArrayTaskStates", () => {
    it.each([
        ["a listed task", [["31036014_2", "R"]], { "31036014_2": "R" }],
        [
            "folded pending tasks",
            [["30967997_[3-5,9%4]", "PD"]],
            { "30967997_3": "PD", "30967997_4": "PD", "30967997_5": "PD", "30967997_9": "PD" },
        ],
        ["a stepped range", [["7_[1-5:2]", "PD"]], { "7_1": "PD", "7_3": "PD", "7_5": "PD" }],
        ["a job that is not an array task", [["31026200", "PD"]], {}],
    ])("reads %s", (_label, rows, expected) => {
        const tasks = squeueArrayTaskStates(squeueSnapshot(rows).stdout);
        expect(Object.fromEntries(tasks)).toEqual(expected);
    });

    it("gives null for output that is not squeue's table", () => {
        expect(squeueArrayTaskStates("slurm_load_jobs error: Socket timed out")).toBe(null);
    });
});

describe("liveQueueFromSnapshot", () => {
    it.each([
        ["no snapshot", null],
        ["a failed squeue", squeueSnapshot([["1_1", "R"]], { exitStatus: "1" })],
        ["unreadable output", { takenAt: Date.now(), exitStatus: "0", stdout: "garbled" }],
        ["no snapshot time", { ...squeueSnapshot([["1_1", "R"]]), takenAt: null }],
    ])("gives null for %s, so nothing is called lost", (_label, snapshot) => {
        expect(liveQueueFromSnapshot(snapshot)).toBe(null);
    });

    it("keeps an empty queue, in which every claimed task is gone", () => {
        const liveQueue = liveQueueFromSnapshot(squeueSnapshot([]));
        expect(liveQueue.tasks.size).toBe(0);
    });
});

describe("live queue job status", () => {
    const HOUR = 60 * 60 * 1000;
    const iso = (msAgo) => new Date(Date.now() - msAgo).toISOString();
    const claimedRun = (overrides = {}) => ({
        status: "running",
        hasBeenSubmitted: true,
        hasLogs: false,
        hasOutput: false,
        claim: "31036014_2",
        createdAt: iso(2 * HOUR),
        submittedAt: iso(HOUR),
        ...overrides,
    });

    afterEach(() => setLiveQueue(null));

    it.each([
        ["its task running", [["31036014_2", "R"]], {}, "R", "▶ Running"],
        ["its task pending again after a requeue", [["31036014_2", "PD"]], {}, "PD", "▶ Running"],
        ["its task gone", [["31036014_1", "R"]], {}, "absent", "⊘ Lost"],
        ["its task gone, though created days ago", [], { createdAt: iso(72 * HOUR) }, "absent", "⊘ Lost"],
        [
            "its task running, though created days ago",
            [["31036014_2", "R"]],
            { createdAt: iso(72 * HOUR) },
            "R",
            "▶ Running",
        ],
        ["no claim ID", [], { claim: null }, null, "▶ Running"],
        ["a claim newer than the snapshot", [], { submittedAt: iso(-HOUR) }, null, "▶ Running"],
        ["logs uploaded", [], { status: "failed", hasLogs: true }, null, "✗ Failed"],
    ])("reads a claimed capsule with %s", (_label, rows, overrides, expectedState, expectedLabel) => {
        setLiveQueue(liveQueueFromSnapshot(squeueSnapshot(rows)));
        const run = claimedRun(overrides);

        expect(liveTaskState(run)).toBe(expectedState);
        expect(runStatusBadge(run).label).toBe(expectedLabel);
    });

    it("does not call a capsule lost against a stale snapshot, falling back on Stalled after a day", () => {
        setLiveQueue(liveQueueFromSnapshot(squeueSnapshot([], { takenAt: Date.now() - HOUR })));
        const run = claimedRun({ createdAt: iso(30 * HOUR), submittedAt: iso(2 * HOUR) });

        expect(isLost(run)).toBe(false);
        expect(runStatusBadge(run).label).toBe("⚠ Stalled");
    });

    it("does not call a capsule lost without a snapshot", () => {
        expect(isLost(claimedRun())).toBe(false);
    });

    it("names the claimed task in the badge's tooltip", () => {
        setLiveQueue(liveQueueFromSnapshot(squeueSnapshot([])));

        expect(runStatusBadge(claimedRun()).title).toBe(
            "Claimed by array task 31036014_2, which is no longer in the queue, and no logs were uploaded"
        );
    });

    it("filters lost runs apart from running ones", () => {
        setLiveQueue(liveQueueFromSnapshot(squeueSnapshot([["31036014_2", "R"]])));
        const running = claimedRun();
        const lost = claimedRun({ claim: "31036014_5" });

        expect(applyFilter([running, lost], { status: "lost" })).toEqual([lost]);
        expect(applyFilter([running, lost], { status: "running" })).toEqual([running]);
    });

    it("does not offer a lost job as the pending rerun of a failed one", () => {
        setLiveQueue(liveQueueFromSnapshot(squeueSnapshot([])));
        const job = (jobId, overrides) => ({
            jobId,
            dandisetId: "000001",
            dandiPath: "a.nwb",
            pipelineName: "lfp",
            ...overrides,
        });
        const failed = job("job-old", { status: "failed", createdAt: iso(48 * HOUR) });
        const lost = job("job-new", claimedRun());

        markPendingReruns([failed, lost]);

        expect(failed.pendingRerun).toBe(null);
    });
});

describe("fetchQueueState claims", () => {
    let originalFetch;
    const STALLED_JOB = { ...SAMPLE_JOB, status: "stalled", job_completion_time: "" };
    const STALLED_PATHS = [SAMPLE_PATHS[0]];
    const markerPath = (time) => `${CAPSULE_DIRECTORY}/code/submitted_date-2026+11+30_time-${time}`;

    beforeEach(() => {
        sessionStorage.clear();
        originalFetch = global.fetch;
    });

    afterEach(() => {
        global.fetch = originalFetch;
        sessionStorage.clear();
    });

    // A queue whose manifest also lists the given claim markers, each served
    // from a blob of its own holding the given text (null: the blob 404s).
    function installQueueWithMarkers({ jobsTsv, markers }) {
        const jobsBlobUrl = tableBlobUrl();
        const pathsBlobUrl = tableBlobUrl();
        const markerBlobs = markers.map(([path, text]) => [path, tableBlobUrl(), text]);
        const manifest = JSON.stringify([
            ...JSON.parse(assetsJsonldManifest({ jobsBlobUrl, pathsBlobUrl })),
            ...markerBlobs.map(([path, blobUrl]) => ({ path, contentUrl: [blobUrl] })),
        ]);
        const { mock } = installQueueTablesFetch({
            dandisetId: "001697",
            jobsTsv,
            pathsTsv: makePathsTsv(STALLED_PATHS),
            jobsBlobUrl,
            pathsBlobUrl,
            manifestBody: manifest,
        });
        const tablesFetch = mock.getMockImplementation();
        mock.mockImplementation(async (url) => {
            const marker = markerBlobs.find(([, blobUrl]) => blobUrl === String(url));
            if (marker) return marker[2] === null ? new Response(null, { status: 404 }) : new Response(marker[2]);
            return tablesFetch(url);
        });
        return { mock, markerBlobUrls: markerBlobs.map(([, blobUrl]) => blobUrl) };
    }

    it("takes the claim from the jobs table's claim column, reading no marker", async () => {
        const jobsTsv = makeTsv([...JOBS_TSV_FIELD_NAMES, "claim"], [{ ...STALLED_JOB, claim: "31036014_2" }]);
        const { mock, markerBlobUrls } = installQueueWithMarkers({
            jobsTsv,
            markers: [[markerPath("00+18+49"), "31036014_9\n"]],
        });

        const [entry] = await fetchQueueState();

        expect(entry.claim).toBe("31036014_2");
        expect(mock.mock.calls.map(([url]) => String(url))).not.toContain(markerBlobUrls[0]);
    });

    it.each([
        [
            "the newest marker's claim",
            [
                [markerPath("00+18+49"), "30967995_9\n"],
                [markerPath("00+23+11"), "31036014_2\n"],
            ],
            "31036014_2",
        ],
        ["no claim from a marker holding something else", [[markerPath("00+18+49"), "claimed\n"]], null],
        ["no claim from a marker that cannot be read", [[markerPath("00+18+49"), null]], null],
        ["no claim without a marker", [], null],
    ])("falls back on the markers without a claim column, giving %s", async (_label, markers, expected) => {
        installQueueWithMarkers({ jobsTsv: makeJobsTsv([STALLED_JOB]), markers });

        const [entry] = await fetchQueueState();

        expect(entry.claim).toBe(expected);
    });

    it("reads no marker of a capsule that already uploaded logs", async () => {
        const failedJob = { ...STALLED_JOB, status: "failed" };
        const { mock, markerBlobUrls } = installQueueWithMarkers({
            jobsTsv: makeJobsTsv([failedJob]),
            markers: [[markerPath("00+18+49"), "31036014_2\n"]],
        });

        await fetchQueueState();

        expect(mock.mock.calls.map(([url]) => String(url))).not.toContain(markerBlobUrls[0]);
    });
});
