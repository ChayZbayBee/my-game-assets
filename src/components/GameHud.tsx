import React, { useState } from 'react';
import {
  BookOpen,
  Compass,
  Eye,
  Hammer,
  Pause,
  Shield,
  Sword,
  Users,
  Volume2,
  VolumeX,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  CoopPeer,
  LedgerTab,
  LiveHudSnapshot,
  StructureKind,
  TacticalOrder,
  WeatherType,
  WorldState,
} from '../game/types';
import { getRankDef } from '../game/rules';

interface GameHudProps {
  world: WorldState;
  hud: LiveHudSnapshot;
  peers: CoopPeer[];
  coopConnected: boolean;
  muted: boolean;
  toastText: string | null;
  onTogglePerspective: () => void;
  onToggleMount: () => void;
  onTriggerInteract: () => void;
  onTriggerSwing: () => void;
  onOpenLedger: (tab: LedgerTab) => void;
  onToggleMute: () => void;
  onPause: () => void;
  onSetSiegeOrder: (order: TacticalOrder) => void;
  onRetreatSiege: () => void;
  onCancelBuild: () => void;
  buildModeKind: StructureKind | null;
}

const WEATHER_NAMES: Record<WeatherType, string> = {
  clear: 'Golden Clear',
  overcast: 'Highland Overcast',
  rain: 'Gentle Rain',
  storm: 'Autumn Gale',
  frost: 'Crisp Frost',
};

function formatClock(hours: number): string {
  const h = Math.floor(hours) % 24;
  const m = Math.floor((hours - Math.floor(hours)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export const GameHud: React.FC<GameHudProps> = ({
  world,
  hud,
  peers,
  coopConnected,
  muted,
  toastText,
  onTogglePerspective,
  onToggleMount,
  onTriggerInteract,
  onTriggerSwing,
  onOpenLedger,
  onToggleMute,
  onPause,
  onSetSiegeOrder,
  onRetreatSiege,
  onCancelBuild,
  buildModeKind,
}) => {
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const rank = getRankDef(world);
  const k = world.knight;
  const siege = world.siege;

  // Map world coordinates (-120..120) to minimap SVG (0..100)
  const toMini = (val: number) => Math.max(6, Math.min(94, 50 + (val / 125) * 44));

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4">
      {/* TOP BAR: Compact Left Knight Cluster + Optional Active Siege Strip + Compact Right Minimap/Utilities */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left Knight Status & Survival Strip */}
        <div className="pointer-events-auto rounded border border-[#b4935a]/45 bg-[#14110d]/88 px-3.5 py-2.5 max-w-xs">
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-display text-sm font-semibold text-[#f4ead5] truncate">
              {k.name}
            </span>
            <span className="text-xs text-[#d6b162] font-mono-num whitespace-nowrap">
              {Math.round(k.gold)} Ag
            </span>
          </div>

          <div className="mt-0.5 text-[11px] text-[#c4b496] flex flex-wrap items-center gap-x-1.5">
            <span>{rank.title}</span>
            <span aria-hidden="true">·</span>
            <span>Renown {Math.round(k.renown)}</span>
            <span aria-hidden="true">·</span>
            <span>Lv {k.level}</span>
          </div>

          {/* 4 Grounded Survival Meters */}
          <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[10px]">
            <div>
              <div className="flex justify-between text-[#d7cab0]">
                <span>Vitality</span>
                <span className="font-mono-num">{Math.round(k.health)}</span>
              </div>
              <div className="h-1.5 bg-[#2a231b] rounded-sm overflow-hidden mt-0.5">
                <div
                  className="h-full bg-[#a83b32] transition-transform duration-200 origin-left"
                  style={{ transform: `scaleX(${Math.max(0, Math.min(1, k.health / k.maxHealth))})` }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-[#d7cab0]">
                <span>Warmth</span>
                <span className="font-mono-num">{Math.round(k.warmth)}%</span>
              </div>
              <div className="h-1.5 bg-[#2a231b] rounded-sm overflow-hidden mt-0.5">
                <div
                  className="h-full bg-[#c97e38] transition-transform duration-200 origin-left"
                  style={{ transform: `scaleX(${Math.max(0, Math.min(1, k.warmth / 100))})` }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-[#d7cab0]">
                <span>Hunger</span>
                <span className="font-mono-num">{Math.round(k.hunger)}%</span>
              </div>
              <div className="h-1.5 bg-[#2a231b] rounded-sm overflow-hidden mt-0.5">
                <div
                  className="h-full bg-[#7c9445] transition-transform duration-200 origin-left"
                  style={{ transform: `scaleX(${Math.max(0, Math.min(1, k.hunger / 100))})` }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-[#d7cab0]">
                <span>Thirst</span>
                <span className="font-mono-num">{Math.round(k.thirst)}%</span>
              </div>
              <div className="h-1.5 bg-[#2a231b] rounded-sm overflow-hidden mt-0.5">
                <div
                  className="h-full bg-[#4a85a3] transition-transform duration-200 origin-left"
                  style={{ transform: `scaleX(${Math.max(0, Math.min(1, k.thirst / 100))})` }}
                />
              </div>
            </div>
          </div>

          <div className="mt-2 pt-1.5 border-t border-[#b4935a]/20 text-[11px] text-[#cbbca0] flex items-center justify-between gap-2">
            <span className="truncate">{hud.biomeName}</span>
            <span className="font-mono-num whitespace-nowrap text-[#e1cda3]">
              Day {world.day} · {formatClock(world.timeOfDay)}
            </span>
          </div>
          <div className="mt-0.5 text-[11px] text-[#a99b80] flex items-center justify-between gap-2">
            <span className="truncate">{hud.nearestKingdomName}</span>
            <span className="whitespace-nowrap">{WEATHER_NAMES[world.weather]}</span>
          </div>
        </div>

        {/* Center Top: Active Siege Tactical Command Bar (only when marching on a siege) */}
        {siege && siege.active && (
          <div className="pointer-events-auto rounded border border-[#c88d47]/70 bg-[#17120e]/92 px-4 py-2.5 text-center max-w-lg">
            <div className="font-display text-xs tracking-wider text-[#e5be72]">
              Siege of {siege.targetKingdomName}
            </div>
            <div className="mt-1 flex items-center justify-center gap-4 text-xs font-mono-num text-[#f0e5ce]">
              <span>Allies: {siege.alliedRemaining}/{siege.alliedTotal}</span>
              <span aria-hidden="true">·</span>
              <span>Defenders: {siege.enemyRemaining}/{siege.enemyTotal}</span>
              <span aria-hidden="true">·</span>
              <span>Gate: {Math.max(0, Math.round(siege.gateIntegrity))}%</span>
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
              {(['follow', 'shieldwall', 'charge', 'volley'] as TacticalOrder[]).map((ord) => (
                <button
                  key={ord}
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSetSiegeOrder(ord);
                  }}
                  className={`px-2.5 py-1 text-[11px] rounded border transition-colors cursor-pointer capitalize ${
                    siege.order === ord
                      ? 'border-[#e3c16e] bg-[#9b7434] text-[#14100b] font-semibold'
                      : 'border-[#b4935a]/40 bg-[#231d16] text-[#e7dcc5] hover:bg-[#31291f]'
                  }`}
                >
                  {ord}
                </button>
              ))}
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onRetreatSiege();
                }}
                className="px-2.5 py-1 text-[11px] rounded border border-[#a8453a]/60 bg-[#361b18] text-[#f0cfc9] hover:bg-[#4c2420] cursor-pointer"
              >
                Return to Estate
              </button>
            </div>
          </div>
        )}

        {/* Top-Right Compact Minimap + Utility Icon Buttons */}
        <div className="flex flex-col items-end gap-2">
          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              tabIndex={-1}
              aria-label="Toggle 1st or 3rd Person Perspective"
              title="Perspective [V]"
              onClick={(e) => {
                e.currentTarget.blur();
                onTogglePerspective();
              }}
              className="h-9 px-2.5 rounded border border-[#b4935a]/45 bg-[#14110d]/88 hover:bg-[#262018] text-xs text-[#f0e5ce] flex items-center gap-1.5 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5 text-[#d6b162]" />
              <span>{hud.perspective === 'first' ? '1st' : '3rd'}</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label="Open Realm Ledger"
              title="Realm Ledger [Tab]"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenLedger('estate');
              }}
              className="h-9 px-2.5 rounded border border-[#b4935a]/45 bg-[#14110d]/88 hover:bg-[#262018] text-xs text-[#f0e5ce] flex items-center gap-1.5 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5 text-[#d6b162]" />
              <span>Ledger</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
              title="Mute [M]"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              className="w-9 h-9 rounded border border-[#b4935a]/45 bg-[#14110d]/88 hover:bg-[#262018] text-[#f0e5ce] flex items-center justify-center cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4 text-[#a99b80]" /> : <Volume2 className="w-4 h-4 text-[#d6b162]" />}
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label="Pause Game"
              title="Pause [Esc]"
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              className="w-9 h-9 rounded border border-[#b4935a]/45 bg-[#14110d]/88 hover:bg-[#262018] text-[#f0e5ce] flex items-center justify-center cursor-pointer"
            >
              <Pause className="w-4 h-4 text-[#d6b162]" />
            </button>
          </div>

          {/* Grounded Spatial Minimap */}
          <div className="pointer-events-auto rounded border border-[#b4935a]/45 bg-[#14110d]/88 p-1.5">
            <svg viewBox="0 0 100 100" className="w-24 h-24 block" aria-label="Realm Minimap">
              <rect x="0" y="0" width="100" height="100" fill="#232c1f" />
              {/* River band */}
              <path d="M 0 68 Q 30 62 55 71 T 100 66" stroke="#305d70" strokeWidth="5" fill="none" />
              {/* Estate boundary circle */}
              <circle cx="50" cy="50" r={Math.min(36, (rank.estateRadius / 125) * 44)} fill="none" stroke="#d4af57" strokeOpacity="0.35" strokeDasharray="2 2" />
              {/* Structures */}
              {world.structures.map((s) => (
                <rect
                  key={s.id}
                  x={toMini(s.x) - 1.6}
                  y={toMini(s.z) - 1.6}
                  width="3.2"
                  height="3.2"
                  fill="#d8c39b"
                />
              ))}
              {/* Farm Plots */}
              {world.farmPlots.map((p) => (
                <rect
                  key={p.id}
                  x={toMini(p.x) - 1.2}
                  y={toMini(p.z) - 1.2}
                  width="2.4"
                  height="2.4"
                  fill={p.crop ? '#7da348' : '#73583b'}
                />
              ))}
              {/* Co-op Peers */}
              {peers.map((peer) => (
                <circle key={peer.id} cx={toMini(peer.x)} cy={toMini(peer.z)} r="2.6" fill={peer.primaryColor} stroke="#fff" strokeWidth="0.7" />
              ))}
              {/* Player Knight Arrow */}
              <g transform={`translate(${toMini(hud.x)}, ${toMini(hud.z)}) rotate(${(-hud.heading * 180) / Math.PI + 180})`}>
                <polygon points="0,-4.5 3.2,3.5 0,1.5 -3.2,3.5" fill="#f3d27a" stroke="#14110d" strokeWidth="0.7" />
              </g>
            </svg>
            <div className="mt-1 flex items-center justify-between text-[10px] text-[#baa98a] font-mono-num px-0.5">
              <span>{hud.x}, {hud.z}</span>
              <span>{coopConnected ? `${peers.length + 1} Co-op` : 'Solo'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* First-person subtle reticle */}
      {hud.perspective === 'first' && (
        <div
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        >
          <svg width="18" height="18" viewBox="0 0 18 18">
            <circle cx="9" cy="9" r="2.2" fill="none" stroke="#f6ecd7" strokeWidth="1.2" opacity="0.8" />
          </svg>
        </div>
      )}

      {/* BOTTOM REGION: Toast Feedback + Context Prompt + Collapsible Unified Bottom Action Dock */}
      <div className="flex flex-col items-center gap-2">
        {toastText && (
          <div className="rounded border border-[#d4af57]/55 bg-[#17130e]/92 px-4 py-1.5 text-xs text-[#f5e7c6]">
            {toastText}
          </div>
        )}

        {hud.interactPrompt && (
          <div className="pointer-events-auto flex items-center gap-2 rounded border border-[#b4935a]/55 bg-[#14110d]/90 px-4 py-1.5 text-xs text-[#f4ead5]">
            <span>{hud.interactPrompt}</span>
            {buildModeKind && (
              <button
                type="button"
                onClick={onCancelBuild}
                className="ml-2 px-2 py-0.5 rounded border border-[#a8453a]/60 bg-[#361b18] text-[#f0cfc9] hover:bg-[#4c2420] cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>
        )}

        {/* Collapsible Zen / Controls Toggle */}
        <div className="pointer-events-auto flex flex-col items-center">
          <button
            type="button"
            tabIndex={-1}
            aria-label={dockCollapsed ? 'Show Controls Dock' : 'Hide Controls Dock'}
            onClick={(e) => {
              e.currentTarget.blur();
              setDockCollapsed((c) => !c);
            }}
            className="mb-1 px-3 py-0.5 rounded-t border border-b-0 border-[#b4935a]/40 bg-[#14110d]/88 text-[11px] text-[#cbbca0] hover:text-[#f4ead5] flex items-center gap-1 cursor-pointer"
          >
            {dockCollapsed ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            <span>{dockCollapsed ? 'Show Bar' : 'Hide Bar'}</span>
          </button>

          {!dockCollapsed && (
            <div className="rounded border border-[#b4935a]/45 bg-[#14110d]/90 px-2.5 py-2 flex flex-wrap items-center justify-center gap-1.5 max-w-[94vw]">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTriggerInteract();
                }}
                className="px-2.5 py-1.5 rounded border border-[#b4935a]/35 bg-[#221d16] hover:bg-[#31291f] text-xs text-[#f2e7d0] whitespace-nowrap cursor-pointer"
              >
                Gather [E]
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTriggerSwing();
                }}
                className="px-2.5 py-1.5 rounded border border-[#b4935a]/35 bg-[#221d16] hover:bg-[#31291f] text-xs text-[#f2e7d0] flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <Sword className="w-3.5 h-3.5 text-[#d6b162]" />
                <span>Strike</span>
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleMount();
                }}
                className={`px-2.5 py-1.5 rounded border text-xs whitespace-nowrap cursor-pointer ${
                  hud.mounted
                    ? 'border-[#e3c16e] bg-[#9b7434] text-[#14100b] font-semibold'
                    : 'border-[#b4935a]/35 bg-[#221d16] hover:bg-[#31291f] text-[#f2e7d0]'
                }`}
              >
                {hud.mounted ? `Dismount ${hud.mountName || 'Horse'} [F]` : 'Mount Horse [F]'}
              </button>

              <span className="h-5 w-px bg-[#b4935a]/25 mx-0.5" aria-hidden="true" />

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenLedger('estate');
                }}
                className="px-2.5 py-1.5 rounded border border-[#b4935a]/35 bg-[#221d16] hover:bg-[#31291f] text-xs text-[#f2e7d0] flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <Hammer className="w-3.5 h-3.5 text-[#d6b162]" />
                <span>Estate [B]</span>
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenLedger('forge');
                }}
                className="px-2.5 py-1.5 rounded border border-[#b4935a]/35 bg-[#221d16] hover:bg-[#31291f] text-xs text-[#f2e7d0] whitespace-nowrap cursor-pointer"
              >
                Forge
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenLedger('kingdoms');
                }}
                className="px-2.5 py-1.5 rounded border border-[#b4935a]/35 bg-[#221d16] hover:bg-[#31291f] text-xs text-[#f2e7d0] flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5 text-[#d6b162]" />
                <span>10 Kingdoms</span>
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenLedger('war');
                }}
                className="px-2.5 py-1.5 rounded border border-[#b4935a]/35 bg-[#221d16] hover:bg-[#31291f] text-xs text-[#f2e7d0] flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <Shield className="w-3.5 h-3.5 text-[#d6b162]" />
                <span>War &amp; Siege</span>
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenLedger('knight');
                }}
                className="px-2.5 py-1.5 rounded border border-[#b4935a]/35 bg-[#221d16] hover:bg-[#31291f] text-xs text-[#f2e7d0] whitespace-nowrap cursor-pointer"
              >
                Skills ({k.skillPoints})
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenLedger('dynasty');
                }}
                className="px-2.5 py-1.5 rounded border border-[#b4935a]/35 bg-[#221d16] hover:bg-[#31291f] text-xs text-[#f2e7d0] whitespace-nowrap cursor-pointer"
              >
                Dynasty
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenLedger('coop');
                }}
                className="px-2.5 py-1.5 rounded border border-[#b4935a]/35 bg-[#221d16] hover:bg-[#31291f] text-xs text-[#f2e7d0] flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <Users className="w-3.5 h-3.5 text-[#d6b162]" />
                <span>Co-op</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
