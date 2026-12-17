import { describe, expect, it } from "vitest";
import { appleSong, instagramCrop, isShortLink, musicHeight, playerOf, readMessage } from "./players";

// The header examples of players.ts.
const player = (address: string) => playerOf(new URL(address));

describe("readMessage", () => {
  it("gives a message of one reel link the player alone", () => {
    const message = readMessage("https://www.instagram.com/reel/C6HpUPegvtc/?igsh=x");
    expect(message.video).toEqual({ site: "instagram", href: "https://www.instagram.com/reel/C6HpUPegvtc/?igsh=x", player: "https://www.instagram.com/reel/C6HpUPegvtc/embed/" });
    expect(message.linkOnly).toBe(true);
  });

  it("drops trailing punctuation, keeps other sites plain, and asks for a short link's id", () => {
    const message = readMessage("lol https://vm.tiktok.com/ZMkyTWLpV/!! and https://example.com");
    expect(message.pieces).toEqual([
      { kind: "text", text: "lol " },
      { kind: "link", href: "https://vm.tiktok.com/ZMkyTWLpV/", label: "vm.tiktok.com/ZMkyTWLpV" },
      { kind: "text", text: "!! and https://example.com" },
    ]);
    expect(message.video).toEqual({ site: "tiktok", href: "https://vm.tiktok.com/ZMkyTWLpV/", lookup: "https://vm.tiktok.com/ZMkyTWLpV/" });
    expect(message.linkOnly).toBe(false);
    expect(readMessage("https://www.instagram.com/savayabali/").video).toBeNull();
  });
});

describe("playerOf and isShortLink", () => {
  it("finds the post in every direct form", () => {
    expect(player("https://m.instagram.com/someone/reel/C6HpUPegvtc/")).toBe("https://www.instagram.com/reel/C6HpUPegvtc/embed/");
    expect(player("https://instagram.com/p/CgVLB1Dj3Ow")).toBe("https://www.instagram.com/p/CgVLB1Dj3Ow/embed/");
    expect(player("https://www.tiktok.com/@/video/7620909821147073813?_r=1")).toBe("https://www.tiktok.com/player/v1/7620909821147073813");
  });

  it("gives a story, a profile, a photo post and a short link no player", () => {
    expect(player("https://www.instagram.com/stories/savaya/1234567890/")).toBeNull();
    expect(player("https://www.tiktok.com/@savaya")).toBeNull();
    expect(player("https://www.tiktok.com/@charles.tibedo/photo/7647159449706040606")).toBeNull();
    expect(player("https://vt.tiktok.com/ZS9bVfWa6/")).toBeNull();
    expect(player("https://www.instagram.com/share/reel/BBumGiQdP6/")).toBeNull();
    expect(isShortLink(new URL("https://vt.tiktok.com/ZS9bVfWa6/"))).toBe(true);
    expect(isShortLink(new URL("https://www.instagram.com/share/reel/BBumGiQdP6/"))).toBe(true);
    expect(isShortLink(new URL("https://www.tiktok.com/@savaya"))).toBe(false);
  });
});

describe("Spotify and Apple Music", () => {
  it("plays a Spotify track, album, playlist, episode and show, with ?si and a language part", () => {
    expect(player("https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT?si=x")).toBe("https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT");
    expect(player("https://open.spotify.com/intl-de/album/1DFixLWuPkv3KT3TnV35m3")).toBe("https://open.spotify.com/embed/album/1DFixLWuPkv3KT3TnV35m3");
    expect(player("https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=a1b2")).toBe("https://open.spotify.com/embed/playlist/37i9dQZF1DXcBWIGoYBM5M");
    expect(player("https://open.spotify.com/episode/512ojhOuo1ktJprKbVcKyQ")).toBe("https://open.spotify.com/embed/episode/512ojhOuo1ktJprKbVcKyQ");
    expect(player("https://open.spotify.com/intl-pt-BR/show/2MAi0BvDc6GTFvKFPXnkCL")).toBe("https://open.spotify.com/embed/show/2MAi0BvDc6GTFvKFPXnkCL");
  });

  it("gives a Spotify artist, a bad id and a short link no player, and asks where the short link goes", () => {
    expect(player("https://open.spotify.com/artist/0TnOYISbd1XYRBk9myaseg")).toBeNull();
    expect(player("https://open.spotify.com/track/abc")).toBeNull();
    expect(player("https://spotify.link/zLIDHxA0bKb")).toBeNull();
    expect(isShortLink(new URL("https://spotify.link/zLIDHxA0bKb"))).toBe(true);
    expect(readMessage("this one https://spotify.link/zLIDHxA0bKb").video).toEqual({ site: "spotify", href: "https://spotify.link/zLIDHxA0bKb", lookup: "https://spotify.link/zLIDHxA0bKb" });
  });

  it("plays an Apple Music album and playlist; an album link with ?i= is the song", () => {
    expect(player("https://music.apple.com/us/album/random-access-memories/617154241?i=617154366")).toBe("https://embed.music.apple.com/us/album/617154241?i=617154366");
    expect(player("https://music.apple.com/us/album/random-access-memories/617154241")).toBe("https://embed.music.apple.com/us/album/617154241");
    expect(player("https://music.apple.com/gb/playlist/todays-hits/pl.f4d106fed2bd41149aaacabb233eb5eb")).toBe("https://embed.music.apple.com/gb/playlist/pl.f4d106fed2bd41149aaacabb233eb5eb");
  });

  it("looks up a song's own address first, for its album", () => {
    const song = new URL("https://music.apple.com/us/song/get-lucky/617154366");
    expect(playerOf(song)).toBeNull();
    expect(isShortLink(song)).toBe(true);
    expect(appleSong(song)).toEqual({ storefront: "us", id: "617154366" });
    expect(appleSong(new URL("https://music.apple.com/us/album/617154241?i=617154366"))).toBeNull();
  });

  it("gives an Apple Music music video, station, radio show, artist and bad id no player", () => {
    expect(player("https://music.apple.com/us/music-video/one-more-time/981695406")).toBeNull();
    expect(player("https://music.apple.com/us/station/apple-music-1/ra.978194965")).toBeNull();
    expect(player("https://music.apple.com/us/radio")).toBeNull();
    expect(player("https://music.apple.com/us/artist/daft-punk/5468295")).toBeNull();
    expect(player("https://music.apple.com/us/album/random-access-memories/x617")).toBeNull();
  });

  it("sizes each music player as its service does", () => {
    expect(musicHeight("https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT")).toBe(152);
    expect(musicHeight("https://open.spotify.com/embed/playlist/37i9dQZF1DXcBWIGoYBM5M")).toBe(352);
    expect(musicHeight("https://embed.music.apple.com/us/album/617154241?i=617154366")).toBe(175);
    expect(musicHeight("https://embed.music.apple.com/us/album/617154241")).toBe(450);
  });

  it("gives only the first playable link a player, whatever its site", () => {
    const message = readMessage("https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT and https://www.instagram.com/reel/C6HpUPegvtc/");
    expect(message.video?.site).toBe("spotify");
    expect(message.pieces.filter((piece) => piece.kind === "link")).toHaveLength(2);
  });
});

describe("instagramCrop", () => {
  it("zooms a reel to its 9:16 video, before and after the frame reports", () => {
    expect(instagramCrop(true)).toEqual({ tall: 16 / 9, zoom: true });
    expect(instagramCrop(true, { width: 284, height: 563 })).toEqual({ tall: 16 / 9, zoom: true });
  });
  it("shows a reel that is not tall whole", () => {
    expect(instagramCrop(true, { width: 284, height: 492 })).toEqual({ tall: 0.989, zoom: false });
  });
  it("gives a post its picture's own shape", () => {
    expect(instagramCrop(false)).toEqual({ tall: 1.25, zoom: false });
    expect(instagramCrop(false, { width: 256, height: 524 })).toEqual({ tall: 1.223, zoom: false });
    expect(instagramCrop(false, { width: 256, height: 430 })).toEqual({ tall: 0.855, zoom: false });
  });
  it("holds a height that makes no sense to a wide strip", () => {
    expect(instagramCrop(false, { width: 182, height: 150 })).toEqual({ tall: 0.5, zoom: false });
  });
});
