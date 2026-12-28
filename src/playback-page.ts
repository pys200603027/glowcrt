namespace RetroCrt {
  // Keep in sync with content_scripts.matches. Chrome supplies canonical tab and sender URLs.
  export function isPlaybackPage(url?: string): boolean {
    return (
      !!url &&
      (url.startsWith("https://www.bilibili.com/video/") ||
        url.startsWith("https://www.bilibili.com/bangumi/play/"))
    );
  }
}
