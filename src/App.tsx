import React, { useState, useEffect } from 'react';
import {
  Download,
  Film,
  Music,
  Link2,
  Scissors,
  Clock,
  Check,
  AlertCircle,
  Play,
  Trash2,
  Sun,
  Moon,
  ArrowRight,
  RefreshCw,
  ExternalLink,
  Copy,
  Share2,
  Stamp,
  Instagram,
  ListPlus,
  Layers,
  Square,
  RotateCcw,
  Search,
  Image as ImageIcon,
  Sliders,
  Smartphone,
  WifiOff,
  X,
  Type,
  Palette,
  VolumeX,
  BellRing,
} from 'lucide-react';
import CreatorStudioAndVault, { VideoFilterPreset } from './components/CreatorStudioAndVault';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
  prompt(): Promise<void>;
}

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

interface ConvertedMediaState {
  filename: string;
  mimeType: string;
  ext: string;
  sizeBytes: number;
  objectUrl: string;
  fileObj: File;
  formatLabel: string;
}

interface DownloadHistoryItem {
  id: string;
  title: string;
  platform: string;
  formatLabel: string;
  ext: string;
  timestamp: string;
  sourceUrl: string;
  formatId: string;
  directUrl: string;
}

interface PresetSample {
  label: string;
  platform: 'YouTube' | 'Instagram' | 'Sample Stream';
  url: string;
  note: string;
}

interface YouTubeSearchResultItem {
  videoId: string;
  url: string;
  title: string;
  author: string;
  durationText: string;
  durationSeconds: number;
  thumbnailUrl: string;
}

type AudioEffectPreset = 'none' | 'slowed-reverb' | 'bass-boost' | 'nightcore';
type WatermarkSizeOption = 'small' | 'medium' | 'large';

type BatchTargetPreset =
  | 'mp4-720'
  | 'mp4-whatsapp'
  | 'mp4-480'
  | 'gif-loop'
  | 'mp3-320'
  | 'mp3-128'
  | 'wav';

type BatchItemStatus = 'queued' | 'probing' | 'converting' | 'completed' | 'failed';

interface BatchQueueItem {
  id: string;
  url: string;
  targetPreset: BatchTargetPreset;
  targetLabel: string;
  status: BatchItemStatus;
  progress: number;
  stageText: string;
  title?: string;
  platform?: string;
  error?: string;
  result?: ConvertedMediaState;
}

const AUDIO_EFFECT_OPTIONS: Array<{
  id: AudioEffectPreset;
  label: string;
  desc: string;
}> = [
  { id: 'none', label: 'Original Studio', desc: 'Pure uncolored audio stream' },
  { id: 'slowed-reverb', label: 'Slowed + Reverb (Lofi)', desc: '0.86x pitch + atmospheric echo' },
  { id: 'bass-boost', label: 'Bass Boosted', desc: '+10dB sub-bass punch at 65Hz' },
  { id: 'nightcore', label: 'Nightcore (1.2x)', desc: 'Upbeat high-pitch speed boost' },
];

const WATERMARK_TEXT_PRESETS = ['AVS', '@l_avs_l', '@avs_alfaaz'];

const BATCH_PRESET_OPTIONS: Array<{
  id: BatchTargetPreset;
  label: string;
  ext: 'mp4' | 'mp3' | 'wav' | 'gif';
  type: 'video' | 'audio';
  qualityNumber: number;
}> = [
  { id: 'mp4-720', label: '720p HD Video (.MP4)', ext: 'mp4', type: 'video', qualityNumber: 720 },
  {
    id: 'mp4-whatsapp',
    label: 'WhatsApp Status HD (.MP4)',
    ext: 'mp4',
    type: 'video',
    qualityNumber: 720,
  },
  { id: 'mp4-480', label: '480p Fast Video (.MP4)', ext: 'mp4', type: 'video', qualityNumber: 480 },
  { id: 'gif-loop', label: 'Animated GIF Loop (.GIF)', ext: 'gif', type: 'video', qualityNumber: 480 },
  { id: 'mp3-320', label: '320 kbps Studio Audio (.MP3)', ext: 'mp3', type: 'audio', qualityNumber: 320 },
  { id: 'mp3-128', label: '128 kbps Compact Audio (.MP3)', ext: 'mp3', type: 'audio', qualityNumber: 128 },
  { id: 'wav', label: 'Lossless PCM Audio (.WAV)', ext: 'wav', type: 'audio', qualityNumber: 320 },
];

const PRESET_SAMPLES: PresetSample[] = [
  {
    label: 'YouTube 4K Short Film',
    platform: 'YouTube',
    url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    note: 'Big Buck Bunny 60fps Open Movie',
  },
  {
    label: 'YouTube Music Video',
    platform: 'YouTube',
    url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    note: 'Official 4K Remaster Music Video',
  },
  {
    label: 'Instagram Reel (Public)',
    platform: 'Instagram',
    url: 'https://www.instagram.com/reel/Chunk8-jurw/',
    note: 'Public Instagram Reel MP4 + MP3',
  },
  {
    label: 'Direct Studio MP4 Stream',
    platform: 'Sample Stream',
    url: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
    note: 'Instant MP4 / MP3 / WAV Conversion',
  },
];

function formatDuration(seconds: number): string {
  if (!seconds || isNaN(seconds) || seconds <= 0) return '00:45';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function base64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const binaryString = window.atob(base64);
  const len = binaryString.length;
  const buffer = new ArrayBuffer(len);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(true);
  const [urlInput, setUrlInput] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [mediaData, setMediaData] = useState<MediaProbeResponse | null>(null);
  const [activeTab, setActiveTab] = useState<'video' | 'audio'>('video');

  // Audio/Video Trim Clip state
  const [enableTrim, setEnableTrim] = useState<boolean>(false);
  const [trimStart, setTrimStart] = useState<number>(0);
  const [trimEnd, setTrimEnd] = useState<number>(15);

  // Feature 3: Custom AVS Watermark state (text preset/custom, size, corner position)
  const [enableWatermark, setEnableWatermark] = useState<boolean>(true);
  const [watermarkPosition, setWatermarkPosition] = useState<'bottom-right' | 'top-right' | 'bottom-left'>('bottom-right');
  const [watermarkText, setWatermarkText] = useState<string>('AVS');
  const [watermarkSize, setWatermarkSize] = useState<WatermarkSizeOption>('medium');

  // Feature 1: Audio FX DSP preset (Slowed+Reverb, Bass Boost, Nightcore)
  const [audioEffect, setAudioEffect] = useState<AudioEffectPreset>('none');

  // New Creator Studio Features: Local File Base64, Shayari 2-line Overlay, 9:16 Reels Mode, Video Color Filter, Mute Audio, Pro 30s Ringtone Fade
  const [localFileBase64, setLocalFileBase64] = useState<string>('');
  const [enableShayariOverlay, setEnableShayariOverlay] = useState<boolean>(false);
  const [overlayLine1, setOverlayLine1] = useState<string>('');
  const [overlayLine2, setOverlayLine2] = useState<string>('');
  const [reelsCrop916, setReelsCrop916] = useState<boolean>(false);
  const [videoFilter, setVideoFilter] = useState<VideoFilterPreset>('none');
  const [muteVideoAudio, setMuteVideoAudio] = useState<boolean>(false);
  const [ringtoneFade, setRingtoneFade] = useState<boolean>(false);

  // Feature 2: HD Thumbnail downloader loading state
  const [downloadingThumb, setDownloadingThumb] = useState<boolean>(false);

  // Feature 4: In-App YouTube Search state
  const [showSearchPanel, setShowSearchPanel] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchLoading, setSearchLoading] = useState<boolean>(false);
  const [searchResults, setSearchResults] = useState<YouTubeSearchResultItem[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Feature 6: PWA Install Prompt & Offline State
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalledPwa, setIsInstalledPwa] = useState<boolean>(false);
  const [showPwaGuideModal, setShowPwaGuideModal] = useState<boolean>(false);

  // Active download & ready-to-play converted media state (prevents mobile .html download bug)
  const [downloadingFormatId, setDownloadingFormatId] = useState<string | null>(null);
  const [convertedMedia, setConvertedMedia] = useState<ConvertedMediaState | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);
  const [imgError, setImgError] = useState<boolean>(false);

  // History stored in localStorage
  const [history, setHistory] = useState<DownloadHistoryItem[]>(() => {
    try {
      const saved = localStorage.getItem('streamsave_history_v2');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Batch Processing Queue State
  const [batchUrlsInput, setBatchUrlsInput] = useState<string>('');
  const [batchPreset, setBatchPreset] = useState<BatchTargetPreset>('mp4-720');
  const [batchAutoSave, setBatchAutoSave] = useState<boolean>(true);
  const [batchQueue, setBatchQueue] = useState<BatchQueueItem[]>([]);
  const [isBatchRunning, setIsBatchRunning] = useState<boolean>(false);
  const stopBatchRef = React.useRef<boolean>(false);

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [darkMode]);

  useEffect(() => {
    try {
      localStorage.setItem('streamsave_history_v2', JSON.stringify(history));
    } catch {
      // ignore storage quota errors
    }
  }, [history]);

  // PWA Online/Offline & Install Event Listeners
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    if (isStandalone) {
      setIsInstalledPwa(true);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalledPwa(true);
      setDeferredPrompt(null);
      setShowPwaGuideModal(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleInstallAppClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setDeferredPrompt(null);
      }
    } else {
      setShowPwaGuideModal(true);
    }
  };

  const handleAnalyzeUrl = async (targetUrl?: string) => {
    const queryUrl = (targetUrl ?? urlInput).trim();
    if (!queryUrl) {
      setError('Please paste a YouTube, Instagram, or video link first.');
      return;
    }

    setLoading(true);
    setError(null);
    setImgError(false);
    setConvertedMedia(null);
    setLocalFileBase64('');

    try {
      const response = await fetch('/api/probe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: queryUrl }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Could not extract stream metadata from this link.');
      }

      const probe = data as MediaProbeResponse;
      setMediaData(probe);
      setTrimStart(0);
      setTrimEnd(Math.min(probe.durationSeconds || 15, 25));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to process link right now.';
      setError(msg);
      setMediaData(null);
    } finally {
      setLoading(false);
    }
  };

  // Feature 4: In-App YouTube Search handler
  const handleYouTubeSearch = async (e?: React.FormEvent, customQuery?: string) => {
    if (e) e.preventDefault();
    const q = (customQuery ?? searchQuery).trim();
    if (!q) {
      setSearchError('Enter a song name, shayari, or video title to search.');
      return;
    }

    setSearchLoading(true);
    setSearchError(null);

    try {
      const res = await fetch('/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q }),
      });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.results)) {
        throw new Error(data.error || 'Could not search YouTube right now.');
      }
      setSearchResults(data.results);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Search failed.';
      setSearchError(msg);
      setSearchResults([]);
    } finally {
      setSearchLoading(false);
    }
  };

  // Feature 2: Download HD Thumbnail / Cover Photo (.JPG) via Base64 JSON -> Blob
  const handleDownloadThumbnail = async () => {
    if (!mediaData) return;
    setDownloadingThumb(true);
    setError(null);

    try {
      const res = await fetch('/api/thumbnail-base64', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          thumbnailUrl: mediaData.thumbnailUrl,
          sourceUrl: mediaData.sourceUrl,
          title: mediaData.title,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.base64) {
        throw new Error(data.error || 'Could not fetch HD cover thumbnail.');
      }

      const byteArray = base64ToUint8Array(data.base64);
      const blob = new Blob([byteArray], { type: data.mimeType });
      const fileObj = new File([blob], data.filename, { type: data.mimeType });

      if (convertedMedia?.objectUrl) {
        URL.revokeObjectURL(convertedMedia.objectUrl);
      }
      const objectUrl = URL.createObjectURL(blob);

      setConvertedMedia({
        filename: data.filename,
        mimeType: data.mimeType,
        ext: data.ext || 'jpg',
        sizeBytes: data.sizeBytes,
        objectUrl,
        fileObj,
        formatLabel: 'HD Cover Thumbnail (.JPG)',
      });

      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = data.filename;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to download cover thumbnail.';
      setError(msg);
    } finally {
      setDownloadingThumb(false);
    }
  };

  // Converts media on the server and returns pure Base64 JSON -> File in browser memory.
  // This completely bypasses AndroidDownloadManager's unauthenticated URL interception that caused .html "Cookie check" downloads!
  const handleTriggerDownload = async (
    format: { id: string; ext: string; qualityLabel: string; qualityNumber?: number; directUrl?: string },
    customTitle?: string,
    customPlatform?: string,
    customSourceUrl?: string
  ) => {
    const activeTitle = customTitle || mediaData?.title || 'AVS_Save_Media';
    const activePlatform = customPlatform || mediaData?.platform || 'YouTube';
    const activeSourceUrl = customSourceUrl || mediaData?.sourceUrl || '';

    setDownloadingFormatId(format.id);
    setError(null);

    try {
      const isAudioFormat = format.ext.toLowerCase() === 'mp3' || format.ext.toLowerCase() === 'wav';
      const activeAudioEffectLabel =
        isAudioFormat && audioEffect !== 'none'
          ? ` · ${AUDIO_EFFECT_OPTIONS.find((a) => a.id === audioEffect)?.label || audioEffect}`
          : '';

      const response = await fetch('/api/convert-base64', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceUrl: activeSourceUrl,
          directUrl: format.directUrl || '',
          localFileBase64: localFileBase64 || undefined,
          formatId: format.id,
          ext: format.ext.toLowerCase(),
          qualityNumber: format.qualityNumber,
          title: activeTitle,
          start: enableTrim ? trimStart : 0,
          end: enableTrim ? trimEnd : 0,
          watermark: enableWatermark,
          watermarkPosition,
          watermarkText: watermarkText.trim() || 'AVS',
          watermarkSize,
          audioEffect: isAudioFormat ? audioEffect : 'none',
          videoFilter: !isAudioFormat ? videoFilter : 'none',
          muteVideoAudio: !isAudioFormat ? muteVideoAudio : false,
          reelsCrop916: !isAudioFormat ? reelsCrop916 : false,
          overlayLine1: !isAudioFormat && enableShayariOverlay ? overlayLine1 : '',
          overlayLine2: !isAudioFormat && enableShayariOverlay ? overlayLine2 : '',
          ringtoneFade: isAudioFormat ? ringtoneFade || format.id.includes('ringtone') : false,
        }),
      });

      const data = await response.json();
      if (!response.ok || !data.base64) {
        throw new Error(data.error || 'Failed to convert video/audio stream.');
      }

      // Convert Base64 bytes into a real binary Blob & File object with exact MP4/MP3/WAV/GIF MIME type
      const byteArray = base64ToUint8Array(data.base64);
      const blob = new Blob([byteArray], { type: data.mimeType });
      const fileObj = new File([blob], data.filename, { type: data.mimeType });

      if (convertedMedia?.objectUrl) {
        URL.revokeObjectURL(convertedMedia.objectUrl);
      }

      const objectUrl = URL.createObjectURL(blob);

      setConvertedMedia({
        filename: data.filename,
        mimeType: data.mimeType,
        ext: data.ext,
        sizeBytes: data.sizeBytes,
        objectUrl,
        fileObj,
        formatLabel: `${format.qualityLabel}${activeAudioEffectLabel}`,
      });

      // Attempt automatic browser save for desktop & modern Chrome
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = data.filename;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);

      const newEntry: DownloadHistoryItem = {
        id: `${Date.now()}-${format.id}`,
        title: activeTitle,
        platform: activePlatform,
        formatLabel: `${format.qualityLabel}${activeAudioEffectLabel}`,
        ext: format.ext.toUpperCase(),
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        sourceUrl: activeSourceUrl,
        formatId: format.id,
        directUrl: format.directUrl || '',
      };

      setHistory((prev) => [newEntry, ...prev.slice(0, 9)]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to convert and download file.';
      setError(msg);
    } finally {
      setDownloadingFormatId(null);
    }
  };

  // Native Mobile Share / Save to Phone Files (works inside Android & iOS WebViews without HTML cookie errors)
  const handleNativePhoneShare = async () => {
    if (!convertedMedia) return;
    try {
      if (navigator.canShare && navigator.canShare({ files: [convertedMedia.fileObj] })) {
        await navigator.share({
          files: [convertedMedia.fileObj],
          title: convertedMedia.filename,
        });
        return;
      }
    } catch {
      // fallback if user cancels share sheet
    }
    const anchor = document.createElement('a');
    anchor.href = convertedMedia.objectUrl;
    anchor.download = convertedMedia.filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  };

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setUrlInput(text);
        handleAnalyzeUrl(text);
      }
    } catch {
      setError('Clipboard permission denied. Please press Ctrl+V / Long-press Paste inside the link box.');
    }
  };

  const handleCopySourceUrl = () => {
    if (!mediaData) return;
    navigator.clipboard.writeText(mediaData.sourceUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 1500);
  };

  // Add current single URL or multiple URLs into the sequential Batch Queue
  const enqueueUrlsToBatch = (rawUrls: string[], presetOverride?: BatchTargetPreset) => {
    const activePresetId = presetOverride || batchPreset;
    const presetConfig =
      BATCH_PRESET_OPTIONS.find((p) => p.id === activePresetId) || BATCH_PRESET_OPTIONS[0];

    const validUrls = rawUrls
      .map((u) => u.trim())
      .filter((u) => u.length > 4);

    if (validUrls.length === 0) {
      setError('Please enter at least one valid URL to add to the batch queue.');
      return;
    }

    const newItems: BatchQueueItem[] = validUrls.map((rawUrl, idx) => {
      const normalized = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
      return {
        id: `batch-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        url: normalized,
        targetPreset: presetConfig.id,
        targetLabel: presetConfig.label,
        status: 'queued',
        progress: 0,
        stageText: 'Waiting in queue',
      };
    });

    setBatchQueue((prev) => [...prev, ...newItems]);
  };

  const handleAddMultilineBatch = (e: React.FormEvent) => {
    e.preventDefault();
    const lines = batchUrlsInput
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (lines.length === 0) return;
    enqueueUrlsToBatch(lines);
    setBatchUrlsInput('');
  };

  const handleLoadSampleBatch = () => {
    enqueueUrlsToBatch(PRESET_SAMPLES.map((s) => s.url));
  };

  const updateBatchItem = (id: string, patch: Partial<BatchQueueItem>) => {
    setBatchQueue((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  // Sequential Batch Processor: processes each queued item one-by-one with live progress updates
  const processSingleBatchItem = async (item: BatchQueueItem): Promise<boolean> => {
    const presetMeta =
      BATCH_PRESET_OPTIONS.find((p) => p.id === item.targetPreset) || BATCH_PRESET_OPTIONS[0];

    updateBatchItem(item.id, {
      status: 'probing',
      progress: 18,
      stageText: 'Inspecting link & extracting stream...',
      error: undefined,
    });

    try {
      const probeRes = await fetch('/api/probe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: item.url }),
      });
      const probeJson = await probeRes.json();
      if (!probeRes.ok) {
        throw new Error(probeJson.error || 'Failed to probe media link.');
      }

      const probe = probeJson as MediaProbeResponse;

      // Pick matching format from probe results
      const matchedFormat =
        (item.targetPreset === 'mp4-whatsapp'
          ? probe.formats.find((f) => f.id.includes('whatsapp'))
          : undefined) ||
        probe.formats.find(
          (f) => f.ext === presetMeta.ext && f.qualityNumber === presetMeta.qualityNumber
        ) ||
        probe.formats.find((f) => f.ext === presetMeta.ext) ||
        probe.formats.find((f) => f.type === presetMeta.type) ||
        probe.formats[0];

      updateBatchItem(item.id, {
        title: probe.title,
        platform: probe.platform,
        status: 'converting',
        progress: 45,
        stageText: `Extracted ${probe.platform} stream · Running FFmpeg (${presetMeta.ext.toUpperCase()})...`,
      });

      // Smooth simulated progress ticker while FFmpeg transcodes on the server
      const ticker = setInterval(() => {
        setBatchQueue((prev) =>
          prev.map((q) => {
            if (q.id === item.id && q.status === 'converting' && q.progress < 88) {
              return { ...q, progress: Math.min(88, q.progress + 7) };
            }
            return q;
          })
        );
      }, 650);

      let convertRes: Response;
      try {
        const isAudioPreset = presetMeta.ext === 'mp3' || presetMeta.ext === 'wav';
        convertRes = await fetch('/api/convert-base64', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sourceUrl: probe.sourceUrl,
            directUrl: matchedFormat?.directUrl || '',
            formatId:
              item.targetPreset === 'mp4-whatsapp'
                ? 'batch-whatsapp'
                : matchedFormat?.id || presetMeta.id,
            ext: presetMeta.ext,
            qualityNumber: presetMeta.qualityNumber,
            title: probe.title,
            start: 0,
            end: 0,
            watermark: enableWatermark,
            watermarkPosition,
            watermarkText: watermarkText.trim() || 'AVS',
            watermarkSize,
            audioEffect: isAudioPreset ? audioEffect : 'none',
          }),
        });
      } finally {
        clearInterval(ticker);
      }

      const convertData = await convertRes.json();
      if (!convertRes.ok || !convertData.base64) {
        throw new Error(convertData.error || 'FFmpeg conversion failed.');
      }

      updateBatchItem(item.id, {
        progress: 95,
        stageText: 'Packaging binary file...',
      });

      const byteArray = base64ToUint8Array(convertData.base64);
      const blob = new Blob([byteArray], { type: convertData.mimeType });
      const fileObj = new File([blob], convertData.filename, { type: convertData.mimeType });
      const objectUrl = URL.createObjectURL(blob);

      const convertedResult: ConvertedMediaState = {
        filename: convertData.filename,
        mimeType: convertData.mimeType,
        ext: convertData.ext,
        sizeBytes: convertData.sizeBytes,
        objectUrl,
        fileObj,
        formatLabel: presetMeta.label,
      };

      updateBatchItem(item.id, {
        status: 'completed',
        progress: 100,
        stageText: `Completed · ${(convertData.sizeBytes / (1024 * 1024)).toFixed(2)} MB`,
        result: convertedResult,
      });

      if (batchAutoSave) {
        const anchor = document.createElement('a');
        anchor.href = objectUrl;
        anchor.download = convertData.filename;
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
      }

      // Also push into session history
      const historyEntry: DownloadHistoryItem = {
        id: `${Date.now()}-${item.id}`,
        title: probe.title,
        platform: probe.platform,
        formatLabel: presetMeta.label,
        ext: presetMeta.ext.toUpperCase(),
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        sourceUrl: probe.sourceUrl,
        formatId: matchedFormat?.id || presetMeta.id,
        directUrl: matchedFormat?.directUrl || '',
      };
      setHistory((prev) => [historyEntry, ...prev.slice(0, 14)]);

      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Batch item extraction failed.';
      updateBatchItem(item.id, {
        status: 'failed',
        progress: 100,
        stageText: 'Failed',
        error: msg,
      });
      return false;
    }
  };

  const handleStartBatchQueue = async () => {
    if (isBatchRunning) return;
    setIsBatchRunning(true);
    stopBatchRef.current = false;

    const snapshot = [...batchQueue];
    for (const item of snapshot) {
      if (stopBatchRef.current) break;
      if (item.status === 'queued' || item.status === 'failed') {
        await processSingleBatchItem(item);
      }
    }

    setIsBatchRunning(false);
  };

  const handleStopBatchQueue = () => {
    stopBatchRef.current = true;
    setIsBatchRunning(false);
  };

  const handleShareOrSaveBatchItem = async (result: ConvertedMediaState) => {
    try {
      if (navigator.canShare && navigator.canShare({ files: [result.fileObj] })) {
        await navigator.share({
          files: [result.fileObj],
          title: result.filename,
        });
        return;
      }
    } catch {
      // fallback to direct anchor download
    }
    const anchor = document.createElement('a');
    anchor.href = result.objectUrl;
    anchor.download = result.filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  };

  useEffect(() => {
    const initialUrl = PRESET_SAMPLES[0].url;
    setUrlInput(initialUrl);
    handleAnalyzeUrl(initialUrl);
  }, []);

  // Load Local Phone/PC File directly into AVS Save Studio without a link
  const handleLoadLocalFileInStudio = (file: File, base64Data: string, objectUrl: string) => {
    setLocalFileBase64(base64Data);
    setError(null);
    setConvertedMedia(null);
    const isAudioOnly = file.type.startsWith('audio/') || /\.(mp3|wav|m4a)$/i.test(file.name);
    const cleanTitle = file.name.replace(/\.[^/.]+$/, '') || 'AVS_Local_Studio_File';

    const localFormats: StreamFormatOption[] = [
      {
        id: 'local-mp4-720',
        type: 'video',
        ext: 'mp4',
        qualityLabel: '720p HD Studio Video (Watermark / Shayari / Filter)',
        bitrateLabel: '2.4 Mbps H.264',
        sizeEstimate: '6.5 MB',
        qualityNumber: 720,
        directUrl: '',
        hasAudio: true,
        hasVideo: true,
      },
      {
        id: 'local-mp4-whatsapp',
        type: 'video',
        ext: 'mp4',
        qualityLabel: 'WhatsApp / Reels Status Ready (9:16 or Fast MP4)',
        bitrateLabel: '1.1 Mbps FastStart',
        sizeEstimate: '3.2 MB',
        qualityNumber: 720,
        directUrl: '',
        hasAudio: true,
        hasVideo: true,
      },
      {
        id: 'local-gif-loop',
        type: 'video',
        ext: 'gif',
        qualityLabel: 'Animated GIF Loop (12 fps)',
        bitrateLabel: 'Palette Gen GIF',
        sizeEstimate: '2.1 MB',
        qualityNumber: 480,
        directUrl: '',
        hasAudio: false,
        hasVideo: true,
      },
      {
        id: 'local-mp3-320',
        type: 'audio',
        ext: 'mp3',
        qualityLabel: 'Studio Master Audio (Lofi / Bass Boost Ready)',
        bitrateLabel: '320 kbps CBR',
        sizeEstimate: '3.8 MB',
        qualityNumber: 320,
        directUrl: '',
        hasAudio: true,
        hasVideo: false,
      },
      {
        id: 'local-mp3-ringtone',
        type: 'audio',
        ext: 'mp3',
        qualityLabel: 'Pro Ringtone 30s (Fade-In / Fade-Out)',
        bitrateLabel: '320 kbps + Smooth Fade',
        sizeEstimate: '1.2 MB',
        qualityNumber: 320,
        directUrl: '',
        hasAudio: true,
        hasVideo: false,
      },
      {
        id: 'local-wav',
        type: 'audio',
        ext: 'wav',
        qualityLabel: 'Lossless Studio PCM',
        bitrateLabel: '1411 kbps 16-bit',
        sizeEstimate: '14.5 MB',
        qualityNumber: 320,
        directUrl: '',
        hasAudio: true,
        hasVideo: false,
      },
    ];

    setMediaData({
      platform: 'Direct Media',
      title: `${cleanTitle} (Phone Local File)`,
      author: 'AVS Local Studio',
      durationSeconds: 60,
      thumbnailUrl: '',
      sourceUrl: objectUrl,
      isLiveExtraction: true,
      extractionMethod: `Local Device File (${(file.size / (1024 * 1024)).toFixed(2)} MB) · FFmpeg Ready`,
      formats: localFormats,
    });
    setActiveTab(isAudioOnly ? 'audio' : 'video');
    setTrimStart(0);
    setTrimEnd(30);

    const el = document.getElementById('formats');
    el?.scrollIntoView({ behavior: 'smooth' });
  };

  const filteredFormats = mediaData
    ? mediaData.formats.filter((f) => f.type === activeTab)
    : [];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors">
      {/* PWA Offline Network Status Banner */}
      {!isOnline && (
        <div className="bg-amber-600 text-white px-4 py-2 text-xs font-medium flex items-center justify-center gap-2">
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>
            Offline Mode — App shell and previously converted media in memory remain accessible. Reconnect to extract new links.
          </span>
        </div>
      )}

      {/* Top Bar Contract: 3 zones (Brand wordmark | 4 single-line nav links | 1 primary action) */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-8 px-6 py-4 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <a
          href="#extractor"
          className="text-lg font-bold tracking-tight text-slate-900 dark:text-white font-display whitespace-nowrap shrink-0"
        >
          AVS Save Studio
        </a>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-400">
          <a
            href="#extractor"
            className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Extractor
          </a>
          <a
            href="#creator-studio"
            className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Creator Studio
          </a>
          <a
            href="#batch-queue"
            className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Batch Queue
          </a>
          <a
            href="#cloud-vault"
            className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Cloud Vault
          </a>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setDarkMode(!darkMode)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{darkMode ? 'Light Theme' : 'Dark Theme'}</span>
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-10">
        {/* Hero & URL Command Bar */}
        <section id="extractor" className="space-y-6">
          <div className="max-w-3xl space-y-3">
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400 tracking-wide">
              AVS Save Studio · YouTube &amp; Instagram Reels Video / Audio / GIF / Lofi FX Studio
            </p>
            <h1
              className="text-3xl sm:text-5xl font-bold tracking-tight text-slate-900 dark:text-white font-display"
              style={{ textWrap: 'balance' }}
            >
              Download HD Video, GIFs, or Lofi MP3 Audio from Any Link.
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-400 leading-relaxed">
              Yahan kisi bhi YouTube video, Shorts, Instagram Reel, ya public media ka link paste karein — ya bina link ke seedha YouTube search karein. Convert to{' '}
              <span className="text-slate-900 dark:text-slate-200 font-medium">
                MP4 Video, WhatsApp Status, Animated GIF
              </span>{' '}
              ya{' '}
              <span className="text-slate-900 dark:text-slate-200 font-medium">
                Slowed + Reverb / Bass Boosted MP3
              </span>
              .
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pt-1 text-xs text-slate-500 dark:text-slate-400">
              <span>Created by AVS</span>
              <span aria-hidden="true">·</span>
              <a
                href="https://www.instagram.com/l_avs_l/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200 hover:text-rose-600 dark:hover:text-rose-400 transition-colors whitespace-nowrap shrink-0"
              >
                <Instagram className="w-3.5 h-3.5 text-rose-500" />
                <span>@l_avs_l</span>
              </a>
              <span aria-hidden="true">·</span>
              <a
                href="https://www.instagram.com/avs_alfaaz/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200 hover:text-rose-600 dark:hover:text-rose-400 transition-colors whitespace-nowrap shrink-0"
              >
                <Instagram className="w-3.5 h-3.5 text-rose-500" />
                <span>@avs_alfaaz</span>
              </a>

              {!isInstalledPwa && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={handleInstallAppClick}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 rounded-md hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>Install App (PWA)</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Primary URL Input Bar */}
          <div className="p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAnalyzeUrl();
              }}
              className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
            >
              <div className="relative flex-1 flex items-center">
                <Link2 className="w-4 h-4 text-slate-400 ml-3.5 shrink-0" />
                <input
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="Paste YouTube, YouTube Shorts, Instagram Reel, or direct MP4 URL..."
                  className="w-full pl-3 pr-20 py-3 text-sm bg-transparent text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none font-mono"
                />
                {urlInput ? (
                  <button
                    type="button"
                    onClick={() => setUrlInput('')}
                    className="absolute right-2 px-2 py-1 text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 whitespace-nowrap shrink-0"
                  >
                    Clear
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handlePasteClipboard}
                    className="absolute right-2 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
                  >
                    Paste
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowSearchPanel(!showSearchPanel)}
                  className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-3 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    showSearchPanel
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                      : 'text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>Search YT</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (!urlInput.trim()) {
                      setError('Paste a link first to add it to the Batch Queue.');
                      return;
                    }
                    enqueueUrlsToBatch([urlInput.trim()]);
                    const el = document.getElementById('batch-queue');
                    el?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-3 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ListPlus className="w-4 h-4 text-rose-500" />
                  <span>+ Queue</span>
                </button>

                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-500 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {loading ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Inspecting...</span>
                    </>
                  ) : (
                    <>
                      <span>Fetch Video / Audio</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>

          {/* Feature 4: In-App YouTube Search Drawer (Search Songs, Shayari, Status without leaving app) */}
          {showSearchPanel && (
            <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                    In-App YouTube Song &amp; Video Search
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Bina link copy kiye koi bhi song, shayari, ya status search karein aur 1-click mein extract ya batch queue mein daalein.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  {['Hindi Lofi Song', 'Shayari Status', '4K Nature Short'].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => {
                        setSearchQuery(chip);
                        handleYouTubeSearch(undefined, chip);
                      }}
                      className="px-2.5 py-1 text-xs bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>

              <form onSubmit={handleYouTubeSearch} className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search song name, artist, shayari, or video title..."
                    className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-rose-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searchLoading}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {searchLoading ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Searching...</span>
                    </>
                  ) : (
                    <>
                      <Search className="w-3.5 h-3.5" />
                      <span>Search YouTube</span>
                    </>
                  )}
                </button>
              </form>

              {searchError && (
                <p className="text-xs text-red-600 dark:text-red-400">{searchError}</p>
              )}

              {searchResults.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                  {searchResults.map((item) => (
                    <div
                      key={item.videoId + item.url}
                      className="flex flex-col justify-between p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg space-y-2.5"
                    >
                      <div className="space-y-2">
                        <div className="relative aspect-video w-full rounded overflow-hidden bg-slate-900">
                          {item.thumbnailUrl ? (
                            <img
                              src={item.thumbnailUrl}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : null}
                          <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 text-[10px] font-mono tabular-nums text-white bg-black/75 rounded">
                            {item.durationText}
                          </span>
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-2 leading-snug">
                            {item.title}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {item.author}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setUrlInput(item.url);
                            handleAnalyzeUrl(item.url);
                          }}
                          className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Play className="w-3 h-3" />
                          <span>Load Studio</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            enqueueUrlsToBatch([item.url]);
                          }}
                          className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-200/80 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
                          title="Add to Batch Queue"
                        >
                          <ListPlus className="w-3.5 h-3.5 text-rose-500" />
                          <span>+ Queue</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Quick-Test Sample Links */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400 mr-1">Try sample links:</span>
            {PRESET_SAMPLES.map((sample) => (
              <button
                key={sample.label}
                type="button"
                onClick={() => {
                  setUrlInput(sample.url);
                  handleAnalyzeUrl(sample.url);
                }}
                className={`px-3 py-1.5 rounded-lg border text-left transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  urlInput === sample.url
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100 font-medium'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                {sample.label}
              </button>
            ))}
          </div>

          {error && (
            <div className="flex items-center gap-3 p-4 text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 rounded-xl">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-600 dark:text-red-400" />
              <span>{error}</span>
            </div>
          )}
        </section>

        {/* Ready Converted File Player & Mobile Native Save Box (Solves Android WebView .html download issue) */}
        {convertedMedia && (
          <section className="p-5 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 rounded-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-mono text-emerald-700 dark:text-emerald-300 tabular-nums">
                  <Check className="w-4 h-4 shrink-0" />
                  <span>READY · {convertedMedia.formatLabel}</span>
                  <span>·</span>
                  <span>{(convertedMedia.sizeBytes / (1024 * 1024)).toFixed(2)} MB</span>
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white font-mono break-all">
                  {convertedMedia.filename}
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleNativePhoneShare}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Save / Share to Phone Files (.{convertedMedia.ext.toUpperCase()})</span>
                </button>

                <a
                  href={convertedMedia.objectUrl}
                  download={convertedMedia.filename}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-900 dark:text-white bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Direct Save .{convertedMedia.ext.toUpperCase()}</span>
                </a>
              </div>
            </div>

            {/* Built-in Audio/Video/GIF/Image Preview Player */}
            <div className="pt-2">
              {convertedMedia.ext === 'mp3' || convertedMedia.ext === 'wav' ? (
                <audio
                  controls
                  src={convertedMedia.objectUrl}
                  className="w-full h-11 rounded-lg"
                />
              ) : convertedMedia.ext === 'gif' ||
                convertedMedia.ext === 'jpg' ||
                convertedMedia.ext === 'png' ? (
                <img
                  src={convertedMedia.objectUrl}
                  alt={convertedMedia.filename}
                  className="max-h-72 rounded-lg border border-emerald-300/60 dark:border-emerald-800 mx-auto object-contain bg-black"
                />
              ) : (
                <video
                  controls
                  src={convertedMedia.objectUrl}
                  className="w-full max-h-72 rounded-lg bg-black"
                />
              )}
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-2">
                Tip: Aap upar <span className="font-semibold">Save / Share to Phone Files</span> button daba kar ya
                player ke andar <span className="font-semibold">⋮ (3-dots) &rarr; Download</span> daba kar asli{' '}
                <span className="font-mono">.{convertedMedia.ext}</span> file save kar sakte hain (ab{' '}
                <span className="font-mono">.html</span> ya Cookie error nahi aayega).
              </p>
            </div>
          </section>
        )}

        {/* Active Media Inspector & Format Matrix */}
        {loading ? (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-5 p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4 animate-pulse">
              <div className="aspect-video w-full bg-slate-200 dark:bg-slate-800 rounded-lg" />
              <div className="h-5 w-3/4 bg-slate-200 dark:bg-slate-800 rounded" />
              <div className="h-4 w-1/2 bg-slate-200 dark:bg-slate-800 rounded" />
            </div>
            <div className="lg:col-span-7 p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3 animate-pulse">
              <div className="h-9 w-48 bg-slate-200 dark:bg-slate-800 rounded-lg" />
              <div className="h-14 w-full bg-slate-200 dark:bg-slate-800 rounded-lg" />
              <div className="h-14 w-full bg-slate-200 dark:bg-slate-800 rounded-lg" />
              <div className="h-14 w-full bg-slate-200 dark:bg-slate-800 rounded-lg" />
            </div>
          </section>
        ) : mediaData ? (
          <section id="formats" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Left Column: Video / Audio Preview Card, HD Thumbnail Save & Custom Watermark Studio */}
            <div className="lg:col-span-5 flex flex-col justify-between p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-5">
              <div className="space-y-4">
                <div
                  className={`relative aspect-video w-full rounded-lg overflow-hidden bg-slate-900 border border-slate-200 dark:border-slate-800 ${
                    videoFilter === 'bw-noir'
                      ? 'grayscale contrast-125'
                      : videoFilter === 'cinematic-dark'
                      ? 'contrast-125 brightness-90 saturate-75'
                      : videoFilter === 'vintage-warm'
                      ? 'sepia-[.25] contrast-105 brightness-105'
                      : ''
                  }`}
                >
                  {mediaData.embedUrl && mediaData.platform === 'YouTube' ? (
                    <iframe
                      src={mediaData.embedUrl}
                      title={mediaData.title}
                      className="w-full h-full"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  ) : mediaData.sourceUrl.endsWith('.mp4') || mediaData.sourceUrl.startsWith('blob:') ? (
                    <video
                      src={mediaData.sourceUrl}
                      controls
                      className="w-full h-full object-cover"
                    />
                  ) : mediaData.thumbnailUrl && !imgError ? (
                    <div className="relative w-full h-full">
                      <img
                        src={mediaData.thumbnailUrl}
                        alt={mediaData.title}
                        referrerPolicy="no-referrer"
                        onError={() => setImgError(true)}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent flex items-end p-4">
                        <span className="text-xs font-mono text-white tabular-nums">
                          Duration · {formatDuration(mediaData.durationSeconds)}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900">
                      <Play className="w-10 h-10 text-rose-500 mb-2" />
                      <p className="text-sm font-medium text-white line-clamp-2">{mediaData.title}</p>
                      <p className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
                        {mediaData.platform} · {formatDuration(mediaData.durationSeconds)}
                      </p>
                    </div>
                  )}

                  {/* Live Shayari 2-Line Overlay Preview on Thumbnail */}
                  {enableShayariOverlay && (overlayLine1.trim() || overlayLine2.trim()) && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-4 bottom-8 flex flex-col items-center text-center gap-1"
                    >
                      {overlayLine1.trim() && (
                        <span className="px-2.5 py-1 text-xs font-semibold text-white bg-black/70 rounded shadow-sm font-display">
                          {overlayLine1}
                        </span>
                      )}
                      {overlayLine2.trim() && (
                        <span className="px-2.5 py-1 text-xs font-semibold text-white bg-black/70 rounded shadow-sm font-display">
                          {overlayLine2}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Live Custom AVS Corner Watermark Preview Stamp */}
                  {enableWatermark && (
                    <div
                      aria-hidden="true"
                      className={`pointer-events-none absolute font-bold tracking-wider text-white/95 bg-black/60 rounded font-display ${
                        watermarkSize === 'small'
                          ? 'px-1.5 py-0.5 text-[10px]'
                          : watermarkSize === 'large'
                          ? 'px-2.5 py-1 text-xs'
                          : 'px-2 py-0.5 text-[11px]'
                      } ${
                        watermarkPosition === 'top-right'
                          ? 'top-2.5 right-2.5'
                          : watermarkPosition === 'bottom-left'
                          ? 'bottom-2.5 left-2.5'
                          : 'bottom-2.5 right-2.5'
                      }`}
                    >
                      {watermarkText.trim() || 'AVS'}
                    </div>
                  )}
                </div>

                {/* Unboxed Metadata Line + Feature 2: Save HD Cover (.JPG) Button */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      <span className="font-semibold text-rose-600 dark:text-rose-400">
                        {mediaData.platform}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{mediaData.author}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDuration(mediaData.durationSeconds)}</span>
                    </div>

                    {(mediaData.thumbnailUrl || mediaData.platform === 'YouTube') && (
                      <button
                        type="button"
                        onClick={handleDownloadThumbnail}
                        disabled={downloadingThumb}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {downloadingThumb ? (
                          <RefreshCw className="w-3 h-3 animate-spin text-rose-500" />
                        ) : (
                          <ImageIcon className="w-3 h-3 text-rose-500" />
                        )}
                        <span>{downloadingThumb ? 'Saving Cover...' : 'Save HD Cover (.JPG)'}</span>
                      </button>
                    )}
                  </div>

                  <h2 className="text-lg font-bold text-slate-900 dark:text-white font-display leading-snug">
                    {mediaData.title}
                  </h2>

                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Pipeline: {mediaData.extractionMethod}
                  </p>
                </div>
              </div>

              {/* Clip Trimmer, Custom Watermark Studio & Source Actions */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setEnableTrim(!enableTrim)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Scissors className="w-3.5 h-3.5" />
                    <span>{enableTrim ? 'Disable Custom Clip Trim' : 'Trim Start / End Time (Optional)'}</span>
                  </button>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={handleCopySourceUrl}
                      className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {copiedUrl ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedUrl ? 'Copied' : 'Copy Link'}</span>
                    </button>
                    <a
                      href={mediaData.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>Source</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>

                {enableTrim && (
                  <div className="space-y-2.5 pt-2">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                          Start Second (s)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={Math.max(0, trimEnd - 1)}
                          value={trimStart}
                          onChange={(e) => setTrimStart(Math.max(0, Number(e.target.value)))}
                          className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                          End Second (s)
                        </label>
                        <input
                          type="number"
                          min={trimStart + 1}
                          max={mediaData.durationSeconds || 600}
                          value={trimEnd}
                          onChange={(e) => setTrimEnd(Math.max(trimStart + 1, Number(e.target.value)))}
                          className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                        />
                      </div>
                    </div>

                    {/* 30-Sec Auto WhatsApp Status Part Selector */}
                    <div className="space-y-1">
                      <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        30-Sec WhatsApp Status Splitter (1-Click Parts):
                      </span>
                      <div className="grid grid-cols-4 gap-1.5">
                        {[
                          { label: 'Part 1 (0-30s)', start: 0, end: 30 },
                          { label: 'Part 2 (30-60s)', start: 30, end: 60 },
                          { label: 'Part 3 (60-90s)', start: 60, end: 90 },
                          { label: 'Part 4 (90-120s)', start: 90, end: 120 },
                        ].map((pt) => (
                          <button
                            key={pt.label}
                            type="button"
                            onClick={() => {
                              setEnableTrim(true);
                              setTrimStart(pt.start);
                              setTrimEnd(pt.end);
                            }}
                            className={`px-2 py-1 text-[11px] font-mono rounded border transition-colors cursor-pointer whitespace-nowrap truncate ${
                              trimStart === pt.start && trimEnd === pt.end
                                ? 'bg-rose-600 text-white border-rose-600 font-semibold'
                                : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:border-slate-300'
                            }`}
                          >
                            {pt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Feature 3: Custom AVS Video Watermark Text, Size & Corner Position */}
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setEnableWatermark(!enableWatermark)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Stamp className="w-3.5 h-3.5 text-rose-500" />
                      <span>Watermark on MP4 / GIF: {enableWatermark ? 'ON' : 'OFF'}</span>
                    </button>

                    {enableWatermark && (
                      <div className="flex items-center gap-1.5">
                        {/* Size Selector */}
                        <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-950 rounded-md border border-slate-200/70 dark:border-slate-800">
                          {(['small', 'medium', 'large'] as const).map((sz) => (
                            <button
                              key={sz}
                              type="button"
                              onClick={() => setWatermarkSize(sz)}
                              className={`px-1.5 py-0.5 text-[10px] font-medium uppercase rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                                watermarkSize === sz
                                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                              }`}
                              title={`Watermark Size: ${sz}`}
                            >
                              {sz === 'small' ? 'S' : sz === 'medium' ? 'M' : 'L'}
                            </button>
                          ))}
                        </div>

                        {/* Corner Position Selector */}
                        <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-950 rounded-md border border-slate-200/70 dark:border-slate-800">
                          {(['bottom-right', 'top-right', 'bottom-left'] as const).map((pos) => (
                            <button
                              key={pos}
                              type="button"
                              onClick={() => setWatermarkPosition(pos)}
                              className={`px-1.5 py-0.5 text-[10px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                                watermarkPosition === pos
                                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                              }`}
                            >
                              {pos === 'bottom-right' ? 'BR' : pos === 'top-right' ? 'TR' : 'BL'}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {enableWatermark && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {WATERMARK_TEXT_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setWatermarkText(preset)}
                          className={`px-2 py-1 text-[11px] font-mono rounded border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            watermarkText === preset
                              ? 'bg-rose-600 text-white border-rose-600 font-semibold'
                              : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:border-slate-300'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                      <input
                        type="text"
                        maxLength={20}
                        value={watermarkText}
                        onChange={(e) => setWatermarkText(e.target.value)}
                        placeholder="Custom text..."
                        className="flex-1 min-w-[110px] px-2.5 py-1 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white focus:outline-none focus:border-rose-500"
                      />
                    </div>
                  )}
                </div>

                {/* New Feature: Shayari & Status Text Overlay + 9:16 Vertical Reels Mode */}
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setEnableShayariOverlay(!enableShayariOverlay)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Type className="w-3.5 h-3.5 text-rose-500" />
                      <span>Shayari / Status Overlay: {enableShayariOverlay ? 'ON' : 'OFF'}</span>
                    </button>

                    <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={reelsCrop916}
                        onChange={(e) => setReelsCrop916(e.target.checked)}
                        className="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                      />
                      <span>9:16 Vertical Reels Crop</span>
                    </label>
                  </div>

                  {enableShayariOverlay && (
                    <div className="space-y-2">
                      <input
                        type="text"
                        maxLength={65}
                        value={overlayLine1}
                        onChange={(e) => setOverlayLine1(e.target.value)}
                        placeholder="Shayari Line 1 (e.g. Khamoshiyon mein bhi ek alfaaz hota hai...)"
                        className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white focus:outline-none focus:border-rose-500"
                      />
                      <input
                        type="text"
                        maxLength={65}
                        value={overlayLine2}
                        onChange={(e) => setOverlayLine2(e.target.value)}
                        placeholder="Shayari Line 2 (e.g. Jo dil se samjhe wahi khaas hota hai - @avs_alfaaz)"
                        className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white focus:outline-none focus:border-rose-500"
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Right Column: Segmented Video (MP4 & GIF) / Audio (MP3 & WAV + Audio FX) Format Table */}
            <div className="lg:col-span-7 flex flex-col justify-between p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-5">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg border border-slate-200/60 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setActiveTab('video')}
                      className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        activeTab === 'video'
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Film className="w-3.5 h-3.5" />
                      <span>Video &amp; GIF (MP4 / GIF)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('audio')}
                      className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        activeTab === 'audio'
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Music className="w-3.5 h-3.5" />
                      <span>Audio &amp; Lofi FX (MP3 / WAV)</span>
                    </button>
                  </div>

                  <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {filteredFormats.length} streams available
                  </span>
                </div>

                {/* Video Color Grading Filter & Mute Audio Bar */}
                {activeTab === 'video' && (
                  <div className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                        <Palette className="w-3.5 h-3.5 text-rose-500" />
                        <span>Video Color Filter &amp; BGM Audio Control</span>
                      </span>
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={muteVideoAudio}
                          onChange={(e) => setMuteVideoAudio(e.target.checked)}
                          className="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                        />
                        <VolumeX className="w-3.5 h-3.5 text-rose-500" />
                        <span>Mute Original Audio (Silent Video)</span>
                      </label>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {(
                        [
                          { id: 'none', label: 'Original Color' },
                          { id: 'cinematic-dark', label: 'Cinematic Dark' },
                          { id: 'bw-noir', label: 'B&W Noir (Shayari)' },
                          { id: 'vintage-warm', label: 'Vintage Warm' },
                        ] as const
                      ).map((vf) => (
                        <button
                          key={vf.id}
                          type="button"
                          onClick={() => setVideoFilter(vf.id)}
                          className={`px-2.5 py-1.5 text-xs font-medium rounded-md border text-left transition-colors cursor-pointer ${
                            videoFilter === vf.id
                              ? 'bg-rose-600 text-white border-rose-600 font-semibold'
                              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-300'
                          }`}
                        >
                          {vf.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Feature 1: FFmpeg Audio FX Studio Selector (Slowed+Reverb, Bass Boost, Nightcore) + 30s Ringtone Fade */}
                {activeTab === 'audio' && (
                  <div className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                        <Sliders className="w-3.5 h-3.5 text-rose-500" />
                        <span>AVS Audio DSP Effect (FFmpeg Real-Time Mastering)</span>
                      </span>
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={ringtoneFade}
                          onChange={(e) => setRingtoneFade(e.target.checked)}
                          className="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                        />
                        <BellRing className="w-3.5 h-3.5" />
                        <span>Pro 30s Ringtone Cut + Smooth Fade-In/Out</span>
                      </label>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {AUDIO_EFFECT_OPTIONS.map((fx) => (
                        <button
                          key={fx.id}
                          type="button"
                          onClick={() => setAudioEffect(fx.id)}
                          className={`px-2.5 py-1.5 text-xs font-medium rounded-md border text-left transition-colors cursor-pointer ${
                            audioEffect === fx.id
                              ? 'bg-rose-600 text-white border-rose-600 font-semibold'
                              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-300'
                          }`}
                        >
                          {fx.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* High-Density Format Rows */}
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredFormats.map((format) => {
                    const isDownloading = downloadingFormatId === format.id;
                    return (
                      <div
                        key={format.id}
                        className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 px-2 rounded-lg transition-colors"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900 dark:text-white">
                              {format.qualityLabel}
                            </span>
                            <span className="text-xs font-mono uppercase text-rose-600 dark:text-rose-400">
                              · .{format.ext}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            <span>{format.bitrateLabel}</span>
                            <span aria-hidden="true">·</span>
                            <span>Est. {format.sizeEstimate}</span>
                            {activeTab === 'audio' && audioEffect !== 'none' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-rose-600 dark:text-rose-400 font-semibold">
                                  FX: {AUDIO_EFFECT_OPTIONS.find((a) => a.id === audioEffect)?.label}
                                </span>
                              </>
                            )}
                            {enableTrim && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-amber-600 dark:text-amber-400">
                                  Clip {trimStart}s–{trimEnd}s
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleTriggerDownload(format)}
                          disabled={Boolean(downloadingFormatId)}
                          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-rose-600 dark:hover:bg-rose-500 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {isDownloading ? (
                            <>
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              <span>Converting .{format.ext.toUpperCase()}...</span>
                            </>
                          ) : (
                            <>
                              <Download className="w-3.5 h-3.5" />
                              <span>Prepare .{format.ext.toUpperCase()}</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>In-memory JSON binary stream prevents mobile .html download errors.</span>
                <span className="font-mono tabular-nums">Codec: H.264 / GIF / LAME MP3 / PCM WAV</span>
              </div>
            </div>
          </section>
        ) : null}

        {/* Creator Studio (Local Phone File Studio + AI Viral Shayari/Caption Generator) + Cloud Vault + Floating AI Assistant Chatbot */}
        <CreatorStudioAndVault
          currentTitle={mediaData?.title || 'AVS Reels & Shayari Status'}
          currentPlatform={mediaData?.platform || 'YouTube'}
          currentSourceUrl={mediaData?.sourceUrl || urlInput}
          watermarkText={watermarkText}
          watermarkPosition={watermarkPosition}
          watermarkSize={watermarkSize}
          audioEffect={audioEffect}
          videoFilter={videoFilter}
          onApplyPreset={(preset) => {
            setEnableWatermark(true);
            setWatermarkText(preset.watermarkText);
            setWatermarkPosition(preset.watermarkPosition);
            setWatermarkSize(preset.watermarkSize);
            setAudioEffect(preset.audioEffect);
            setVideoFilter(preset.videoFilter);
          }}
          onApplyShayariToOverlay={(line1, line2) => {
            setEnableShayariOverlay(true);
            setOverlayLine1(line1);
            setOverlayLine2(line2);
            setActiveTab('video');
            const el = document.getElementById('formats');
            el?.scrollIntoView({ behavior: 'smooth' });
          }}
          onTriggerYouTubeSearch={(query) => {
            setShowSearchPanel(true);
            setSearchQuery(query);
            handleYouTubeSearch(undefined, query);
            const el = document.getElementById('extractor');
            el?.scrollIntoView({ behavior: 'smooth' });
          }}
          onLoadUrlInStudio={(targetUrl) => {
            setUrlInput(targetUrl);
            handleAnalyzeUrl(targetUrl);
            const el = document.getElementById('extractor');
            el?.scrollIntoView({ behavior: 'smooth' });
          }}
          onLoadLocalFileInStudio={handleLoadLocalFileInStudio}
        />

        {/* Sequential Batch Processing Queue & Multi-URL Progress Tracker */}
        <section
          id="batch-queue"
          className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-mono text-rose-600 dark:text-rose-400">
                <Layers className="w-4 h-4" />
                <span>SEQUENTIAL BATCH PROCESSOR · AVS ENGINE</span>
              </div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white font-display">
                Multi-Link Batch Download Queue
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Paste multiple YouTube or Instagram links (one per line) to process and download them sequentially with live per-item progress tracking.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleLoadSampleBatch}
                disabled={isBatchRunning}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ListPlus className="w-3.5 h-3.5" />
                <span>Load 4 Sample Links</span>
              </button>

              {isBatchRunning ? (
                <button
                  type="button"
                  onClick={handleStopBatchQueue}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>Stop Queue</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleStartBatchQueue}
                  disabled={
                    batchQueue.filter((q) => q.status === 'queued' || q.status === 'failed').length === 0
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>
                    Start Sequential Batch (
                    {batchQueue.filter((q) => q.status === 'queued' || q.status === 'failed').length})
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Multi-URL Input Form & Target Format Selector */}
          <form onSubmit={handleAddMultilineBatch} className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-8">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Paste Multiple Links (One URL per line or comma-separated)
              </label>
              <textarea
                rows={3}
                value={batchUrlsInput}
                onChange={(e) => setBatchUrlsInput(e.target.value)}
                placeholder={`https://www.youtube.com/watch?v=aqz-KE-bpKQ\nhttps://www.instagram.com/reel/Chunk8-jurw/\nhttps://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4`}
                className="w-full p-3 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="lg:col-span-4 flex flex-col justify-between space-y-3">
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Target Output Format for Batch
                  </label>
                  <select
                    value={batchPreset}
                    onChange={(e) => setBatchPreset(e.target.value as BatchTargetPreset)}
                    className="w-full px-3 py-2 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-white focus:outline-none"
                  >
                    {BATCH_PRESET_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={batchAutoSave}
                    onChange={(e) => setBatchAutoSave(e.target.checked)}
                    className="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                  />
                  <span>Auto-trigger file download as each item completes</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={!batchUrlsInput.trim()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ListPlus className="w-4 h-4" />
                <span>Add URLs to Queue</span>
              </button>
            </div>
          </form>

          {/* Overall Batch Progress Summary & Queue List */}
          {batchQueue.length === 0 ? (
            <div className="p-6 text-center bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800/80 rounded-xl space-y-1.5">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Your batch queue is empty
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Paste multiple links above and click &ldquo;Add URLs to Queue&rdquo;, or use the &ldquo;+ Queue&rdquo; button in the main bar or YouTube Search results to build a sequential playlist.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Aggregate Progress Header */}
              {(() => {
                const completedCount = batchQueue.filter((q) => q.status === 'completed').length;
                const failedCount = batchQueue.filter((q) => q.status === 'failed').length;
                const totalProgress = Math.round(
                  batchQueue.reduce((acc, q) => acc + q.progress, 0) / batchQueue.length
                );

                return (
                  <div className="p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                      <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                        <span className="font-semibold">
                          Queue Progress: {completedCount}/{batchQueue.length} Completed
                        </span>
                        {failedCount > 0 && (
                          <>
                            <span>·</span>
                            <span className="text-red-600 dark:text-red-400">{failedCount} Failed</span>
                          </>
                        )}
                        <span>·</span>
                        <span>{totalProgress}% Overall</span>
                      </div>

                      <div className="flex items-center gap-3">
                        {completedCount > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setBatchQueue((prev) => prev.filter((q) => q.status !== 'completed'))
                            }
                            className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Clear Completed
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBatchRunning}
                          onClick={() => setBatchQueue([])}
                          className="text-xs text-slate-500 hover:text-red-600 dark:hover:text-red-400 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Clear All
                        </button>
                      </div>
                    </div>

                    <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-rose-600 transition-transform duration-200 origin-left"
                        style={{ transform: `scaleX(${Math.max(0, Math.min(1, totalProgress / 100))})` }}
                      />
                    </div>
                  </div>
                );
              })()}

              {/* Individual Queue Item Rows with Per-Item Progress Tracker */}
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                {batchQueue.map((item, index) => {
                  const isActive = item.status === 'probing' || item.status === 'converting';
                  return (
                    <div
                      key={item.id}
                      className={`p-4 space-y-2.5 transition-colors ${
                        isActive
                          ? 'bg-rose-50/40 dark:bg-rose-950/20'
                          : 'bg-white dark:bg-slate-900 hover:bg-slate-50/60 dark:hover:bg-slate-800/30'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              #{String(index + 1).padStart(2, '0')}
                            </span>
                            <span>·</span>
                            <span>{item.platform || 'Link'}</span>
                            <span>·</span>
                            <span>{item.targetLabel}</span>
                          </div>
                          <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {item.title || item.url}
                          </p>
                          {item.title && (
                            <p className="text-xs font-mono text-slate-400 truncate">{item.url}</p>
                          )}
                        </div>

                        {/* Item Actions & Status Indicator */}
                        <div className="flex items-center gap-2 shrink-0">
                          {item.status === 'completed' && item.result && (
                            <>
                              <button
                                type="button"
                                onClick={() => setConvertedMedia(item.result!)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                <Play className="w-3 h-3 text-emerald-500" />
                                <span>Preview</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleShareOrSaveBatchItem(item.result!)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                <Download className="w-3 h-3" />
                                <span>Save .{item.result.ext.toUpperCase()}</span>
                              </button>
                            </>
                          )}

                          {item.status === 'failed' && !isBatchRunning && (
                            <button
                              type="button"
                              onClick={() => processSingleBatchItem(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 bg-amber-100 dark:bg-amber-950/60 rounded-md hover:bg-amber-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Retry</span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isActive}
                            onClick={() =>
                              setBatchQueue((prev) => prev.filter((q) => q.id !== item.id))
                            }
                            className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 disabled:opacity-30 transition-colors cursor-pointer"
                            title="Remove from queue"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Per-Item Progress Bar & Stage Label */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                          <span
                            className={
                              item.status === 'completed'
                                ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                                : item.status === 'failed'
                                ? 'text-red-600 dark:text-red-400 font-medium'
                                : isActive
                                ? 'text-rose-600 dark:text-rose-400 font-medium'
                                : 'text-slate-500 dark:text-slate-400'
                            }
                          >
                            {item.error ? `Error: ${item.error}` : item.stageText}
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">
                            {item.progress}%
                          </span>
                        </div>

                        <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full transition-transform duration-200 origin-left ${
                              item.status === 'completed'
                                ? 'bg-emerald-500'
                                : item.status === 'failed'
                                ? 'bg-red-500'
                                : isActive
                                ? 'bg-rose-600'
                                : 'bg-slate-400'
                            }`}
                            style={{ transform: `scaleX(${Math.max(0, Math.min(1, item.progress / 100))})` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Recent Downloads History Table */}
        <section id="history" className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white font-display">
                Recent Stream Saves
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Your extracted video, GIF, and audio files during this session
              </p>
            </div>
            {history.length > 0 && (
              <button
                type="button"
                onClick={() => setHistory([])}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear History</span>
              </button>
            )}
          </div>

          {history.length === 0 ? (
            <div className="p-8 text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
              <Clock className="w-6 h-6 text-slate-400 mx-auto" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No downloads recorded yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Click any &ldquo;Prepare .MP4&rdquo;, &ldquo;Prepare .GIF&rdquo;, or &ldquo;Prepare .MP3&rdquo; button above to convert and save
                media directly to your device.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Media Title</th>
                    <th className="py-3 px-4">Source</th>
                    <th className="py-3 px-4">Format</th>
                    <th className="py-3 px-4 text-right">Time</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                  {history.map((item) => (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-white max-w-xs truncate">
                        {item.title}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400">
                        {item.platform}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                        {item.formatLabel} · .{item.ext}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-slate-500 dark:text-slate-400 text-right tabular-nums">
                        {item.timestamp}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            handleTriggerDownload(
                              {
                                id: item.formatId,
                                ext: item.ext.toLowerCase(),
                                qualityLabel: item.formatLabel,
                                directUrl: item.directUrl,
                              },
                              item.title,
                              item.platform,
                              item.sourceUrl
                            )
                          }
                          className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Save Again</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* How It Works / Real Web Extractor Architecture Explanation */}
        <section
          id="how-it-works"
          className="pt-8 border-t border-slate-200 dark:border-slate-800 space-y-6"
        >
          <div className="max-w-2xl space-y-2">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white font-display">
              Ye Web Downloader Kaise Kaam Karta Hai? (How It Works)
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              AVS Save Studio ke peeche 3-step media pipeline kaam karti hai jo humne is app ke backend (`server.ts`)
              mein banayi hai:
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
              <div className="text-xs font-mono font-semibold text-rose-600 dark:text-rose-400">
                01. Link Demuxing &amp; In-App Search
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white font-display">
                URL &amp; YouTube Search Probe
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Jab aap YouTube/Instagram link paste karte hain ya In-App Search use karte hain, server exact video title, HD thumbnail, duration aur CDN stream URLs extract karta hai.
              </p>
            </div>

            <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
              <div className="text-xs font-mono font-semibold text-rose-600 dark:text-rose-400">
                02. FFmpeg Audio FX, GIF &amp; Watermark
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white font-display">
                Lofi Reverb, Bass Boost &amp; Stamp
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Server `/usr/bin/ffmpeg` se custom watermark (`AVS`, `@l_avs_l`, `@avs_alfaaz`), Animated GIF loops, WhatsApp Status compression, aur Slowed+Reverb / Bass Boost audio effects live process karta hai.
              </p>
            </div>

            <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
              <div className="text-xs font-mono font-semibold text-rose-600 dark:text-rose-400">
                03. In-Memory Binary &amp; Installable PWA
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white font-display">
                Zero-HTML Save &amp; Mobile App
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Server converted `.mp4`, `.gif`, `.jpg`, ya `.mp3` bytes ko JSON payload ke andar bhejta hai jisse mobile par kabhi `.html` Cookie error nahi aata, aur aap isse PWA app ki tarah phone mein install kar sakte hain.
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* PWA Install Guide Modal (for iOS Safari & browsers inside preview iframe) */}
      {showPwaGuideModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="max-w-md w-full p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-rose-500" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white font-display">
                  Install AVS Save Studio on Phone / PC
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPwaGuideModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <div className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg space-y-1">
                <p className="font-semibold text-slate-900 dark:text-white">
                  Android (Chrome / Edge):
                </p>
                <p>
                  App ko full tab mein open karein, phir browser ke top-right <span className="font-semibold">⋮ (3-dots menu)</span> par tap karke{' '}
                  <span className="font-semibold">&ldquo;Add to Home screen&rdquo;</span> ya{' '}
                  <span className="font-semibold">&ldquo;Install App&rdquo;</span> chunein.
                </p>
              </div>

              <div className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg space-y-1">
                <p className="font-semibold text-slate-900 dark:text-white">
                  iPhone / iPad (Safari):
                </p>
                <p>
                  Safari mein bottom <span className="font-semibold">Share</span> icon par tap karein aur{' '}
                  <span className="font-semibold">&ldquo;Add to Home Screen&rdquo;</span> select karein.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowPwaGuideModal(false)}
              className="w-full py-2.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors cursor-pointer"
            >
              Got It
            </button>
          </div>
        </div>
      )}

      <footer className="max-w-6xl mx-auto px-4 sm:px-6 py-8 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
        <span>AVS Save Studio · Built &amp; Owned by AVS</span>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <a
            href="https://www.instagram.com/l_avs_l/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 transition-colors whitespace-nowrap shrink-0"
          >
            <Instagram className="w-3.5 h-3.5 text-rose-500" />
            <span>@l_avs_l</span>
          </a>
          <span aria-hidden="true">·</span>
          <a
            href="https://www.instagram.com/avs_alfaaz/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 transition-colors whitespace-nowrap shrink-0"
          >
            <Instagram className="w-3.5 h-3.5 text-rose-500" />
            <span>@avs_alfaaz</span>
          </a>
        </div>
      </footer>

      {/* Subtle Fixed Creator Signature Watermark */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed bottom-3 right-4 z-20 select-none text-xs font-display font-bold tracking-[0.22em] text-slate-900/35 dark:text-white/30"
      >
        AVS
      </div>
    </div>
  );
}
