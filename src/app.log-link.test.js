// Opens a log's link through init. In a file of its own because init leaves the
// view mode and its document listeners behind, which other tests must not inherit.
const fs = require("node:fs");
const path = require("node:path");

const { hydrationIdle } = require("./app");

const INDEX_HTML = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const S3_URL = "https://dandiarchive.s3.amazonaws.com";
const blobUrl = (id) => `${S3_URL}/blobs/${id.slice(0, 3)}/${id.slice(3, 6)}/${id}`;
const toTsv = (rows) => rows.map((row) => row.join("\t")).join("\n") + "\n";

const JOB_ID = "job-000000000001";
const FAILED_JOB_ID = "job-000000000002";
const LOGS = {
    "nextflow.log": "the log text",
    "trace.txt": "name\tstatus\nsorting\tCOMPLETED\n",
    "dag.html": "<p>the graph</p>",
};
const LOG_BLOB_IDS = Object.fromEntries(Object.keys(LOGS).map((name, index) => [name, `ccclog${index}`]));
const RESPONSES = new Map([
    // Only the archive has a manifest, so reading the main queue would fail.
    [
        `${S3_URL}/dandisets/001873/draft/assets.jsonld`,
        JSON.stringify([
            { path: "derivatives/jobs.tsv", contentUrl: [blobUrl("aaajobs")] },
            { path: "derivatives/paths.tsv", contentUrl: [blobUrl("bbbpaths")] },
        ]),
    ],
    [
        blobUrl("aaajobs"),
        toTsv([
            ["job_id", "dandiset_id", "within_dandiset_path", "pipeline", "version", "params", "config", "status"],
            [JOB_ID, "000777", "sub-a/sub-a_ecephys.nwb", "aind+ephys", "v1.5.3", "p", "c", "successful"],
            [FAILED_JOB_ID, "000777", "sub-a/sub-a_ecephys.nwb", "aind+ephys", "v1.5.3", "p", "c", "failed"],
        ]),
    ],
    [
        blobUrl("bbbpaths"),
        toTsv([
            ["job_id", "path", "content_id"],
            ...[JOB_ID, FAILED_JOB_ID].flatMap((jobId) => {
                const capsule = `derivatives/dandiset-000777/sub-a/${jobId}`;
                const logs = Object.entries(LOG_BLOB_IDS).map(([name, id]) => [jobId, `${capsule}/logs/${name}`, id]);
                return [[jobId, `${capsule}/dataset_description.json`, "dddescription"], ...logs];
            }),
        ]),
    ],
    ...Object.entries(LOGS).map(([name, text]) => [blobUrl(LOG_BLOB_IDS[name]), text]),
]);

describe("opening the page at a log's link", () => {
    beforeEach(() => {
        const page = new DOMParser().parseFromString(INDEX_HTML, "text/html");
        document.body.innerHTML = page.body.innerHTML;
        vi.stubGlobal("matchMedia", () => ({ matches: false }));
        vi.stubGlobal(
            "fetch",
            vi.fn(async (url) => {
                const body = RESPONSES.get(String(url));
                return new Response(body ?? null, { status: body === undefined ? 404 : 200 });
            })
        );
    });

    afterEach(() => vi.unstubAllGlobals());

    it.each(["dashboard", "archive"])("shows only the error when the jobs of the %s do not load", async (view) => {
        fetch.mockImplementation(async () => new Response(null, { status: 503 }));
        const address = `?view=${view}&log=${JOB_ID}/nextflow.log`;
        window.history.replaceState(null, "", `/${address}`);
        document.dispatchEvent(new Event("DOMContentLoaded"));
        await vi.waitFor(() => expect(document.getElementById("error").textContent).toContain("HTTP 503"));
        await new Promise((resolve) => setTimeout(resolve));
        expect(document.getElementById("log-modal").hidden).toBe(true);
        expect(window.location.search).toBe(address);
    });

    it("opens a failed job's log on Common Issues", async () => {
        window.history.replaceState(null, "", `/?view=issues&source=archive&log=${FAILED_JOB_ID}/trace.txt`);
        document.dispatchEvent(new Event("DOMContentLoaded"));
        const body = document.getElementById("log-modal-body");
        await vi.waitFor(() => expect(body.querySelector("table")).not.toBeNull());
        await vi.waitFor(() => expect(document.querySelector("#runs .log-link")).not.toBeNull());
        expect(document.querySelector("#runs .log-link").dataset.logRef).toBe(`${FAILED_JOB_ID}/nextflow.log`);
    });

    it.each([
        ["archive", 0],
        ["main", 1],
    ])("points from the Common Issues of the %s queue to the archive in %d links", async (source, expectedLinks) => {
        // The same jobs serve as the main queue, which has no manifest otherwise.
        const respond = fetch.getMockImplementation();
        fetch.mockImplementation((url) => respond(String(url).replace("dandisets/001697/", "dandisets/001873/")));
        window.history.replaceState(null, "", `/?view=issues&source=${source}&log=job-999999999999/nextflow.log`);
        document.dispatchEvent(new Event("DOMContentLoaded"));
        const body = document.getElementById("log-modal-body");
        await vi.waitFor(() => expect(body.textContent).toContain("job-999999999999 is not on this page."));
        expect(body.querySelectorAll("a")).toHaveLength(expectedLinks);
    });

    it("shows each kind of archived log, and names it in the address", async () => {
        window.history.replaceState(null, "", `/?view=archive&log=${JOB_ID}/nextflow.log`);
        document.dispatchEvent(new Event("DOMContentLoaded"));
        const body = document.getElementById("log-modal-body");
        await vi.waitFor(() => expect(body.textContent).toBe("the log text"));
        await hydrationIdle();
        document.getElementById("log-modal-close").click();

        const logs = document.querySelector(`#runs [data-run-key$="${JOB_ID}"] details[data-section="logs"]`);
        logs.open = true;
        logs.dispatchEvent(new Event("toggle"));
        await hydrationIdle(); // opening a section redraws its card
        const openLog = async (label, selector) => {
            [...document.querySelectorAll("#runs .log-link")].find((button) => button.textContent === label).click();
            await vi.waitFor(() => expect(body.querySelector(selector)).not.toBeNull());
            return new URLSearchParams(window.location.search).get("log");
        };
        expect(await openLog("Nextflow Log", "pre")).toBe(`${JOB_ID}/nextflow.log`);
        expect(await openLog("Task Trace", "table")).toBe(`${JOB_ID}/trace.txt`);
        expect(await openLog("Pipeline DAG", "iframe")).toBe(`${JOB_ID}/dag.html`);
    });
});
