import React, { useState } from 'react';
import { X } from 'lucide-react';
import {
  AnimalKind,
  ArmorTier,
  CoopChatMessage,
  CoopPeer,
  CropKind,
  HelmStyle,
  LedgerTab,
  MetallurgyTier,
  ResourceId,
  StructureKind,
  TroopType,
  WeaponArchetype,
  WeatherType,
  WorldState,
} from '../game/types';
import {
  ANIMAL_CATALOG,
  ARMOR_TIERS,
  BIOME_LABELS,
  CRAFT_RECIPES,
  CROP_DEFS,
  FEUDAL_RANKS,
  HELM_STYLES,
  METALLURGY_TIERS,
  RESOURCE_META,
  SKILL_TREE,
  STRUCTURE_BLUEPRINTS,
  TROOP_COSTS,
  WEAPON_ARCHETYPES,
} from '../game/worldData';
import { getNextRankDef, getRankDef, getTotalRetinueCount, getTradePrice } from '../game/rules';

interface RealmLedgerProps {
  world: WorldState;
  activeTab: LedgerTab;
  onSelectTab: (tab: LedgerTab) => void;
  onClose: () => void;
  onEnterBuildMode: (kind: StructureKind) => void;
  onPlantCrop: (plotId: string, crop: CropKind) => void;
  onHarvestCrop: (plotId: string) => void;
  onAddPlot: () => void;
  onBuyAnimal: (kind: AnimalKind, name: string) => void;
  onCraftRecipe: (recipeId: string) => void;
  onForgeWeapon: (arch: WeaponArchetype, mat: MetallurgyTier, name: string, pommel: string) => void;
  onForgeArmor: (tier: ArmorTier, helm: HelmStyle, name: string) => void;
  onEquipWeapon: (id: string) => void;
  onEquipArmor: (id: string) => void;
  onEatProvision: (res: ResourceId) => void;
  onTrade: (kingdomId: string, resource: ResourceId, mode: 'buy' | 'sell') => void;
  onDiplomacy: (kingdomId: string, action: 'envoy' | 'gift' | 'alliance' | 'peace' | 'pledge') => void;
  onRecruitTroop: (troop: TroopType) => void;
  onLaunchSiege: (kingdomId: string) => void;
  onUnlockSkill: (skillId: string) => void;
  onPromoteRank: () => void;
  onUpdateKnightStyle: (name: string, primary: string, secondary: string) => void;
  onSetWeather: (weather: WeatherType) => void;
  onCourtAction: (nobleId: string, action: 'gift' | 'feast' | 'propose') => void;
  coopRoomId: string;
  coopConnected: boolean;
  peers: CoopPeer[];
  chatMessages: CoopChatMessage[];
  onJoinCoopRoom: (roomId: string) => void;
  onSendChat: (text: string) => void;
}

const TABS: { id: LedgerTab; label: string }[] = [
  { id: 'estate', label: 'Estate & Farming' },
  { id: 'forge', label: 'Forge & Crafting' },
  { id: 'kingdoms', label: '10 Kingdoms & Trade' },
  { id: 'war', label: 'War & Siege' },
  { id: 'knight', label: 'Knight & Skills' },
  { id: 'dynasty', label: 'Dynasty & Court' },
  { id: 'coop', label: 'Co-op Realm' },
];

const TRADE_GOODS: ResourceId[] = [
  'timber',
  'stone',
  'iron_ore',
  'iron_ingot',
  'steel_ingot',
  'wheat',
  'barley',
  'flax',
  'herbs',
  'wool',
  'leather',
  'bread',
  'cheese',
  'salt',
  'linen',
  'ale',
];

export const RealmLedger: React.FC<RealmLedgerProps> = ({
  world,
  activeTab,
  onSelectTab,
  onClose,
  onEnterBuildMode,
  onPlantCrop,
  onHarvestCrop,
  onAddPlot,
  onBuyAnimal,
  onCraftRecipe,
  onForgeWeapon,
  onForgeArmor,
  onEquipWeapon,
  onEquipArmor,
  onEatProvision,
  onTrade,
  onDiplomacy,
  onRecruitTroop,
  onLaunchSiege,
  onUnlockSkill,
  onPromoteRank,
  onUpdateKnightStyle,
  onSetWeather,
  onCourtAction,
  coopRoomId,
  coopConnected,
  peers,
  chatMessages,
  onJoinCoopRoom,
  onSendChat,
}) => {
  // Local form state for forging, animals, kingdoms, knight style, and co-op chat
  const [selectedKingdomId, setSelectedKingdomId] = useState<string>(world.kingdoms[0].id);
  const [weaponArch, setWeaponArch] = useState<WeaponArchetype>('longsword');
  const [weaponMat, setWeaponMat] = useState<MetallurgyTier>('tempered_steel');
  const [weaponName, setWeaponName] = useState('');
  const [pommelColor, setPommelColor] = useState('#d4af57');
  const [armorTier, setArmorTier] = useState<ArmorTier>('brigandine');
  const [helmStyle, setHelmStyle] = useState<HelmStyle>('barbute');
  const [armorName, setArmorName] = useState('');
  const [animalName, setAnimalName] = useState('');
  const [editKnightName, setEditKnightName] = useState(world.knight.name);
  const [editPrimary, setEditPrimary] = useState(world.knight.primaryColor);
  const [editSecondary, setEditSecondary] = useState(world.knight.secondaryColor);
  const [roomInput, setRoomInput] = useState(coopRoomId);
  const [chatInput, setChatInput] = useState('');

  const rank = getRankDef(world);
  const nextRank = getNextRankDef(world);
  const selectedKingdom = world.kingdoms.find((k) => k.id === selectedKingdomId) || world.kingdoms[0];
  const totalTroops = getTotalRetinueCount(world);
  const spouse = world.nobles.find((n) => n.id === world.dynasty.spouseId) || null;

  return (
    <div
      role="dialog"
      aria-label="Realm Ledger"
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#0c0a08]/75 p-4 md:p-6"
    >
      <div className="w-full max-w-6xl h-[86vh] rounded border border-[#b4935a]/60 bg-[#17130f] text-[#f2e8d4] flex flex-col overflow-hidden">
        {/* Top Ledger Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-[#b4935a]/30 bg-[#1e1913]">
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <h2 className="font-display text-lg font-semibold text-[#f5ebd6]">
              Realm Ledger · {world.knight.name}
            </h2>
            <span className="text-xs text-[#cbb893] font-mono-num">
              {rank.title} · {Math.round(world.knight.gold)} Silver · {Math.round(world.knight.renown)} Renown · Day {world.day}
            </span>
          </div>
          <button
            type="button"
            aria-label="Close Realm Ledger"
            onClick={onClose}
            className="p-1.5 rounded border border-[#b4935a]/35 bg-[#262018] hover:bg-[#352c21] text-[#efe3ca] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Ledger Sections"
          className="flex items-center gap-1 px-4 py-2 border-b border-[#b4935a]/25 bg-[#14110d] overflow-x-auto"
        >
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activeTab === t.id}
              onClick={() => onSelectTab(t.id)}
              className={`px-3.5 py-2 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeTab === t.id
                  ? 'bg-[#9b7434] text-[#14100b] font-semibold'
                  : 'text-[#cbbca0] hover:bg-[#241e17] hover:text-[#f5ebd6]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Compact Storehouse Summary Strip */}
        <div className="px-5 py-2 border-b border-[#b4935a]/20 bg-[#120f0b] text-[11px] text-[#c7b799] flex flex-wrap gap-x-4 gap-y-1 font-mono-num">
          <span>Timber: {world.inventory.timber}</span>
          <span>Stone: {world.inventory.stone}</span>
          <span>Iron Ore: {world.inventory.iron_ore}</span>
          <span>Iron Ingot: {world.inventory.iron_ingot}</span>
          <span>Steel: {world.inventory.steel_ingot}</span>
          <span>Wheat: {world.inventory.wheat}</span>
          <span>Bread: {world.inventory.bread}</span>
          <span>Linen: {world.inventory.linen}</span>
          <span>Leather: {world.inventory.leather}</span>
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto ledger-scroll p-5">
          {/* 1. ESTATE & FARMING */}
          {activeTab === 'estate' && (
            <div className="space-y-8">
              {/* Estate Construction & Decorations */}
              <section>
                <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
                  <h3 className="font-display text-base text-[#ebd6aa]">
                    Estate Buildings &amp; Decorations ({world.structures.length}/{rank.maxStructures})
                  </h3>
                  <span className="text-xs text-[#b5a587]">
                    Charter Radius: {rank.estateRadius}m · Select a blueprint to place live in the 3D world
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {STRUCTURE_BLUEPRINTS.map((bp) => {
                    const costStr = [
                      `${bp.goldCost} Ag`,
                      ...Object.entries(bp.cost).map(([r, amt]) => `${amt} ${RESOURCE_META[r as ResourceId].name}`),
                    ].join(' · ');
                    return (
                      <div
                        key={bp.kind}
                        className="rounded border border-[#b4935a]/25 bg-[#1d1812] p-3.5 flex flex-col justify-between gap-2.5"
                      >
                        <div>
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-semibold text-sm text-[#f4ead5]">{bp.name}</span>
                            <span className="text-[11px] text-[#c4a76a] capitalize">{bp.category}</span>
                          </div>
                          <p className="mt-1 text-xs text-[#b5a587] leading-relaxed">{bp.description}</p>
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#b4935a]/15">
                          <span className="text-[11px] text-[#cbbca0] font-mono-num">{costStr}</span>
                          <button
                            type="button"
                            onClick={() => onEnterBuildMode(bp.kind)}
                            className="px-3 py-1.5 rounded border border-[#d4af57]/60 bg-[#8d682d] hover:bg-[#a67c36] text-[#14100b] text-xs font-semibold whitespace-nowrap cursor-pointer"
                          >
                            Place in 3D
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Tilled Farm Plots */}
              <section>
                <div className="flex items-center justify-between gap-3 mb-3">
                  <h3 className="font-display text-base text-[#ebd6aa]">
                    Tilled Crop Plots ({world.farmPlots.length}/16)
                  </h3>
                  <button
                    type="button"
                    onClick={onAddPlot}
                    className="px-3 py-1.5 rounded border border-[#b4935a]/50 bg-[#251f17] hover:bg-[#342c20] text-xs text-[#f2e8d4] cursor-pointer"
                  >
                    Plow New Plot (2 Timber)
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                  {world.farmPlots.map((plot, idx) => (
                    <div key={plot.id} className="rounded border border-[#b4935a]/25 bg-[#1d1812] p-3 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[#f0e5ce]">Plot {idx + 1}</span>
                        <span className="text-[#b5a587] font-mono-num">
                          {plot.crop ? `${Math.round(plot.progress * 100)}%` : 'Fallow'}
                        </span>
                      </div>
                      {plot.crop ? (
                        <>
                          <div className="text-xs text-[#d6c8ad]">
                            {CROP_DEFS[plot.crop].name} · {plot.watered ? 'Watered' : 'Dry'}
                          </div>
                          <div className="h-1.5 bg-[#2d251b] rounded-sm overflow-hidden">
                            <div
                              className="h-full bg-[#87a84d]"
                              style={{ width: `${Math.round(plot.progress * 100)}%` }}
                            />
                          </div>
                          {plot.progress >= 1 ? (
                            <button
                              type="button"
                              onClick={() => onHarvestCrop(plot.id)}
                              className="w-full py-1.5 rounded bg-[#8d682d] hover:bg-[#a67c36] text-[#14100b] text-xs font-semibold cursor-pointer"
                            >
                              Harvest Crop
                            </button>
                          ) : (
                            <div className="text-[11px] text-[#9f9177]">
                              Maturing naturally (rain accelerates growth)
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="grid grid-cols-2 gap-1.5 pt-1">
                          {(Object.keys(CROP_DEFS) as CropKind[]).map((ck) => (
                            <button
                              key={ck}
                              type="button"
                              onClick={() => onPlantCrop(plot.id, ck)}
                              className="px-2 py-1 rounded border border-[#b4935a]/30 bg-[#262018] hover:bg-[#352d21] text-[11px] text-[#efe3ca] cursor-pointer"
                            >
                              Sow {ck} ({CROP_DEFS[ck].seedCost}Ag)
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>

              {/* Livestock & War Horses */}
              <section>
                <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                  <h3 className="font-display text-base text-[#ebd6aa]">
                    Livestock &amp; War Horses ({world.animals.length} on Estate)
                  </h3>
                  <div className="flex items-center gap-2">
                    <label htmlFor="animal-name-input" className="text-xs text-[#cbb893]">
                      Name:
                    </label>
                    <input
                      id="animal-name-input"
                      type="text"
                      value={animalName}
                      onChange={(e) => setAnimalName(e.target.value)}
                      placeholder="Optional steed/animal name"
                      className="rounded border border-[#b4935a]/35 bg-[#221d16] px-2.5 py-1 text-xs text-[#f4ead5]"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {(Object.keys(ANIMAL_CATALOG) as AnimalKind[]).map((ak) => {
                    const spec = ANIMAL_CATALOG[ak];
                    return (
                      <div key={ak} className="rounded border border-[#b4935a]/25 bg-[#1d1812] p-3.5 flex flex-col justify-between gap-2">
                        <div>
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-semibold text-sm text-[#f4ead5]">{spec.name}</span>
                            <span className="text-[11px] text-[#c4a76a]">
                              {spec.isMount ? 'Rideable Mount' : 'Farm Livestock'}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-[#b5a587]">{spec.description}</p>
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-[#b4935a]/15 text-xs">
                          <span className="font-mono-num text-[#cbbca0]">
                            {spec.goldCost} Ag · {spec.feedCost} Wheat
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              onBuyAnimal(ak, animalName);
                              setAnimalName('');
                            }}
                            className="px-3 py-1 rounded border border-[#d4af57]/55 bg-[#2b2319] hover:bg-[#3a2f21] text-[#f4ead5] cursor-pointer"
                          >
                            Acquire
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          )}

          {/* 2. FORGE & CRAFTING */}
          {activeTab === 'forge' && (
            <div className="space-y-8">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Custom Weapon Forge */}
                <section className="rounded border border-[#b4935a]/30 bg-[#1c1712] p-4 space-y-3.5">
                  <h3 className="font-display text-base text-[#ebd6aa]">Custom Weapon Smithy</h3>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <label htmlFor="weapon-arch-select" className="block text-[#cbb893] mb-1">
                        Weapon Archetype
                      </label>
                      <select
                        id="weapon-arch-select"
                        value={weaponArch}
                        onChange={(e) => setWeaponArch(e.target.value as WeaponArchetype)}
                        className="w-full rounded border border-[#b4935a]/35 bg-[#251f18] px-2.5 py-2 text-[#f4ead5]"
                      >
                        {(Object.keys(WEAPON_ARCHETYPES) as WeaponArchetype[]).map((w) => (
                          <option key={w} value={w}>
                            {WEAPON_ARCHETYPES[w].name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="weapon-mat-select" className="block text-[#cbb893] mb-1">
                        Metallurgy
                      </label>
                      <select
                        id="weapon-mat-select"
                        value={weaponMat}
                        onChange={(e) => setWeaponMat(e.target.value as MetallurgyTier)}
                        className="w-full rounded border border-[#b4935a]/35 bg-[#251f18] px-2.5 py-2 text-[#f4ead5]"
                      >
                        {(Object.keys(METALLURGY_TIERS) as MetallurgyTier[]).map((m) => (
                          <option key={m} value={m}>
                            {METALLURGY_TIERS[m].name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-3 text-xs">
                    <div className="col-span-2">
                      <label htmlFor="weapon-name-input" className="block text-[#cbb893] mb-1">
                        Blade Inscription / Name
                      </label>
                      <input
                        id="weapon-name-input"
                        type="text"
                        value={weaponName}
                        onChange={(e) => setWeaponName(e.target.value)}
                        placeholder="e.g. Dawnbreaker Longsword"
                        className="w-full rounded border border-[#b4935a]/35 bg-[#251f18] px-2.5 py-2 text-[#f4ead5]"
                      />
                    </div>
                    <div>
                      <label htmlFor="pommel-color-input" className="block text-[#cbb893] mb-1">
                        Pommel Finish
                      </label>
                      <input
                        id="pommel-color-input"
                        type="color"
                        value={pommelColor}
                        onChange={(e) => setPommelColor(e.target.value)}
                        className="w-full h-9 rounded border border-[#b4935a]/35 bg-[#251f18] p-0.5 cursor-pointer"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-[#b4935a]/20 text-xs">
                    <span className="font-mono-num text-[#cbbca0]">
                      Cost: {WEAPON_ARCHETYPES[weaponArch].metalCost} {RESOURCE_META[METALLURGY_TIERS[weaponMat].resource].name} · {WEAPON_ARCHETYPES[weaponArch].timberCost} Timber · {METALLURGY_TIERS[weaponMat].goldCost} Ag
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onForgeWeapon(weaponArch, weaponMat, weaponName, pommelColor);
                        setWeaponName('');
                      }}
                      className="px-4 py-2 rounded bg-[#9b7434] hover:bg-[#b0863e] text-[#14100b] font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Forge Weapon
                    </button>
                  </div>
                  {/* Armory list */}
                  <div className="pt-2 space-y-1.5">
                    <div className="text-[11px] text-[#a99b80]">Your Weapons (updates 3D knight immediately):</div>
                    {world.knight.weapons.map((w) => (
                      <div key={w.id} className="flex items-center justify-between text-xs py-1 border-b border-[#b4935a]/10">
                        <span>
                          {w.name} <span className="text-[#b5a587] font-mono-num">({w.damage} Strike)</span>
                        </span>
                        {world.knight.equippedWeapon.id === w.id ? (
                          <span className="text-[#d6b162] font-medium">Equipped</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onEquipWeapon(w.id)}
                            className="px-2 py-0.5 rounded border border-[#b4935a]/40 hover:bg-[#2a231a] cursor-pointer"
                          >
                            Equip
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </section>

                {/* Custom Armor Forge */}
                <section className="rounded border border-[#b4935a]/30 bg-[#1c1712] p-4 space-y-3.5">
                  <h3 className="font-display text-base text-[#ebd6aa]">Custom Armor Harness</h3>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <label htmlFor="armor-tier-select" className="block text-[#cbb893] mb-1">
                        Harness Type
                      </label>
                      <select
                        id="armor-tier-select"
                        value={armorTier}
                        onChange={(e) => setArmorTier(e.target.value as ArmorTier)}
                        className="w-full rounded border border-[#b4935a]/35 bg-[#251f18] px-2.5 py-2 text-[#f4ead5]"
                      >
                        {(Object.keys(ARMOR_TIERS) as ArmorTier[]).map((a) => (
                          <option key={a} value={a}>
                            {ARMOR_TIERS[a].name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="helm-style-select" className="block text-[#cbb893] mb-1">
                        Helm Style
                      </label>
                      <select
                        id="helm-style-select"
                        value={helmStyle}
                        onChange={(e) => setHelmStyle(e.target.value as HelmStyle)}
                        className="w-full rounded border border-[#b4935a]/35 bg-[#251f18] px-2.5 py-2 text-[#f4ead5]"
                      >
                        {(Object.keys(HELM_STYLES) as HelmStyle[]).map((h) => (
                          <option key={h} value={h}>
                            {HELM_STYLES[h].name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="text-xs">
                    <label htmlFor="armor-name-input" className="block text-[#cbb893] mb-1">
                      Harness Name
                    </label>
                    <input
                      id="armor-name-input"
                      type="text"
                      value={armorName}
                      onChange={(e) => setArmorName(e.target.value)}
                      placeholder="e.g. Valmont Gothic Plate"
                      className="w-full rounded border border-[#b4935a]/35 bg-[#251f18] px-2.5 py-2 text-[#f4ead5]"
                    />
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-[#b4935a]/20 text-xs">
                    <span className="font-mono-num text-[#cbbca0]">
                      Cost: {ARMOR_TIERS[armorTier].metalCost} {RESOURCE_META[ARMOR_TIERS[armorTier].resource].name} · {ARMOR_TIERS[armorTier].leatherCost} Leather · {ARMOR_TIERS[armorTier].goldCost} Ag
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onForgeArmor(armorTier, helmStyle, armorName);
                        setArmorName('');
                      }}
                      className="px-4 py-2 rounded bg-[#9b7434] hover:bg-[#b0863e] text-[#14100b] font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Forge Armor
                    </button>
                  </div>
                  <div className="pt-2 space-y-1.5">
                    <div className="text-[11px] text-[#a99b80]">Your Armors:</div>
                    {world.knight.armors.map((a) => (
                      <div key={a.id} className="flex items-center justify-between text-xs py-1 border-b border-[#b4935a]/10">
                        <span>
                          {a.name} <span className="text-[#b5a587] font-mono-num">({a.defense} Def · +{a.warmth} Warmth)</span>
                        </span>
                        {world.knight.equippedArmor.id === a.id ? (
                          <span className="text-[#d6b162] font-medium">Equipped</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onEquipArmor(a.id)}
                            className="px-2 py-0.5 rounded border border-[#b4935a]/40 hover:bg-[#2a231a] cursor-pointer"
                          >
                            Equip
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              </div>

              {/* Smelting, Provisions, Weaving & Eating */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <div className="lg:col-span-2">
                  <h3 className="font-display text-base text-[#ebd6aa] mb-3">Smelting, Hearth Cooking &amp; Loom</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {CRAFT_RECIPES.map((rec) => {
                      const inStr = Object.entries(rec.inputs)
                        .map(([r, n]) => `${n} ${RESOURCE_META[r as ResourceId].name}`)
                        .join(' + ');
                      return (
                        <div key={rec.id} className="rounded border border-[#b4935a]/25 bg-[#1d1812] p-3 flex flex-col justify-between gap-2">
                          <div>
                            <div className="font-semibold text-xs text-[#f4ead5]">{rec.name}</div>
                            <p className="text-[11px] text-[#b5a587] mt-0.5">{rec.description}</p>
                          </div>
                          <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-[#b4935a]/15">
                            <span className="font-mono-num text-[#cbbca0]">{inStr}</span>
                            <button
                              type="button"
                              onClick={() => onCraftRecipe(rec.id)}
                              className="px-2.5 py-1 rounded border border-[#d4af57]/50 bg-[#2b2319] hover:bg-[#3a2f21] text-[#f4ead5] cursor-pointer"
                            >
                              Craft +{rec.outputAmount}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <h3 className="font-display text-base text-[#ebd6aa] mb-3">Estate Larder (Eat / Drink)</h3>
                  <div className="space-y-2">
                    {(['bread', 'venison', 'cheese', 'ale', 'herbs'] as ResourceId[]).map((res) => {
                      const meta = RESOURCE_META[res];
                      const count = world.inventory[res] || 0;
                      return (
                        <div key={res} className="rounded border border-[#b4935a]/25 bg-[#1d1812] px-3 py-2 flex items-center justify-between text-xs">
                          <div>
                            <div className="text-[#f4ead5]">{meta.name}</div>
                            <div className="text-[11px] text-[#a99b80] font-mono-num">Stock: {count}</div>
                          </div>
                          <button
                            type="button"
                            disabled={count < 1}
                            onClick={() => onEatProvision(res)}
                            className="px-3 py-1 rounded border border-[#b4935a]/45 bg-[#2a231a] hover:bg-[#3a2f21] disabled:opacity-40 text-[#f4ead5] cursor-pointer"
                          >
                            Consume
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 3. TEN KINGDOMS, DIPLOMACY & TRADE */}
          {activeTab === 'kingdoms' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Interactive 10-Kingdom Realm Cartography Map */}
              <div className="lg:col-span-6 space-y-3">
                <div className="flex items-baseline justify-between">
                  <h3 className="font-display text-base text-[#ebd6aa]">The Ten Kingdoms</h3>
                  <span className="text-xs text-[#b5a587]">Select a kingdom to trade or negotiate</span>
                </div>
                <div className="rounded border border-[#b4935a]/35 bg-[#1e1a14] p-2">
                  <svg viewBox="0 0 100 100" className="w-full h-72 block" aria-label="Ten Kingdoms Map">
                    <rect x="0" y="0" width="100" height="100" fill="#272219" />
                    {/* Subtle parchment grid */}
                    <path d="M0 50 H100 M50 0 V100" stroke="#b4935a" strokeOpacity="0.12" strokeWidth="0.4" />
                    {/* Alliance & War lines */}
                    {world.kingdoms.map((k) =>
                      k.atWarWith.map((otherId) => {
                        const other = world.kingdoms.find((x) => x.id === otherId);
                        if (!other || k.id > other.id) return null;
                        return (
                          <line
                            key={`war_${k.id}_${other.id}`}
                            x1={k.mapX}
                            y1={k.mapY}
                            x2={other.mapX}
                            y2={other.mapY}
                            stroke="#b84239"
                            strokeWidth="0.7"
                            strokeDasharray="2 1.5"
                          />
                        );
                      })
                    )}
                    {world.kingdoms.map((k) => {
                      const isSel = k.id === selectedKingdom.id;
                      const isPledged = k.id === world.knight.pledgedKingdomId;
                      return (
                        <g
                          key={k.id}
                          onClick={() => setSelectedKingdomId(k.id)}
                          className="cursor-pointer"
                        >
                          <circle
                            cx={k.mapX}
                            cy={k.mapY}
                            r={isSel ? 5.2 : 4}
                            fill={k.primaryColor}
                            stroke={isPledged ? '#f2cf72' : isSel ? '#ffffff' : '#c8b48c'}
                            strokeWidth={isSel ? 1.2 : 0.7}
                          />
                          <text
                            x={k.mapX}
                            y={k.mapY + 8.5}
                            textAnchor="middle"
                            fontSize="3.3"
                            fill="#ede2cb"
                          >
                            {k.name.replace(/^(Kingdom|Duchy|Principality|Barony|Margraviate|County|Realm|Grand Duchy|Sovereign Hold|Crownland) of /, '')}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>

                {/* Full 10-Kingdom Directory List */}
                <div className="grid grid-cols-2 gap-1.5">
                  {world.kingdoms.map((k) => (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => setSelectedKingdomId(k.id)}
                      className={`text-left px-2.5 py-2 rounded border text-xs transition-colors cursor-pointer ${
                        selectedKingdom.id === k.id
                          ? 'border-[#e3c16e] bg-[#2a2217]'
                          : 'border-[#b4935a]/20 bg-[#1a1611] hover:bg-[#241e16]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-medium text-[#f4ead5] truncate">{k.name}</span>
                        <span className="font-mono-num text-[11px] text-[#cbbca0]">{k.relation > 0 ? `+${k.relation}` : k.relation}</span>
                      </div>
                      <div className="text-[11px] text-[#a99b80] flex justify-between mt-0.5">
                        <span>{k.status}</span>
                        {k.id === world.knight.pledgedKingdomId && <span className="text-[#d6b162]">Your Liege</span>}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Selected Kingdom Diplomacy & Market */}
              <div className="lg:col-span-6 space-y-5">
                <div className="rounded border border-[#b4935a]/35 bg-[#1d1812] p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display text-lg text-[#f5ebd6]">{selectedKingdom.name}</h3>
                      <p className="text-xs text-[#cbb893]">
                        {selectedKingdom.ruler} · {BIOME_LABELS[selectedKingdom.biome].name}
                      </p>
                    </div>
                    <div className="text-right text-xs font-mono-num">
                      <div className="text-[#e2c275]">{selectedKingdom.status} ({selectedKingdom.relation})</div>
                      <div className="text-[#a99b80]">Army Strength: {selectedKingdom.militaryStrength}</div>
                    </div>
                  </div>
                  <div className="text-xs text-[#c7b799]">
                    Exports (Low Price): <strong className="text-[#f4ead5]">{RESOURCE_META[selectedKingdom.specialty].name}</strong> · Seeks (High Price): <strong className="text-[#f4ead5]">{RESOURCE_META[selectedKingdom.demand].name}</strong>
                  </div>

                  {/* Diplomacy Actions */}
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-[#b4935a]/20">
                    <button
                      type="button"
                      onClick={() => onDiplomacy(selectedKingdom.id, 'envoy')}
                      className="px-3 py-1.5 rounded border border-[#b4935a]/45 bg-[#282118] hover:bg-[#382e21] text-xs cursor-pointer"
                    >
                      Send Envoy (30 Ag)
                    </button>
                    <button
                      type="button"
                      onClick={() => onDiplomacy(selectedKingdom.id, 'gift')}
                      className="px-3 py-1.5 rounded border border-[#b4935a]/45 bg-[#282118] hover:bg-[#382e21] text-xs cursor-pointer"
                    >
                      Gift Tribute (75 Ag)
                    </button>
                    {selectedKingdom.status !== 'Allied' && selectedKingdom.status !== 'At War' && (
                      <button
                        type="button"
                        onClick={() => onDiplomacy(selectedKingdom.id, 'alliance')}
                        className="px-3 py-1.5 rounded border border-[#d4af57]/60 bg-[#8d682d] hover:bg-[#a67c36] text-[#14100b] text-xs font-semibold cursor-pointer"
                      >
                        Sign Alliance
                      </button>
                    )}
                    {selectedKingdom.status === 'At War' && (
                      <button
                        type="button"
                        onClick={() => onDiplomacy(selectedKingdom.id, 'peace')}
                        className="px-3 py-1.5 rounded border border-[#d4af57]/60 bg-[#8d682d] hover:bg-[#a67c36] text-[#14100b] text-xs font-semibold cursor-pointer"
                      >
                        Broker Peace (110 Ag)
                      </button>
                    )}
                    {selectedKingdom.id !== world.knight.pledgedKingdomId && (
                      <button
                        type="button"
                        onClick={() => onDiplomacy(selectedKingdom.id, 'pledge')}
                        className="px-3 py-1.5 rounded border border-[#b4935a]/45 bg-[#231d16] hover:bg-[#352c20] text-xs text-[#e3c16e] cursor-pointer"
                      >
                        Pledge Fealty Here
                      </button>
                    )}
                  </div>
                </div>

                {/* Kingdom Trade Caravan Market */}
                <div className="rounded border border-[#b4935a]/30 bg-[#1c1712] p-4">
                  <h4 className="font-display text-sm text-[#ebd6aa] mb-3">
                    Merchant Caravan Exchange ({selectedKingdom.name})
                  </h4>
                  <div className="space-y-1.5 max-h-72 overflow-y-auto ledger-scroll pr-1">
                    {TRADE_GOODS.map((res) => {
                      const buyP = getTradePrice(world, selectedKingdom, res, 'buy');
                      const sellP = getTradePrice(world, selectedKingdom, res, 'sell');
                      const owned = world.inventory[res] || 0;
                      return (
                        <div key={res} className="flex items-center justify-between gap-2 text-xs py-1.5 border-b border-[#b4935a]/15">
                          <div>
                            <span className="text-[#f4ead5]">{RESOURCE_META[res].name}</span>
                            <span className="ml-2 text-[#a99b80] font-mono-num">Owned: {owned}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onTrade(selectedKingdom.id, res, 'buy')}
                              className="px-2.5 py-1 rounded border border-[#b4935a]/40 bg-[#251f17] hover:bg-[#342c20] font-mono-num cursor-pointer"
                            >
                              Buy {buyP}Ag
                            </button>
                            <button
                              type="button"
                              disabled={owned < 1}
                              onClick={() => onTrade(selectedKingdom.id, res, 'sell')}
                              className="px-2.5 py-1 rounded border border-[#d4af57]/50 bg-[#312618] hover:bg-[#443520] disabled:opacity-35 font-mono-num cursor-pointer"
                            >
                              Sell {sellP}Ag
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 4. WAR, TROOP MANAGEMENT & SIEGES */}
          {activeTab === 'war' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="rounded border border-[#b4935a]/30 bg-[#1c1712] p-4 space-y-4">
                <div className="flex items-baseline justify-between">
                  <h3 className="font-display text-base text-[#ebd6aa]">Feudal Retinue &amp; Muster</h3>
                  <span className="text-xs font-mono-num text-[#cbb893]">
                    {totalTroops} / {rank.maxTroops} Troops ({rank.title})
                  </span>
                </div>
                <p className="text-xs text-[#b5a587]">
                  You fight personally as your knight in 1st or 3rd person while issuing tactical orders to your retinue on the battlefield.
                </p>
                <div className="space-y-2.5">
                  {(Object.keys(TROOP_COSTS) as TroopType[]).map((tt) => {
                    const spec = TROOP_COSTS[tt];
                    return (
                      <div key={tt} className="rounded border border-[#b4935a]/20 bg-[#16120e] p-3 flex items-center justify-between gap-3">
                        <div>
                          <div className="text-sm font-medium text-[#f4ead5]">
                            {spec.name} <span className="font-mono-num text-[#d6b162]">× {world.retinue[tt]}</span>
                          </div>
                          <div className="text-[11px] text-[#a99b80]">{spec.role}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRecruitTroop(tt)}
                          className="px-3 py-1.5 rounded border border-[#b4935a]/45 bg-[#282118] hover:bg-[#382e21] text-xs font-mono-num whitespace-nowrap cursor-pointer"
                        >
                          Muster ({spec.gold}Ag · {spec.food} Bread)
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="rounded border border-[#b4935a]/30 bg-[#1c1712] p-4 space-y-4">
                <h3 className="font-display text-base text-[#ebd6aa]">Campaigns &amp; Fortress Sieges</h3>
                <p className="text-xs text-[#b5a587]">
                  Peaceful homesteading is never interrupted by surprise attacks. March to a contested border keep whenever you wish to lead a siege or earn martial renown.
                </p>
                <div className="space-y-2.5 max-h-80 overflow-y-auto ledger-scroll pr-1">
                  {world.kingdoms
                    .filter((k) => k.id !== world.knight.pledgedKingdomId)
                    .map((k) => (
                      <div key={k.id} className="rounded border border-[#b4935a]/20 bg-[#16120e] p-3 flex items-center justify-between gap-3">
                        <div>
                          <div className="text-sm font-medium text-[#f4ead5]">{k.name}</div>
                          <div className="text-[11px] text-[#b5a587]">
                            {k.status} · Garrison Strength {k.militaryStrength} · {k.ruler}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onLaunchSiege(k.id)}
                          className="px-3.5 py-1.5 rounded border border-[#d4af57]/60 bg-[#7a2a24] hover:bg-[#93342d] text-[#f8ede0] text-xs font-semibold whitespace-nowrap cursor-pointer"
                        >
                          Launch 3D Siege
                        </button>
                      </div>
                    ))}
                </div>
              </section>
            </div>
          )}

          {/* 5. KNIGHT, SKILL TREE & FEUDAL HIERARCHY */}
          {activeTab === 'knight' && (
            <div className="space-y-7">
              {/* Feudal Hierarchy Ladder & Knight Customization */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <section className="rounded border border-[#b4935a]/30 bg-[#1c1712] p-4 space-y-3">
                  <div className="flex items-baseline justify-between">
                    <h3 className="font-display text-base text-[#ebd6aa]">Feudal Hierarchy</h3>
                    <span className="text-xs font-mono-num text-[#d6b162]">Current: {rank.title}</span>
                  </div>
                  <div className="text-xs text-[#cbbca0] space-y-1 font-mono-num">
                    <div>Daily Tax Tithe: +{rank.dailyTaxIncome} Silver / day</div>
                    <div>Estate Charter: {rank.estateRadius}m radius · Max {rank.maxStructures} structures · Max {rank.maxTroops} retinue</div>
                  </div>
                  {nextRank ? (
                    <div className="pt-2 border-t border-[#b4935a]/20 flex items-center justify-between gap-3">
                      <div className="text-xs">
                        <div className="text-[#f4ead5] font-medium">Next Title: {nextRank.title}</div>
                        <div className="text-[#a99b80] font-mono-num">
                          Requires {nextRank.renownRequired} Renown &amp; {nextRank.goldCost} Ag
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={onPromoteRank}
                        className="px-4 py-2 rounded bg-[#9b7434] hover:bg-[#b0863e] text-[#14100b] text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Petition Promotion
                      </button>
                    </div>
                  ) : (
                    <div className="text-xs text-[#d6b162]">You stand at the pinnacle of feudal command.</div>
                  )}
                  <div className="pt-2 text-[11px] text-[#9e9075] flex flex-wrap gap-x-2 gap-y-1">
                    {FEUDAL_RANKS.map((r) => (
                      <span key={r.id} className={r.id === rank.id ? 'text-[#f2cf72] font-semibold' : ''}>
                        {r.title}
                      </span>
                    ))}
                  </div>
                </section>

                <section className="rounded border border-[#b4935a]/30 bg-[#1c1712] p-4 space-y-3">
                  <h3 className="font-display text-base text-[#ebd6aa]">Heraldry &amp; Weather Control</h3>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="col-span-3">
                      <label htmlFor="edit-knight-name" className="block text-[#cbb893] mb-1">Knight Name</label>
                      <input
                        id="edit-knight-name"
                        type="text"
                        value={editKnightName}
                        onChange={(e) => setEditKnightName(e.target.value)}
                        className="w-full rounded border border-[#b4935a]/35 bg-[#251f18] px-2.5 py-1.5 text-[#f4ead5]"
                      />
                    </div>
                    <div>
                      <label htmlFor="edit-primary-color" className="block text-[#cbb893] mb-1">Primary</label>
                      <input
                        id="edit-primary-color"
                        type="color"
                        value={editPrimary}
                        onChange={(e) => setEditPrimary(e.target.value)}
                        className="w-full h-8 rounded bg-[#251f18] border border-[#b4935a]/35 cursor-pointer"
                      />
                    </div>
                    <div>
                      <label htmlFor="edit-secondary-color" className="block text-[#cbb893] mb-1">Trim</label>
                      <input
                        id="edit-secondary-color"
                        type="color"
                        value={editSecondary}
                        onChange={(e) => setEditSecondary(e.target.value)}
                        className="w-full h-8 rounded bg-[#251f18] border border-[#b4935a]/35 cursor-pointer"
                      />
                    </div>
                    <div className="flex items-end">
                      <button
                        type="button"
                        onClick={() => onUpdateKnightStyle(editKnightName, editPrimary, editSecondary)}
                        className="w-full h-8 rounded border border-[#d4af57]/55 bg-[#2c2319] hover:bg-[#3c3021] text-xs text-[#f4ead5] cursor-pointer"
                      >
                        Apply
                      </button>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[#b4935a]/20">
                    <div className="text-xs text-[#cbb893] mb-1.5">Dynamic Weather Shift (cycles automatically, or preview now):</div>
                    <div className="flex flex-wrap gap-1.5">
                      {(['clear', 'overcast', 'rain', 'storm', 'frost'] as WeatherType[]).map((w) => (
                        <button
                          key={w}
                          type="button"
                          onClick={() => onSetWeather(w)}
                          className={`px-2.5 py-1 rounded border text-[11px] capitalize cursor-pointer ${
                            world.weather === w
                              ? 'border-[#e3c16e] bg-[#9b7434] text-[#14100b] font-semibold'
                              : 'border-[#b4935a]/35 bg-[#241e17] text-[#e7dcc5]'
                          }`}
                        >
                          {w}
                        </button>
                      ))}
                    </div>
                  </div>
                </section>
              </div>

              {/* 4-Branch Skill Tree */}
              <section>
                <div className="flex items-baseline justify-between mb-3">
                  <h3 className="font-display text-base text-[#ebd6aa]">Knight Skill Tree</h3>
                  <span className="text-xs font-mono-num text-[#d6b162]">
                    Available Skill Points: {world.knight.skillPoints}
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  {(['arms', 'stewardship', 'smithing', 'chivalry'] as const).map((branch) => (
                    <div key={branch} className="rounded border border-[#b4935a]/25 bg-[#1a1510] p-3 space-y-2.5">
                      <div className="font-display text-xs uppercase tracking-wider text-[#d6b162] border-b border-[#b4935a]/20 pb-1.5">
                        {branch}
                      </div>
                      {SKILL_TREE.filter((s) => s.branch === branch).map((node) => {
                        const unlocked = world.knight.unlockedSkills.includes(node.id);
                        const prereqMet = !node.requires || world.knight.unlockedSkills.includes(node.requires);
                        return (
                          <div
                            key={node.id}
                            className={`rounded border p-2.5 text-xs space-y-1.5 ${
                              unlocked
                                ? 'border-[#d4af57]/70 bg-[#2a2216]'
                                : 'border-[#b4935a]/20 bg-[#14110d]'
                            }`}
                          >
                            <div className="flex items-baseline justify-between gap-1">
                              <span className="font-semibold text-[#f4ead5]">{node.name}</span>
                              <span className="text-[10px] font-mono-num text-[#b5a587]">
                                {unlocked ? 'Mastered' : `${node.cost} SP`}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#b5a587] leading-snug">{node.description}</p>
                            {!unlocked && (
                              <button
                                type="button"
                                disabled={!prereqMet || world.knight.skillPoints < node.cost}
                                onClick={() => onUnlockSkill(node.id)}
                                className="w-full py-1 rounded border border-[#b4935a]/45 bg-[#251f18] hover:bg-[#352d20] disabled:opacity-35 text-[11px] text-[#f4ead5] cursor-pointer"
                              >
                                {prereqMet ? 'Train Skill' : 'Requires Prior Tier'}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* 6. DYNASTY & COURTSHIP */}
          {activeTab === 'dynasty' && (
            <div className="space-y-6">
              <div className="rounded border border-[#b4935a]/35 bg-[#1d1812] p-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="font-display text-lg text-[#f5ebd6]">{world.dynasty.houseName}</h3>
                  <p className="text-xs text-[#cbb893]">"{world.dynasty.motto}" · Generation {world.dynasty.generations}</p>
                </div>
                <div className="text-xs text-right">
                  <div className="text-[#f4ead5]">
                    Spouse: <span className="text-[#d6b162]">{spouse ? `${spouse.name} (${spouse.house})` : 'Unwed'}</span>
                  </div>
                  <div className="text-[#b5a587] mt-0.5">
                    Heirs: {world.dynasty.heirs.length > 0 ? world.dynasty.heirs.map((h) => `${h.name} (${h.aptitude})`).join(', ') : 'None yet'}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {world.nobles.map((n) => {
                  const kingdom = world.kingdoms.find((k) => k.id === n.kingdomId);
                  return (
                    <div key={n.id} className="rounded border border-[#b4935a]/25 bg-[#1c1712] p-4 flex flex-col justify-between gap-3">
                      <div>
                        <div className="flex items-baseline justify-between gap-2">
                          <h4 className="font-semibold text-sm text-[#f4ead5]">{n.name}</h4>
                          <span className="text-xs font-mono-num text-[#d6b162]">{n.affinity}/100</span>
                        </div>
                        <div className="text-[11px] text-[#cbb893]">
                          {n.house} · {kingdom?.name}
                        </div>
                        <p className="mt-1.5 text-xs text-[#b5a587]">
                          {n.role} · Trait: {n.trait}
                        </p>
                        <p className="mt-1 text-[11px] text-[#a99b80]">
                          Alliance Benefit: {n.allianceBonus}
                        </p>
                        <p className="mt-1 text-[11px] text-[#cbbca0]">
                          Favors Gifts of: {RESOURCE_META[n.preferredGift].name}
                        </p>
                        <div className="mt-2 h-1.5 bg-[#2a231b] rounded-sm overflow-hidden">
                          <div className="h-full bg-[#c9974c]" style={{ width: `${n.affinity}%` }} />
                        </div>
                      </div>

                      {n.married ? (
                        <div className="text-xs text-[#d6b162] font-semibold pt-2 border-t border-[#b4935a]/20">
                          Wedded Spouse &amp; Dynastic Ally
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#b4935a]/20">
                          <button
                            type="button"
                            onClick={() => onCourtAction(n.id, 'gift')}
                            className="px-2.5 py-1 rounded border border-[#b4935a]/40 bg-[#262018] hover:bg-[#352d21] text-[11px] cursor-pointer"
                          >
                            Gift 2 {RESOURCE_META[n.preferredGift].name}
                          </button>
                          <button
                            type="button"
                            onClick={() => onCourtAction(n.id, 'feast')}
                            className="px-2.5 py-1 rounded border border-[#b4935a]/40 bg-[#262018] hover:bg-[#352d21] text-[11px] cursor-pointer"
                          >
                            Host Feast (60Ag)
                          </button>
                          {!world.dynasty.spouseId && (
                            <button
                              type="button"
                              disabled={n.affinity < 70}
                              onClick={() => onCourtAction(n.id, 'propose')}
                              className="px-2.5 py-1 rounded bg-[#9b7434] hover:bg-[#b0863e] disabled:opacity-35 text-[#14100b] text-[11px] font-semibold cursor-pointer"
                            >
                              Propose Marriage
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Estate Chronicle */}
              <div className="rounded border border-[#b4935a]/25 bg-[#16120e] p-4">
                <h4 className="font-display text-sm text-[#ebd6aa] mb-2">House Chronicle</h4>
                <ul className="space-y-1 text-xs text-[#cbbca0]">
                  {world.chronicle.slice(0, 8).map((c) => (
                    <li key={c.id}>
                      <span className="font-mono-num text-[#a99b80]">Day {c.day} · </span>
                      <span>{c.text}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* 7. REAL-TIME MULTIPLAYER CO-OP REALM */}
          {activeTab === 'coop' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 space-y-4">
                <div className="rounded border border-[#b4935a]/30 bg-[#1c1712] p-4 space-y-3">
                  <div className="flex items-baseline justify-between">
                    <h3 className="font-display text-base text-[#ebd6aa]">Co-op Realm Room</h3>
                    <span className="text-xs font-mono-num text-[#d6b162]">
                      {coopConnected ? 'Connected' : 'Reconnecting'}
                    </span>
                  </div>
                  <p className="text-xs text-[#b5a587]">
                    Share a room code with friends to explore together, ride side-by-side, share weather, and construct buildings in the same live 3D realm.
                  </p>
                  <div className="flex gap-2">
                    <label htmlFor="ledger-coop-room" className="sr-only">Room Name</label>
                    <input
                      id="ledger-coop-room"
                      type="text"
                      value={roomInput}
                      onChange={(e) => setRoomInput(e.target.value)}
                      className="flex-1 rounded border border-[#b4935a]/35 bg-[#251f18] px-3 py-1.5 text-xs text-[#f4ead5]"
                    />
                    <button
                      type="button"
                      onClick={() => onJoinCoopRoom(roomInput)}
                      className="px-4 py-1.5 rounded bg-[#9b7434] hover:bg-[#b0863e] text-[#14100b] text-xs font-semibold cursor-pointer"
                    >
                      Join Room
                    </button>
                  </div>
                </div>

                <div className="rounded border border-[#b4935a]/30 bg-[#1c1712] p-4 space-y-2">
                  <h4 className="font-display text-sm text-[#ebd6aa]">
                    Knights in "{coopRoomId}" ({peers.length + 1})
                  </h4>
                  <div className="text-xs py-1.5 border-b border-[#b4935a]/15 flex justify-between">
                    <span className="text-[#f4ead5] font-medium">{world.knight.name} (You)</span>
                    <span className="text-[#d6b162]">{rank.title}</span>
                  </div>
                  {peers.length === 0 ? (
                    <p className="text-xs text-[#a99b80] pt-1">
                      Open another tab or invite a friend to room "{coopRoomId}" to ride and build together live.
                    </p>
                  ) : (
                    peers.map((p) => (
                      <div key={p.id} className="text-xs py-1.5 border-b border-[#b4935a]/15 flex justify-between">
                        <span className="text-[#f4ead5]">{p.name}</span>
                        <span className="text-[#b5a587] font-mono-num">
                          ({Math.round(p.x)}, {Math.round(p.z)})
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="lg:col-span-7 rounded border border-[#b4935a]/30 bg-[#1c1712] p-4 flex flex-col h-96">
                <h4 className="font-display text-sm text-[#ebd6aa] mb-2">Co-op Heraldry Chat</h4>
                <div className="flex-1 overflow-y-auto ledger-scroll space-y-2 pr-1 text-xs">
                  {chatMessages.map((m) => (
                    <div key={m.id} className="rounded bg-[#14110d] px-3 py-2 border border-[#b4935a]/15">
                      <span className="font-semibold text-[#d6b162]">{m.sender}: </span>
                      <span className="text-[#efe3ca]">{m.text}</span>
                    </div>
                  ))}
                </div>
                <form
                  className="mt-3 flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!chatInput.trim()) return;
                    onSendChat(chatInput);
                    setChatInput('');
                  }}
                >
                  <label htmlFor="coop-chat-input" className="sr-only">Send Message</label>
                  <input
                    id="coop-chat-input"
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Send word to fellow knights in this realm..."
                    className="flex-1 rounded border border-[#b4935a]/35 bg-[#251f18] px-3 py-2 text-xs text-[#f4ead5]"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded bg-[#9b7434] hover:bg-[#b0863e] text-[#14100b] text-xs font-semibold cursor-pointer"
                  >
                    Send
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
