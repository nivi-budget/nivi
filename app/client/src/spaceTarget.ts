// Muse opens the page either as the app or as a small widget on a home screen
// or watch, and says which in the address: #hatch_view=widget&hatch_widget=...

const said = new URLSearchParams(window.location.hash.slice(1));

export const spaceView: "app" | "widget" = said.get("hatch_view") === "widget" ? "widget" : "app";

/** Which widget to draw. This app has one. */
export const widgetId: string | null = spaceView === "widget" ? (said.get("hatch_widget") ?? "default") : null;

/** Small: a square on a phone, or a watch. Told by the room there is, because
 *  not every phone says its size. */
export const isSmall = (): boolean => (said.get("hatch_size") ?? "").startsWith("watch") || window.innerWidth < 250;

// theme.css picks the widget's colors by this mark.
document.documentElement.dataset.hatchView = spaceView;
