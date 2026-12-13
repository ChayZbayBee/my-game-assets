import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AnimalKind,
  ArmorTier,
  CoopChatMessage,
  CoopPeer,
  CropKind,
  GamePhase,
  HelmStyle,
  LedgerTab,
  LiveHudSnapshot,
  MetallurgyTier,
  PerspectiveMode,
  PlacedStructure,
  ResourceId,
  StructureKind,
  TacticalOrder,
  TroopType,
  WeaponArchetype,
  WeatherType,
  WorldState,
} from './game/types';
import { createInitialWorldState } from './game/worldData';
import {
  addNewFarmPlot,
  courtNobleAction,
  craftStandardRecipe,
  eatProvision,
  executeTrade,
  forgeCustomArmor,
  forgeCustomWeapon,
  grantXpAndRenown,
  harvestCropPlot,
  performDiplomacy,
  placeEstateStructure,
  plantCropOnPlot,
  promoteFeudalRank,
  purchaseAnimal,
  recruitTroop,
  setSiegeOrder,
  startSiegeCampaign,
  stepWorldSimulation,
  unlockSkillNode,
} from './game/rules';
import { WorldCanvas } from './game/WorldCanvas';
import { TitleScreen } from './components/TitleScreen';
import { GameHud } from './components/GameHud';
import { RealmLedger } from './components/RealmLedger';
import { CoopRealmClient } from './game/coopClient';
import { medievalAudio } from './game/audio';

const SAVE_KEY = 'crown_and_hearth_save_v1';

function loadSavedWorld(): WorldState | null {
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WorldState;
    if (!parsed || !parsed.knight || !Array.isArray(parsed.kingdoms) || parsed.kingdoms.length < 10) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export default function App() {
  const savedOnBoot = useRef<WorldState | null>(loadSavedWorld());
  const autoStart =
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('autostart') === '1';

  const [phase, setPhase] = useState<GamePhase>(autoStart ? 'playing' : 'title');
  const [world, setWorld] = useState<WorldState>(() => savedOnBoot.current || createInitialWorldState());
  const [perspective, setPerspective] = useState<PerspectiveMode>('third');
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [ledgerTab, setLedgerTab] = useState<LedgerTab>('estate');
  const [buildModeKind, setBuildModeKind] = useState<StructureKind | null>(null);
  const [muted, setMuted] = useState(false);
  const [toastText, setToastText] = useState<string | null>(null);

  // Co-op multiplayer state
  const [coopRoomId, setCoopRoomId] = useState('Valmont-Commons');
  const [coopConnected, setCoopConnected] = useState(false);
  const [peers, setPeers] = useState<CoopPeer[]>([]);
  const [chatMessages, setChatMessages] = useState<CoopChatMessage[]>([]);
  const coopClientRef = useRef<CoopRealmClient | null>(null);

  const [hud, setHud] = useState<LiveHudSnapshot>({
    x: 0,
    z: 6,
    heading: Math.PI,
    biome: 'meadowlands',
    biomeName: 'Verdant Meadowlands',
    nearestKingdomName: 'Kingdom of Valmont',
    mounted: false,
    mountName: null,
    mountSpeed: 0,
    perspective: 'third',
    interactPrompt: null,
    buildPreviewKind: null,
  });

  const mountTriggerRef = useRef<(() => void) | null>(null);
  const interactTriggerRef = useRef<(() => void) | null>(null);
  const swingTriggerRef = useRef<(() => void) | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastText(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastText(null), 3200);
  }, []);

  // Mirror game state to document.body.dataset.state
  useEffect(() => {
    document.body.dataset.state = phase;
  }, [phase]);

  // Persist estate & dynasty to localStorage periodically and on key state changes
  useEffect(() => {
    try {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(world));
    } catch {
      // ignore quota errors
    }
  }, [world]);

  // Real-time WebSocket Co-op connection lifecycle
  useEffect(() => {
    const client = new CoopRealmClient({
      onStatusChange: (connected, roomId) => {
        setCoopConnected(connected);
        setCoopRoomId(roomId);
      },
      onPeersChange: (nextPeers) => setPeers(nextPeers),
      onChatMessage: (msgs) => setChatMessages(msgs),
      onSharedStructure: (st: PlacedStructure) => {
        setWorld((prev) => {
          if (prev.structures.some((s) => s.id === st.id)) return prev;
          return { ...prev, structures: [...prev.structures, st] };
        });
      },
      onWeatherSync: (weather, timeOfDay) => {
        setWorld((prev) => ({ ...prev, weather, timeOfDay }));
      },
    });
    coopClientRef.current = client;
    return () => {
      client.disconnect();
    };
  }, []);

  const connectCoop = useCallback(
    (roomId: string, state: WorldState) => {
      coopClientRef.current?.connect(roomId, {
        name: state.knight.name,
        pledgedKingdomId: state.knight.pledgedKingdomId,
        primaryColor: state.knight.primaryColor,
        secondaryColor: state.knight.secondaryColor,
        rank: state.knight.rank,
        x: 0,
        y: 0,
        z: 6,
        rotation: Math.PI,
        mounted: false,
      });
    },
    []
  );

  useEffect(() => {
    if (phase === 'playing') {
      connectCoop(coopRoomId, world);
    }
  }, [phase]);

  // Gentle 1 Hz world simulation tick (day/night, weather, crop growth, livestock yields, gentle survival needs)
  useEffect(() => {
    if (phase !== 'playing') return;
    const id = window.setInterval(() => {
      setWorld((prev) => {
        const nearBrazier = prev.structures.some(
          (s) => (s.kind === 'brazier' || s.kind === 'forge' || s.kind === 'manor_hall') && Math.hypot(s.x - hud.x, s.z - hud.z) < 11
        );
        return stepWorldSimulation(prev, 1.0, nearBrazier);
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase, hud.x, hud.z]);

  // Global keyboard shortcuts (Title Enter/Space, Tab Ledger, B Build, M Mute, Esc Pause)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (phase === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur?.();
        setPhase('playing');
        return;
      }

      if (e.code === 'Tab' && phase === 'playing') {
        e.preventDefault();
        setLedgerOpen((o) => !o);
        return;
      }

      if (e.code === 'KeyB' && phase === 'playing') {
        e.preventDefault();
        setLedgerTab('estate');
        setLedgerOpen(true);
        return;
      }

      if (e.code === 'KeyM') {
        setMuted((prev) => {
          const next = !prev;
          medievalAudio.setMuted(next);
          return next;
        });
        return;
      }

      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (ledgerOpen) {
          setLedgerOpen(false);
        } else if (buildModeKind) {
          setBuildModeKind(null);
        } else if (phase === 'playing') {
          setPhase('paused');
        } else if (phase === 'paused') {
          setPhase('playing');
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, ledgerOpen, buildModeKind]);

  // Action Handlers
  const handleStartNew = (knightName: string, kingdomId: string, roomId: string) => {
    const fresh = createInitialWorldState(knightName, kingdomId);
    setWorld(fresh);
    setCoopRoomId(roomId);
    setPhase('playing');
    (document.activeElement as HTMLElement | null)?.blur?.();
    medievalAudio.playHornFanfare();
    connectCoop(roomId, fresh);
    showToast(`Entered the Realm as ${knightName}`);
  };

  const handleContinue = (roomId: string) => {
    setCoopRoomId(roomId);
    setPhase('playing');
    (document.activeElement as HTMLElement | null)?.blur?.();
    connectCoop(roomId, world);
    showToast(`Returned to ${world.dynasty.houseName}`);
  };

  const handleGatherResource = useCallback(
    (resource: ResourceId, amount: number, label: string) => {
      setWorld((prev) => {
        const mult = prev.knight.unlockedSkills.includes('stew_3') ? 1.25 : 1;
        const gained = Math.max(1, Math.round(amount * mult));
        return grantXpAndRenown(
          {
            ...prev,
            inventory: { ...prev.inventory, [resource]: (prev.inventory[resource] || 0) + gained },
          },
          12,
          2
        );
      });
      showToast(label);
    },
    [showToast]
  );

  const handleHarvestPlot = useCallback(
    (plotId: string) => {
      setWorld((prev) => {
        const res = harvestCropPlot(prev, plotId);
        if (res.error) {
          showToast(res.error);
          return prev;
        }
        showToast(`Harvested +${res.harvested} crops into your estate granary.`);
        return res.state;
      });
    },
    [showToast]
  );

  const handleWaterPlot = useCallback(
    (plotId: string) => {
      setWorld((prev) => ({
        ...prev,
        farmPlots: prev.farmPlots.map((p) => (p.id === plotId ? { ...p, watered: true } : p)),
      }));
      showToast('Watered crop plot for faster growth.');
    },
    [showToast]
  );

  const handleDrinkWell = useCallback(() => {
    setWorld((prev) => ({
      ...prev,
      knight: { ...prev.knight, thirst: 100, stamina: prev.knight.maxStamina },
    }));
    showToast('Drank cool spring water from the well.');
  }, [showToast]);

  const handlePlaceStructure = useCallback(
    (kind: StructureKind, x: number, z: number, rotation: number) => {
      setWorld((prev) => {
        const res = placeEstateStructure(prev, kind, x, z, rotation);
        if (res.error) {
          showToast(res.error);
          return prev;
        }
        const placed = res.state.structures[res.state.structures.length - 1];
        if (placed) {
          coopClientRef.current?.sendStructure(placed);
        }
        medievalAudio.playForgeHammer();
        showToast('Constructed new estate structure!');
        setBuildModeKind(null);
        return res.state;
      });
    },
    [showToast]
  );

  const handleSiegeProgress = useCallback(
    (delta: { alliedLost: number; enemyLost: number; gateDamage: number }) => {
      setWorld((prev) => {
        if (!prev.siege || !prev.siege.active || prev.siege.outcome !== 'ongoing') return prev;
        const enemyRemaining = Math.max(0, prev.siege.enemyRemaining - delta.enemyLost);
        const alliedRemaining = Math.max(1, prev.siege.alliedRemaining - delta.alliedLost);
        const gateIntegrity = Math.max(0, prev.siege.gateIntegrity - delta.gateDamage);

        if (enemyRemaining === 0 || gateIntegrity === 0) {
          medievalAudio.playHornFanfare();
          showToast(`Victory! Breached the border keep of ${prev.siege.targetKingdomName}!`);
          const rewarded = grantXpAndRenown(
            {
              ...prev,
              knight: { ...prev.knight, gold: prev.knight.gold + 180 },
              siege: {
                ...prev.siege,
                enemyRemaining: 0,
                alliedRemaining,
                gateIntegrity: 0,
                outcome: 'victory',
              },
              chronicle: [
                {
                  id: `siege_win_${Date.now()}`,
                  day: prev.day,
                  text: `Led your retinue to siege victory against ${prev.siege.targetKingdomName} (+180 Silver).`,
                },
                ...prev.chronicle.slice(0, 18),
              ],
            },
            140,
            115
          );
          return rewarded;
        }

        return {
          ...prev,
          siege: {
            ...prev.siege,
            enemyRemaining,
            alliedRemaining,
            gateIntegrity,
          },
        };
      });
    },
    [showToast]
  );

  const handlePlayerMoveSync = useCallback(
    (pos: { x: number; y: number; z: number; rotation: number; mounted: boolean }) => {
      coopClientRef.current?.sendMove({
        ...pos,
        name: world.knight.name,
        primaryColor: world.knight.primaryColor,
        secondaryColor: world.knight.secondaryColor,
      });
    },
    [world.knight.name, world.knight.primaryColor, world.knight.secondaryColor]
  );

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#12100d]">
      {/* Isolated Full-Bleed Three.js 3D Viewport */}
      <WorldCanvas
        phase={phase}
        world={world}
        perspective={perspective}
        buildModeKind={buildModeKind}
        ledgerOpen={ledgerOpen}
        peers={peers}
        onHudUpdate={setHud}
        onGatherResource={handleGatherResource}
        onHarvestPlot={handleHarvestPlot}
        onWaterPlot={handleWaterPlot}
        onDrinkWell={handleDrinkWell}
        onPlaceStructure={handlePlaceStructure}
        onCancelBuild={() => setBuildModeKind(null)}
        onSiegeProgress={handleSiegeProgress}
        onTogglePerspective={() => setPerspective((p) => (p === 'third' ? 'first' : 'third'))}
        onPlayerMoveSync={handlePlayerMoveSync}
        mountTriggerRef={mountTriggerRef}
        interactTriggerRef={interactTriggerRef}
        swingTriggerRef={swingTriggerRef}
      />

      {/* Title Screen */}
      {phase === 'title' && (
        <TitleScreen
          hasSavedEstate={Boolean(savedOnBoot.current)}
          defaultKnightName={world.knight.name}
          defaultKingdomId={world.knight.pledgedKingdomId}
          defaultRoomId={coopRoomId}
          onStartNew={handleStartNew}
          onContinue={handleContinue}
        />
      )}

      {/* Playing HUD */}
      {phase === 'playing' && (
        <GameHud
          world={world}
          hud={hud}
          peers={peers}
          coopConnected={coopConnected}
          muted={muted}
          toastText={toastText}
          buildModeKind={buildModeKind}
          onTogglePerspective={() => setPerspective((p) => (p === 'third' ? 'first' : 'third'))}
          onToggleMount={() => mountTriggerRef.current?.()}
          onTriggerInteract={() => interactTriggerRef.current?.()}
          onTriggerSwing={() => swingTriggerRef.current?.()}
          onOpenLedger={(tab) => {
            setLedgerTab(tab);
            setLedgerOpen(true);
          }}
          onToggleMute={() => {
            setMuted((m) => {
              const next = !m;
              medievalAudio.setMuted(next);
              return next;
            });
          }}
          onPause={() => setPhase('paused')}
          onSetSiegeOrder={(order: TacticalOrder) => {
            setWorld((prev) => setSiegeOrder(prev, order));
            showToast(`Retinue Order: ${order.toUpperCase()}`);
          }}
          onRetreatSiege={() => {
            setWorld((prev) => ({ ...prev, siege: null }));
            showToast('Returned safely to your estate.');
          }}
          onCancelBuild={() => setBuildModeKind(null)}
        />
      )}

      {/* Siege Victory Modal */}
      {phase === 'playing' && world.siege && world.siege.outcome === 'victory' && !ledgerOpen && (
        <div role="dialog" aria-label="Siege Victory" className="fixed inset-0 z-30 flex items-center justify-center bg-[#0c0a08]/75 p-4">
          <div className="w-full max-w-md rounded border border-[#d4af57]/70 bg-[#17130f] p-6 text-center space-y-4">
            <h2 className="font-display text-2xl text-[#f2cf72]">Fortress Breached</h2>
            <p className="text-sm text-[#d6c8ad]">
              Your banner flies above the border keep of {world.siege.targetKingdomName}. You earned 180 Silver and 115 Renown toward your next feudal title.
            </p>
            <div className="grid grid-cols-2 gap-3 text-xs font-mono-num py-2 border-y border-[#b4935a]/25">
              <div>
                <div className="text-[#a99b80]">Allies Standing</div>
                <div className="text-base text-[#f4ead5] mt-0.5">{world.siege.alliedRemaining}/{world.siege.alliedTotal}</div>
              </div>
              <div>
                <div className="text-[#a99b80]">Renown</div>
                <div className="text-base text-[#d6b162] mt-0.5">{Math.round(world.knight.renown)}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setWorld((prev) => ({ ...prev, siege: null }))}
              className="w-full py-2.5 rounded bg-[#9b7434] hover:bg-[#b0863e] text-[#14100b] font-semibold cursor-pointer"
            >
              Return in Triumph to Estate
            </button>
          </div>
        </div>
      )}

      {/* Tabbed Medieval Realm Ledger */}
      {phase === 'playing' && ledgerOpen && (
        <RealmLedger
          world={world}
          activeTab={ledgerTab}
          onSelectTab={setLedgerTab}
          onClose={() => setLedgerOpen(false)}
          onEnterBuildMode={(kind) => {
            setBuildModeKind(kind);
            setLedgerOpen(false);
            showToast('Move to position your structure, then Click or press Enter to build.');
          }}
          onPlantCrop={(plotId: string, crop: CropKind) => {
            const res = plantCropOnPlot(world, plotId, crop);
            if (res.error) showToast(res.error);
            else {
              setWorld(res.state);
              showToast(`Sowed ${crop}.`);
            }
          }}
          onHarvestCrop={handleHarvestPlot}
          onAddPlot={() => {
            const offset = world.farmPlots.length;
            const res = addNewFarmPlot(world, 10 + (offset % 4) * 4.5, 3 + Math.floor(offset / 4) * 4.5);
            if (res.error) showToast(res.error);
            else {
              setWorld(res.state);
              showToast('Plowed a new tilled farm plot on your estate.');
            }
          }}
          onBuyAnimal={(kind: AnimalKind, name: string) => {
            const res = purchaseAnimal(world, kind, name);
            if (res.error) showToast(res.error);
            else {
              setWorld(res.state);
              medievalAudio.playCoinChime();
              showToast(`Welcomed a new ${kind} to your estate!`);
            }
          }}
          onCraftRecipe={(recipeId: string) => {
            const res = craftStandardRecipe(world, recipeId);
            if (res.error) showToast(res.error);
            else {
              setWorld(res.state);
              medievalAudio.playForgeHammer();
              showToast('Crafted goods added to storehouse.');
            }
          }}
          onForgeWeapon={(arch: WeaponArchetype, mat: MetallurgyTier, name: string, pommel: string) => {
            const res = forgeCustomWeapon(world, arch, mat, name, pommel);
            if (res.error) showToast(res.error);
            else {
              setWorld(res.state);
              medievalAudio.playForgeHammer();
              showToast(`Forged & equipped ${res.weapon?.name}!`);
            }
          }}
          onForgeArmor={(tier: ArmorTier, helm: HelmStyle, name: string) => {
            const res = forgeCustomArmor(world, tier, helm, name);
            if (res.error) showToast(res.error);
            else {
              setWorld(res.state);
              medievalAudio.playForgeHammer();
              showToast(`Forged & fitted ${res.armor?.name}!`);
            }
          }}
          onEquipWeapon={(id) => {
            const w = world.knight.weapons.find((x) => x.id === id);
            if (w) {
              setWorld((prev) => ({ ...prev, knight: { ...prev.knight, equippedWeapon: w } }));
              showToast(`Equipped ${w.name}.`);
            }
          }}
          onEquipArmor={(id) => {
            const a = world.knight.armors.find((x) => x.id === id);
            if (a) {
              setWorld((prev) => ({ ...prev, knight: { ...prev.knight, equippedArmor: a } }));
              showToast(`Equipped ${a.name}.`);
            }
          }}
          onEatProvision={(resId) => {
            const res = eatProvision(world, resId);
            if (res.error) showToast(res.error);
            else {
              setWorld(res.state);
              showToast('Refreshed at the estate larder.');
            }
          }}
          onTrade={(kingdomId, resource, mode) => {
            const res = executeTrade(world, kingdomId, resource, mode, 1);
            if (res.error) showToast(res.error);
            else {
              setWorld(res.state);
              medievalAudio.playCoinChime();
            }
          }}
          onDiplomacy={(kingdomId, action) => {
            const res = performDiplomacy(world, kingdomId, action);
            if (res.error) showToast(res.error);
            else {
              setWorld(res.state);
              medievalAudio.playHornFanfare();
              showToast(`Diplomatic action (${action}) completed.`);
            }
          }}
          onRecruitTroop={(troop: TroopType) => {
            const res = recruitTroop(world, troop);
            if (res.error) showToast(res.error);
            else {
              setWorld(res.state);
              medievalAudio.playCoinChime();
            }
          }}
          onLaunchSiege={(kingdomId) => {
            const res = startSiegeCampaign(world, kingdomId);
            if (res.error) showToast(res.error);
            else {
              setWorld(res.state);
              setLedgerOpen(false);
              medievalAudio.playHornFanfare();
              showToast('Sound the horns! Lead your retinue into the siege.');
            }
          }}
          onUnlockSkill={(skillId) => {
            const res = unlockSkillNode(world, skillId);
            if (res.error) showToast(res.error);
            else {
              setWorld(res.state);
              showToast('Mastered new knightly discipline!');
            }
          }}
          onPromoteRank={() => {
            const res = promoteFeudalRank(world);
            if (res.error) showToast(res.error);
            else {
              setWorld(res.state);
              medievalAudio.playHornFanfare();
              showToast('Royal Charter granted! You have ascended in feudal rank.');
            }
          }}
          onUpdateKnightStyle={(name, primary, secondary) => {
            setWorld((prev) => ({
              ...prev,
              knight: {
                ...prev.knight,
                name: name.trim() || prev.knight.name,
                primaryColor: primary,
                secondaryColor: secondary,
              },
            }));
            showToast('Updated your knight name and house heraldry.');
          }}
          onSetWeather={(weather: WeatherType) => {
            setWorld((prev) => ({ ...prev, weather, weatherTimer: 90 }));
            coopClientRef.current?.sendWeather(weather, world.timeOfDay);
            showToast(`Weather shifted to ${weather}.`);
          }}
          onCourtAction={(nobleId, action) => {
            const res = courtNobleAction(world, nobleId, action);
            if (res.error) showToast(res.error);
            else {
              setWorld(res.state);
              medievalAudio.playHornFanfare();
              showToast(action === 'propose' ? 'Marriage alliance sealed!' : 'Courtship affinity increased.');
            }
          }}
          coopRoomId={coopRoomId}
          coopConnected={coopConnected}
          peers={peers}
          chatMessages={chatMessages}
          onJoinCoopRoom={(roomId) => {
            const clean = roomId.trim() || 'Valmont-Commons';
            setCoopRoomId(clean);
            connectCoop(clean, world);
            showToast(`Joined co-op realm "${clean}".`);
          }}
          onSendChat={(text) => coopClientRef.current?.sendChat(text)}
        />
      )}

      {/* Pause Modal */}
      {phase === 'paused' && (
        <div role="dialog" aria-label="Game Paused" className="fixed inset-0 z-30 flex items-center justify-center bg-[#0c0a08]/75 p-4">
          <div className="w-full max-w-sm rounded border border-[#b4935a]/60 bg-[#17130f] p-6 space-y-4">
            <h2 className="font-display text-2xl text-[#f5ebd6] text-center">Estate Paused</h2>
            <div className="grid grid-cols-3 gap-2 text-center text-xs font-mono-num py-2 border-y border-[#b4935a]/20">
              <div>
                <div className="text-[#a99b80]">Day</div>
                <div className="text-sm text-[#f4ead5]">{world.day}</div>
              </div>
              <div>
                <div className="text-[#a99b80]">Silver</div>
                <div className="text-sm text-[#d6b162]">{Math.round(world.knight.gold)}</div>
              </div>
              <div>
                <div className="text-[#a99b80]">Renown</div>
                <div className="text-sm text-[#f4ead5]">{Math.round(world.knight.renown)}</div>
              </div>
            </div>
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => setPhase('playing')}
                className="w-full py-2.5 rounded bg-[#9b7434] hover:bg-[#b0863e] text-[#14100b] font-semibold cursor-pointer"
              >
                Resume Estate
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    window.localStorage.setItem(SAVE_KEY, JSON.stringify(world));
                    showToast('Estate progress saved.');
                  } catch {
                    // ignore
                  }
                  setPhase('playing');
                }}
                className="w-full py-2.5 rounded border border-[#b4935a]/45 bg-[#241e17] hover:bg-[#332b20] text-[#efe3ca] text-sm cursor-pointer"
              >
                Save Estate
              </button>
              <button
                type="button"
                onClick={() => {
                  setLedgerOpen(false);
                  setBuildModeKind(null);
                  setPhase('title');
                }}
                className="w-full py-2.5 rounded border border-[#b4935a]/30 bg-[#1c1712] hover:bg-[#2a231a] text-[#cbbca0] text-sm cursor-pointer"
              >
                Return to Title
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
