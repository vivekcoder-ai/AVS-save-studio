import React, { useState, useEffect } from 'react';
import {
  Upload,
  Sparkles,
  Copy,
  Check,
  Bookmark,
  Cloud,
  LogIn,
  LogOut,
  Trash2,
  MessageSquare,
  Send,
  X,
  Music,
  Type as TypeIcon,
  RefreshCw,
  Sliders,
  Play,
} from 'lucide-react';
import { User, onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  query,
  where,
  onSnapshot,
  setDoc,
  deleteDoc,
  doc,
  serverTimestamp,
} from 'firebase/firestore';
import {
  auth,
  db,
  signInWithGoogle,
  signOutUser,
  handleFirestoreError,
  OperationType,
} from '../firebase';

export type VideoFilterPreset = 'none' | 'cinematic-dark' | 'bw-noir' | 'vintage-warm';
export type AudioEffectPreset = 'none' | 'slowed-reverb' | 'bass-boost' | 'nightcore';
export type WatermarkSizeOption = 'small' | 'medium' | 'large';

export interface VaultItemDoc {
  id: string;
  userId: string;
  title: string;
  url: string;
  platform: string;
  category: 'favorite' | 'history' | 'shayari';
  notes?: string;
}

export interface CreatorPresetDoc {
  id: string;
  userId: string;
  presetName: string;
  watermarkText: string;
  watermarkPosition: 'bottom-right' | 'top-right' | 'bottom-left';
  watermarkSize: WatermarkSizeOption;
  audioEffect: AudioEffectPreset;
  videoFilter: VideoFilterPreset;
}

interface GeneratedAICaptionResult {
  shayariLine1: string;
  shayariLine2: string;
  instagramCaption: string;
  hashtags: string[];
  suggestedSongQuery: string;
}

interface ChatMessageItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  suggestedShayariLine1?: string;
  suggestedShayariLine2?: string;
  suggestedSearchQuery?: string;
}

interface CreatorStudioAndVaultProps {
  currentTitle: string;
  currentSourceUrl: string;
  currentPlatform: string;
  watermarkText: string;
  watermarkPosition: 'bottom-right' | 'top-right' | 'bottom-left';
  watermarkSize: WatermarkSizeOption;
  audioEffect: AudioEffectPreset;
  videoFilter: VideoFilterPreset;
  onApplyPreset: (preset: {
    watermarkText: string;
    watermarkPosition: 'bottom-right' | 'top-right' | 'bottom-left';
    watermarkSize: WatermarkSizeOption;
    audioEffect: AudioEffectPreset;
    videoFilter: VideoFilterPreset;
  }) => void;
  onApplyShayariToOverlay: (line1: string, line2: string) => void;
  onTriggerYouTubeSearch: (query: string) => void;
  onLoadUrlInStudio: (url: string) => void;
  onLoadLocalFileInStudio: (file: File, base64Data: string, objectUrl: string) => void;
}

const MOOD_PRESETS = [
  'Sad / Deep Shayari (@avs_alfaaz style)',
  'Late Night Lofi & Sukoon',
  'Attitude & Hustle (@l_avs_l style)',
  'Romantic / Ishq Aesthetic',
  'Broken Heart / Dard Status',
];

export default function CreatorStudioAndVault({
  currentTitle,
  currentSourceUrl,
  currentPlatform,
  watermarkText,
  watermarkPosition,
  watermarkSize,
  audioEffect,
  videoFilter,
  onApplyPreset,
  onApplyShayariToOverlay,
  onTriggerYouTubeSearch,
  onLoadUrlInStudio,
  onLoadLocalFileInStudio,
}: CreatorStudioAndVaultProps) {
  // Option 2: Local Phone File Studio state
  const [localFileName, setLocalFileName] = useState<string>('');
  const [localFileLoading, setLocalFileLoading] = useState<boolean>(false);

  // Option 5: AI Viral Caption, Hashtags & Shayari Generator state
  const [selectedMood, setSelectedMood] = useState<string>(MOOD_PRESETS[0]);
  const [customTopic, setCustomTopic] = useState<string>('');
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<GeneratedAICaptionResult | null>(null);
  const [copiedCaption, setCopiedCaption] = useState<boolean>(false);

  // Option 6: Firebase Cloud Vault & Presets state
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [vaultItems, setVaultItems] = useState<VaultItemDoc[]>([]);
  const [creatorPresets, setCreatorPresets] = useState<CreatorPresetDoc[]>([]);
  const [newPresetName, setNewPresetName] = useState<string>('');
  const [vaultStatusMsg, setVaultStatusMsg] = useState<string | null>(null);

  // Option 7: AVS AI Creator Assistant Chatbot state
  const [chatOpen, setChatOpen] = useState<boolean>(false);
  const [chatInput, setChatInput] = useState<string>('');
  const [chatLoading, setChatLoading] = useState<boolean>(false);
  const [chatMessages, setChatMessages] = useState<ChatMessageItem[]>([
    {
      id: 'welcome-msg',
      role: 'assistant',
      text: 'Namaste bhai! Main AVS Creator Assistant hoon (@l_avs_l & @avs_alfaaz). Mujhse koi bhi Hindi/Hinglish Shayari likhwao, Reel caption maango, trending Lofi song poochho, ya video/audio edit karne mein help lo!',
      suggestedShayariLine1: 'Khamoshiyan hi behtar hain,',
      suggestedShayariLine2: 'Lafzon se aksar log rooth jaate hain.',
    },
  ]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Real-time Firestore sync for VaultItems & CreatorPresets
  useEffect(() => {
    if (!authReady || !currentUser) {
      setVaultItems([]);
      setCreatorPresets([]);
      return;
    }

    const vaultQuery = query(
      collection(db, 'vaultItems'),
      where('userId', '==', currentUser.uid)
    );
    const unsubVault = onSnapshot(
      vaultQuery,
      (snap) => {
        const list: VaultItemDoc[] = [];
        snap.forEach((d) => {
          const data = d.data();
          list.push({
            id: d.id,
            userId: data.userId,
            title: data.title,
            url: data.url,
            platform: data.platform,
            category: data.category,
            notes: data.notes,
          });
        });
        setVaultItems(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'vaultItems');
      }
    );

    const presetsQuery = query(
      collection(db, 'creatorPresets'),
      where('userId', '==', currentUser.uid)
    );
    const unsubPresets = onSnapshot(
      presetsQuery,
      (snap) => {
        const list: CreatorPresetDoc[] = [];
        snap.forEach((d) => {
          const data = d.data();
          list.push({
            id: d.id,
            userId: data.userId,
            presetName: data.presetName,
            watermarkText: data.watermarkText,
            watermarkPosition: data.watermarkPosition,
            watermarkSize: data.watermarkSize,
            audioEffect: data.audioEffect,
            videoFilter: data.videoFilter,
          });
        });
        setCreatorPresets(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'creatorPresets');
      }
    );

    return () => {
      unsubVault();
      unsubPresets();
    };
  }, [authReady, currentUser]);

  // Option 2: Handle Local Phone File Upload
  const handleLocalFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 38 * 1024 * 1024) {
      setAiError('Local file size must be under 38 MB for instant browser memory studio processing.');
      return;
    }

    setLocalFileLoading(true);
    setLocalFileName(file.name);

    const reader = new FileReader();
    reader.onload = () => {
      const base64Str = typeof reader.result === 'string' ? reader.result : '';
      const objUrl = URL.createObjectURL(file);
      onLoadLocalFileInStudio(file, base64Str, objUrl);
      setLocalFileLoading(false);
    };
    reader.onerror = () => {
      setLocalFileLoading(false);
    };
    reader.readAsDataURL(file);
  };

  // Option 5: Generate AI Shayari, Caption & Hashtags
  const handleGenerateAICaption = async () => {
    setAiLoading(true);
    setAiError(null);

    try {
      const res = await fetch('/api/ai-caption', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoTitle: customTopic.trim() || currentTitle || 'Instagram Reel Status',
          mood: selectedMood,
          language: 'Hinglish (Roman Hindi)',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not generate AI Shayari & Caption.');
      }
      setAiResult(data as GeneratedAICaptionResult);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to generate AI caption.';
      setAiError(msg);
    } finally {
      setAiLoading(false);
    }
  };

  const handleCopyCaptionAndTags = () => {
    if (!aiResult) return;
    const textToCopy = `${aiResult.shayariLine1}\n${aiResult.shayariLine2}\n\n${aiResult.instagramCaption}\n\n${aiResult.hashtags.join(' ')}`;
    navigator.clipboard.writeText(textToCopy);
    setCopiedCaption(true);
    setTimeout(() => setCopiedCaption(false), 1800);
  };

  // Option 6: Save Current Media Link or Shayari to Cloud Vault
  const handleSaveToVault = async (
    category: 'favorite' | 'shayari',
    customTitle?: string,
    customNotes?: string
  ) => {
    if (!currentUser) {
      setVaultStatusMsg('Please Sign in with Google first to save to your Cloud Vault.');
      return;
    }

    const itemId = `vault_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const safeTitle = (customTitle || currentTitle || 'AVS Saved Media').trim().slice(0, 200);
    const safeUrl = (currentSourceUrl || 'https://www.instagram.com/avs_alfaaz/').trim().slice(0, 500);
    const safePlatform = (currentPlatform || 'AVS Studio').trim().slice(0, 60);
    const safeNotes = (customNotes || '').trim().slice(0, 500);

    try {
      await setDoc(doc(db, 'vaultItems', itemId), {
        userId: currentUser.uid,
        title: safeTitle,
        url: safeUrl,
        platform: safePlatform,
        category,
        ...(safeNotes ? { notes: safeNotes } : {}),
        createdAt: serverTimestamp(),
      });
      setVaultStatusMsg(
        category === 'shayari'
          ? 'Shayari & Caption saved to your AVS Cloud Vault!'
          : 'Media link saved to your AVS Cloud Vault!'
      );
      setTimeout(() => setVaultStatusMsg(null), 2500);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `vaultItems/${itemId}`);
    }
  };

  const handleSaveCreatorPreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      setVaultStatusMsg('Sign in with Google to save your custom studio preset.');
      return;
    }
    const cleanName = (newPresetName.trim() || `${watermarkText} · ${audioEffect}`).slice(0, 80);
    const presetId = `preset_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    try {
      await setDoc(doc(db, 'creatorPresets', presetId), {
        userId: currentUser.uid,
        presetName: cleanName,
        watermarkText: (watermarkText.trim() || 'AVS').slice(0, 24),
        watermarkPosition,
        watermarkSize,
        audioEffect,
        videoFilter,
        updatedAt: serverTimestamp(),
      });
      setNewPresetName('');
      setVaultStatusMsg('Studio Preset saved to Cloud!');
      setTimeout(() => setVaultStatusMsg(null), 2500);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `creatorPresets/${presetId}`);
    }
  };

  const handleDeleteVaultItem = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'vaultItems', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `vaultItems/${id}`);
    }
  };

  const handleDeletePreset = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'creatorPresets', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `creatorPresets/${id}`);
    }
  };

  // Option 7: Send Message to AVS Creator Assistant Chatbot
  const handleSendChatMessage = async (e?: React.FormEvent, quickPrompt?: string) => {
    if (e) e.preventDefault();
    const text = (quickPrompt ?? chatInput).trim();
    if (!text || chatLoading) return;

    const userMsg: ChatMessageItem = {
      id: `u_${Date.now()}`,
      role: 'user',
      text,
    };

    setChatMessages((prev) => [...prev, userMsg]);
    if (!quickPrompt) setChatInput('');
    setChatLoading(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          currentMediaTitle: currentTitle,
          history: chatMessages.slice(-6).map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'AVS Assistant error.');
      }

      const botMsg: ChatMessageItem = {
        id: `b_${Date.now()}`,
        role: 'assistant',
        text: data.reply || 'Bhai, ye lo aapka jawab!',
        suggestedShayariLine1: data.suggestedShayariLine1 || '',
        suggestedShayariLine2: data.suggestedShayariLine2 || '',
        suggestedSearchQuery: data.suggestedSearchQuery || '',
      };
      setChatMessages((prev) => [...prev, botMsg]);
    } catch (err: unknown) {
      const errText =
        err instanceof Error ? err.message : 'Assistant connection failed.';
      setChatMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          text: `Error: ${errText}`,
        },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  return (
    <div className="space-y-10">
      {/* Option 2 & Option 5 Grid: Local Phone File Studio + AI Viral Shayari & Caption Studio */}
      <section id="creator-studio" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Option 2: Local Phone File Studio (Bina Link ke Edit) */}
        <div className="lg:col-span-5 flex flex-col justify-between p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-5">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-mono text-rose-600 dark:text-rose-400">
              <Upload className="w-4 h-4" />
              <span>LOCAL PHONE FILE STUDIO · OFFLINE UPLOAD</span>
            </div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white font-display">
              Edit Phone Gallery Video / Audio (No Link Needed)
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Apne phone ya PC se koi bhi <span className="font-mono font-semibold">.mp4, .mov, .mp3, .wav</span> file select karein — aur uspe{' '}
              <span className="font-semibold text-slate-900 dark:text-white">
                AVS Watermark, 2-Line Shayari Overlay, 9:16 Reels Crop, Slowed+Reverb, Bass Boost, 30s Ringtone
              </span>{' '}
              ya <span className="font-semibold text-slate-900 dark:text-white">GIF</span> lagayein!
            </p>
          </div>

          <div className="space-y-3">
            <label className="flex flex-col items-center justify-center p-5 border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-rose-500 dark:hover:border-rose-500 rounded-xl bg-slate-50/70 dark:bg-slate-950/60 cursor-pointer transition-colors text-center space-y-2">
              <Upload className="w-6 h-6 text-rose-500" />
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {localFileLoading
                  ? 'Loading file into AVS Studio...'
                  : localFileName
                  ? `Loaded: ${localFileName}`
                  : 'Tap to Select Video or Audio from Phone / PC'}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                Supports MP4, MOV, WEBM, MP3, WAV (Max 38 MB)
              </span>
              <input
                type="file"
                accept="video/*,audio/*"
                onChange={handleLocalFileChange}
                className="hidden"
              />
            </label>

            {currentTitle && (
              <div className="flex items-center justify-between px-3 py-2 bg-slate-100 dark:bg-slate-950 rounded-lg text-xs">
                <span className="text-slate-600 dark:text-slate-400 truncate max-w-[210px]">
                  Active: <strong className="text-slate-900 dark:text-white">{currentTitle}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => handleSaveToVault('favorite')}
                  className="inline-flex items-center gap-1 font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  <span>Save to Vault</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Option 5: AI Viral Shayari, Reel Caption & Hashtags Generator */}
        <div className="lg:col-span-7 flex flex-col justify-between p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-5">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 text-xs font-mono text-rose-600 dark:text-rose-400">
                  <Sparkles className="w-4 h-4" />
                  <span>AI SHAYARI, REELS CAPTION &amp; HASHTAG STUDIO · @AVS_ALFAAZ</span>
                </div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white font-display">
                  Viral Shayari &amp; Instagram Caption Generator
                </h2>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Select Reel Mood / Vibe
                </label>
                <select
                  value={selectedMood}
                  onChange={(e) => setSelectedMood(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-white focus:outline-none"
                >
                  {MOOD_PRESETS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Topic or Song Name (Optional)
                </label>
                <input
                  type="text"
                  value={customTopic}
                  onChange={(e) => setCustomTopic(e.target.value)}
                  placeholder={currentTitle || 'e.g. Late night rain, dosti, adhuri mohabbat...'}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleGenerateAICaption}
              disabled={aiLoading}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {aiLoading ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Writing Original Shayari &amp; Hashtags...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Generate 2-Line Shayari + Viral Reel Caption</span>
                </>
              )}
            </button>

            {aiError && (
              <p className="text-xs text-red-600 dark:text-red-400">{aiError}</p>
            )}

            {aiResult && (
              <div className="p-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
                <div className="space-y-1">
                  <span className="text-[11px] font-mono uppercase text-rose-600 dark:text-rose-400">
                    2-Line Video Overlay Shayari:
                  </span>
                  <p className="text-sm font-bold text-slate-900 dark:text-white font-display">
                    &ldquo;{aiResult.shayariLine1}&rdquo;
                    <br />
                    &ldquo;{aiResult.shayariLine2}&rdquo;
                  </p>
                </div>

                <div className="space-y-1">
                  <span className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                    Instagram Reel Caption &amp; Hashtags:
                  </span>
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    {aiResult.instagramCaption}
                  </p>
                  <p className="text-xs font-mono text-rose-600 dark:text-rose-400 break-words">
                    {aiResult.hashtags.join(' ')}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      onApplyShayariToOverlay(aiResult.shayariLine1, aiResult.shayariLine2)
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-rose-600 dark:hover:bg-rose-500 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <TypeIcon className="w-3.5 h-3.5" />
                    <span>Burn Shayari onto Video Overlay</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyCaptionAndTags}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {copiedCaption ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedCaption ? 'Copied All!' : 'Copy Caption + Hashtags'}</span>
                  </button>

                  {aiResult.suggestedSongQuery && (
                    <button
                      type="button"
                      onClick={() => onTriggerYouTubeSearch(aiResult.suggestedSongQuery)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Music className="w-3.5 h-3.5 text-rose-500" />
                      <span>Search Song: {aiResult.suggestedSongQuery}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      handleSaveToVault(
                        'shayari',
                        `${aiResult.shayariLine1} / ${aiResult.shayariLine2}`,
                        `${aiResult.instagramCaption}\n${aiResult.hashtags.join(' ')}`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Bookmark className="w-3.5 h-3.5 text-rose-500" />
                    <span>Save Shayari to Cloud</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Option 6: Saved Vault & Cloud Sync (Favorites + Creator Presets via Firebase Firestore) */}
      <section
        id="cloud-vault"
        className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-mono text-rose-600 dark:text-rose-400">
              <Cloud className="w-4 h-4" />
              <span>AVS CLOUD VAULT &amp; PRESET SYNC · FIREBASE</span>
            </div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white font-display">
              Saved Favorites, Shayari &amp; Creator Presets
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Sign in with Google to permanently sync your favorite links, AI Shayari, and custom AVS watermark/filter presets across all devices.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {currentUser ? (
              <div className="flex items-center gap-3">
                <div className="text-right">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                    {currentUser.displayName || currentUser.email}
                  </p>
                  <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-mono">
                    Cloud Sync Active
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => signOutUser()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => signInWithGoogle()}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign in with Google to Sync Vault</span>
              </button>
            )}
          </div>
        </div>

        {vaultStatusMsg && (
          <div className="px-4 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-lg">
            {vaultStatusMsg}
          </div>
        )}

        {!currentUser ? (
          <div className="p-6 text-center bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800/80 rounded-xl space-y-2">
            <Cloud className="w-7 h-7 text-rose-500 mx-auto" />
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Unlock Your Permanent AVS Cloud Vault
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Click &ldquo;Sign in with Google to Sync Vault&rdquo; above to save your favorite YouTube/Instagram links, custom `@l_avs_l` &amp; `@avs_alfaaz` watermark presets, and AI Shayari.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Saved Studio Presets */}
            <div className="lg:col-span-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display flex items-center gap-1.5">
                  <Sliders className="w-4 h-4 text-rose-500" />
                  <span>Saved Studio Presets ({creatorPresets.length})</span>
                </h3>
              </div>

              <form onSubmit={handleSaveCreatorPreset} className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={70}
                  value={newPresetName}
                  onChange={(e) => setNewPresetName(e.target.value)}
                  placeholder={`Save current (${watermarkText} · ${audioEffect})...`}
                  className="flex-1 px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-rose-500"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-rose-600 dark:hover:bg-rose-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Save Preset
                </button>
              </form>

              {creatorPresets.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                  No saved presets yet. Click &ldquo;Save Preset&rdquo; to store your current watermark, audio FX, and video filter settings.
                </p>
              ) : (
                <div className="space-y-2">
                  {creatorPresets.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                    >
                      <div className="min-w-0 pr-2">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {p.presetName}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                          Stamp: {p.watermarkText} ({p.watermarkSize}/{p.watermarkPosition}) · FX: {p.audioEffect} · Filter: {p.videoFilter}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            onApplyPreset({
                              watermarkText: p.watermarkText,
                              watermarkPosition: p.watermarkPosition,
                              watermarkSize: p.watermarkSize,
                              audioEffect: p.audioEffect,
                              videoFilter: p.videoFilter,
                            })
                          }
                          className="px-2.5 py-1 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded transition-colors cursor-pointer"
                        >
                          Apply
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePreset(p.id)}
                          className="p-1 text-slate-400 hover:text-red-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Right: Saved Favorite Links & Shayari Vault */}
            <div className="lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display flex items-center gap-1.5">
                  <Bookmark className="w-4 h-4 text-rose-500" />
                  <span>Cloud Saved Links &amp; Shayari ({vaultItems.length})</span>
                </h3>
                {currentTitle && (
                  <button
                    type="button"
                    onClick={() => handleSaveToVault('favorite')}
                    className="text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                  >
                    + Bookmark Active Link
                  </button>
                )}
              </div>

              {vaultItems.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                  Your Cloud Vault is empty. Click &ldquo;+ Bookmark Active Link&rdquo; or &ldquo;Save Shayari to Cloud&rdquo; to store items here.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  {vaultItems.map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 bg-slate-50/60 dark:bg-slate-950/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 text-[11px] font-mono text-rose-600 dark:text-rose-400">
                          <span className="uppercase">{item.category}</span>
                          <span>·</span>
                          <span>{item.platform}</span>
                        </div>
                        <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {item.title}
                        </p>
                        {item.notes && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                            {item.notes}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {item.category === 'shayari' ? (
                          <button
                            type="button"
                            onClick={() => {
                              const parts = item.title.split('/');
                              onApplyShayariToOverlay(
                                (parts[0] || item.title).trim(),
                                (parts[1] || '').trim()
                              );
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <TypeIcon className="w-3 h-3" />
                            <span>Use on Video</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onLoadUrlInStudio(item.url)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Play className="w-3 h-3" />
                            <span>Load Link</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteVaultItem(item.id)}
                          className="p-1 text-slate-400 hover:text-red-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Option 7: Floating AVS AI Creator Assistant Chatbot Button & Drawer */}
      <div className="fixed bottom-5 right-5 z-40">
        {!chatOpen ? (
          <button
            type="button"
            onClick={() => setChatOpen(true)}
            className="inline-flex items-center gap-2.5 px-4 py-3 text-xs font-bold text-white bg-rose-600 hover:bg-rose-500 rounded-xl shadow-lg border border-rose-400/30 transition-transform hover:scale-105 cursor-pointer"
          >
            <MessageSquare className="w-4 h-4" />
            <span>AVS Creator AI Chat</span>
          </button>
        ) : (
          <div className="w-[340px] sm:w-[390px] h-[510px] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
            {/* Chatbot Header */}
            <div className="px-4 py-3 bg-slate-900 dark:bg-slate-950 text-white flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-rose-500" />
                <div>
                  <h3 className="text-xs font-bold font-display">AVS Creator Assistant</h3>
                  <p className="text-[10px] text-slate-400 font-mono">
                    @l_avs_l · @avs_alfaaz AI Co-Pilot
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setChatOpen(false)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Prompt Buttons */}
            <div className="px-3 py-2 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto">
              {[
                'Sad Shayari likho',
                'Attitude Reel Quote',
                'Trending Lofi Song',
                'Ringtone kaise banau?',
              ].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => handleSendChatMessage(undefined, q)}
                  className="px-2 py-1 text-[10px] font-medium bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 rounded-md hover:border-rose-500 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>

            {/* Messages Scroll Area */}
            <div className="flex-1 p-3.5 overflow-y-auto space-y-3 text-xs">
              {chatMessages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${
                    m.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[85%] p-3 rounded-xl leading-relaxed space-y-2 ${
                      m.role === 'user'
                        ? 'bg-rose-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    <p className="whitespace-pre-line">{m.text}</p>

                    {m.suggestedShayariLine1 && (
                      <div className="p-2 bg-black/20 dark:bg-black/40 rounded-lg space-y-1.5">
                        <p className="text-[11px] font-mono italic">
                          &ldquo;{m.suggestedShayariLine1}&rdquo;
                          {m.suggestedShayariLine2 ? (
                            <>
                              <br />
                              &ldquo;{m.suggestedShayariLine2}&rdquo;
                            </>
                          ) : null}
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            onApplyShayariToOverlay(
                              m.suggestedShayariLine1 || '',
                              m.suggestedShayariLine2 || ''
                            )
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded cursor-pointer"
                        >
                          <TypeIcon className="w-3 h-3" />
                          <span>Apply to Video Overlay</span>
                        </button>
                      </div>
                    )}

                    {m.suggestedSearchQuery && (
                      <button
                        type="button"
                        onClick={() => onTriggerYouTubeSearch(m.suggestedSearchQuery!)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-semibold text-white bg-slate-900 hover:bg-slate-700 rounded cursor-pointer"
                      >
                        <Music className="w-3 h-3 text-rose-400" />
                        <span>Search YT: {m.suggestedSearchQuery}</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}

              {chatLoading && (
                <div className="flex items-center gap-2 text-xs text-slate-400 font-mono">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-rose-500" />
                  <span>AVS Assistant soch raha hai...</span>
                </div>
              )}
            </div>

            {/* Chat Input Box */}
            <form
              onSubmit={handleSendChatMessage}
              className="p-2.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ask for shayari, song ideas, or studio help..."
                className="flex-1 px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-rose-500"
              />
              <button
                type="submit"
                disabled={chatLoading || !chatInput.trim()}
                className="p-2 text-white bg-rose-600 hover:bg-rose-500 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
