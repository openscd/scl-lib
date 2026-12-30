// Adds a version selector to the toolbar of every docs page. All versions share
// this one file, so changes here also apply to docs that are already published.
(async () => {
  const site = new URL(".", document.currentScript.src).href;
  const [current, ...rest] = location.href
    .slice(site.length)
    .split(/[?#]/)[0]
    .split("/");
  const page = rest.join("/") || "index.html";

  const response = await fetch(`${site}versions.json`, { cache: "no-cache" });
  const { latest, versions } = await response.json();

  const select = document.createElement("select");
  select.setAttribute("aria-label", "Documentation version");
  select.style.cssText =
    "position:relative;z-index:1;min-width:6rem;max-width:max(6rem,18vw);margin:0 0.25rem;padding:0.2rem 0.4rem;" +
    "color:var(--color-text);background:var(--color-background);" +
    "border:1px solid var(--color-accent);border-radius:4px;font:inherit";
  for (const version of versions) {
    const label = version === latest ? `${version} (latest)` : version;
    select.add(new Option(label, version, false, version === current));
  }

  select.addEventListener("change", async () => {
    const target = `${site}${select.value}/`;
    // Not every page exists in every version
    const { ok } = await fetch(target + page, { method: "HEAD" }).catch(() => ({
      ok: false,
    }));
    location.href = ok ? target + page : `${target}index.html`;
  });
  // The browser may restore the previous choice when navigating back
  addEventListener("pageshow", () => (select.value = current));

  const title = document.querySelector("#tsd-search > .title");
  // On small screens, leave room for the selector, search and menu
  title.style.cssText =
    "display:inline-block;vertical-align:middle;white-space:nowrap;" +
    "max-width:calc(100vw - 15.5rem);overflow:hidden;text-overflow:ellipsis";
  title.after(select);
})();
