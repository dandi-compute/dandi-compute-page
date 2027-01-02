// The Params page and its tabs. In a file of its own because the registries are
// loaded once for the whole page, so other tests would get these fixtures.
const fs = require("node:fs");
const path = require("node:path");

const {
    chooseComparedPair,
    compareLines,
    compareParams,
    loadParamsPage,
    parseParamsTab,
    showParamsView,
} = require("./app");

const INDEX_HTML = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const CORE = "https://raw.githubusercontent.com/dandi-compute/dandi-compute-core/main/src/dandi_compute_code";
const AIND = `${CORE}/aind_ephys_pipeline`;
const PIPELINE_API = "https://api.github.com/repos/AllenNeuralDynamics/aind-ephys-pipeline";
const S3_URL = "https://dandiarchive.s3.amazonaws.com";
const blobUrl = (id) => `${S3_URL}/blobs/${id.slice(0, 3)}/${id.slice(3, 6)}/${id}`;

const registered = (path, description = "") => ({ path, md5: path, description });
const PARAMS = {
    "default-v1.5.2": registered("default-2.json", "The earlier defaults."),
    "default-v1.5.3": registered("default-3.json", "Replaces `skip` with `strategy`."),
    "lupin-v1.5.3": registered("lupin-3.json", "Selects Lupin <now>."),
    default: registered("default-3.json", "The current defaults."),
    lupin: registered("lupin-3.json", "The current Lupin set."),
};
const DEFAULT_3 = { pipeline_version: "1.5.3", job_dispatch: { strategy: "reset" }, spikesorting: { sorter: null } };
const MAIN_SHA = "b".repeat(40);
const jobs = [
    ["job-1", "aind+ephys", "1.5.3"],
    ["job-2", "aind+ephys", "1.5.3"],
    ["job-3", "aind+ephys", "v1.4.0"],
    ["job-7", "aind+ephys", "v1.5.3"],
    ["job-4", "aind+ephys", "v1.10.0+bbbbbbb"],
    ["job-5", "aind+ephys", "v1.10.0+bbbbbbb+ccccccc"],
    ["job-6", "lfp", "v0.13.1"],
].map(([id, pipeline, version]) => [id, "000777", "sub-a/sub-a.nwb", pipeline, version, "p", "c", "successful"]);
const toTsv = (rows) => rows.map((row) => row.join("\t")).join("\n") + "\n";
const RESPONSES = {
    [`${CORE}/queue/pipeline_configs.json`]: {
        pipelines: {
            "aind+ephys": { params: ["default", "lupin"] },
            lfp: { params: ["default"] },
            "new+kind": { params: ["first"] },
        },
    },
    [`${CORE}/lfp_pipeline/registries/registered_params.json`]: { default: { path: "lfp.json", md5: "lfp" } },
    [`${CORE}/lfp_pipeline/params/lfp.json`]: { filter_order: 4 },
    [`${AIND}/registries/registered_params.json`]: PARAMS,
    [`${AIND}/registries/registered_configs.json`]: {
        v8: registered("v8.config"),
        v9: registered("v9.config"),
        v10: registered("v10.config"),
        default: registered("v10.config"),
    },
    [`${AIND}/params/default-2.json`]: {
        pipeline_version: "1.5.2",
        job_dispatch: { skip: false },
        spikesorting: { sorter: null },
    },
    [`${AIND}/params/default-3.json`]: DEFAULT_3,
    [`${AIND}/params/lupin-3.json`]: { ...DEFAULT_3, spikesorting: { sorter: "lupin" } },
    [`${AIND}/configs/v8.config`]: "a\n",
    [`${AIND}/configs/v9.config`]: "a\nb\nc\nd\ne\nf\ng\nh\ni\nj\nk\nl\n",
    [`${AIND}/configs/v10.config`]: "a\nb\nc\nd\nx <y>\nf\ng\nh\ni\nj\nk\nl\n",
    "https://raw.githubusercontent.com/AllenNeuralDynamics/aind-ephys-pipeline/main/pipeline/default_params_schema.json":
        {
            type: "object",
            properties: {
                job_dispatch: { type: "object", properties: { strategy: { type: "string", default: "reset" } } },
            },
        },
    [`${S3_URL}/dandisets/001697/draft/assets.jsonld`]: [
        { path: "derivatives/jobs.tsv", contentUrl: [blobUrl("aaajobs")] },
        { path: "derivatives/paths.tsv", contentUrl: [blobUrl("bbbpaths")] },
    ],
    [blobUrl("aaajobs")]: toTsv([
        ["job_id", "dandiset_id", "within_dandiset_path", "pipeline", "version", "params", "config", "status"],
        ...jobs,
    ]),
    [blobUrl("bbbpaths")]: toTsv([
        ["job_id", "path", "content_id"],
        ...jobs.map(([id]) => [id, `derivatives/dandiset-000777/sub-a/${id}/dataset_description.json`, "ddd"]),
    ]),
    [`${PIPELINE_API}/commits/bbbbbbb`]: { sha: MAIN_SHA },
    [`${PIPELINE_API}/compare/1.5.3...${MAIN_SHA}`]: {
        ahead_by: 2,
        behind_by: 0,
        total_commits: 2,
        commits: [{ sha: "1234567890", commit: { message: "Fix <it>\n\nMore." } }],
        files: [
            { filename: "main.nf", status: "modified", additions: 3, deletions: 1 },
            { filename: "new.nf", status: "added", additions: 9, deletions: 0 },
        ],
    },
    [`${PIPELINE_API}/compare/1.5.3...1.4.0`]: {
        ahead_by: 0,
        behind_by: 4,
        total_commits: 0,
        commits: [],
        files: [],
    },
};

const runs = () => document.getElementById("runs");
const texts = (selector) => [...runs().querySelectorAll(selector)].map((el) => el.textContent.trim());
const param = (name) => new URLSearchParams(window.location.search).get(name);
const openPage = async (search) => {
    window.history.replaceState(null, "", `/${search}`);
    await loadParamsPage();
};
const change = (selector, value) => {
    const select = runs().querySelector(selector);
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
};
const resultRows = () =>
    [...runs().querySelectorAll(".compare-table tbody tr:not(.compare-section)")].map((tr) =>
        [...tr.cells].map((cell) => cell.textContent)
    );

beforeEach(() => {
    document.body.innerHTML = new DOMParser().parseFromString(INDEX_HTML, "text/html").body.innerHTML;
    sessionStorage.clear();
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.stubGlobal(
        "fetch",
        vi.fn(async (url) => {
            const body = RESPONSES[String(url)];
            if (body === undefined) return new Response(null, { status: 404 });
            return new Response(typeof body === "string" ? body : JSON.stringify(body), { status: 200 });
        })
    );
});
afterEach(() => vi.unstubAllGlobals());

describe("the Params page's tabs", () => {
    it.each([
        ["?view=params", "overview"],
        ["?view=params&tab=register", "register"],
        ["?view=params&tab=compare", "compare"],
        ["?view=params&tab=toString", "overview"],
    ])("reads %s as the %s tab", (search, expected) => {
        expect(parseParamsTab(search)).toBe(expected);
    });

    it("has one entry in the top bar, and a link to each tab", async () => {
        const topBar = [...document.querySelectorAll(".site-view-toggle-link")].map((link) => link.textContent);
        expect(topBar).toEqual([
            "Welcome",
            "Dashboard",
            "Parameters",
            "Curation",
            "Common Issues",
            "Archived Runs",
            "Status",
        ]);

        await openPage("?view=params");
        const tabs = [...runs().querySelectorAll(".page-tab")];
        expect(
            tabs.map((tab) => [tab.textContent, tab.getAttribute("href"), tab.getAttribute("aria-current")])
        ).toEqual([
            ["Overview", "?view=params", "page"],
            ["Register", "?view=params&tab=register", null],
            ["Compare", "?view=params&tab=compare", null],
        ]);
    });

    it("opens the Compare tab at the address of the former Comparisons page", async () => {
        window.history.replaceState(null, "", "/?view=compare");
        document.dispatchEvent(new Event("DOMContentLoaded"));
        await vi.waitFor(() => expect(texts(".compare-summary")).toHaveLength(1));
        expect([param("view"), param("tab")]).toEqual(["params", "compare"]);
        expect(document.querySelector(".site-params-link").getAttribute("aria-current")).toBe("page");
    });
});

describe("the Overview tab", () => {
    it("explains the approach and lists each pipeline's sets in the queue's order", async () => {
        await openPage("?view=params");
        expect(document.querySelector("h1").textContent).toBe("Pipeline Parameters");
        expect(document.querySelector(".page-subtitle").textContent).toBe("");
        expect(runs().textContent).toContain("small number of established parameter sets");

        const tables = [...runs().querySelectorAll("#params-in-use table")].map((table) => [
            ...[...table.closest(".params-pipeline").firstElementChild.children].map((part) => part.textContent),
            ...[...table.rows].map((row) => [...row.cells].map((cell) => cell.textContent)),
        ]);
        expect(tables).toEqual([
            [
                "aind-ephys",
                "2 sets",
                ["Set", "Spike sorter", "Description"],
                ["default", "Kilosort 4", "The current defaults."],
                ["lupin", "Lupin", "The current Lupin set."],
            ],
            ["lfp", "1 set", ["Set", "Description"], ["default", "No description yet."]],
            // A pipeline whose files the page does not find is still listed.
            ["new-kind", "1 set", ["Set", "Description"], ["first", "No description yet."]],
        ]);
        const links = [...runs().querySelectorAll("#params-in-use a")].map((link) => link.href.split("/").slice(-3));
        expect(links).toEqual([
            ["aind_ephys_pipeline", "params", "default-3.json"],
            ["aind_ephys_pipeline", "params", "lupin-3.json"],
            ["lfp_pipeline", "params", "lfp.json"],
        ]);
    });

    it("tells a pipeline that failed to load from one without sets", async () => {
        const answer = fetch.getMockImplementation();
        fetch.mockImplementation(async (url) => {
            if (String(url) === `${CORE}/queue/pipeline_configs.json`) {
                const pipelines = { "aind+ephys": { params: ["default"] }, lfp: { params: ["default"] }, idle: {} };
                return new Response(JSON.stringify({ pipelines }), { status: 200 });
            }
            if (String(url).includes("/aind_ephys_pipeline/registries/")) return new Response(null, { status: 503 });
            return answer(url);
        });
        await openPage("?view=params");
        const sections = [...runs().querySelectorAll("#params-in-use .params-pipeline")].map((group) => [
            group.querySelector("h3").textContent,
            group.lastElementChild.textContent,
        ]);
        expect(sections).toEqual([
            ["aind-ephys", "Its sets could not be loaded."],
            ["lfp", "SetDescriptiondefaultNo description yet."],
            ["idle", "No sets in use yet."],
        ]);
    });

    it("keeps the explanation when the sets cannot be loaded", async () => {
        fetch.mockImplementation(async () => new Response(null, { status: 500 }));
        await openPage("?view=params");
        expect(runs().textContent).toContain("DANDI Compute runs passively.");
        expect(texts("#params-in-use")).toEqual(["The sets in use could not be loaded."]);
    });
});

describe("switching tabs", () => {
    const shownView = () => runs().querySelector(".params-panel:not([hidden])").dataset.view;
    const click = (selector, options = {}) => {
        const evt = new MouseEvent("click", { bubbles: true, cancelable: true, ...options });
        // jsdom cannot follow a link, so one that is not handled in place is stopped here.
        window.addEventListener("click", (late) => late.preventDefault(), { once: true });
        let handled = null;
        document.addEventListener("click", (late) => (handled = late.defaultPrevented), { once: true });
        runs().querySelector(selector).dispatchEvent(evt);
        return handled;
    };
    const openFromScratch = async (search) => {
        window.history.replaceState(null, "", `/${search}`);
        document.dispatchEvent(new Event("DOMContentLoaded"));
        await vi.waitFor(() => expect(runs().querySelector(".params-panel:not([hidden]) > *")).not.toBeNull());
    };

    it("builds each tab once, and only hides it after that", async () => {
        await openFromScratch("?view=params");
        await vi.waitFor(() => expect(texts("#params-in-use h3")).toHaveLength(3));
        const overview = runs().querySelector("#params-in-use");

        expect(click(".page-tab[data-tab='register']")).toBe(true);
        await vi.waitFor(() => expect(runs().querySelector("#params-output")).not.toBeNull());
        expect([shownView(), window.location.search]).toEqual(["register", "?view=params&tab=register"]);
        expect(document.querySelector(".page-content").classList.contains("params-page")).toBe(true);
        expect(texts(".page-tab[aria-current]")).toEqual(["Register"]);

        const requests = fetch.mock.calls.length;
        click(".page-tab[data-tab='overview']");
        expect([shownView(), window.location.search]).toEqual(["overview", "?view=params"]);
        expect(runs().querySelector("#params-in-use")).toBe(overview);
        expect(document.querySelector(".page-content").classList.contains("params-page")).toBe(false);
        expect(fetch.mock.calls).toHaveLength(requests);
    });

    it("opens Compare where it was left, and Back leaves it again", async () => {
        await openFromScratch("?view=params");
        click(".page-tab[data-tab='compare']");
        await vi.waitFor(() => expect(texts(".compare-summary strong")).toHaveLength(1));
        change("[data-part='to']", "default-v1.5.2");
        await vi.waitFor(() => expect(param("to")).toBe("default-v1.5.2"));
        const left = window.location.search;

        click(".page-tab[data-tab='overview']");
        click(".page-tab[data-tab='compare']");
        expect(window.location.search).toBe(left);
        expect(runs().querySelector("[data-part='to']").value).toBe("default-v1.5.2");

        window.history.back();
        await vi.waitFor(() => expect(shownView()).toBe("overview"));
        expect(window.location.search).toBe("?view=params");
    });

    it("leaves the address alone when a tab finishes loading after it was left", async () => {
        await openFromScratch("?view=params");
        // A name that is not in the list makes Compare write the address once it has loaded.
        window.history.pushState(null, "", "?view=params&tab=compare&from=default-v9");
        const loaded = showParamsView();
        click(".page-tab[data-tab='overview']");
        await loaded;
        expect([shownView(), window.location.search]).toEqual(["overview", "?view=params"]);
    });

    it("keeps each kind of comparison as well, with the pair chosen in it", async () => {
        await openFromScratch("?view=params&tab=compare&from=default-v1.5.2&to=default");
        await vi.waitFor(() => expect(resultRows()).toHaveLength(3));
        change("[data-part='to']", "lupin-v1.5.3");
        await vi.waitFor(() => expect(param("to")).toBe("lupin-v1.5.3"));
        const chosen = window.location.search;

        expect(click(".compare-kinds [data-view='compare-config']")).toBe(true);
        expect([shownView(), window.location.search]).toEqual([
            "compare-config",
            "?view=params&tab=compare&what=config",
        ]);
        await vi.waitFor(() =>
            expect(runs().querySelector("[data-view='compare-config'] .compare-summary")).not.toBeNull()
        );

        // The tab leads back to the kind last shown, and the kind to the pair last chosen.
        click(".page-tab[data-tab='overview']");
        click(".page-tab[data-tab='compare']");
        expect(shownView()).toBe("compare-config");
        const requests = fetch.mock.calls.length;
        click("[data-view='compare-config'] .compare-kinds [data-view='compare-params']");
        expect([shownView(), window.location.search]).toEqual(["compare-params", chosen]);
        expect(fetch.mock.calls).toHaveLength(requests);
    });

    it("builds a comparison anew for another address, and drops what was still loading", async () => {
        await openFromScratch("?view=params");
        window.history.pushState(null, "", "?view=params&tab=compare&from=default-v9");
        const dropped = showParamsView();
        window.history.pushState(null, "", "?view=params&tab=compare&from=default-v1.5.2&to=lupin");
        await showParamsView();
        await dropped;
        expect(window.location.search).toBe("?view=params&tab=compare&from=default-v1.5.2&to=lupin");
        expect(runs().querySelectorAll(".params-panel[data-view='compare-params']")).toHaveLength(1);
        expect(runs().querySelector("[data-part='from']").value).toBe("default-v1.5.2");
    });

    it.each([
        ["overview", "#params-in-use table"],
        ["compare", ".compare-summary"],
        ["register", "#params-output"],
    ])("tries the %s tab again when it is opened after a failure", async (tab, loaded) => {
        const answer = fetch.getMockImplementation();
        fetch.mockImplementation(async () => new Response(null, { status: 503 }));
        await openFromScratch(tab === "overview" ? "?view=params" : `?view=params&tab=${tab}`);
        await vi.waitFor(() => expect(runs().querySelector(".params-panel").hasAttribute("data-failed")).toBe(true));

        fetch.mockImplementation(answer);
        click(`.page-tab[data-tab='${tab}']`);
        await vi.waitFor(() => expect(runs().querySelector(loaded)).not.toBeNull());
    });

    it("asks for the registries again after they could not be loaded", async () => {
        // They are kept for as long as the page is open, so only a fresh copy of it has none.
        // That copy must not react to the events of the other tests.
        const listening = vi.spyOn(document, "addEventListener").mockImplementation(() => {});
        delete require.cache[require.resolve("./app")];
        const fresh = require("./app");
        listening.mockRestore();

        const answer = fetch.getMockImplementation();
        fetch.mockImplementation(async () => new Response(null, { status: 503 }));
        window.history.replaceState(null, "", "/?view=params&tab=compare");
        await fresh.loadParamsPage();
        expect(texts(".compare-note")).toEqual([
            "Could not load the parameter sets. The registry could not be loaded.",
        ]);

        fetch.mockImplementation(answer);
        await fresh.showParamsView();
        expect(texts(".compare-summary")).toHaveLength(1);
    });

    it.each([
        ["?view=params&tab=compare&what=pipeline", `${PIPELINE_API}/compare/`, ".compare-note", ".compare-table"],
        ["?view=params&tab=compare", `${CORE}/queue/`, "option[value='lupin-v1.5.3'][selected]", "optgroup"],
        ["?view=params", `${AIND}/params/`, "table", "td:nth-child(3)"],
    ])("builds %s again when a part of it was missing", async (search, failing, before, after) => {
        const answer = fetch.getMockImplementation();
        fetch.mockImplementation(async (url, ...rest) =>
            String(url).startsWith(failing) ? new Response(null, { status: 403 }) : answer(url, ...rest)
        );
        await openFromScratch(search);
        await vi.waitFor(() => expect(runs().querySelector(".params-panel").hasAttribute("data-failed")).toBe(true));
        expect(runs().querySelector(before)).not.toBeNull();
        expect(runs().querySelector(after)).toBeNull();

        fetch.mockImplementation(answer);
        click(`.page-tab[aria-current]`);
        await vi.waitFor(() => expect(runs().querySelector(after)).not.toBeNull());
        expect(runs().querySelector(".params-panel").hasAttribute("data-failed")).toBe(false);
    });

    it("says when the Register form does not start from the pipeline's defaults", async () => {
        const answer = fetch.getMockImplementation();
        fetch.mockImplementation(async (url) =>
            String(url).endsWith("/default_params.json") ? new Response(null, { status: 503 }) : answer(url)
        );
        await openFromScratch("?view=params&tab=register");
        await vi.waitFor(() => expect(runs().querySelector("#params-output")).not.toBeNull());
        expect(texts("[role='alert']")[0]).toContain("default values could not be loaded");
    });

    it("moves the focus to the tab when what had it is no longer shown", async () => {
        await openFromScratch("?view=params");
        runs().querySelector(".landing-conditions a").focus();
        click(".landing-conditions a");
        expect(shownView()).toBe("compare-params");
        expect(document.activeElement.textContent).toBe("Compare");
    });

    it("leaves a click that opens a new browser tab to the browser", async () => {
        await openFromScratch("?view=params");
        expect(click(".page-tab[data-tab='register']", { ctrlKey: true })).toBe(false);
        expect(shownView()).toBe("overview");
    });
});

describe("the Register tab", () => {
    it("shows the form, with the steps to submit a file in order", async () => {
        await openPage("?view=params&tab=register");
        expect(texts(".params-intro")[0]).toContain("Create a custom parameter file");
        expect(JSON.parse(runs().querySelector("#params-output").textContent)).toEqual({
            job_dispatch: { strategy: "reset" },
        });
        expect(texts(".params-instructions-num")).toEqual(["1", "2", "3", "4", "5"]);
    });

    it("says so when the schema cannot be loaded, and tries again when opened again", async () => {
        const answer = fetch.getMockImplementation();
        fetch.mockImplementation(async () => new Response(null, { status: 500 }));
        await openPage("?view=params&tab=register");
        expect(texts("[data-view='register'] [role='alert']")).toEqual(["Failed to load parameter schema (HTTP 500)."]);

        fetch.mockImplementation(answer);
        await showParamsView();
        expect(runs().querySelector("#params-output")).not.toBeNull();
    });
});

describe("the Compare tab", () => {
    it("compares the first two sets in use, and offers each file once", async () => {
        await openPage("?view=params&tab=compare");
        expect(texts("[data-part='from'] option")).toEqual([
            "default (default-v1.5.3)",
            "lupin (lupin-v1.5.3)",
            "default-v1.5.2",
        ]);
        expect(texts("[data-part='to'] option")).toEqual(["lupin (lupin-v1.5.3)", "default-v1.5.2"]);
        expect(texts(".compare-summary strong")).toEqual(["1 of 3 parameters differs"]);
        expect(resultRows()).toEqual([["sorter", 'null→"lupin"', "~ changed"]]);
        expect(runs().querySelector("[data-part='about'] dd code").textContent).toBe("skip");
        expect(runs().querySelector("[data-part='about']").textContent).toContain("Selects Lupin <now>.");
    });

    it("shows each kind of change under its section, and the unchanged ones on request", async () => {
        await openPage("?view=params&tab=compare&from=default-v1.5.2&to=default");
        expect(texts(".compare-summary .compare-badge")).toEqual(["~ 1 changed", "+ 1 added", "− 1 removed"]);
        expect(texts(".compare-section")).toEqual(["General1", "job_dispatch2"]);
        expect(resultRows()).toEqual([
            ["pipeline_version", '"1.5.2"→"1.5.3"', "~ changed"],
            ["strategy", '–→"reset"', "+ added"],
            ["skip", "false→–", "− removed"],
        ]);

        const toggle = runs().querySelector("[data-part='hide-same']");
        toggle.checked = false;
        toggle.dispatchEvent(new Event("change", { bubbles: true }));
        expect(resultRows().at(-1)).toEqual(["sorter", "null", "same"]);
        expect(param("all")).toBe("1");
    });

    it("keeps the pair in the address by names that do not move on, and swaps it", async () => {
        await openPage("?view=params&tab=compare");
        change("[data-part='to']", "default-v1.5.2");
        await vi.waitFor(() => expect(resultRows()).toHaveLength(3));
        expect([param("from"), param("to")]).toEqual(["default-v1.5.3", "default-v1.5.2"]);

        runs().querySelector("[data-part='swap']").click();
        await vi.waitFor(() => expect(texts(".compare-table thead th")[1]).toBe("default-v1.5.2 → default-v1.5.3"));
        expect([param("from"), param("to")]).toEqual(["default-v1.5.2", "default-v1.5.3"]);

        // Choosing as From what To holds swaps them too.
        change("[data-part='from']", "default-v1.5.3");
        await vi.waitFor(() => expect(texts(".compare-table thead th")[1]).toBe("default-v1.5.3 → default-v1.5.2"));
    });

    it("downloads the differing parameters as TSV", async () => {
        let blob = null;
        vi.stubGlobal(
            "URL",
            Object.assign(URL, { createObjectURL: (b) => (blob = b) && "blob:x", revokeObjectURL: () => {} })
        );
        const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
        await openPage("?view=params&tab=compare");
        runs().querySelector("[data-part='download']").click();
        expect(click).toHaveBeenCalledOnce();
        expect(await blob.text()).toBe(
            'parameter\tdefault-v1.5.3\tlupin-v1.5.3\tchange\nspikesorting.sorter\tnull\t"lupin"\tchanged\n'
        );
        click.mockRestore();
    });

    it("shows the newest two configs as changed lines with their context", async () => {
        await openPage("?view=params&tab=compare&what=config");
        expect(texts("[data-part='from'] option")).toEqual(["default (v10)", "v9", "v8"]);
        expect(runs().querySelector("[data-part='from']").value).toBe("v9");
        expect(texts(".compare-summary .compare-badge")).toEqual(["+ 1 added", "− 1 removed"]);
        expect(texts(".compare-lines tbody tr")).toEqual([
            "1 unchanged line",
            ...["22b", "33c", "44d", "5−e", "5+x <y>", "66f", "77g", "88h"],
            "4 unchanged lines",
        ]);

        change("[data-part='from']", "v8");
        expect([param("what"), param("from"), param("to")]).toEqual(["config", "v8", "v10"]);
    });

    it("links to each kind of comparison", async () => {
        await openPage("?view=params&tab=compare&what=config");
        const links = [...runs().querySelectorAll(".compare-kinds a")];
        expect(links.map((link) => [link.textContent, link.getAttribute("href"), link.ariaCurrent])).toEqual([
            ["Parameter sets", "?view=params&tab=compare", null],
            ["Cluster configs", "?view=params&tab=compare&what=config", "true"],
            ["Pipeline versions", "?view=params&tab=compare&what=pipeline", null],
        ]);
    });

    it("never shows one pair's result under the names of another", async () => {
        const respond = fetch.getMockImplementation();
        let finish = null;
        fetch.mockImplementation((url) =>
            String(url).endsWith("default-2.json")
                ? new Promise((resolve) => (finish = () => resolve(new Response(null, { status: 503 }))))
                : respond(url)
        );
        await openPage("?view=params&tab=compare");
        const toggle = runs().querySelector("[data-part='hide-same']");
        const download = runs().querySelector("[data-part='download']");
        const shown = runs().querySelector("[data-part='result']").innerHTML;

        change("[data-part='to']", "default-v1.5.2");
        expect(download.disabled).toBe(true);
        toggle.click();
        expect(runs().querySelector("[data-part='result']").innerHTML).toBe(shown);
        expect(runs().querySelector("[data-part='result']").getAttribute("aria-busy")).toBe("true");

        await vi.waitFor(() => expect(finish).not.toBeNull());
        finish();
        await vi.waitFor(() => expect(texts(".compare-note")[0]).toContain("default-2.json (HTTP 503)"));
        toggle.click();
        expect(texts(".compare-note")[0]).toContain("default-2.json (HTTP 503)");
        expect(download.disabled).toBe(true);
    });

    it("keeps the last choice when an earlier one answers later", async () => {
        const respond = fetch.getMockImplementation();
        let answer = null;
        await openPage("?view=params&tab=compare");
        fetch.mockImplementation((url) =>
            String(url).endsWith("default-2.json")
                ? new Promise((resolve) => (answer = () => resolve(respond(url))))
                : respond(url)
        );
        change("[data-part='to']", "default-v1.5.2");
        await vi.waitFor(() => expect(answer).not.toBeNull());
        change("[data-part='to']", "lupin-v1.5.3");
        await vi.waitFor(() => expect(resultRows()).toHaveLength(1));
        answer();
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(texts(".compare-table thead th")[1]).toBe("default-v1.5.3 → lupin-v1.5.3");
        expect(resultRows()).toHaveLength(1);
    });

    it("says when the address names something that is not in the list", async () => {
        await openPage("?view=params&tab=compare&from=default-v9&to=default-v1.5.2");
        expect(texts("[data-part='missing']")).toEqual([
            "default-v9 is not in the list, so default (default-v1.5.3) is shown instead.",
        ]);
        expect([param("from"), param("to")]).toEqual(["default-v1.5.3", "default-v1.5.2"]);
    });

    it("reads out only the sentence above the table", async () => {
        await openPage("?view=params&tab=compare");
        expect(texts("[role=status]")).toEqual(["1 of 3 parameters differs~ 1 changed"]);
    });

    it("compares the two newest versions of the AIND pipeline, and no others", async () => {
        await openPage("?view=params&tab=compare&what=pipeline");
        // One commit has one entry, as 1.5.3 and v1.5.3 do, and 1.10 comes after 1.5.
        expect(texts("[data-part='from'] option")).toEqual(["1.10.0+bbbbbbb", "1.5.3", "1.4.0"]);
        expect(runs().querySelector("[data-part='from']").value).toBe("1.5.3");
        expect(texts("[data-part='about'] dd")[0]).toBe("Used by 3 jobs.");
        expect(texts(".compare-summary strong")).toEqual(["2 commits, 2 files changed"]);
        expect(resultRows()).toEqual([
            ["1234567", "Fix <it>"],
            ["main.nf", "+3 −1", "~ changed"],
            ["new.nf", "+9 −0", "+ added"],
        ]);
        // One comparison, not one for every pair.
        expect(fetch.mock.calls.filter(([url]) => String(url).includes("/compare/"))).toHaveLength(1);
    });

    it.each([
        ["1.4.0", "1.4.0 came before 1.5.3. Swap the two to see what changed."],
        ["1.10.0+bbbbbbb", "GitHub allows only so many of these requests an hour, and they are used up for now."],
    ])("explains a comparison of 1.5.3 with %s that GitHub shows nothing for", async (to, expected) => {
        const respond = fetch.getMockImplementation();
        fetch.mockImplementation(async (url) =>
            String(url).endsWith(MAIN_SHA) ? new Response(null, { status: 403 }) : respond(url)
        );
        await openPage(`?view=params&tab=compare&what=pipeline&from=1.5.3&to=${encodeURIComponent(to)}`);
        expect(texts(".compare-note")[0]).toBe(expected);
        expect(runs().querySelector(".compare-note a").href).toContain("/compare/1.5.3...");
    });

    it("says when the lists or a file cannot be loaded", async () => {
        const respond = fetch.getMockImplementation();
        fetch.mockImplementation(async (url) =>
            /lupin-3|001697/.test(url) ? new Response(null, { status: 503 }) : respond(url)
        );
        await openPage("?view=params&tab=compare");
        expect(texts(".compare-note")[0]).toContain("lupin-3.json (HTTP 503)");
        expect(runs().querySelector("[data-part='download']").disabled).toBe(true);
        await openPage("?view=params&tab=compare&what=pipeline");
        expect(texts(".compare-note")[0]).toContain("Could not load the pipeline versions.");
    });
});

describe("comparing", () => {
    it("takes a list as one value, and an empty object as a value", () => {
        const rows = compareParams({ a: { list: [1, 2], none: {} } }, { a: { list: [1, 3], none: {} } });
        expect(rows.map(({ path, change }) => [path, change])).toEqual([
            ["a.list", "changed"],
            ["a.none", "same"],
        ]);
    });

    it("counts the settings of an emptied object, not the object", () => {
        const rows = compareParams({ a: { b: { c: 1 } }, d: null }, { a: { b: {} }, d: { e: 2 } });
        expect(rows.map(({ path, change }) => [path, change])).toEqual([
            ["d.e", "added"],
            ["a.b.c", "removed"],
            ["d", "removed"],
        ]);
    });

    it("keeps the lines after an inserted one unchanged", () => {
        const lines = compareLines("a\nb\nc\n", "a\nnew\nb\nc\n");
        expect(lines.map(({ change, from, to }) => [change, from, to])).toEqual([
            ["same", 1, 1],
            ["added", null, 2],
            ["same", 2, 3],
            ["same", 3, 4],
        ]);
    });

    const choice = (id, inUse = false) => ({ id, names: [id], inUse });
    it.each([
        ["the first two in use", [choice("a", true), choice("b", true), choice("c")], {}, ["a", "b"]],
        ["the newest two", [choice("3", true), choice("2"), choice("1")], {}, ["2", "3"]],
        ["the pair asked for", [choice("3"), choice("2"), choice("1")], { from: "1", to: "3" }, ["1", "3"]],
        ["another than From", [choice("3"), choice("2"), choice("1")], { from: "3" }, ["3", "2"]],
        ["another than To", [choice("3"), choice("2"), choice("1")], { to: "2" }, ["3", "2"]],
        ["known names only", [choice("3"), choice("2")], { from: "nope", to: "nope" }, ["2", "3"]],
    ])("chooses %s", (_label, choices, asked, expected) => {
        const pair = chooseComparedPair(choices, asked);
        expect([pair.from.id, pair.to.id]).toEqual(expected);
    });
});
