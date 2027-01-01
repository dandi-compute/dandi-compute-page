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
const CAPSULE = `derivatives/dandiset-000777/sub-a/${JOB_ID}`;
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
        ]),
    ],
    [
        blobUrl("bbbpaths"),
        toTsv([
            ["job_id", "path", "content_id"],
            [JOB_ID, `${CAPSULE}/dataset_description.json`, "dddescription"],
            ...Object.entries(LOG_BLOB_IDS).map(([name, id]) => [JOB_ID, `${CAPSULE}/logs/${name}`, id]),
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

    it("shows each kind of archived log, whose buttons link to the archive", async () => {
        window.history.replaceState(null, "", `/?view=archive&job=${JOB_ID}&log=nextflow.log`);
        document.dispatchEvent(new Event("DOMContentLoaded"));
        const body = document.getElementById("log-modal-body");
        await vi.waitFor(() => expect(body.textContent).toBe("the log text"));
        await hydrationIdle();
        document.getElementById("log-modal-close").click();

        const logs = document.querySelector('#runs details[data-section="logs"]');
        logs.open = true;
        logs.dispatchEvent(new Event("toggle"));
        await hydrationIdle(); // opening a section redraws its card
        const openLog = async (label, selector) => {
            [...document.querySelectorAll("#runs .log-link")].find((button) => button.textContent === label).click();
            await vi.waitFor(() => expect(body.querySelector(selector)).not.toBeNull());
            return document.getElementById("log-modal-external").getAttribute("href");
        };
        const linkTo = (name) => `?view=archive&job=${JOB_ID}&log=${name}`;
        expect(await openLog("Nextflow Log", "pre")).toBe(linkTo("nextflow.log"));
        expect(await openLog("Task Trace", "table")).toBe(linkTo("trace.txt"));
        expect(await openLog("Pipeline DAG", "iframe")).toBe(linkTo("dag.html"));
    });
});
