// Opens the Tests page through init. In a file of its own because init leaves
// the view mode and its document listeners behind, which other tests must not inherit.
const fs = require("node:fs");
const path = require("node:path");

const { getRunsInScope, hydrationIdle } = require("./app");

const INDEX_HTML = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const S3_URL = "https://dandiarchive.s3.amazonaws.com";
const JOBS_URL = `${S3_URL}/blobs/aaa/aaa/${"a".repeat(32)}`;
const PATHS_URL = `${S3_URL}/blobs/bbb/bbb/${"b".repeat(32)}`;

const toTsv = (rows) => rows.map((row) => row.join("\t")).join("\n") + "\n";
const JOBS_TSV = toTsv([
    ["job_id", "dandiset_id", "within_dandiset_path", "pipeline", "version", "params", "config", "status"],
    ["job-000000000001", "001849", "sub-a/sub-a_ecephys.nwb", "aind+ephys", "v1.2.4", "1cbdbee", "7940dfd", "failed"],
    ["job-000000000002", "000777", "sub-b/sub-b_ecephys.nwb", "aind+ephys", "v1.2.4", "1cbdbee", "7940dfd", "failed"],
]);

const RESPONSES = new Map([
    [
        `${S3_URL}/dandisets/001697/draft/assets.jsonld`,
        JSON.stringify([
            { path: "derivatives/jobs.tsv", contentUrl: [JOBS_URL] },
            { path: "derivatives/paths.tsv", contentUrl: [PATHS_URL] },
        ]),
    ],
    [JOBS_URL, JOBS_TSV],
    [PATHS_URL, toTsv([["job_id", "path", "content_id"]])],
]);

describe("the Tests page", () => {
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

    it("shows only the test Dandiset's jobs and applies its filter links in place", async () => {
        window.history.replaceState(null, "", "/?test");
        document.dispatchEvent(new Event("DOMContentLoaded"));
        await vi.waitFor(() => expect(document.querySelector("#summary a.stat-failed")).not.toBeNull());
        await hydrationIdle();

        expect(getRunsInScope().map((run) => run.dandisetId)).toEqual(["001849"]);
        expect(document.querySelector("#summary .stat-value").textContent).toBe("1");

        const click = new MouseEvent("click", { bubbles: true, cancelable: true });
        document.querySelector("#summary a.stat-failed").dispatchEvent(click);
        await hydrationIdle();

        expect(click.defaultPrevented).toBe(true);
        const params = new URLSearchParams(window.location.search);
        expect(params.has("test")).toBe(true);
        expect(params.get("status")).toBe("failed");
    });
});
