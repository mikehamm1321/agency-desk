// Messages the calculator sends to the page that embeds it (public/embed/quote.js listens for them and checks
// that they come from this app's origin and from its own frame). They carry a height or a nudge, never answers.
export const EMBED_HEIGHT_MESSAGE = "agency-desk:quote-height";
export const EMBED_TOP_MESSAGE = "agency-desk:quote-top";

export type EmbedMessage = { type: typeof EMBED_HEIGHT_MESSAGE; height: number } | { type: typeof EMBED_TOP_MESSAGE };

/** Posts to the embedding page. `*` is safe here: the message is a pixel height, and the listener checks the origin. */
export function postToParent(msg: EmbedMessage): void {
  if (typeof window === "undefined" || window.parent === window) return;
  window.parent.postMessage(msg, "*");
}
