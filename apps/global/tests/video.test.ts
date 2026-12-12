import { describe, expect, it } from "vitest";
import { embedUrl, videoOf, ytId } from "../src/lib/video";

describe("手本の動画のURL", () => {
  const id = "dQw4w9WgXcQ";
  it("YouTube の形は受ける", () => {
    for (const u of [`https://www.youtube.com/watch?v=${id}`, `https://youtube.com/watch?v=${id}&t=10s`, `https://m.youtube.com/watch?v=${id}`,
      `https://youtu.be/${id}`, `https://youtu.be/${id}?si=abc`, `https://www.youtube.com/shorts/${id}`, `https://www.youtube.com/embed/${id}`, ` http://youtu.be/${id} `])
      expect(ytId(u)).toBe(id);
  });
  it("ほかは受けない", () => {
    for (const u of ["", "abc", `https://example.com/watch?v=${id}`, `https://youtube.com.evil.com/watch?v=${id}`, `https://evil.com/youtu.be/${id}`,
      `javascript:alert(1)//youtu.be/${id}`, `https://user@youtu.be/${id}`, "https://www.youtube.com/watch?v=short", `https://www.youtube.com/channel/${id}`,
      `ftp://youtu.be/${id}`, `https://youtu.be:444/${id}`])
      expect(ytId(u)).toBeNull();
  });
  it("見せるのは nocookie。手順ごとに1つ", () => {
    expect(embedUrl(id)).toBe(`https://www.youtube-nocookie.com/embed/${id}?rel=0&playsinline=1`);
    const vs = [{ id: "l01_0", lesson: "l01", step: 0, yt: id, by: "x", at: 1 }, { id: "l01_1", lesson: "l01", step: 1, yt: "bad", by: "x", at: 1 }];
    expect(videoOf(vs, "l01", 0)?.yt).toBe(id);
    expect(videoOf(vs, "l01", 1)).toBeUndefined();
  });
});
