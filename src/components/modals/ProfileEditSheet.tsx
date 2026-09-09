import React, { useState, useRef } from 'react';
import { Camera, User, Check, Sparkles, Image as ImageIcon } from 'lucide-react';
import { BottomSheet } from '../ui/BottomSheet';
import { SheetCTA } from '../ui/primitives';
import { useAppStore } from '../../store/useAppStore';
import { triggerHaptic } from '../../utils/haptics';
import { PhotoCropperModal } from '../ui/PhotoCropperModal';
import { CHARACTER_AVATARS, NEUTRAL_AVATAR_PLACEHOLDER } from '../../constants/characterAvatars';

interface ProfileEditSheetProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ProfileEditSheet: React.FC<ProfileEditSheetProps> = ({ isOpen, onClose }) => {
  const { settings, updateSettings } = useAppStore();

  const [name, setName] = useState(settings.userName || '');
  const [bio, setBio] = useState(settings.userBio || '');
  const [selectedCharacterId, setSelectedCharacterId] = useState<string | null>(
    settings.userAvatar && settings.userAvatar.startsWith('char:')
      ? settings.userAvatar.replace('char:', '')
      : null
  );
  const [customPhoto, setCustomPhoto] = useState<string | null>(
    settings.userAvatar && settings.userAvatar.startsWith('data:') ? settings.userAvatar : null
  );
  const [rawPhotoToCrop, setRawPhotoToCrop] = useState<string | null>(null);
  const [isCropperOpen, setIsCropperOpen] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const downscaleDataUrl = (dataUrl: string, maxDim = 512, quality = 0.85): Promise<string> =>
    new Promise((resolve) => {
      try {
        const img = new Image();
        img.onload = () => {
          try {
            const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
            const w = Math.max(1, Math.round((img.width || maxDim) * scale));
            const h = Math.max(1, Math.round((img.height || maxDim) * scale));
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            if (!ctx) return resolve(dataUrl);
            ctx.drawImage(img, 0, 0, w, h);
            resolve(canvas.toDataURL('image/jpeg', quality));
          } catch {
            resolve(dataUrl);
          }
        };
        img.onerror = () => resolve(dataUrl);
        img.src = dataUrl;
      } catch {
        resolve(dataUrl);
      }
    });

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const result = event.target?.result as string;
        setRawPhotoToCrop(result);
        setIsCropperOpen(true);
        triggerHaptic('selection');
      };
      reader.readAsDataURL(file);
    }
  };

  const handleCropComplete = (croppedDataUrl: string) => {
    // Bound avatar to 512px JPEG so localStorage never risks QuotaExceededError
    // (mirrors OnboardingModal downscale). Async downscale, fallback to crop.
    downscaleDataUrl(croppedDataUrl, 512, 0.85).then((small) => {
      setCustomPhoto(small);
      setSelectedCharacterId(null);
      setIsCropperOpen(false);
      triggerHaptic('success');
    });
  };

  const handleSelectCharacter = (charId: string) => {
    triggerHaptic('selection');
    setSelectedCharacterId(charId);
    setCustomPhoto(null);
  };

  const getCurrentAvatarRender = () => {
    if (customPhoto) {
      return <img src={customPhoto} alt="Profile" className="w-full h-full object-cover" />;
    }
    if (selectedCharacterId) {
      const char = CHARACTER_AVATARS.find((c) => c.id === selectedCharacterId);
      if (char) {
        return (
          <div
            className="w-full h-full"
            dangerouslySetInnerHTML={{ __html: char.svg }}
          />
        );
      }
    }
    return (
      <img
        src={NEUTRAL_AVATAR_PLACEHOLDER}
        alt="Neutral Avatar"
        className="w-full h-full object-contain p-2 opacity-70"
      />
    );
  };

  const handleSave = () => {
    triggerHaptic('success');

    let finalAvatar = '';
    if (customPhoto) {
      finalAvatar = customPhoto;
    } else if (selectedCharacterId) {
      finalAvatar = `char:${selectedCharacterId}`;
    }

    updateSettings({
      userName: name.trim(),
      userBio: bio.trim(),
      userAvatar: finalAvatar,
    });
    onClose();
  };

  return (
    <>
      <BottomSheet
        isOpen={isOpen}
        onClose={onClose}
        title="Identity"
        subtitle="How Nyvessa knows you — stored only on this device"
      >
        <div className="space-y-5 pb-6">
          {/* Avatar — large, circular, integrated */}
          <div className="flex flex-col items-center justify-center py-1 space-y-3">
            <div className="relative">
              <div className="h-[88px] w-[88px] overflow-hidden rounded-full bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] flex items-center justify-center">
                {getCurrentAvatarRender()}
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="absolute -bottom-1 -right-1 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-[var(--color-accent)] text-[var(--color-accent-contrast)] shadow-md active:scale-95 transition-transform cursor-pointer"
                title="Change Photo"
                aria-label="Change profile photo"
              >
                <Camera className="w-4 h-4" aria-hidden />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoUpload}
                className="hidden"
                aria-label="Upload profile photo"
              />
            </div>
            {/* Live greeting preview — the value becomes part of the scene */}
            <p className="text-[13px] text-[var(--text-secondary)]" aria-live="polite">
              {name.trim() ? `Nyvessa will greet you as ${name.trim()}` : 'What should we call you?'}
            </p>

            {/* Character Selection Row */}
            <div className="space-y-1 w-full text-center">
              <span className="text-[10px] uppercase font-bold text-slate-400 dark:text-neutral-500 tracking-wider">
                Character Looks
              </span>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {CHARACTER_AVATARS.map((char) => {
                  const isSelected = selectedCharacterId === char.id;
                  return (
                    <button
                      key={char.id}
                      type="button"
                      onClick={() => handleSelectCharacter(char.id)}
                      className={`flex min-h-[44px] min-w-[44px] w-11 h-11 p-1 rounded-xl items-center justify-center transition-transform cursor-pointer ${
                        isSelected
                          ? 'bg-[var(--text-primary)] scale-110 shadow-xs ring-2 ring-[var(--color-accent)]'
                          : 'glass-panel-subtle active:scale-95'
                      }`}
                      title={char.name}
                      aria-label={`Select ${char.name} avatar`}
                      aria-pressed={isSelected}
                    >
                      <div
                        className="w-full h-full"
                        dangerouslySetInnerHTML={{ __html: char.svg }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Input Fields */}
          <div className="space-y-4">
            <div>
              <label className="text-[11px] font-bold text-slate-700 dark:text-neutral-300 block mb-1">
                Your Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Yash"
                autoComplete="name"
                autoCapitalize="words"
                autoCorrect="on"
                spellCheck
                enterKeyHint="next"
                aria-label="Your name"
                className="w-full px-4 py-3 rounded-2xl bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/[0.08] text-xs font-semibold text-slate-900 dark:text-neutral-100 focus:outline-none focus:border-slate-400 dark:focus:border-white/20 transition-all placeholder:text-slate-400 dark:placeholder:text-neutral-500"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-700 dark:text-neutral-300 block mb-1">
                Short Bio / Financial Focus
              </label>
              <input
                type="text"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="e.g. Building products & saving"
                autoComplete="on"
                autoCapitalize="sentences"
                autoCorrect="on"
                spellCheck
                enterKeyHint="done"
                aria-label="Short bio or financial focus"
                className="w-full px-4 py-3 rounded-2xl bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/[0.08] text-xs font-medium text-slate-900 dark:text-neutral-100 focus:outline-none focus:border-slate-400 dark:focus:border-white/20 transition-all placeholder:text-slate-400 dark:placeholder:text-neutral-500"
              />
            </div>
          </div>

          {/* Save Button — canonical sticky CTA */}
          <SheetCTA>
            <button
              type="button"
              onClick={handleSave}
              className="w-full py-3.5 px-4 rounded-2xl bg-[var(--text-primary)] text-[var(--bg-canvas)] font-bold text-xs flex items-center justify-center gap-2 shadow-md hover:opacity-90 active:scale-95 transition-all cursor-pointer min-h-[52px]"
            >
              <Check className="w-4 h-4 stroke-[2.5]" />
              <span>Save Profile</span>
            </button>
          </SheetCTA>
        </div>
      </BottomSheet>

      <PhotoCropperModal
        isOpen={isCropperOpen}
        imageSrc={rawPhotoToCrop}
        onClose={() => setIsCropperOpen(false)}
        onCropComplete={handleCropComplete}
      />
    </>
  );
};
