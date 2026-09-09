import React, { useRef } from 'react';
import { motion } from 'motion/react';
import { Camera, Image as ImageIcon } from 'lucide-react';
import { OnboardingArtwork } from '../OnboardingArtwork';
import { CHARACTER_AVATARS } from '../../../constants/characterAvatars';
import { triggerHaptic } from '../../../utils/haptics';

interface IdentitySceneProps {
  name: string;
  onChangeName: (v: string) => void;
  bio: string;
  onChangeBio: (v: string) => void;
  selectedCharacterId: string | null;
  onSelectCharacter: (id: string) => void;
  customPhoto: string | null;
  onPhotoFileSelected: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onContinue: () => void;
}

export const IdentityScene: React.FC<IdentitySceneProps> = ({
  name,
  onChangeName,
  bio,
  onChangeBio,
  selectedCharacterId,
  onSelectCharacter,
  customPhoto,
  onPhotoFileSelected,
  onContinue,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const trimmedName = name.trim();
  const canContinue = trimmedName.length > 0;

  return (
    <div className="flex flex-col justify-between h-full py-4 text-center">
      {/* Chapter Indicator */}
      <div className="pt-2">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--color-accent-muted)] text-[var(--color-accent)] text-[10.5px] font-mono font-bold uppercase tracking-widest border border-[var(--color-accent)]/20">
          CHAPTER 01 · ME
        </span>
      </div>

      <div className="space-y-6 py-2">
        {/* Dynamic Typography Greeting Morph */}
        <div>
          <h2 className="text-[28px] sm:text-[34px] font-black tracking-tight text-[var(--text-primary)] leading-tight uppercase">
            {trimmedName ? `Welcome,\n${trimmedName}.` : "Who should we\ncall you?"}
          </h2>
          <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
            This name stays on your device and anchors your financial space.
          </p>
        </div>

        {/* Identity Portrait / Visual Node */}
        <div className="relative mx-auto w-24 h-24 sm:w-28 sm:h-28">
          <div className="w-full h-full rounded-[32px] bg-[var(--bg-surface-elevated)] border-2 border-[var(--border-strong)] shadow-md overflow-hidden flex items-center justify-center">
            {customPhoto ? (
              <img src={customPhoto} alt="Profile" className="w-full h-full object-cover" />
            ) : selectedCharacterId ? (
              <div
                className="w-full h-full p-2"
                dangerouslySetInnerHTML={{
                  __html: CHARACTER_AVATARS.find((c) => c.id === selectedCharacterId)?.svg || '',
                }}
              />
            ) : (
              <span className="font-sans font-black text-3xl text-[var(--color-accent)]">
                {trimmedName.charAt(0).toUpperCase() || 'N'}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="absolute -bottom-1 -right-1 p-2 rounded-full bg-[var(--color-accent)] text-[var(--color-accent-contrast)] shadow-md cursor-pointer active:scale-90 transition-transform"
            aria-label="Upload photo"
          >
            <Camera className="w-4 h-4" />
          </button>
          <input
            type="file"
            ref={fileInputRef}
            accept="image/*"
            className="hidden"
            onChange={onPhotoFileSelected}
          />
        </div>

        {/* Large Premium Name Input */}
        <div className="max-w-xs mx-auto space-y-2">
          <input
            type="text"
            value={name}
            onChange={(e) => onChangeName(e.target.value)}
            placeholder="Your name"
            autoFocus
            autoCapitalize="words"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="next"
            className="w-full text-center text-[22px] sm:text-[24px] font-bold text-[var(--text-primary)] bg-transparent border-b-2 border-[var(--border-strong)] pb-2 focus:border-[var(--color-accent)] focus:outline-none transition-colors"
          />

          {/* Persona selector pills */}
          <div className="flex items-center justify-center gap-2 pt-2">
            {CHARACTER_AVATARS.slice(0, 4).map((char) => {
              const isSelected = selectedCharacterId === char.id;
              return (
                <button
                  key={char.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    onSelectCharacter(char.id);
                  }}
                  className={`w-9 h-9 rounded-xl p-1 border transition-all cursor-pointer ${
                    isSelected
                      ? 'border-[var(--color-accent)] bg-[var(--color-accent-muted)] scale-105'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface-1)] opacity-70'
                  }`}
                  dangerouslySetInnerHTML={{ __html: char.svg }}
                  aria-label={char.id}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/* Action CTA */}
      <div className="pt-4">
        <button
          type="button"
          disabled={!canContinue}
          onClick={onContinue}
          className="w-full py-4 rounded-[22px] btn-accent-gradient font-bold text-[15px] text-[var(--color-accent-contrast)] shadow-lg disabled:opacity-40 active:scale-98 transition-transform cursor-pointer"
        >
          Continue
        </button>
      </div>
    </div>
  );
};
