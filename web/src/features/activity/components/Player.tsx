import { useMemo } from "react";
import { VideoPlayer, usePlayer } from "../../../components/VideoPlayer";
import { readMessage } from "../../../lib/players";
import { RichText } from "./Glyph";

/**
 * A message's or a reply's words with its Instagram or TikTok video, or its
 * Spotify or Apple Music player, playing in place under them, in the site's
 * own player (exceptions 36 and 76; the player itself is shared,
 * components/VideoPlayer.tsx). A message
 * that is only the video's address shows the player alone. Nothing is
 * stored: the player comes from the words each time.
 *
 * Inputs: text — the stored words; className — "fp-t" (a post) or "rp-t"
 * (a reply, whose player is smaller, as its GIF is).
 * Output: the words (when there are any to show), then the player.
 * Examples (checked on the emulator at 390 px and 1650 px):
 *   "https://www.instagram.com/reel/C6HpUPegvtc/"   → Instagram's player alone; a tap on it plays the reel in place
 *   "this one 🔥 https://vt.tiktok.com/ZS9bVfWa6/" → the words with "vt.tiktok.com/ZS9bVfWa6" as a link, then TikTok's player
 *   "pool day playlist 🌴 https://open.spotify.com/intl-de/playlist/37i9dQZF1DXcBWIGoYBM5M?si=x1" → the words, then Spotify's 352 px playlist player
 *   a short link the reader cannot follow         → the words, the address a plain link that opens the site
 */
export function MessageText({ text, className }: { text: string; className: "fp-t" | "rp-t" }) {
  const message = useMemo(() => readMessage(text), [text]);
  const shown = usePlayer(message.video);
  const words = !message.linkOnly || shown.kind === "link";
  return (
    <>
      {words && <RichText className={className} text={text} />}
      {message.video && <VideoPlayer video={message.video} small={className === "rp-t"} />}
    </>
  );
}

