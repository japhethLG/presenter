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
    expect(cleanLinks([{ label: "Recording", url: "youtube.com/watch?v=1" }, { label: "", url: " " }])).toEqual({ links: [{ label: "Recording", url: "https://youtube.com/watch?v=1" }] });
    expect(cleanLinks([{ label: "x", url: "javascript:alert(1)" }]).problem).toBe('"javascript:alert(1)" is not a web address (http or https)');
  });
});
