declare module '@vreden/youtube_scraper' {
  interface VredenMetadata {
    title?: string;
    seconds?: number;
    duration?: { seconds?: number; timestamp?: string };
    thumbnail?: string;
    image?: string;
    author?: { name?: string; url?: string };
  }
  interface VredenDownloadResult {
    status?: boolean;
    metadata?: VredenMetadata;
    download?: {
      status?: boolean;
      quality?: string;
      availableQuality?: number[];
      url?: string;
      filename?: string;
    };
  }
  interface VredenSearchResultItem {
    videoId?: string;
    url?: string;
    title?: string;
    thumbnail?: string;
    image?: string;
    seconds?: number;
    timestamp?: string;
    author?: { name?: string; url?: string };
  }
  const vreden: {
    ytmp4(url: string, quality?: number): Promise<VredenDownloadResult>;
    ytmp3(url: string, quality?: number): Promise<VredenDownloadResult>;
    search(query: string): Promise<{ status?: boolean; results?: VredenSearchResultItem[] }>;
  };
  export default vreden;
}
