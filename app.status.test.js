// @vitest-environment jsdom
// Opens the Status page the way a browser does, from index.html.

const fs = require("fs");
const path = require("path");
const { stopMonitors } = require("./app");

const INDEX_HTML = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");

afterEach(() => {
    stopMonitors();
    vi.unstubAllGlobals();
});

it("fills every section when the page opens", () => {
    document.body.innerHTML = new DOMParser().parseFromString(INDEX_HTML, "text/html").body.innerHTML;
    window.history.replaceState(null, "", "/?view=status");
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.stubGlobal(
        "fetch",
        vi.fn(async () => new Response(null, { status: 404 }))
    );
    document.dispatchEvent(new Event("DOMContentLoaded"));

    const sections = [...document.querySelectorAll(".status-section")].map((section) => [
        section.querySelector("h2").textContent,
        section.querySelector("div").childElementCount > 0,
    ]);
    expect(sections).toEqual([
        ["SLURM Queue", true],
        ["Queue History", true],
        ["Job Coverage", true],
        ["Disk Usage", true],
        ["Work Directory", true],
        ["Checksum Coverage", true],
        ["Blob Evictions", true],
    ]);
});
