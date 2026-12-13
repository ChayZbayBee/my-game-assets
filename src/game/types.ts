export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type PerspectiveMode = 'third' | 'first';

export type WeatherType = 'clear' | 'overcast' | 'rain' | 'storm' | 'frost';

export type BiomeId =
  | 'meadowlands'
  | 'pine_highlands'
  | 'golden_plains'
  | 'mistwood'
  | 'salt_cliffs'
  | 'iron_foothills'
  | 'river_valley';

export type ResourceId =
  | 'timber'
  | 'stone'
  | 'iron_ore'
  | 'iron_ingot'
  | 'steel_ingot'
  | 'wheat'
  | 'barley'
  | 'flax'
  | 'herbs'
  | 'wool'
  | 'leather'
  | 'bread'
  | 'venison'
  | 'cheese'
  | 'salt'
  | 'linen'
  | 'ale';

export type DiplomaticStatus = 'Allied' | 'Friendly' | 'Neutral' | 'Tense' | 'At War';

export type FeudalRankId =
  | 'squire'
  | 'hedge_knight'
  | 'banneret'
  | 'baron'
  | 'viscount'
  | 'earl'
  | 'duke'
  | 'grand_marshal';

export interface FeudalRankDef {
  id: FeudalRankId;
  title: string;
  renownRequired: number;
  goldCost: number;
  maxTroops: number;
  maxStructures: number;
  dailyTaxIncome: number;
  estateRadius: number;
}

export interface KingdomState {
  id: string;
  name: string;
  title: string;
  ruler: string;
  biome: BiomeId;
  primaryColor: string;
  secondaryColor: string;
  crest: 'lion' | 'stag' | 'eagle' | 'tower' | 'anchor' | 'anvil' | 'wheat' | 'horse' | 'oak' | 'crown';
  mapX: number; // 0..100
  mapY: number; // 0..100
  worldX: number; // world coordinate anchor
  worldZ: number;
  relation: number; // -100 to +100
  status: DiplomaticStatus;
  specialty: ResourceId;
  demand: ResourceId;
  militaryStrength: number;
  atWarWith: string[];
  alliedWith: string[];
}

export type WeaponArchetype = 'arming_sword' | 'longsword' | 'poleaxe' | 'war_hammer' | 'lance';
export type MetallurgyTier = 'wrought_iron' | 'tempered_steel' | 'damascus_steel';
export type ArmorTier = 'gambeson' | 'riveted_mail' | 'brigandine' | 'fluted_plate';
export type HelmStyle = 'open_sallet' | 'barbute' | 'great_helm';

export interface CraftedWeapon {
  id: string;
  name: string;
  archetype: WeaponArchetype;
  metallurgy: MetallurgyTier;
  pommelColor: string;
  damage: number;
  reach: number;
  weight: number;
}

export interface CraftedArmor {
  id: string;
  name: string;
  tier: ArmorTier;
  helm: HelmStyle;
  defense: number;
  warmth: number;
  steelTint: string;
}

export type StructureKind =
  | 'manor_hall'
  | 'stone_keep'
  | 'forge'
  | 'barn'
  | 'stables'
  | 'livestock_pen'
  | 'palisade_wall'
  | 'hearth_well'
  | 'watchtower'
  | 'market_stall'
  | 'banner_standard'
  | 'courtyard_fountain'
  | 'brazier'
  | 'oak_bench'
  | 'orchard_tree';

export interface StructureBlueprint {
  kind: StructureKind;
  name: string;
  category: 'estate' | 'defense' | 'decoration';
  description: string;
  cost: Partial<Record<ResourceId, number>>;
  goldCost: number;
  renownGain: number;
  footprint: number;
}

export interface PlacedStructure {
  id: string;
  kind: StructureKind;
  x: number;
  z: number;
  rotation: number;
  ownerName: string;
  heraldryPrimary: string;
  heraldrySecondary: string;
}

export type CropKind = 'wheat' | 'barley' | 'flax' | 'herbs';

export interface FarmPlot {
  id: string;
  x: number;
  z: number;
  crop: CropKind | null;
  progress: number; // 0..1
  watered: boolean;
}

export type AnimalKind = 'cow' | 'sheep' | 'chicken' | 'courser' | 'destrier';

export interface EstateAnimal {
  id: string;
  kind: AnimalKind;
  name: string;
  x: number;
  z: number;
  heading: number;
  coatColor: string;
  isMount: boolean;
  speed: number;
  stamina: number;
  yieldTimer: number; // seconds until next milk/wool/egg
}

export type SkillBranch = 'arms' | 'stewardship' | 'smithing' | 'chivalry';

export interface SkillNode {
  id: string;
  name: string;
  branch: SkillBranch;
  tier: 1 | 2 | 3;
  description: string;
  cost: number;
  requires?: string;
}

export interface NobleNPC {
  id: string;
  name: string;
  house: string;
  kingdomId: string;
  role: string;
  trait: string;
  preferredGift: ResourceId;
  affinity: number; // 0..100
  courted: boolean;
  married: boolean;
  allianceBonus: string;
}

export interface DynastyState {
  houseName: string;
  motto: string;
  spouseId: string | null;
  heirs: { id: string; name: string; age: number; aptitude: string }[];
  generations: number;
}

export interface KnightProfile {
  name: string;
  pledgedKingdomId: string;
  primaryColor: string;
  secondaryColor: string;
  crest: KingdomState['crest'];
  rank: FeudalRankId;
  renown: number;
  gold: number;
  level: number;
  xp: number;
  skillPoints: number;
  unlockedSkills: string[];
  equippedWeapon: CraftedWeapon;
  equippedArmor: CraftedArmor;
  weapons: CraftedWeapon[];
  armors: CraftedArmor[];
  health: number;
  maxHealth: number;
  stamina: number;
  maxStamina: number;
  hunger: number; // 0..100 (100 full)
  thirst: number; // 0..100
  warmth: number; // 0..100
}

export type TroopType = 'spearmen' | 'longbowmen' | 'men_at_arms' | 'mounted_knights';
export type TacticalOrder = 'follow' | 'shieldwall' | 'charge' | 'volley';

export interface RetinueState {
  spearmen: number;
  longbowmen: number;
  men_at_arms: number;
  mounted_knights: number;
}

export interface SiegeBattleState {
  active: boolean;
  targetKingdomId: string;
  targetKingdomName: string;
  alliedRemaining: number;
  alliedTotal: number;
  enemyRemaining: number;
  enemyTotal: number;
  gateIntegrity: number; // 0..100
  order: TacticalOrder;
  morale: number; // 0..100
  outcome: 'ongoing' | 'victory' | 'retreat';
}

export interface CoopPeer {
  id: string;
  name: string;
  pledgedKingdomId: string;
  primaryColor: string;
  secondaryColor: string;
  x: number;
  y: number;
  z: number;
  rotation: number;
  mounted: boolean;
  rank: FeudalRankId;
}

export interface CoopChatMessage {
  id: string;
  sender: string;
  text: string;
  timestamp: number;
}

export interface WorldState {
  day: number;
  timeOfDay: number; // 0..24 hours
  weather: WeatherType;
  weatherTimer: number;
  knight: KnightProfile;
  inventory: Record<ResourceId, number>;
  kingdoms: KingdomState[];
  structures: PlacedStructure[];
  farmPlots: FarmPlot[];
  animals: EstateAnimal[];
  nobles: NobleNPC[];
  dynasty: DynastyState;
  retinue: RetinueState;
  siege: SiegeBattleState | null;
  chronicle: { id: string; day: number; text: string }[];
}

export type LedgerTab =
  | 'estate'
  | 'forge'
  | 'kingdoms'
  | 'war'
  | 'knight'
  | 'dynasty'
  | 'coop';

export interface LiveHudSnapshot {
  x: number;
  z: number;
  heading: number;
  biome: BiomeId;
  biomeName: string;
  nearestKingdomName: string;
  mounted: boolean;
  mountName: string | null;
  mountSpeed: number;
  perspective: PerspectiveMode;
  interactPrompt: string | null;
  buildPreviewKind: StructureKind | null;
}
