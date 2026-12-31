// Which release this is: "main" for work between releases. On a release
// branch `tools/release/cut.py` writes the version. GitHub puts
// the commit in when it packs a release (see .gitattributes), and
// `tools/release/install.py` does it for a copy fetched file by file.
export const VERSION: string = "1.0.0-alpha.5";
const COMMIT = "$Format:%h$";

/** The commit this copy was built from, or "" for one that wasn't stamped. */
export const BUILD: string = /^[0-9a-f]{7,40}$/.test(COMMIT) ? COMMIT : "";
/** What a new Google Sheet is called unless the person types another name. */
export const SHEET_NAME = "__Nivi_Budget";
/** Where people who use Nivi talk to each other. */
export const COMMUNITY = { name: "r/nivibudget", url: "https://www.reddit.com/r/nivibudget/" };
export const REPOSITORY = "https://github.com/nivi-budget/nivi";
/** The page with the videos. A page of the repository and not YouTube itself, so a new recording needs no
 *  release: whatever version somebody has, the link shows the newest film. Nothing of it loads inside the app. */
export const VIDEOS = `${REPOSITORY}/blob/main/docs/VIDEOS.md`;
