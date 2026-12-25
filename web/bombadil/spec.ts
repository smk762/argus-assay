// Bombadil specification for the static demo (`make pages`: the tape from fixture/, argus-mint
// answered in the tab by src/lib/demoMint.ts). argus-ci's reusable bombadil.yml runs it on every PR
// (.github/workflows/ci.yml, job `bombadil`): Bombadil drives a browser around out/ at random
// (clicks, typing, scrolling, back/reload) for a minute (45 minutes a night) and checks every property below in each
// state it reaches (#110).
//
// Locally, from web/ (the devDependency carries the Linux and macOS arm64 binaries; it needs a
// local Chrome or Chromium on PATH):
//
//   make -C .. pages
//   node bombadil/relax-csp.mjs out   # or no page hydrates under Bombadil and every property passes on nothing;
//                                     # it rewrites out/ in place, so rebuild before using that out/ for anything else
//   node <a static server for out/ on 127.0.0.1:4173>   # bombadil.yml's "Serve the build" step has one
//   npx bombadil browser test --headless --no-sandbox --exit-on-violation --time-limit 3m \
//     --output-path bombadil-output http://127.0.0.1:4173/ bombadil/spec.ts
//
// A violation exits 2 and prints a `--reproduce` command; `npx bombadil browser inspect
// bombadil-output` steps through the trace. Only point this at the static demo: random clicks press
// any button a live argus-mint offers. Exploration stays on the origin, so no outside link is followed.
//
// Extractors and custom actions run inside the page, so each is self-contained (no module-scope
// helpers or constants) and returns JSON.
//
// What the page shows is read from three marks the components carry for this file: `data-badge` on
// every status badge and `data-status` (the wire value) on a draft's or catalogue file's
// (components/ui.tsx Badge), and `data-awaiting` beside a draft's badge (DraftView.tsx). A control
// that is on while its mark is missing fails its property, so a dropped mark shows up as a failure.

import { always } from "@antithesishq/bombadil";
import { isAction } from "@antithesishq/bombadil/actions";
import { actions, extract, registerCustomAction, weighted } from "@antithesishq/bombadil/browser";
import { defaultActions } from "@antithesishq/bombadil/browser/defaults";
import { clicks, inputs } from "@antithesishq/bombadil/browser/defaults/actions";

// Uncaught exceptions, unhandled rejections, console errors (which include CSP violation reports)
// and HTTP 4xx/5xx: the static demo should produce none. A call the demo can't make rejects with
// NotInDemo, so every such call must be caught and shown, never left unhandled.
export {
  noConsoleErrors,
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
} from "@antithesishq/bombadil/browser/defaults/properties";

type Page = {
  /** Badges missing their mark or their word, as their text. */
  badBadges: string[];
  /** Queue rows with no status badge. */
  rowsWithoutBadge: number;
  /** On a draft's or a catalogue file's page: the status its title badge carries, once loaded. */
  status: string | null;
  /** On a draft's page: who argus-mint still waits for. */
  awaiting: string[];
  /** Enabled review buttons, by label. */
  moderatorControls: string[];
  ownerControls: string[];
  /** Enabled publish buttons. */
  publishControls: string[];
  /** Enabled edit and customise controls on a draft's page: buttons by label, fields by tag. */
  editControls: string[];
  /** A catalogue file's decision buttons, enabled or not. */
  catalogueControls: string[];
  /** The selected queue filter's count (null while the queue loads, -1 if it isn't a number) and the rows shown. */
  queueCount: number | null;
  queueRows: number;
  /** Where the planted moderator token has turned up. */
  tokenLeaks: string[];
  /** `prepare` has run in this tab. */
  prepared: boolean;
  /** /health's publish capability as the tape records it: "true", "false", or null before `prepare`. */
  publishCapability: string | null;
  /** Every draft's and catalogue file's page on the tape, for `goto` (empty before `prepare`). */
  paths: string[];
};

const page = extract((state): Page => {
  const doc = state.document;
  const win = state.window;
  const path = win.location.pathname;
  const main = doc.querySelector("main");
  const text = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
  const buttons = Array.from(main ? main.querySelectorAll("button") : []);
  const enabled = (labels: string[]) => buttons.filter((b) => !b.disabled && labels.includes(text(b))).map(text);

  // ---- Status badges (rule 7).
  const badBadges = Array.from(doc.querySelectorAll("[data-badge]"))
    .filter((badge) => {
      const mark = badge.querySelector(':scope > [aria-hidden="true"]');
      const word = Array.from(badge.childNodes)
        .filter((node) => node !== mark)
        .map((node) => node.textContent ?? "")
        .join("");
      return !mark || text(mark) === "" || !/\p{L}/u.test(word);
    })
    .map((badge) => text(badge) || "(empty)");

  // ---- The queue.
  const onQueue = path === "/";
  const rows = onQueue && main ? Array.from(main.querySelectorAll("li")).filter((li) => li.querySelector('a[href*="/drafts/"]')) : [];
  const tab = onQueue && main ? main.querySelector('[role="tablist"] [role="tab"][aria-selected="true"]') : null;
  const countText = tab ? text(tab.querySelector("span") ?? tab) : "";
  // The tab's count is empty until the drafts arrive (app/page.tsx); a count that isn't a number is -1.
  const queueCount = !tab || (tab.querySelector("span") && countText === "") ? null : /^\d+$/.test(countText) ? Number(countText) : -1;

  // ---- A draft's or a catalogue file's page: the title's badge, and who is awaited.
  const onDraft = /^\/drafts\/[^/]+\/?$/.test(path);
  const onCatalogueFile = /^\/catalogue\/[^/]+\/[^/]+/.test(path);
  const titleBadge = (onDraft || onCatalogueFile) && main ? main.querySelector("h1 + div [data-status]") : null;
  const status = titleBadge ? titleBadge.getAttribute("data-status") : null;
  const awaitingMark = onDraft && main ? main.querySelector("h1 + [data-awaiting]") : null;
  const awaiting = ((awaitingMark && awaitingMark.getAttribute("data-awaiting")) || "").split(" ").filter(Boolean);
  const fields = onDraft && main ? Array.from(main.querySelectorAll<HTMLInputElement>("input, textarea, select")).filter((f) => !f.disabled) : [];

  // ---- The moderator token (rule 4): `prepare` plants this one, as if the moderator had set it.
  const token = "bombadil-moderator-token-5f1c9a";
  const tokenLeaks: string[] = [];
  const history = state.navigationHistory;
  if (win.location.href.includes(token)) tokenLeaks.push("the URL");
  if ([...history.back, history.current, ...history.forward].some((entry) => entry.url.includes(token))) tokenLeaks.push("the history");
  if (Array.from(doc.querySelectorAll("[href], [src], [action]")).some((el) => ["href", "src", "action"].some((a) => (el.getAttribute(a) ?? "").includes(token))))
    tokenLeaks.push("a link");
  if (doc.body && doc.body.innerText.includes(token)) tokenLeaks.push("the page text");
  if (doc.cookie.includes(token)) tokenLeaks.push("a cookie");
  let prepared = false;
  let publishCapability: string | null = null;
  let paths: string[] = [];
  try {
    for (let i = 0; i < win.localStorage.length; i++) {
      const key = win.localStorage.key(i) ?? "";
      if (key.includes(token) || (win.localStorage.getItem(key) ?? "").includes(token)) tokenLeaks.push(`localStorage (${key})`);
    }
    prepared = win.sessionStorage.getItem("assay-moderator-token") === token;
    publishCapability = win.sessionStorage.getItem("bombadil-publish");
    paths = (win.sessionStorage.getItem("bombadil-paths") ?? "").split(" ").filter(Boolean);
  } catch {
    // Storage is off: nothing can be kept there, and `prepare` can't run.
  }

  return {
    badBadges,
    rowsWithoutBadge: rows.filter((li) => !li.querySelector("[data-badge]")).length,
    status,
    awaiting,
    moderatorControls: onDraft ? enabled(["Approve image", "Reject"]) : [],
    ownerControls: onDraft ? enabled(["Approve as demo owner", "Reject as demo owner", "Approve with wallet", "Reject with wallet"]) : [],
    publishControls: onDraft ? enabled(["Pin and sign", "Mint: pin and sign"]) : [],
    editControls: onDraft
      ? [...enabled(["Customise card", "Bake as demo owner", "Sign with wallet and bake", "Plain style"]), ...fields.map((f) => f.tagName.toLowerCase())]
      : [],
    catalogueControls: onCatalogueFile ? buttons.map(text).filter((label) => label === "Approve" || label === "Retire") : [],
    queueCount,
    queueRows: rows.length,
    tokenLeaks,
    prepared,
    publishCapability,
    paths,
  };
});

// ---- Properties ------------------------------------------------------------------------------

// Rule 7: a status is never colour alone. Every badge has its mark and a word, and every queue row
// has a badge.
export const statusBadgesHaveMarkAndWord = always(() => page.current.badBadges.length === 0 && page.current.rowsWithoutBadge === 0);

// Rule 1: Approve and Reject are on only while argus-mint says the draft is pending and still waits
// for that reviewer. The fixture has rejected drafts that still name the owner, and a draft leaves
// "pending" in the tab as soon as either reviewer rejects.
export const moderatorReviewsOnlyWhenAwaited = always(
  () => page.current.moderatorControls.length === 0 || (page.current.status === "pending" && page.current.awaiting.includes("moderator")),
);
export const ownerReviewsOnlyWhenAwaited = always(
  () => page.current.ownerControls.length === 0 || (page.current.status === "pending" && page.current.awaiting.includes("owner")),
);

// Publish is on only for an approved draft, and only where /health has the publish capability (the
// tape's, which `prepare` reads; until it has, only the status is checked).
export const publishOnlyWhenApprovedAndAble = always(
  () => page.current.publishControls.length === 0 || (page.current.status === "approved" && page.current.publishCapability !== "false"),
);

// A catalogue file only moves draft -> approved -> retired: Approve is offered on a draft, Retire
// on an approved file, and nothing on a retired one.
export const catalogueOffersOnlyTheValidStep = always(() =>
  page.current.catalogueControls.every((label) => (label === "Approve" ? page.current.status === "draft" : page.current.status === "approved")),
);

// Rule 4: the moderator token stays in sessionStorage. It never reaches the URL, a link, the page's
// text, a cookie or localStorage.
export const moderatorTokenStaysInTheTab = always(() => page.current.tokenLeaks.length === 0);

// A published card can't change: its page has no enabled field, Customise or Bake, including in an
// editor that was open when it was published.
export const publishedDraftIsReadOnly = always(() => page.current.status !== "published" || page.current.editControls.length === 0);

// The number on the selected queue filter is the number of rows under it.
export const queueCountMatchesRows = always(() => page.current.queueCount === null || page.current.queueCount === page.current.queueRows);

// ---- Actions ---------------------------------------------------------------------------------

// Once per tab: plants a moderator token where lib/token.ts keeps it (the demo hides the key icon,
// since its argus-mint checks none), remembers a reviewer's name as lib/reviewer.ts does (Approve,
// Reject and the catalogue decision stay off without one, and random typing rarely fills it), and
// notes the tape's publish capability and its pages for the extractor. The tape is the one the page
// itself loads; nothing here leaves the origin.
const prepare = registerCustomAction("prepare", async (_document, window) => {
  window.sessionStorage.setItem("assay-moderator-token", "bombadil-moderator-token-5f1c9a");
  window.localStorage.setItem("assay-reviewer", "bombadil");
  const response = await window.fetch("/data-tape/tape.json");
  const tape = (await response.json()) as {
    health: { capabilities: { publish?: boolean } };
    drafts: { id: string }[];
    templates: { template: { id: string; version: number } }[];
    frames: { frame: { id: string; version: number } }[];
    bios: { bio: { id: string; version: number } }[];
  };
  window.sessionStorage.setItem("bombadil-publish", String(Boolean(tape.health.capabilities.publish)));
  const paths = [
    ...["moderator", "pending", "approved", "rejected", "published", "all"].map((filter) => `/?status=${filter}`),
    ...tape.drafts.map((d) => `/drafts/${d.id}/`),
    ...tape.templates.map((t) => `/catalogue/template/${t.template.id}/${t.template.version}/`),
    ...tape.frames.map((f) => `/catalogue/frame/${f.frame.id}/${f.frame.version}/`),
    ...tape.bios.map((b) => `/catalogue/bio/${b.bio.id}/${b.bio.version}/`),
  ];
  window.sessionStorage.setItem("bombadil-paths", paths.join(" "));
});

// A full page load of one of the tape's pages. The demo's argus-mint starts again from the tape on
// each load, so a draft's whole life (reviewed, edited, published) is walked from here by clicks.
const goto = registerCustomAction("goto", async (_document, window, path: string) => {
  window.location.assign(path);
});

// The default clicks, narrowed to buttons: the review, publish, customise and decision controls.
// Left to the defaults alone, the header's links take most clicks and few runs get past the queue.
const buttonClicks = clicks.filter((action) => isAction(action, "Click") && action.Click.fingerprint.tag === "button");

export const assayActions = weighted([
  [1000, actions(() => [prepare()]).when(() => !page.current.prepared)],
  [40, defaultActions],
  [35, buttonClicks],
  [15, inputs],
  [10, actions(() => page.current.paths.map((path) => goto(path)))],
]);
