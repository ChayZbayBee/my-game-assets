import React, { useState } from 'react';
import { INITIAL_KINGDOMS } from '../game/worldData';

interface TitleScreenProps {
  hasSavedEstate: boolean;
  defaultKnightName: string;
  defaultKingdomId: string;
  defaultRoomId: string;
  onStartNew: (knightName: string, kingdomId: string, roomId: string) => void;
  onContinue: (roomId: string) => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  hasSavedEstate,
  defaultKnightName,
  defaultKingdomId,
  defaultRoomId,
  onStartNew,
  onContinue,
}) => {
  const [showCustomize, setShowCustomize] = useState(false);
  const [knightName, setKnightName] = useState(defaultKnightName);
  const [kingdomId, setKingdomId] = useState(defaultKingdomId);
  const [roomId, setRoomId] = useState(defaultRoomId);

  const selectedKingdom = INITIAL_KINGDOMS.find((k) => k.id === kingdomId) || INITIAL_KINGDOMS[0];

  const handlePrimaryStart = () => {
    if (hasSavedEstate && !showCustomize) {
      onContinue(roomId);
    } else {
      onStartNew(knightName.trim() || 'Sir Rowan of Ashvale', kingdomId, roomId.trim() || 'Valmont-Commons');
    }
  };

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-6 md:p-10">
      {/* Subtle left vignette scrim for legibility over the live sunlit 3D valley */}
      <div
        className="fixed inset-y-0 left-0 w-full max-w-2xl pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(14, 12, 9, 0.88) 0%, rgba(14, 12, 9, 0.68) 62%, rgba(14, 12, 9, 0) 100%)',
        }}
      />

      {/* Main Left-Third Title Lockup & Menu */}
      <div className="relative z-10 my-auto max-w-md pointer-events-auto">
        {/* Custom Inline SVG Heraldic Title Emblem */}
        <div className="mb-5 flex items-center gap-4">
          <svg
            viewBox="0 0 64 72"
            className="w-14 h-16 shrink-0"
            aria-hidden="true"
          >
            <path
              d="M8 10 L32 4 L56 10 L54 40 C52 54 42 63 32 68 C22 63 12 54 10 40 Z"
              fill={selectedKingdom.primaryColor}
              stroke="#d4af57"
              strokeWidth="2.5"
            />
            <path
              d="M32 9 L32 62 M13 31 L51 31"
              stroke={selectedKingdom.secondaryColor}
              strokeWidth="2"
              opacity="0.7"
            />
            <path
              d="M22 25 L26 17 L32 23 L38 17 L42 25 L40 31 L24 31 Z"
              fill="#e4c26b"
              stroke="#1a150f"
              strokeWidth="1.2"
            />
            <path
              d="M32 34 L36 46 L32 54 L28 46 Z"
              fill="#f0e4cc"
              opacity="0.9"
            />
          </svg>
          <div>
            <h1 className="font-display text-4xl md:text-5xl font-bold tracking-wide text-[#f6ecd7] hud-text-shadow leading-none">
              Crown &amp; Hearth
            </h1>
            <p className="mt-1.5 text-sm text-[#d4c4a3]">
              Ten Realms · Homestead, Forge, Dynasty &amp; Feudal Command
            </p>
          </div>
        </div>

        {/* Customization Panel (toggled cleanly on demand) */}
        {showCustomize && (
          <div className="mb-5 rounded border border-[#b4935a]/45 bg-[#16130f]/95 p-4 space-y-3.5 text-sm">
            <div>
              <label htmlFor="knight-name-input" className="block text-xs text-[#cbb893] mb-1">
                Knight Name
              </label>
              <input
                id="knight-name-input"
                type="text"
                value={knightName}
                onChange={(e) => setKnightName(e.target.value)}
                maxLength={32}
                className="w-full rounded border border-[#b4935a]/35 bg-[#1f1b15] px-3 py-2 text-[#f6ecd7] focus:outline-none focus:border-[#d4af57]"
              />
            </div>

            <div>
              <label htmlFor="kingdom-oath-select" className="block text-xs text-[#cbb893] mb-1">
                Pledge Fealty to Kingdom (10 Realms)
              </label>
              <select
                id="kingdom-oath-select"
                value={kingdomId}
                onChange={(e) => setKingdomId(e.target.value)}
                className="w-full rounded border border-[#b4935a]/35 bg-[#1f1b15] px-3 py-2 text-[#f6ecd7] focus:outline-none focus:border-[#d4af57]"
              >
                {INITIAL_KINGDOMS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.name} — {k.ruler}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-xs text-[#b5a587]">
                {selectedKingdom.title} · Primary Specialty: {selectedKingdom.specialty.replace('_', ' ')}
              </p>
            </div>

            <div>
              <label htmlFor="coop-room-input" className="block text-xs text-[#cbb893] mb-1">
                Co-op Realm Room
              </label>
              <input
                id="coop-room-input"
                type="text"
                value={roomId}
                onChange={(e) => setRoomId(e.target.value)}
                maxLength={32}
                placeholder="Valmont-Commons"
                className="w-full rounded border border-[#b4935a]/35 bg-[#1f1b15] px-3 py-2 text-[#f6ecd7] focus:outline-none focus:border-[#d4af57]"
              />
            </div>
          </div>
        )}

        {/* Primary & Secondary Actions (<= 3 clean controls) */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={handlePrimaryStart}
            className="px-7 py-3 rounded border border-[#e3c16e] bg-[#9b7434] hover:bg-[#b0863e] text-[#14100b] font-semibold tracking-wide transition-colors cursor-pointer whitespace-nowrap"
          >
            {hasSavedEstate && !showCustomize ? 'Continue Estate' : 'Enter the Realm'}
          </button>

          <button
            type="button"
            onClick={() => setShowCustomize((v) => !v)}
            className="px-5 py-3 rounded border border-[#b4935a]/50 bg-[#1a1611]/90 hover:bg-[#272119] text-[#efe3ca] font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            {showCustomize ? 'Hide Oath Setup' : 'Customize Knight'}
          </button>

          {hasSavedEstate && showCustomize && (
            <button
              type="button"
              onClick={() => onContinue(roomId)}
              className="px-4 py-3 rounded border border-[#b4935a]/35 bg-[#1a1611]/80 hover:bg-[#272119] text-[#d4c4a3] text-sm transition-colors cursor-pointer whitespace-nowrap"
            >
              Load Saved
            </button>
          )}
        </div>
      </div>

      {/* Bottom Safe Margin Single-Line Control Hint */}
      <div className="relative z-10 text-xs text-[#d6c8ad]/90 hud-text-shadow">
        WASD Move · Drag Mouse Look · V 1st/3rd Person · E Gather / Harvest · F Mount Horse · B Build Estate · Tab Realm Ledger
      </div>
    </div>
  );
};
