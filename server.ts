import express, { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { spawn } from 'child_process';
import * as btch from 'btch-downloader';
import { snapsave } from 'snapsave-media-downloader';
import vredenPkg from '@vreden/youtube_scraper';
import { ultraigdl } from 'ultra-igdl';
import { GoogleGenAI, Type } from '@google/genai';

function getGenAIClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36',
];

const igExtractor = new ultraigdl({ retries: 1, timeoutMs: 9000 });

interface StreamFormatOption {
  id: string;
  type: 'video' | 'audio';
  ext: 'mp4' | 'mp3' | 'wav' | 'gif' | 'webm';
  qualityLabel: string;
  bitrateLabel: string;
  sizeEstimate: string;
  qualityNumber?: number;
  directUrl?: string;
  hasAudio: boolean;
  hasVideo: boolean;
}

interface MediaProbeResponse {
  platform: 'YouTube' | 'Instagram' | 'TikTok / Facebook / X' | 'Direct Media';
  title: string;
  author: string;
  durationSeconds: number;
  thumbnailUrl: string;
  sourceUrl: string;
  embedUrl?: string;
  isLiveExtraction: boolean;
  extractionMethod: string;
  formats: StreamFormatOption[];
}

function detectPlatform(url: string): 'YouTube' | 'Instagram' | 'TikTok / Facebook / X' | 'Direct Media' {
  const lower = url.toLowerCase();
  if (lower.includes('youtube.com') || lower.includes('youtu.be')) return 'YouTube';
  if (lower.includes('instagram.com') || lower.includes('instagr.am')) return 'Instagram';
  if (
    lower.includes('tiktok.com') ||
    lower.includes('facebook.com') ||
    lower.includes('fb.watch') ||
    lower.includes('twitter.com') ||
    lower.includes('x.com')
  ) {
    return 'TikTok / Facebook / X';
  }
  return 'Direct Media';
}

function extractYouTubeId(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes('youtu.be')) {
      return parsed.pathname.slice(1).split('/')[0] || null;
    }
    if (parsed.searchParams.has('v')) {
      return parsed.searchParams.get('v');
    }
    const pathMatch = parsed.pathname.match(/\/(?:shorts|embed|v|live)\/([a-zA-Z0-9_-]{11})/);
    if (pathMatch) return pathMatch[1];
  } catch {
    // ignore
  }
  const regexMatch = url.match(/(?:v=|\/)([0-9A-Za-z_-]{11})(?:[?&/]|$)/);
  return regexMatch ? regexMatch[1] : null;
}

function extractInstagramShortcode(url: string): { type: string; code: string } | null {
  const match = url.match(/instagram\.com\/(?:[A-Za-z0-9_.]+\/)?(p|reels|reel|tv)\/([A-Za-z0-9_-]+)/i);
  if (match) {
    return { type: match[1].toLowerCase() === 'reels' ? 'reel' : match[1].toLowerCase(), code: match[2] };
  }
  return null;
}

// Resolve Instagram /share/... links to canonical /reel/SHORTCODE/ URL
async function canonicalizeInstagramUrl(rawUrl: string): Promise<string> {
  let clean = rawUrl.trim();
  if (clean.includes('/share/')) {
    try {
      const res = await fetch(clean, {
        method: 'GET',
        redirect: 'follow',
        headers: { 'User-Agent': USER_AGENTS[0] },
      });
      if (res.url && res.url.includes('instagram.com/')) {
        clean = res.url;
      }
    } catch {
      // keep original
    }
  }
  // Strip tracking params (?igsh=..., ?utm_source=...)
  const igInfo = extractInstagramShortcode(clean);
  if (igInfo) {
    return `https://www.instagram.com/${igInfo.type}/${igInfo.code}/`;
  }
  return clean.split('?')[0];
}

function formatBytes(bytes: number): string {
  if (!bytes || isNaN(bytes) || bytes <= 0) return 'Exact size on fetch';
  const mb = bytes / (1024 * 1024);
  if (mb < 1) return `${Math.round(bytes / 1024)} KB`;
  return `${mb.toFixed(1)} MB`;
}

// ---------------------------------------------------------------------------
// REAL YOUTUBE EXTRACTOR (100% Exact Video/Audio via @vreden/youtube_scraper + btch backup)
// ---------------------------------------------------------------------------
async function probeYouTube(rawUrl: string): Promise<MediaProbeResponse> {
  const videoId = extractYouTubeId(rawUrl);
  if (!videoId) {
    throw new Error('Invalid YouTube URL. Please paste a valid YouTube video or Shorts link.');
  }

  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const embedUrl = `https://www.youtube.com/embed/${videoId}`;
  const defaultThumb = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  let title = '';
  let author = 'YouTube Creator';
  let durationSeconds = 0;
  let thumbnailUrl = defaultThumb;
  let mp4_720 = '';
  let mp3_128 = '';
  let extractionMethod = 'YouTube Direct Extractor (@vreden/youtube_scraper)';

  // Primary engine: @vreden/youtube_scraper (verified exact YouTube MP4 & MP3 CDN streams)
  try {
    const [resMp4, resMp3] = await Promise.all([
      vredenPkg.ytmp4(canonicalUrl, 720).catch(() => null),
      vredenPkg.ytmp3(canonicalUrl, 128).catch(() => null),
    ]);

    const meta = resMp4?.metadata || resMp3?.metadata;
    if (meta) {
      title = meta.title || title;
      author = meta.author?.name || author;
      durationSeconds = Number(meta.seconds || meta.duration?.seconds || 0);
      thumbnailUrl = meta.thumbnail || meta.image || thumbnailUrl;
    }
    if (resMp4?.status && resMp4?.download?.url) {
      mp4_720 = resMp4.download.url;
    }
    if (resMp3?.status && resMp3?.download?.url) {
      mp3_128 = resMp3.download.url;
    }
  } catch {
    // proceed to backup engine
  }

  // Backup engine: btch-downloader (exact YouTube video/audio only)
  if (!mp4_720 && !mp3_128) {
    try {
      const bRes = (await btch.youtube(canonicalUrl)) as {
        status?: boolean;
        title?: string;
        author?: string;
        thumbnail?: string;
        mp4?: string;
        mp3?: string;
      };
      if (bRes?.status && (bRes.mp4 || bRes.mp3)) {
        title = bRes.title || title;
        author = bRes.author || author;
        thumbnailUrl = bRes.thumbnail || thumbnailUrl;
        mp4_720 = bRes.mp4 || '';
        mp3_128 = bRes.mp3 || '';
        extractionMethod = 'YouTube Direct Extractor (Backup Engine)';
      }
    } catch {
      // ignore
    }
  }

  if (!mp4_720 && !mp3_128) {
    throw new Error(
      'Could not extract streams for this YouTube video right now (it may be private, age-restricted, or temporarily rate-limited). Please try again.'
    );
  }

  if (!title) {
    try {
      const oembedRes = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`);
      if (oembedRes.ok) {
        const oData = (await oembedRes.json()) as { title?: string; author_name?: string; thumbnail_url?: string };
        title = oData.title || `YouTube Video (${videoId})`;
        author = oData.author_name || author;
        thumbnailUrl = oData.thumbnail_url || thumbnailUrl;
      }
    } catch {
      title = `YouTube Video (${videoId})`;
    }
  }

  const dur = Math.max(durationSeconds || 60, 15);

  const formats: StreamFormatOption[] = [
    {
      id: 'yt-v-1080',
      type: 'video',
      ext: 'mp4',
      qualityLabel: '1080p Full HD Video',
      bitrateLabel: 'Exact YouTube Stream · MP4',
      sizeEstimate: formatBytes(dur * 380 * 1024),
      qualityNumber: 1080,
      directUrl: '', // resolved on demand via vredenPkg.ytmp4(canonicalUrl, 1080)
      hasAudio: true,
      hasVideo: true,
    },
    {
      id: 'yt-v-720',
      type: 'video',
      ext: 'mp4',
      qualityLabel: '720p HD Video',
      bitrateLabel: 'Exact YouTube Stream · MP4',
      sizeEstimate: formatBytes(dur * 220 * 1024),
      qualityNumber: 720,
      directUrl: mp4_720,
      hasAudio: true,
      hasVideo: true,
    },
    {
      id: 'yt-v-480',
      type: 'video',
      ext: 'mp4',
      qualityLabel: '480p Standard (Fast Mobile)',
      bitrateLabel: 'Exact YouTube Stream · MP4',
      sizeEstimate: formatBytes(dur * 130 * 1024),
      qualityNumber: 480,
      directUrl: '',
      hasAudio: true,
      hasVideo: true,
    },
    {
      id: 'yt-v-whatsapp',
      type: 'video',
      ext: 'mp4',
      qualityLabel: 'WhatsApp Status HD (Compressed)',
      bitrateLabel: '720p H.264 · Status Optimized',
      sizeEstimate: formatBytes(Math.min(dur, 45) * 145 * 1024),
      qualityNumber: 720,
      directUrl: mp4_720,
      hasAudio: true,
      hasVideo: true,
    },
    {
      id: 'yt-v-gif',
      type: 'video',
      ext: 'gif',
      qualityLabel: 'Animated GIF Clip (Loop)',
      bitrateLabel: '360p 12fps · Shareable GIF',
      sizeEstimate: '1.2 – 3.5 MB',
      qualityNumber: 480,
      directUrl: mp4_720,
      hasAudio: false,
      hasVideo: true,
    },
    {
      id: 'yt-a-320',
      type: 'audio',
      ext: 'mp3',
      qualityLabel: 'MP3 Studio Audio (320 kbps)',
      bitrateLabel: 'Exact YouTube Audio · 320 kbps',
      sizeEstimate: formatBytes(dur * 40 * 1024),
      qualityNumber: 320,
      directUrl: '',
      hasAudio: true,
      hasVideo: false,
    },
    {
      id: 'yt-a-128',
      type: 'audio',
      ext: 'mp3',
      qualityLabel: 'MP3 Standard Audio (128 kbps)',
      bitrateLabel: 'Exact YouTube Audio · 128 kbps',
      sizeEstimate: formatBytes(dur * 16 * 1024),
      qualityNumber: 128,
      directUrl: mp3_128,
      hasAudio: true,
      hasVideo: false,
    },
    {
      id: 'yt-a-ringtone',
      type: 'audio',
      ext: 'mp3',
      qualityLabel: 'Pro Ringtone 30s (Fade-In / Fade-Out)',
      bitrateLabel: '30s Cut + 2s Smooth Fade · 320 kbps',
      sizeEstimate: '1.1 MB',
      qualityNumber: 320,
      directUrl: mp3_128 || mp4_720,
      hasAudio: true,
      hasVideo: false,
    },
    {
      id: 'yt-a-wav',
      type: 'audio',
      ext: 'wav',
      qualityLabel: 'WAV Lossless Audio',
      bitrateLabel: 'FFmpeg PCM from Exact Audio',
      sizeEstimate: formatBytes(dur * 176 * 1024),
      qualityNumber: 320,
      directUrl: mp3_128 || mp4_720,
      hasAudio: true,
      hasVideo: false,
    },
  ];

  return {
    platform: 'YouTube',
    title,
    author,
    durationSeconds,
    thumbnailUrl,
    sourceUrl: canonicalUrl,
    embedUrl,
    isLiveExtraction: true,
    extractionMethod,
    formats,
  };
}

// ---------------------------------------------------------------------------
// REAL INSTAGRAM / SOCIAL EXTRACTOR (100% Exact Media Only — ZERO Fake Fallbacks)
// ---------------------------------------------------------------------------
async function probeInstagramOrSocial(
  rawUrl: string,
  platform: 'Instagram' | 'TikTok / Facebook / X'
): Promise<MediaProbeResponse> {
  const canonicalUrl = platform === 'Instagram' ? await canonicalizeInstagramUrl(rawUrl) : rawUrl.trim();
  const igInfo = platform === 'Instagram' ? extractInstagramShortcode(canonicalUrl) : null;

  let title = '';
  let author = platform === 'Instagram' ? 'Instagram Creator' : 'Social Creator';
  let thumbnailUrl = '';
  let exactVideoUrl = '';
  let extractionMethod = '';

  // 1. Primary Engine: snapsave-media-downloader (properly reading snapRes.data.media!)
  // Retry up to 3 times with rotated User-Agents because snapsave upstream occasionally blips.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const snapRes = await snapsave(canonicalUrl, {
        retry: 2,
        retryDelay: 700,
        userAgent: USER_AGENTS[attempt % USER_AGENTS.length],
      });

      if (snapRes?.success && snapRes.data?.media && snapRes.data.media.length > 0) {
        const videoItem =
          snapRes.data.media.find((m) => m.type === 'video' && m.url?.startsWith('http')) ||
          snapRes.data.media.find((m) => m.url?.startsWith('http'));

        if (videoItem?.url) {
          exactVideoUrl = videoItem.url;
          thumbnailUrl = videoItem.thumbnail || snapRes.data.preview || thumbnailUrl;
          if (snapRes.data.description) title = snapRes.data.description;
          extractionMethod = `${platform} Direct CDN Extractor (SnapSave)`;
          break;
        }
      }
    } catch {
      // try next attempt
    }
    if (attempt < 2) {
      await new Promise((r) => setTimeout(r, 600));
    }
  }

  // 2. Backup Engine for Instagram: ultra-igdl (exact Reel/Post extractor)
  if (!exactVideoUrl && platform === 'Instagram') {
    try {
      const uRes = await igExtractor.download(canonicalUrl);
      if ('media' in uRes && Array.isArray(uRes.media) && uRes.media.length > 0) {
        const vid = uRes.media.find((m) => m.type === 'video' && m.url?.startsWith('http')) || uRes.media[0];
        if (vid?.url && vid.url.startsWith('http')) {
          exactVideoUrl = vid.url;
          thumbnailUrl = vid.thumbnail || thumbnailUrl;
          if (uRes.caption) title = uRes.caption;
          if (uRes.username) author = `@${uRes.username}`;
          extractionMethod = 'Instagram Direct Multi-Layer Extractor (ultra-igdl)';
        }
      }
    } catch {
      // ignore
    }
  }

  // 3. Backup Engine: btch-downloader (strictly verify non-empty real http URL)
  if (!exactVideoUrl && platform === 'Instagram') {
    try {
      const igRes = (await btch.igdl(canonicalUrl)) as {
        status?: boolean;
        result?: Array<{ url?: string; thumbnail?: string }>;
      };
      const validItem = igRes?.result?.find((item) => typeof item?.url === 'string' && item.url.startsWith('http'));
      if (validItem?.url) {
        exactVideoUrl = validItem.url;
        thumbnailUrl = validItem.thumbnail || thumbnailUrl;
        extractionMethod = 'Instagram Direct CDN Extractor (igdl)';
      }
    } catch {
      // ignore
    }
  }

  // 4. OpenGraph metadata scrape (for clean real title, author, thumbnail — and og:video if exposed)
  try {
    const pageRes = await fetch(canonicalUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    if (pageRes.ok) {
      const html = await pageRes.text();
      const ogTitle = html.match(/<meta\s+property=["']og:title["']\s+content=["']([^"']+)["']/i)?.[1];
      const ogImage = html.match(/<meta\s+property=["']og:image["']\s+content=["']([^"']+)["']/i)?.[1];
      const ogVideo = html.match(/<meta\s+property=["']og:video["']\s+content=["']([^"']+)["']/i)?.[1];

      if (ogTitle && !title) {
        title = ogTitle
          .replace(/&quot;/g, '"')
          .replace(/&#x27;/g, "'")
          .replace(/&#064;/g, '@')
          .replace(/&amp;/g, '&');
        const authorMatch = title.match(/^([^:]+)\s+on\s+Instagram/i);
        if (authorMatch) author = authorMatch[1].trim();
      }
      if (ogImage && !thumbnailUrl) thumbnailUrl = ogImage.replace(/&amp;/g, '&');
      if (ogVideo && !exactVideoUrl) {
        exactVideoUrl = ogVideo.replace(/&amp;/g, '&');
        extractionMethod = `${platform} Direct OpenGraph Video Stream`;
      }
    }
  } catch {
    // ignore
  }

  // STRICT HONESTY RULE: Never substitute a random YouTube video, stock clip, or synthetic test video!
  if (!exactVideoUrl) {
    throw new Error(
      platform === 'Instagram'
        ? 'Instagram temporarily blocked direct extraction for this Reel (or the account is private). Please tap "Fetch Video / Audio" once more to retry — we will NEVER give you a wrong or fake video.'
        : 'Could not extract the exact video stream from this link right now. Please make sure the post is public and try again.'
    );
  }

  const finalTitle =
    title || (igInfo ? `Instagram ${igInfo.type.toUpperCase()} · ${igInfo.code}` : `${platform} Video`);
  const embedUrl = igInfo ? `https://www.instagram.com/${igInfo.type}/${igInfo.code}/embed` : undefined;

  const formats: StreamFormatOption[] = [
    {
      id: 'social-v-hd',
      type: 'video',
      ext: 'mp4',
      qualityLabel: 'Original HD Video (Exact Reel)',
      bitrateLabel: 'Direct CDN MP4 · Original Quality',
      sizeEstimate: 'Original Stream',
      directUrl: exactVideoUrl,
      hasAudio: true,
      hasVideo: true,
    },
    {
      id: 'social-v-480',
      type: 'video',
      ext: 'mp4',
      qualityLabel: '480p Compact MP4 (Fast Mobile)',
      bitrateLabel: 'H.264 + AAC · Compressed',
      sizeEstimate: 'Compact Stream',
      directUrl: exactVideoUrl,
      hasAudio: true,
      hasVideo: true,
    },
    {
      id: 'social-v-whatsapp',
      type: 'video',
      ext: 'mp4',
      qualityLabel: 'WhatsApp Status HD (Compressed)',
      bitrateLabel: '720p H.264 · Status Optimized',
      sizeEstimate: 'Status Ready MP4',
      directUrl: exactVideoUrl,
      hasAudio: true,
      hasVideo: true,
    },
    {
      id: 'social-v-gif',
      type: 'video',
      ext: 'gif',
      qualityLabel: 'Animated GIF Clip (Loop)',
      bitrateLabel: '360p 12fps · Shareable GIF',
      sizeEstimate: '1.2 – 3.5 MB',
      directUrl: exactVideoUrl,
      hasAudio: false,
      hasVideo: true,
    },
    {
      id: 'social-a-mp3-320',
      type: 'audio',
      ext: 'mp3',
      qualityLabel: 'MP3 Studio Audio (320 kbps)',
      bitrateLabel: 'Extracted from Exact Video · FFmpeg',
      sizeEstimate: '320 kbps MP3',
      directUrl: exactVideoUrl,
      hasAudio: true,
      hasVideo: false,
    },
    {
      id: 'social-a-mp3-128',
      type: 'audio',
      ext: 'mp3',
      qualityLabel: 'MP3 Compact Audio (128 kbps)',
      bitrateLabel: 'Extracted from Exact Video · FFmpeg',
      sizeEstimate: '128 kbps MP3',
      directUrl: exactVideoUrl,
      hasAudio: true,
      hasVideo: false,
    },
    {
      id: 'social-a-ringtone',
      type: 'audio',
      ext: 'mp3',
      qualityLabel: 'Pro Ringtone 30s (Fade-In / Fade-Out)',
      bitrateLabel: '30s Cut + 2s Smooth Fade · 320 kbps',
      sizeEstimate: '1.1 MB',
      directUrl: exactVideoUrl,
      hasAudio: true,
      hasVideo: false,
    },
    {
      id: 'social-a-wav',
      type: 'audio',
      ext: 'wav',
      qualityLabel: 'WAV Lossless Audio',
      bitrateLabel: 'PCM Uncompressed · Exact Audio',
      sizeEstimate: 'Lossless WAV',
      directUrl: exactVideoUrl,
      hasAudio: true,
      hasVideo: false,
    },
  ];

  return {
    platform,
    title: finalTitle,
    author,
    durationSeconds: 30,
    thumbnailUrl,
    sourceUrl: canonicalUrl,
    embedUrl,
    isLiveExtraction: true,
    extractionMethod,
    formats,
  };
}

async function probeMediaLink(rawUrl: string): Promise<MediaProbeResponse> {
  const url = rawUrl.trim();
  const platform = detectPlatform(url);

  if (/\.(mp4|webm|mov|mp3|wav|ogg)(\?.*)?$/i.test(url)) {
    const filename = url.split('/').pop()?.split('?')[0] || 'Direct_Media.mp4';
    const cleanTitle = decodeURIComponent(filename).replace(/\.[a-z0-9]+$/i, '').replace(/[-_]/g, ' ');
    return {
      platform: 'Direct Media',
      title: cleanTitle || 'Direct Media File',
      author: new URL(url).hostname.replace('www.', ''),
      durationSeconds: 30,
      thumbnailUrl: '',
      sourceUrl: url,
      embedUrl: url,
      isLiveExtraction: true,
      extractionMethod: 'Direct Media URL + FFmpeg Audio/Video Converter',
      formats: [
        {
          id: 'direct-v-hd',
          type: 'video',
          ext: 'mp4',
          qualityLabel: 'Original MP4 Video',
          bitrateLabel: 'Direct Stream Copy',
          sizeEstimate: 'Original Size',
          directUrl: url,
          hasAudio: true,
          hasVideo: true,
        },
        {
          id: 'direct-v-whatsapp',
          type: 'video',
          ext: 'mp4',
          qualityLabel: 'WhatsApp Status HD (Compressed)',
          bitrateLabel: '720p H.264 · Status Optimized',
          sizeEstimate: 'Status Ready MP4',
          directUrl: url,
          hasAudio: true,
          hasVideo: true,
        },
        {
          id: 'direct-v-gif',
          type: 'video',
          ext: 'gif',
          qualityLabel: 'Animated GIF Clip (Loop)',
          bitrateLabel: '360p 12fps · Shareable GIF',
          sizeEstimate: '1.2 – 3.0 MB',
          directUrl: url,
          hasAudio: false,
          hasVideo: true,
        },
        {
          id: 'direct-a-mp3-320',
          type: 'audio',
          ext: 'mp3',
          qualityLabel: 'MP3 Audio (320 kbps)',
          bitrateLabel: 'FFmpeg LAME 320 kbps',
          sizeEstimate: '320 kbps MP3',
          directUrl: url,
          hasAudio: true,
          hasVideo: false,
        },
        {
          id: 'direct-a-ringtone',
          type: 'audio',
          ext: 'mp3',
          qualityLabel: 'Pro Ringtone 30s (Fade-In / Fade-Out)',
          bitrateLabel: '30s Cut + 2s Smooth Fade · 320 kbps',
          sizeEstimate: '1.1 MB',
          directUrl: url,
          hasAudio: true,
          hasVideo: false,
        },
        {
          id: 'direct-a-wav',
          type: 'audio',
          ext: 'wav',
          qualityLabel: 'WAV Lossless Audio',
          bitrateLabel: 'FFmpeg PCM WAV',
          sizeEstimate: 'Lossless WAV',
          directUrl: url,
          hasAudio: true,
          hasVideo: false,
        },
      ],
    };
  }

  if (platform === 'YouTube') {
    return probeYouTube(url);
  }

  if (platform === 'Instagram' || platform === 'TikTok / Facebook / X') {
    return probeInstagramOrSocial(url, platform);
  }

  throw new Error('Please paste a valid YouTube, YouTube Shorts, Instagram Reel/Post, TikTok, Facebook, X, or direct MP4 URL.');
}

async function fetchExactMediaBuffer(streamUrl: string): Promise<{ buffer: Buffer; contentType: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 35000);

  const res = await fetch(streamUrl, {
    headers: {
      'User-Agent': USER_AGENTS[0],
      Accept: '*/*',
    },
    redirect: 'follow',
    signal: controller.signal,
  });
  clearTimeout(timeout);

  if (!res.ok) {
    throw new Error(`Upstream media CDN returned HTTP ${res.status}. Please click Fetch again for a fresh link.`);
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('text/html')) {
    throw new Error('Media CDN link expired or returned HTML. Please re-fetch the link.');
  }

  const arrayBuf = await res.arrayBuffer();
  const buffer = Buffer.from(arrayBuf);
  if (buffer.length < 2048) {
    throw new Error('Downloaded media stream was empty.');
  }
  return { buffer, contentType };
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '50mb' }));

  app.post('/api/probe', async (req: Request, res: Response) => {
    try {
      const { url } = req.body as { url?: string };
      if (!url || typeof url !== 'string' || !url.trim()) {
        res.status(400).json({ error: 'Please paste a valid YouTube, Instagram, or video link.' });
        return;
      }

      let normalizedUrl = url.trim();
      if (!/^https?:\/\//i.test(normalizedUrl)) {
        normalizedUrl = `https://${normalizedUrl}`;
      }

      const result = await probeMediaLink(normalizedUrl);
      res.json(result);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to inspect media link.';
      res.status(422).json({ error: message });
    }
  });

  // In-App YouTube Search Endpoint (search songs, shayari, reels, videos without needing a link)
  app.post('/api/search', async (req: Request, res: Response) => {
    try {
      const { query } = req.body as { query?: string };
      if (!query || typeof query !== 'string' || !query.trim()) {
        res.status(400).json({ error: 'Please enter a song, shayari, or video title to search.' });
        return;
      }

      const cleanQuery = query.trim();
      const results: Array<{
        videoId: string;
        url: string;
        title: string;
        author: string;
        durationText: string;
        durationSeconds: number;
        thumbnailUrl: string;
      }> = [];

      // Primary Search: @vreden/youtube_scraper search
      try {
        const vSearch = await vredenPkg.search(cleanQuery);
        if (vSearch?.status && Array.isArray(vSearch.results)) {
          for (const item of vSearch.results.slice(0, 8)) {
            if (item.url && item.title) {
              results.push({
                videoId: item.videoId || extractYouTubeId(item.url) || String(results.length),
                url: item.url,
                title: item.title,
                author: item.author?.name || 'YouTube Creator',
                durationText: item.timestamp || '03:00',
                durationSeconds: Number(item.seconds || 180),
                thumbnailUrl: item.thumbnail || item.image || '',
              });
            }
          }
        }
      } catch {
        // fallback to btch.yts
      }

      // Backup Search: btch.yts
      if (results.length === 0) {
        try {
          const bSearch = (await btch.yts(cleanQuery)) as {
            status?: boolean;
            result?: {
              videos?: Array<{
                videoId?: string;
                url?: string;
                title?: string;
                thumbnail?: string;
                seconds?: number;
                timestamp?: string;
                author?: { name?: string };
              }>;
            };
          };
          const vids = bSearch?.result?.videos || [];
          for (const item of vids.slice(0, 8)) {
            if (item.url && item.title) {
              results.push({
                videoId: item.videoId || extractYouTubeId(item.url) || String(results.length),
                url: item.url,
                title: item.title,
                author: item.author?.name || 'YouTube Creator',
                durationText: item.timestamp || '03:00',
                durationSeconds: Number(item.seconds || 180),
                thumbnailUrl: item.thumbnail || '',
              });
            }
          }
        } catch {
          // ignore
        }
      }

      if (results.length === 0) {
        res.status(404).json({ error: 'No matching videos found. Try another keyword.' });
        return;
      }

      res.json({ results });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Search failed right now.';
      res.status(422).json({ error: msg });
    }
  });

  // HD Thumbnail & Cover Photo Downloader (Base64 JSON to prevent mobile .html Cookie issues)
  app.post('/api/thumbnail-base64', async (req: Request, res: Response) => {
    try {
      const { thumbnailUrl = '', sourceUrl = '', title = 'AVS_Cover' } = req.body as {
        thumbnailUrl?: string;
        sourceUrl?: string;
        title?: string;
      };

      const candidateUrls: string[] = [];
      const ytId = sourceUrl ? extractYouTubeId(sourceUrl) : null;
      if (ytId) {
        candidateUrls.push(`https://i.ytimg.com/vi/${ytId}/maxresdefault.jpg`);
        candidateUrls.push(`https://i.ytimg.com/vi/${ytId}/sddefault.jpg`);
        candidateUrls.push(`https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`);
      }
      if (thumbnailUrl && thumbnailUrl.startsWith('http')) {
        candidateUrls.push(thumbnailUrl);
      }

      if (candidateUrls.length === 0) {
        res.status(400).json({ error: 'No cover thumbnail available for this media item.' });
        return;
      }

      let imgBuffer: Buffer | null = null;
      let mimeType = 'image/jpeg';

      for (const url of candidateUrls) {
        try {
          const imgRes = await fetch(url, {
            headers: { 'User-Agent': USER_AGENTS[0] },
            redirect: 'follow',
          });
          if (imgRes.ok) {
            const arr = await imgRes.arrayBuffer();
            const buf = Buffer.from(arr);
            if (buf.length > 1500) {
              imgBuffer = buf;
              const ct = imgRes.headers.get('content-type') || '';
              if (ct.includes('png')) mimeType = 'image/png';
              else if (ct.includes('webp')) mimeType = 'image/webp';
              else mimeType = 'image/jpeg';
              break;
            }
          }
        } catch {
          // try next resolution
        }
      }

      if (!imgBuffer) {
        res.status(422).json({ error: 'Could not download cover thumbnail image from CDN.' });
        return;
      }

      const safeTitle =
        title
          .replace(/[^a-zA-Z0-9_\-\s]/g, '')
          .trim()
          .replace(/\s+/g, '_')
          .slice(0, 48) || 'AVS_Thumbnail';
      const ext = mimeType === 'image/png' ? 'png' : 'jpg';
      const filename = `AVS_Cover_${safeTitle}.${ext}`;

      res.json({
        filename,
        mimeType,
        ext,
        sizeBytes: imgBuffer.length,
        base64: imgBuffer.toString('base64'),
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to fetch HD thumbnail.';
      res.status(422).json({ error: msg });
    }
  });

  // Exact binary stream download & conversion (returns Base64 JSON so mobile WebViews never download .html)
  // Also powers Local Phone File Studio (localFileBase64), Shayari Text Overlay, 9:16 Reels Mode, Video Color Filters, Mute Audio, and Pro 30s Ringtone Maker!
  app.post('/api/convert-base64', async (req: Request, res: Response) => {
    let tempInputToClean: string | null = null;
    let tempOutputToClean: string | null = null;

    try {
      const {
        sourceUrl = '',
        directUrl = '',
        localFileBase64 = '',
        formatId = '',
        ext = 'mp4',
        qualityNumber,
        title = 'AVS_Save_Media',
        start = 0,
        end = 0,
        watermark = true,
        watermarkPosition = 'bottom-right',
        watermarkText = 'AVS',
        watermarkSize = 'medium',
        audioEffect = 'none',
        videoFilter = 'none',
        muteVideoAudio = false,
        reelsCrop916 = false,
        overlayLine1 = '',
        overlayLine2 = '',
        ringtoneFade = false,
      } = req.body as {
        sourceUrl?: string;
        directUrl?: string;
        localFileBase64?: string;
        formatId?: string;
        ext?: string;
        qualityNumber?: number;
        title?: string;
        start?: number;
        end?: number;
        watermark?: boolean;
        watermarkPosition?: 'bottom-right' | 'top-right' | 'bottom-left';
        watermarkText?: string;
        watermarkSize?: 'small' | 'medium' | 'large';
        audioEffect?: 'none' | 'slowed-reverb' | 'bass-boost' | 'nightcore';
        videoFilter?: 'none' | 'cinematic-dark' | 'bw-noir' | 'vintage-warm';
        muteVideoAudio?: boolean;
        reelsCrop916?: boolean;
        overlayLine1?: string;
        overlayLine2?: string;
        ringtoneFade?: boolean;
      };

      const cleanExt = ext.toLowerCase();
      const safeFilename =
        title
          .replace(/[^a-zA-Z0-9_\-\s]/g, '')
          .trim()
          .replace(/\s+/g, '_')
          .slice(0, 48) || 'AVS_Save_Media';

      const isRingtoneMode = Boolean(ringtoneFade) || formatId.includes('ringtone');
      const fxSuffix =
        (cleanExt === 'mp3' || cleanExt === 'wav') && audioEffect !== 'none'
          ? `_${audioEffect.replace('-', '_')}`
          : '';
      const ringtoneSuffix = isRingtoneMode ? '_Ringtone30s' : '';
      const filterSuffix =
        cleanExt === 'mp4' && videoFilter !== 'none' ? `_${videoFilter.replace('-', '_')}` : '';
      const finalFilename = `AVS_${safeFilename}_${formatId || cleanExt}${fxSuffix}${ringtoneSuffix}${filterSuffix}.${cleanExt}`;

      const startSec = Math.max(0, Number(start) || 0);
      const endSec = isRingtoneMode
        ? startSec + 30
        : Math.max(0, Number(end) || 0);
      const isTrimmed = endSec > startSec;
      const shouldBurnVideoWatermark = Boolean(watermark) && (cleanExt === 'mp4' || cleanExt === 'gif');
      const isWhatsAppStatus = formatId.includes('whatsapp');
      const hasAudioEffect =
        (cleanExt === 'mp3' || cleanExt === 'wav') && (audioEffect !== 'none' || isRingtoneMode);
      const cleanOverlay1 = (overlayLine1 || '').replace(/['"\\:%]/g, '').trim().slice(0, 48);
      const cleanOverlay2 = (overlayLine2 || '').replace(/['"\\:%]/g, '').trim().slice(0, 48);
      const hasVideoStudioEffects =
        videoFilter !== 'none' ||
        Boolean(muteVideoAudio) ||
        Boolean(reelsCrop916) ||
        Boolean(cleanOverlay1) ||
        Boolean(cleanOverlay2);

      let downloadedBuf: Buffer;
      let contentType = '';
      let alreadyTargetFormat = false;

      // Option 2: Local Phone File Studio (user selected a file from phone/PC gallery)
      if (localFileBase64 && typeof localFileBase64 === 'string' && localFileBase64.length > 100) {
        const stripped = localFileBase64.includes(',')
          ? localFileBase64.split(',')[1]
          : localFileBase64;
        downloadedBuf = Buffer.from(stripped, 'base64');
        if (downloadedBuf.length < 512) {
          throw new Error('Selected local file is empty or unreadable.');
        }
      } else {
        let targetStreamUrl = directUrl;

        // For YouTube, fetch the exact requested resolution (1080/720/480) or exact MP3 bitrate (320/128) on demand!
        if (sourceUrl && detectPlatform(sourceUrl) === 'YouTube') {
          const videoId = extractYouTubeId(sourceUrl);
          const canonicalYt = videoId ? `https://www.youtube.com/watch?v=${videoId}` : sourceUrl;

          if (!targetStreamUrl || !targetStreamUrl.startsWith('http')) {
            if (cleanExt === 'mp3') {
              const bitrate = qualityNumber === 320 ? 320 : 128;
              const r3 = await vredenPkg.ytmp3(canonicalYt, bitrate);
              if (r3?.status && r3?.download?.url) {
                targetStreamUrl = r3.download.url;
                alreadyTargetFormat = true;
              }
            } else if (cleanExt === 'mp4' || cleanExt === 'gif') {
              const q = qualityNumber === 1080 ? 1080 : qualityNumber === 480 ? 480 : 720;
              const r4 = await vredenPkg.ytmp4(canonicalYt, q);
              if (r4?.status && r4?.download?.url) {
                targetStreamUrl = r4.download.url;
                alreadyTargetFormat = cleanExt === 'mp4';
              }
            }
          } else if (cleanExt === 'mp3' && targetStreamUrl.includes('.mp3')) {
            alreadyTargetFormat = true;
          } else if (cleanExt === 'mp4' && targetStreamUrl.includes('.mp4')) {
            alreadyTargetFormat = true;
          }
        }

        if (!targetStreamUrl || !targetStreamUrl.startsWith('http')) {
          throw new Error('Direct media stream URL is missing or expired. Please click "Fetch Video / Audio" again.');
        }

        const fetched = await fetchExactMediaBuffer(targetStreamUrl);
        downloadedBuf = fetched.buffer;
        contentType = fetched.contentType;
      }

      let finalBuffer: Buffer;

      // Fast path: if file is already exact MP3 or exact MP4 (no trim, no downscale, no video watermark, no studio effects), return exact bytes immediately!
      const needsDownscale = formatId.includes('480') && !sourceUrl.includes('youtube.com');
      const isAlreadyMp3 =
        cleanExt === 'mp3' &&
        !hasAudioEffect &&
        !localFileBase64 &&
        (alreadyTargetFormat || contentType.includes('audio/mpeg'));
      const isAlreadyMp4 =
        cleanExt === 'mp4' &&
        !needsDownscale &&
        !isWhatsAppStatus &&
        !shouldBurnVideoWatermark &&
        !hasVideoStudioEffects &&
        !localFileBase64 &&
        (alreadyTargetFormat || contentType.includes('video/mp4'));

      if (!isTrimmed && (isAlreadyMp3 || isAlreadyMp4)) {
        finalBuffer = downloadedBuf;
      } else {
        const inputPath = `/tmp/avs_in_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.bin`;
        const outPath = `/tmp/avs_out_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${cleanExt}`;
        fs.writeFileSync(inputPath, downloadedBuf);
        tempInputToClean = inputPath;
        tempOutputToClean = outPath;

        const fontPath = fs.existsSync('/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf')
          ? '/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf'
          : '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';

        const posExpr =
          watermarkPosition === 'top-right'
            ? 'x=w-tw-20:y=20'
            : watermarkPosition === 'bottom-left'
            ? 'x=20:y=h-th-20'
            : 'x=w-tw-20:y=h-th-20';

        const cleanWatermarkText =
          (watermarkText || 'AVS')
            .replace(/[^a-zA-Z0-9@_.\-\s]/g, '')
            .trim()
            .slice(0, 22) || 'AVS';

        const fontSizeExpr =
          watermarkSize === 'small'
            ? 'max(16\\,h/28)'
            : watermarkSize === 'large'
            ? 'max(28\\,h/15)'
            : 'max(22\\,h/21)';

        const drawtextFilter = `drawtext=fontfile=${fontPath}:text='${cleanWatermarkText}':fontcolor=white@0.90:fontsize=${fontSizeExpr}:box=1:boxcolor=black@0.50:boxborderw=8:${posExpr}`;

        // Option 1: Shayari & Status Text Overlay filters
        const shayariFilters: string[] = [];
        if (cleanOverlay1) {
          const yPos1 = cleanOverlay2 ? 'h-th-115' : 'h-th-75';
          shayariFilters.push(
            `drawtext=fontfile=${fontPath}:text='${cleanOverlay1}':fontcolor=white:fontsize=max(20\\,h/23):box=1:boxcolor=black@0.68:boxborderw=10:x=(w-text_w)/2:y=${yPos1}`
          );
        }
        if (cleanOverlay2) {
          shayariFilters.push(
            `drawtext=fontfile=${fontPath}:text='${cleanOverlay2}':fontcolor=white:fontsize=max(20\\,h/23):box=1:boxcolor=black@0.68:boxborderw=10:x=(w-text_w)/2:y=h-th-65`
          );
        }

        // Option 4: Video Color Filters
        const colorFilterExpr =
          videoFilter === 'cinematic-dark'
            ? 'eq=contrast=1.18:brightness=-0.06:saturation=0.85'
            : videoFilter === 'bw-noir'
            ? 'hue=s=0,eq=contrast=1.15'
            : videoFilter === 'vintage-warm'
            ? 'colorbalance=rs=0.12:gs=0.04:bs=-0.10,eq=contrast=1.06'
            : '';

        // Build optional FFmpeg audio filter chain (-af) including Option 3: Ringtone 30s Fade-In / Fade-Out
        const audioFiltersList: string[] = [];
        if (audioEffect === 'slowed-reverb') {
          audioFiltersList.push('asetrate=44100*0.86,aresample=44100,aecho=0.8:0.88:60:0.4');
        } else if (audioEffect === 'bass-boost') {
          audioFiltersList.push('equalizer=f=65:width_type=h:width=50:g=10');
        } else if (audioEffect === 'nightcore') {
          audioFiltersList.push('asetrate=44100*1.20,aresample=44100');
        }
        if (isRingtoneMode) {
          const clipDur = Math.max(5, endSec - startSec || 30);
          const fadeOutStart = Math.max(2, clipDur - 3);
          audioFiltersList.push(`afade=t=in:st=0:d=2,afade=t=out:st=${fadeOutStart}:d=3`);
        }
        const audioFilterArg = audioFiltersList.join(',');

        finalBuffer = await new Promise<Buffer>((resolve, reject) => {
          const args: string[] = ['-y'];
          if (startSec > 0) args.push('-ss', String(startSec));
          if (endSec > startSec) {
            args.push('-to', String(endSec));
          } else if (cleanExt === 'gif') {
            args.push('-t', '6');
          }

          args.push('-i', inputPath);

          if (cleanExt === 'mp3') {
            const bitrate = formatId.includes('128') ? '128k' : '320k';
            if (audioFilterArg) {
              args.push('-af', audioFilterArg);
            }
            args.push(
              '-vn',
              '-acodec',
              'libmp3lame',
              '-ab',
              bitrate,
              '-ar',
              '44100',
              '-metadata',
              'comment=AVS Save Studio',
              '-f',
              'mp3',
              outPath
            );
          } else if (cleanExt === 'wav') {
            if (audioFilterArg) {
              args.push('-af', audioFilterArg);
            }
            args.push(
              '-vn',
              '-acodec',
              'pcm_s16le',
              '-ar',
              '44100',
              '-ac',
              '2',
              '-metadata',
              'comment=AVS Save Studio',
              '-f',
              'wav',
              outPath
            );
          } else if (cleanExt === 'gif') {
            const gifVf = [
              'fps=12',
              ...(reelsCrop916
                ? ['scale=360:640:force_original_aspect_ratio=increase,crop=360:640']
                : ['scale=360:-1:flags=lanczos']),
              ...(colorFilterExpr ? [colorFilterExpr] : []),
              ...shayariFilters,
              ...(shouldBurnVideoWatermark ? [drawtextFilter] : []),
            ].join(',');
            args.push('-vf', gifVf, '-loop', '0', '-f', 'gif', outPath);
          } else if (isWhatsAppStatus) {
            const waVf = [
              ...(reelsCrop916
                ? ['scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280']
                : ['scale=-2:720']),
              ...(colorFilterExpr ? [colorFilterExpr] : []),
              ...shayariFilters,
              ...(shouldBurnVideoWatermark ? [drawtextFilter] : []),
            ].join(',');
            args.push(
              '-vf',
              waVf,
              '-c:v',
              'libx264',
              '-preset',
              'ultrafast',
              '-crf',
              '26',
              '-maxrate',
              '1400k',
              '-bufsize',
              '2800k',
              '-pix_fmt',
              'yuv420p',
              ...(muteVideoAudio ? ['-an'] : ['-c:a', 'aac', '-b:a', '96k']),
              '-metadata',
              'comment=AVS Save Studio',
              '-movflags',
              '+faststart',
              '-f',
              'mp4',
              outPath
            );
          } else if (shouldBurnVideoWatermark || needsDownscale || hasVideoStudioEffects) {
            const vfChain = [
              ...(reelsCrop916
                ? ['scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280']
                : needsDownscale
                ? ['scale=-2:480']
                : []),
              ...(colorFilterExpr ? [colorFilterExpr] : []),
              ...shayariFilters,
              ...(shouldBurnVideoWatermark ? [drawtextFilter] : []),
            ].join(',');

            args.push(
              ...(vfChain ? ['-vf', vfChain] : []),
              '-c:v',
              'libx264',
              '-preset',
              'ultrafast',
              '-crf',
              '23',
              '-pix_fmt',
              'yuv420p',
              ...(muteVideoAudio ? ['-an'] : ['-c:a', 'aac', '-b:a', '128k']),
              '-metadata',
              'comment=AVS Save Studio',
              '-movflags',
              '+faststart',
              '-f',
              'mp4',
              outPath
            );
          } else {
            args.push('-c', 'copy', '-metadata', 'comment=AVS Save Studio', '-movflags', '+faststart', '-f', 'mp4', outPath);
          }

          const proc = spawn('/usr/bin/ffmpeg', args, { stdio: 'ignore' });
          proc.on('error', (err) => reject(err));
          proc.on('close', (code) => {
            if (code === 0 && fs.existsSync(outPath)) {
              const outBuf = fs.readFileSync(outPath);
              if (outBuf.length > 512) {
                resolve(outBuf);
                return;
              }
            }
            reject(new Error(`FFmpeg conversion failed (code ${code}).`));
          });
        });
      }

      if (finalBuffer.length > 42 * 1024 * 1024) {
        throw new Error(
          `This file is ${(finalBuffer.length / (1024 * 1024)).toFixed(1)} MB, which exceeds the 42 MB mobile preview limit. Try WhatsApp Status HD, 480p Video, MP3 Audio, or enable Start/End Clip Trim.`
        );
      }

      const mimeType =
        cleanExt === 'mp3'
          ? 'audio/mpeg'
          : cleanExt === 'wav'
          ? 'audio/wav'
          : cleanExt === 'gif'
          ? 'image/gif'
          : 'video/mp4';

      res.json({
        filename: finalFilename,
        mimeType,
        ext: cleanExt,
        sizeBytes: finalBuffer.length,
        base64: finalBuffer.toString('base64'),
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Conversion failed. Please try again.';
      res.status(422).json({ error: msg });
    } finally {
      if (tempInputToClean && fs.existsSync(tempInputToClean)) {
        try {
          fs.unlinkSync(tempInputToClean);
        } catch {
          // ignore
        }
      }
      if (tempOutputToClean && fs.existsSync(tempOutputToClean)) {
        try {
          fs.unlinkSync(tempOutputToClean);
        } catch {
          // ignore
        }
      }
    }
  });

  // Option 5: AI Viral Caption, Hashtags & Shayari Generator (Server-side @google/genai)
  app.post('/api/ai-caption', async (req: Request, res: Response) => {
    try {
      const {
        videoTitle = '',
        mood = 'Sad / Deep Shayari (@avs_alfaaz style)',
        language = 'Hinglish (Roman Hindi)',
      } = req.body as {
        videoTitle?: string;
        mood?: string;
        language?: string;
      };

      const ai = getGenAIClient();
      const prompt = `Generate an original 2-line Shayari (for video overlay), an engaging Instagram Reel caption, 10 trending hashtags (including #avs_alfaaz and #l_avs_l), and 1 suggested YouTube song search query.
Context / Video Title: "${videoTitle || 'Aesthetic Instagram Reel / Status'}"
Mood / Vibe: "${mood}"
Language Style: "${language}"
Important: Keep shayariLine1 and shayariLine2 in clean Roman Hindi/English (ASCII characters only, max 42 characters per line) so FFmpeg drawtext can burn them cleanly onto a video.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are the creative Shayari & Instagram Reels director for AVS Save Studio (@l_avs_l and @avs_alfaaz). Always return valid JSON matching the requested schema.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              shayariLine1: {
                type: Type.STRING,
                description: 'First line of 2-line shayari in Roman Hindi/English (max 42 chars, ASCII only).',
              },
              shayariLine2: {
                type: Type.STRING,
                description: 'Second line of 2-line shayari in Roman Hindi/English (max 42 chars, ASCII only).',
              },
              instagramCaption: {
                type: Type.STRING,
                description: 'Ready-to-post Instagram Reel caption with poetic vibe and credit to @avs_alfaaz / @l_avs_l.',
              },
              hashtags: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'List of 10 viral Instagram Reels hashtags.',
              },
              suggestedSongQuery: {
                type: Type.STRING,
                description: 'A YouTube song search query that matches this mood.',
              },
            },
            required: ['shayariLine1', 'shayariLine2', 'instagramCaption', 'hashtags', 'suggestedSongQuery'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'AI Caption & Shayari generator failed. Please check your GEMINI_API_KEY in Settings > Secrets.';
      res.status(422).json({ error: msg });
    }
  });

  // Option 7: AVS AI Creator Assistant Chatbot (Server-side @google/genai)
  app.post('/api/chat', async (req: Request, res: Response) => {
    try {
      const {
        message = '',
        currentMediaTitle = '',
        history = [],
      } = req.body as {
        message?: string;
        currentMediaTitle?: string;
        history?: Array<{ role: 'user' | 'assistant'; text: string }>;
      };

      if (!message || !message.trim()) {
        res.status(400).json({ error: 'Please type a message for AVS Assistant.' });
        return;
      }

      const ai = getGenAIClient();
      const recentContext = history
        .slice(-6)
        .map((h) => `${h.role === 'user' ? 'User' : 'AVS Bot'}: ${h.text}`)
        .join('\n');

      const prompt = `${recentContext ? `Recent Chat:\n${recentContext}\n\n` : ''}Current Loaded Video in Studio: "${
        currentMediaTitle || 'None'
      }"
User Message: "${message.trim()}"`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction: `You are "AVS Creator Assistant", the friendly Hinglish AI co-pilot inside AVS Save Studio (created by AVS — Instagram: @l_avs_l and @avs_alfaaz).
Your capabilities:
1. Write original Hindi/Hinglish Shayari, quotes, and viral Instagram Reel captions on demand.
2. Recommend trending Lofi songs, Bollywood tracks, or status bgm (and populate suggestedSearchQuery so the user can 1-click search it in the app).
3. If you write a 2-line shayari for a video overlay, populate suggestedShayariLine1 and suggestedShayariLine2 in clean Roman script (max 42 chars each).
4. Help users use AVS Save Studio features: YouTube/Instagram link extraction, Local Phone File Studio, Shayari Text Overlay (9:16 Reels Mode), Audio FX (Slowed+Reverb, Bass Boost, Nightcore), Pro 30s Ringtone Maker, Video Color Filters, Batch Queue, and Cloud Vault.
Keep your reply concise, helpful, and in natural Hinglish.`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: {
                type: Type.STRING,
                description: 'Your helpful Hinglish response to the user.',
              },
              suggestedShayariLine1: {
                type: Type.STRING,
                description: 'Optional Line 1 in Roman script (max 42 chars) if user asked for shayari/quote, else empty string.',
              },
              suggestedShayariLine2: {
                type: Type.STRING,
                description: 'Optional Line 2 in Roman script (max 42 chars) if user asked for shayari/quote, else empty string.',
              },
              suggestedSearchQuery: {
                type: Type.STRING,
                description: 'Optional YouTube search query if recommending a song/bgm, else empty string.',
              },
            },
            required: ['reply', 'suggestedShayariLine1', 'suggestedShayariLine2', 'suggestedSearchQuery'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'AVS Assistant is unavailable right now. Please check GEMINI_API_KEY in Settings > Secrets.';
      res.status(422).json({ error: msg });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AVS Save Studio server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
