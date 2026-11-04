import { describe, expect, it } from "vitest";
import { cleanLinks, cleanUrl, linkName, linkSite } from "../src/index.ts";

describe("song links", () => {
  it("makes typed addresses whole, and refuses what isn't a web address", () => {
    expect(cleanUrl("youtu.be/abc")).toBe("https://youtu.be/abc");
    expect(cleanUrl("  http://example.org/a b ")).toBe("http://example.org/a%20b");
    expect(cleanUrl("javascript:alert(1)")).toBeNull();
    expect(cleanUrl("file:///etc/passwd")).toBeNull();
    expect(cleanUrl("not an address")).toBeNull();
    expect(cleanUrl("")).toBeNull();
  });

  it("names the site", () => {
    expect(linkSite("https://www.youtube.com/watch?v=x")).toBe("YouTube");
    expect(linkSite("https://m.facebook.com/church/videos/1")).toBe("Facebook");
    expect(linkSite("https://drive.google.com/file/d/1/view")).toBe("Google Drive");
    expect(linkSite("https://www.example.org/song.mp3")).toBe("example.org");
    expect(linkName({ label: "", url: "https://vimeo.com/1" })).toBe("Vimeo");
    expect(linkName({ label: " Choir part ", url: "https://vimeo.com/1" })).toBe("Choir part");
  });

  it("cleans a song's links: empty rows dropped, the first bad address reported", () => {
    expect(
      cleanLinks([
        { label: "Recording", url: "youtube.com/watch?v=1" },
        { label: "", url: " " },
      ]),
    ).toEqual({ links: [{ label: "Recording", url: "https://youtube.com/watch?v=1" }] });
    expect(cleanLinks([{ label: "x", url: "javascript:alert(1)" }]).problem).toBe(
      '"javascript:alert(1)" is not a web address (http or https)',
    );
  });
});

import { embedOf, isMediaFileLink } from "../src/index.ts";

describe("links played on the output", () => {
  it("YouTube in its forms, with its still and its controls", () => {
    for (const link of [
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=x",
      "youtu.be/dQw4w9WgXcQ",
      "https://m.youtube.com/shorts/dQw4w9WgXcQ",
      "https://www.youtube.com/embed/dQw4w9WgXcQ",
    ])
      expect(embedOf(link)).toMatchObject({
        site: "YouTube",
        control: "youtube",
        thumbnail: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
      });
    expect(embedOf("https://youtu.be/dQw4w9WgXcQ?t=42")!.src).toContain("&start=42");
    expect(embedOf("https://www.youtube.com/watch?v=dQw4w9WgXcQ")!.src).toBe(
      "https://www.youtube.com/embed/dQw4w9WgXcQ?enablejsapi=1&autoplay=1&controls=0&rel=0&playsinline=1&iv_load_policy=3",
    );
    // a channel page is a page, not a video
    expect(embedOf("https://www.youtube.com/@church")).toMatchObject({ page: true });
  });

  it("other video sites, and any other page", () => {
    expect(embedOf("https://vimeo.com/76979871")).toMatchObject({
      site: "Vimeo",
      control: "vimeo",
      src: "https://player.vimeo.com/video/76979871?autoplay=1&controls=0&title=0&byline=0&portrait=0",
    });
    expect(embedOf("https://www.facebook.com/church/videos/123/")).toMatchObject({
      site: "Facebook",
      control: null,
    });
    expect(embedOf("https://www.facebook.com/church/videos/123/")!.src).toContain(
      encodeURIComponent("https://www.facebook.com/church/videos/123/"),
    );
    expect(embedOf("https://www.dailymotion.com/video/x8abc12_title")).toMatchObject({
      site: "Dailymotion",
      src: "https://www.dailymotion.com/embed/video/x8abc12?autoplay=1&ui-start-screen-info=0",
    });
    expect(embedOf("https://www.tiktok.com/@church/video/7300000000000000000")).toMatchObject({
      site: "TikTok",
      src: "https://www.tiktok.com/player/v1/7300000000000000000?autoplay=1&controls=0",
    });
    expect(embedOf("https://drive.google.com/file/d/1AbC/view?usp=sharing")).toMatchObject({
      site: "Google Drive",
      src: "https://drive.google.com/file/d/1AbC/preview",
    });
    expect(embedOf("example.org/welcome")).toEqual({
      site: "example.org",
      src: "https://example.org/welcome",
      control: null,
      page: true,
    });
    expect(embedOf("javascript:alert(1)")).toBeNull();
  });

  it("tells picture and video files from pages", () => {
    expect(isMediaFileLink("https://example.org/a/sunrise.JPG?x=1")).toBe(true);
    expect(isMediaFileLink("example.org/clip.mp4")).toBe(true);
    expect(isMediaFileLink("https://example.org/watch")).toBe(false);
  });
});
