import {
  AnimalKind,
  ArmorTier,
  CraftedArmor,
  CraftedWeapon,
  CropKind,
  DiplomaticStatus,
  FeudalRankDef,
  HelmStyle,
  KingdomState,
  MetallurgyTier,
  ResourceId,
  StructureKind,
  TacticalOrder,
  TroopType,
  WeaponArchetype,
  WeatherType,
  WorldState,
} from './types';
import {
  ANIMAL_CATALOG,
  ARMOR_TIERS,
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
} from './worldData';

export function hasSkill(state: WorldState, skillId: string): boolean {
  return state.knight.unlockedSkills.includes(skillId);
}

export function getRankDef(state: WorldState): FeudalRankDef {
  return FEUDAL_RANKS.find((r) => r.id === state.knight.rank) || FEUDAL_RANKS[0];
}

export function getNextRankDef(state: WorldState): FeudalRankDef | null {
  const idx = FEUDAL_RANKS.findIndex((r) => r.id === state.knight.rank);
  if (idx < 0 || idx >= FEUDAL_RANKS.length - 1) return null;
  return FEUDAL_RANKS[idx + 1];
}

export function getTotalRetinueCount(state: WorldState): number {
  const r = state.retinue;
  return r.spearmen + r.longbowmen + r.men_at_arms + r.mounted_knights;
}

export function computeDiplomaticStatus(relation: number, isAtWar: boolean, isAllied: boolean): DiplomaticStatus {
  if (isAtWar) return 'At War';
  if (isAllied || relation >= 65) return 'Allied';
  if (relation >= 25) return 'Friendly';
  if (relation <= -20) return 'Tense';
  return 'Neutral';
}

export function getTradePrice(
  state: WorldState,
  kingdom: KingdomState,
  resource: ResourceId,
  mode: 'buy' | 'sell'
): number {
  const base = RESOURCE_META[resource].basePrice;
  let multiplier = 1.0;
  if (kingdom.specialty === resource) multiplier *= 0.72;
  if (kingdom.demand === resource) multiplier *= 1.42;

  // Diplomatic bonus
  const relBonus = Math.max(-0.2, Math.min(0.2, kingdom.relation / 400));
  const hasMarketStall = state.structures.some((s) => s.kind === 'market_stall');
  const chivBonus = hasSkill(state, 'chiv_1') ? 0.1 : 0;
  const stallBonus = hasMarketStall ? 0.08 : 0;

  if (mode === 'buy') {
    const finalBuy = base * multiplier * (1.14 - relBonus - chivBonus - stallBonus);
    return Math.max(2, Math.round(finalBuy));
  } else {
    const finalSell = base * multiplier * (0.86 + relBonus + chivBonus + stallBonus);
    return Math.max(1, Math.round(finalSell));
  }
}

export function grantXpAndRenown(state: WorldState, xpGain: number, renownGain: number): WorldState {
  const renownMult = hasSkill(state, 'chiv_3') ? 1.35 : 1.0;
  let xp = state.knight.xp + Math.round(xpGain);
  let level = state.knight.level;
  let skillPoints = state.knight.skillPoints;
  let maxHealth = state.knight.maxHealth;
  let maxStamina = state.knight.maxStamina;

  while (xp >= level * 100) {
    xp -= level * 100;
    level += 1;
    skillPoints += 1;
    maxHealth += 8;
    maxStamina += 6;
  }

  return {
    ...state,
    knight: {
      ...state.knight,
      xp,
      level,
      skillPoints,
      maxHealth,
      maxStamina,
      renown: state.knight.renown + Math.round(renownGain * renownMult),
    },
  };
}

export function canAffordCosts(
  inventory: Record<ResourceId, number>,
  gold: number,
  cost: Partial<Record<ResourceId, number>>,
  goldCost: number,
  discount = 0
): boolean {
  if (gold < Math.round(goldCost * (1 - discount))) return false;
  for (const [res, amt] of Object.entries(cost) as [ResourceId, number][]) {
    const needed = Math.max(1, Math.round(amt * (1 - discount)));
    if ((inventory[res] || 0) < needed) return false;
  }
  return true;
}

export function deductCosts(
  inventory: Record<ResourceId, number>,
  gold: number,
  cost: Partial<Record<ResourceId, number>>,
  goldCost: number,
  discount = 0
): { inventory: Record<ResourceId, number>; gold: number } {
  const nextInv = { ...inventory };
  for (const [res, amt] of Object.entries(cost) as [ResourceId, number][]) {
    const needed = Math.max(1, Math.round(amt * (1 - discount)));
    nextInv[res] = Math.max(0, (nextInv[res] || 0) - needed);
  }
  return {
    inventory: nextInv,
    gold: Math.max(0, gold - Math.round(goldCost * (1 - discount))),
  };
}

export function craftStandardRecipe(state: WorldState, recipeId: string): { state: WorldState; error?: string } {
  const recipe = CRAFT_RECIPES.find((r) => r.id === recipeId);
  if (!recipe) return { state, error: 'Recipe not found.' };
  if (!canAffordCosts(state.inventory, state.knight.gold, recipe.inputs, 0)) {
    return { state, error: 'Insufficient materials.' };
  }
  const { inventory } = deductCosts(state.inventory, state.knight.gold, recipe.inputs, 0);
  inventory[recipe.output] = (inventory[recipe.output] || 0) + recipe.outputAmount;
  const next = grantXpAndRenown(
    {
      ...state,
      inventory,
    },
    18,
    5
  );
  return { state: next };
}

export function forgeCustomWeapon(
  state: WorldState,
  archetype: WeaponArchetype,
  metallurgy: MetallurgyTier,
  customName: string,
  pommelColor: string
): { state: WorldState; weapon?: CraftedWeapon; error?: string } {
  const arch = WEAPON_ARCHETYPES[archetype];
  const mat = METALLURGY_TIERS[metallurgy];
  const cost: Partial<Record<ResourceId, number>> = {
    timber: arch.timberCost,
    [mat.resource]: arch.metalCost,
  };
  if (!canAffordCosts(state.inventory, state.knight.gold, cost, mat.goldCost)) {
    return { state, error: 'Not enough ingots, timber, or silver coin.' };
  }
  const { inventory, gold } = deductCosts(state.inventory, state.knight.gold, cost, mat.goldCost);
  const smithBonus = hasSkill(state, 'smith_1') ? 1.2 : 1.0;
  const weapon: CraftedWeapon = {
    id: `wpn_${Date.now()}_${Math.floor(Math.random() * 999)}`,
    name: customName.trim() || `${mat.name} ${arch.name}`,
    archetype,
    metallurgy,
    pommelColor,
    damage: Math.round(arch.baseDamage * mat.damageMult * smithBonus),
    reach: arch.reach,
    weight: arch.weight,
  };

  let next: WorldState = {
    ...state,
    inventory,
    knight: {
      ...state.knight,
      gold,
      weapons: [weapon, ...state.knight.weapons],
      equippedWeapon: weapon,
    },
    chronicle: [
      { id: `c_${Date.now()}`, day: state.day, text: `Forged and equipped ${weapon.name} (${weapon.damage} strike).` },
      ...state.chronicle.slice(0, 18),
    ],
  };
  next = grantXpAndRenown(next, 42, 18);
  return { state: next, weapon };
}

export function forgeCustomArmor(
  state: WorldState,
  tier: ArmorTier,
  helm: HelmStyle,
  customName: string
): { state: WorldState; armor?: CraftedArmor; error?: string } {
  const t = ARMOR_TIERS[tier];
  const h = HELM_STYLES[helm];
  const cost: Partial<Record<ResourceId, number>> = {};
  if (t.metalCost > 0) cost[t.resource] = t.metalCost;
  if (t.leatherCost > 0) cost.leather = t.leatherCost;

  if (!canAffordCosts(state.inventory, state.knight.gold, cost, t.goldCost)) {
    return { state, error: 'Insufficient armor materials or coin.' };
  }
  const { inventory, gold } = deductCosts(state.inventory, state.knight.gold, cost, t.goldCost);
  const smithBonus = hasSkill(state, 'smith_2') ? 1.18 : 1.0;
  const warmthBonus = hasSkill(state, 'smith_2') ? 15 : 0;

  const armor: CraftedArmor = {
    id: `arm_${Date.now()}_${Math.floor(Math.random() * 999)}`,
    name: customName.trim() || `${t.name} & ${h.name}`,
    tier,
    helm,
    defense: Math.round((t.defense + h.defenseBonus) * smithBonus),
    warmth: t.warmth + warmthBonus,
    steelTint: t.steelTint,
  };

  let next: WorldState = {
    ...state,
    inventory,
    knight: {
      ...state.knight,
      gold,
      armors: [armor, ...state.knight.armors],
      equippedArmor: armor,
    },
    chronicle: [
      { id: `c_${Date.now()}`, day: state.day, text: `Fitted ${armor.name} (${armor.defense} defense).` },
      ...state.chronicle.slice(0, 18),
    ],
  };
  next = grantXpAndRenown(next, 46, 22);
  return { state: next, armor };
}

export function placeEstateStructure(
  state: WorldState,
  kind: StructureKind,
  x: number,
  z: number,
  rotation = 0
): { state: WorldState; error?: string } {
  const bp = STRUCTURE_BLUEPRINTS.find((b) => b.kind === kind);
  if (!bp) return { state, error: 'Unknown structure.' };

  const rank = getRankDef(state);
  if (state.structures.length >= rank.maxStructures) {
    return { state, error: `Estate structure limit (${rank.maxStructures}) reached for ${rank.title}.` };
  }

  const dist = Math.hypot(x, z);
  if (dist > rank.estateRadius) {
    return { state, error: `Outside your ${rank.estateRadius}m estate charter boundary.` };
  }

  const overlap = state.structures.some((s) => Math.hypot(s.x - x, s.z - z) < bp.footprint * 0.72);
  if (overlap) {
    return { state, error: 'Too close to an existing estate structure.' };
  }

  const discount = hasSkill(state, 'smith_3') ? 0.2 : 0;
  if (!canAffordCosts(state.inventory, state.knight.gold, bp.cost, bp.goldCost, discount)) {
    return { state, error: 'Not enough timber, stone, or coin.' };
  }

  const { inventory, gold } = deductCosts(state.inventory, state.knight.gold, bp.cost, bp.goldCost, discount);
  const newStruct = {
    id: `str_${Date.now()}_${Math.floor(Math.random() * 999)}`,
    kind,
    x: Number(x.toFixed(2)),
    z: Number(z.toFixed(2)),
    rotation,
    ownerName: state.knight.name,
    heraldryPrimary: state.knight.primaryColor,
    heraldrySecondary: state.knight.secondaryColor,
  };

  let next: WorldState = {
    ...state,
    inventory,
    knight: { ...state.knight, gold },
    structures: [...state.structures, newStruct],
    chronicle: [
      { id: `c_${Date.now()}`, day: state.day, text: `Constructed ${bp.name} on your estate.` },
      ...state.chronicle.slice(0, 18),
    ],
  };
  next = grantXpAndRenown(next, 35, bp.renownGain);
  return { state: next };
}

export function plantCropOnPlot(state: WorldState, plotId: string, crop: CropKind): { state: WorldState; error?: string } {
  const def = CROP_DEFS[crop];
  if (state.knight.gold < def.seedCost) {
    return { state, error: 'Not enough silver coin for seed.' };
  }
  const plot = state.farmPlots.find((p) => p.id === plotId);
  if (!plot) return { state, error: 'Plot not found.' };

  const farmPlots = state.farmPlots.map((p) =>
    p.id === plotId ? { ...p, crop, progress: 0.05, watered: state.weather === 'rain' || state.weather === 'storm' } : p
  );
  return {
    state: {
      ...state,
      knight: { ...state.knight, gold: state.knight.gold - def.seedCost },
      farmPlots,
    },
  };
}

export function harvestCropPlot(state: WorldState, plotId: string): { state: WorldState; harvested?: number; error?: string } {
  const plot = state.farmPlots.find((p) => p.id === plotId);
  if (!plot || !plot.crop || plot.progress < 1) {
    return { state, error: 'Crop is not ready for harvest yet.' };
  }
  const def = CROP_DEFS[plot.crop];
  const hasBarn = state.structures.some((s) => s.kind === 'barn');
  const bonus = (hasBarn ? 2 : 0) + (hasSkill(state, 'stew_1') ? 2 : 0);
  const amount = def.yieldAmount + bonus;

  const inventory = {
    ...state.inventory,
    [def.resource]: (state.inventory[def.resource] || 0) + amount,
  };
  const farmPlots = state.farmPlots.map((p) => (p.id === plotId ? { ...p, crop: null, progress: 0, watered: false } : p));
  const next = grantXpAndRenown({ ...state, inventory, farmPlots }, 20, 8);
  return { state: next, harvested: amount };
}

export function addNewFarmPlot(state: WorldState, x: number, z: number): { state: WorldState; error?: string } {
  if (state.inventory.timber < 2) return { state, error: 'Need 2 timber to edge a new tilled plot.' };
  if (state.farmPlots.length >= 16) return { state, error: 'Maximum tilled plots reached.' };
  return {
    state: {
      ...state,
      inventory: { ...state.inventory, timber: state.inventory.timber - 2 },
      farmPlots: [
        ...state.farmPlots,
        { id: `plot_${Date.now()}`, x: Number(x.toFixed(1)), z: Number(z.toFixed(1)), crop: null, progress: 0, watered: false },
      ],
    },
  };
}

export function purchaseAnimal(state: WorldState, kind: AnimalKind, customName: string): { state: WorldState; error?: string } {
  const spec = ANIMAL_CATALOG[kind];
  if (state.knight.gold < spec.goldCost) return { state, error: 'Not enough silver coin.' };
  if (state.inventory.wheat < spec.feedCost) return { state, error: `Need ${spec.feedCost} wheat for initial fodder.` };

  const coat = spec.coatColors[state.animals.length % spec.coatColors.length];
  const angle = state.animals.length * 1.15;
  const x = spec.isMount ? -11 + Math.cos(angle) * 4 : -12 + Math.cos(angle) * 5;
  const z = spec.isMount ? 5 + Math.sin(angle) * 4 : 14 + Math.sin(angle) * 4;
  const extraStamina = hasSkill(state, 'stew_2') ? 30 : 0;

  const animal = {
    id: `ani_${Date.now()}_${Math.floor(Math.random() * 999)}`,
    kind,
    name: customName.trim() || `${spec.name.split(' ').pop()} ${state.animals.length + 1}`,
    x,
    z,
    heading: angle,
    coatColor: coat,
    isMount: spec.isMount,
    speed: spec.speed,
    stamina: spec.stamina + extraStamina,
    yieldTimer: 28,
  };

  let next: WorldState = {
    ...state,
    knight: { ...state.knight, gold: state.knight.gold - spec.goldCost },
    inventory: { ...state.inventory, wheat: state.inventory.wheat - spec.feedCost },
    animals: [...state.animals, animal],
    chronicle: [
      { id: `c_${Date.now()}`, day: state.day, text: `Acquired ${spec.name} named ${animal.name} for the estate.` },
      ...state.chronicle.slice(0, 18),
    ],
  };
  next = grantXpAndRenown(next, 25, spec.isMount ? 24 : 12);
  return { state: next };
}

export function executeTrade(
  state: WorldState,
  kingdomId: string,
  resource: ResourceId,
  mode: 'buy' | 'sell',
  qty = 1
): { state: WorldState; error?: string } {
  const kingdom = state.kingdoms.find((k) => k.id === kingdomId);
  if (!kingdom) return { state, error: 'Kingdom not found.' };
  if (kingdom.status === 'At War') return { state, error: 'Trade caravans are suspended during open war.' };

  const unitPrice = getTradePrice(state, kingdom, resource, mode);
  const total = unitPrice * qty;

  if (mode === 'buy') {
    if (state.knight.gold < total) return { state, error: 'Not enough silver coin.' };
    const nextInv = { ...state.inventory, [resource]: (state.inventory[resource] || 0) + qty };
    return {
      state: grantXpAndRenown(
        {
          ...state,
          knight: { ...state.knight, gold: state.knight.gold - total },
          inventory: nextInv,
        },
        8 * qty,
        3
      ),
    };
  } else {
    if ((state.inventory[resource] || 0) < qty) return { state, error: 'Not enough stock to sell.' };
    const nextInv = { ...state.inventory, [resource]: state.inventory[resource] - qty };
    const kingdoms = state.kingdoms.map((k) => {
      if (k.id !== kingdomId) return k;
      const relation = Math.min(100, k.relation + 1);
      return { ...k, relation, status: computeDiplomaticStatus(relation, k.status === 'At War', k.status === 'Allied') };
    });
    return {
      state: grantXpAndRenown(
        {
          ...state,
          knight: { ...state.knight, gold: state.knight.gold + total },
          inventory: nextInv,
          kingdoms,
        },
        10 * qty,
        4
      ),
    };
  }
}

export function performDiplomacy(
  state: WorldState,
  kingdomId: string,
  action: 'envoy' | 'gift' | 'alliance' | 'peace' | 'pledge'
): { state: WorldState; error?: string } {
  const target = state.kingdoms.find((k) => k.id === kingdomId);
  if (!target) return { state, error: 'Kingdom not found.' };

  const mult = hasSkill(state, 'chiv_1') ? 1.25 : 1.0;

  if (action === 'pledge') {
    const kingdoms = state.kingdoms.map((k) => {
      if (k.id === kingdomId) {
        const rel = Math.max(k.relation, 65);
        return { ...k, relation: rel, status: 'Allied' as const };
      }
      return k;
    });
    return {
      state: {
        ...state,
        kingdoms,
        knight: {
          ...state.knight,
          pledgedKingdomId: target.id,
          primaryColor: target.primaryColor,
          secondaryColor: target.secondaryColor,
          crest: target.crest,
        },
        chronicle: [
          { id: `c_${Date.now()}`, day: state.day, text: `Swore feudal oath to ${target.name} under ${target.ruler}.` },
          ...state.chronicle.slice(0, 18),
        ],
      },
    };
  }

  if (action === 'envoy') {
    if (state.knight.gold < 30) return { state, error: 'Sending a herald costs 30 silver.' };
    const gain = Math.round(12 * mult);
    const kingdoms = state.kingdoms.map((k) => {
      if (k.id !== kingdomId) return k;
      const relation = Math.min(100, k.relation + gain);
      return { ...k, relation, status: computeDiplomaticStatus(relation, k.status === 'At War', k.status === 'Allied') };
    });
    return {
      state: grantXpAndRenown(
        { ...state, knight: { ...state.knight, gold: state.knight.gold - 30 }, kingdoms },
        20,
        14
      ),
    };
  }

  if (action === 'gift') {
    if (state.knight.gold < 75) return { state, error: 'Tribute chest costs 75 silver.' };
    const gain = Math.round(24 * mult);
    const kingdoms = state.kingdoms.map((k) => {
      if (k.id !== kingdomId) return k;
      const relation = Math.min(100, k.relation + gain);
      return { ...k, relation, status: computeDiplomaticStatus(relation, k.status === 'At War', k.status === 'Allied') };
    });
    return {
      state: grantXpAndRenown(
        { ...state, knight: { ...state.knight, gold: state.knight.gold - 75 }, kingdoms },
        30,
        22
      ),
    };
  }

  if (action === 'alliance') {
    if (target.relation < 45) return { state, error: 'Need at least +45 relation to sign a formal alliance.' };
    const kingdoms = state.kingdoms.map((k) =>
      k.id === kingdomId ? { ...k, relation: Math.max(k.relation, 75), status: 'Allied' as const } : k
    );
    return {
      state: grantXpAndRenown(
        {
          ...state,
          kingdoms,
          chronicle: [
            { id: `c_${Date.now()}`, day: state.day, text: `Sealed a mutual pact of alliance with ${target.name}.` },
            ...state.chronicle.slice(0, 18),
          ],
        },
        45,
        40
      ),
    };
  }

  if (action === 'peace') {
    if (state.knight.gold < 110) return { state, error: 'Brokering an armistice requires 110 silver.' };
    const kingdoms = state.kingdoms.map((k) => {
      if (k.id === kingdomId) {
        return {
          ...k,
          relation: Math.max(5, k.relation + 40),
          status: 'Neutral' as const,
          atWarWith: k.atWarWith.filter((id) => id !== state.knight.pledgedKingdomId),
        };
      }
      if (k.id === state.knight.pledgedKingdomId) {
        return { ...k, atWarWith: k.atWarWith.filter((id) => id !== kingdomId) };
      }
      return k;
    });
    return {
      state: grantXpAndRenown(
        {
          ...state,
          knight: { ...state.knight, gold: state.knight.gold - 110 },
          kingdoms,
          chronicle: [
            { id: `c_${Date.now()}`, day: state.day, text: `Brokered an honorable peace treaty with ${target.name}.` },
            ...state.chronicle.slice(0, 18),
          ],
        },
        55,
        45
      ),
    };
  }

  return { state };
}

export function unlockSkillNode(state: WorldState, skillId: string): { state: WorldState; error?: string } {
  const node = SKILL_TREE.find((s) => s.id === skillId);
  if (!node) return { state, error: 'Skill not found.' };
  if (state.knight.unlockedSkills.includes(skillId)) return { state, error: 'Already mastered.' };
  if (node.requires && !state.knight.unlockedSkills.includes(node.requires)) {
    return { state, error: 'Unlock the prerequisite skill first.' };
  }
  if (state.knight.skillPoints < node.cost) {
    return { state, error: 'Not enough skill points.' };
  }
  return {
    state: {
      ...state,
      knight: {
        ...state.knight,
        skillPoints: state.knight.skillPoints - node.cost,
        unlockedSkills: [...state.knight.unlockedSkills, skillId],
      },
    },
  };
}

export function promoteFeudalRank(state: WorldState): { state: WorldState; error?: string } {
  const nextRank = getNextRankDef(state);
  if (!nextRank) return { state, error: 'Already hold the highest title in the realm.' };
  if (state.knight.renown < nextRank.renownRequired) {
    return { state, error: `Requires ${nextRank.renownRequired} Renown.` };
  }
  if (state.knight.gold < nextRank.goldCost) {
    return { state, error: `Requires ${nextRank.goldCost} silver for royal letters patent.` };
  }
  return {
    state: {
      ...state,
      knight: {
        ...state.knight,
        rank: nextRank.id,
        gold: state.knight.gold - nextRank.goldCost,
        skillPoints: state.knight.skillPoints + 1,
      },
      chronicle: [
        { id: `c_${Date.now()}`, day: state.day, text: `Elevated by royal charter to the rank of ${nextRank.title}!` },
        ...state.chronicle.slice(0, 18),
      ],
    },
  };
}

export function courtNobleAction(
  state: WorldState,
  nobleId: string,
  action: 'gift' | 'feast' | 'propose'
): { state: WorldState; error?: string } {
  const noble = state.nobles.find((n) => n.id === nobleId);
  if (!noble) return { state, error: 'Noble not found.' };

  const mult = hasSkill(state, 'chiv_1') ? 1.25 : 1.0;

  if (action === 'gift') {
    const giftRes = noble.preferredGift;
    if ((state.inventory[giftRes] || 0) < 2) {
      return { state, error: `Need 2 ${RESOURCE_META[giftRes].name} to present a fitting gift.` };
    }
    const gain = Math.round(18 * mult);
    const nobles = state.nobles.map((n) =>
      n.id === nobleId ? { ...n, affinity: Math.min(100, n.affinity + gain), courted: true } : n
    );
    return {
      state: grantXpAndRenown(
        {
          ...state,
          inventory: { ...state.inventory, [giftRes]: state.inventory[giftRes] - 2 },
          nobles,
        },
        22,
        14
      ),
    };
  }

  if (action === 'feast') {
    if (state.knight.gold < 60 || state.inventory.bread < 2) {
      return { state, error: 'Hosting a manor feast costs 60 silver and 2 Hearth Bread.' };
    }
    const gain = Math.round(24 * mult);
    const nobles = state.nobles.map((n) =>
      n.id === nobleId ? { ...n, affinity: Math.min(100, n.affinity + gain), courted: true } : n
    );
    return {
      state: grantXpAndRenown(
        {
          ...state,
          knight: { ...state.knight, gold: state.knight.gold - 60 },
          inventory: { ...state.inventory, bread: state.inventory.bread - 2 },
          nobles,
        },
        32,
        25
      ),
    };
  }

  if (action === 'propose') {
    if (state.dynasty.spouseId) return { state, error: 'You are already wed in dynastic union.' };
    if (noble.affinity < 70) return { state, error: 'Build at least 70 affinity before proposing marriage.' };

    const nobles = state.nobles.map((n) => (n.id === nobleId ? { ...n, married: true, affinity: 100 } : n));
    const kingdoms = state.kingdoms.map((k) =>
      k.id === noble.kingdomId ? { ...k, relation: Math.max(k.relation, 85), status: 'Allied' as const } : k
    );
    const heirNames = ['Alaric', 'Eleanor', 'Godfrey', 'Matilda', 'Cedric', 'Rosalind'];
    const firstHeir = {
      id: `heir_${Date.now()}`,
      name: heirNames[state.dynasty.heirs.length % heirNames.length],
      age: 1,
      aptitude: noble.trait,
    };

    return {
      state: grantXpAndRenown(
        {
          ...state,
          nobles,
          kingdoms,
          dynasty: {
            ...state.dynasty,
            spouseId: noble.id,
            heirs: [...state.dynasty.heirs, firstHeir],
          },
          chronicle: [
            {
              id: `c_${Date.now()}`,
              day: state.day,
              text: `Wed ${noble.name} of ${noble.house}, sealing a lasting dynastic alliance!`,
            },
            ...state.chronicle.slice(0, 18),
          ],
        },
        90,
        85
      ),
    };
  }

  return { state };
}

export function recruitTroop(state: WorldState, troop: TroopType): { state: WorldState; error?: string } {
  const rank = getRankDef(state);
  if (getTotalRetinueCount(state) >= rank.maxTroops) {
    return { state, error: `Retinue limit (${rank.maxTroops}) reached for ${rank.title}.` };
  }
  const spec = TROOP_COSTS[troop];
  if (state.knight.gold < spec.gold) return { state, error: `Need ${spec.gold} silver to muster ${spec.name}.` };
  if (state.inventory.bread < spec.food) return { state, error: `Need ${spec.food} Hearth Bread for provisions.` };

  return {
    state: {
      ...state,
      knight: { ...state.knight, gold: state.knight.gold - spec.gold },
      inventory: { ...state.inventory, bread: state.inventory.bread - spec.food },
      retinue: {
        ...state.retinue,
        [troop]: state.retinue[troop] + 1,
      },
    },
  };
}

export function startSiegeCampaign(state: WorldState, targetKingdomId: string): { state: WorldState; error?: string } {
  const target = state.kingdoms.find((k) => k.id === targetKingdomId);
  if (!target) return { state, error: 'Target kingdom not found.' };
  const totalAllied = Math.max(4, getTotalRetinueCount(state));
  const enemyTotal = Math.max(8, Math.round(target.militaryStrength * 0.22));

  return {
    state: {
      ...state,
      siege: {
        active: true,
        targetKingdomId: target.id,
        targetKingdomName: target.name,
        alliedRemaining: totalAllied,
        alliedTotal: totalAllied,
        enemyRemaining: enemyTotal,
        enemyTotal,
        gateIntegrity: 100,
        order: 'shieldwall',
        morale: 84,
        outcome: 'ongoing',
      },
      chronicle: [
        { id: `c_${Date.now()}`, day: state.day, text: `Marched your retinue to lay siege to a border fortress of ${target.name}.` },
        ...state.chronicle.slice(0, 18),
      ],
    },
  };
}

export function setSiegeOrder(state: WorldState, order: TacticalOrder): WorldState {
  if (!state.siege || !state.siege.active) return state;
  return {
    ...state,
    siege: { ...state.siege, order },
  };
}

export function eatProvision(state: WorldState, resource: ResourceId): { state: WorldState; error?: string } {
  const meta = RESOURCE_META[resource];
  if (!meta.edible) return { state, error: 'Not edible.' };
  if ((state.inventory[resource] || 0) < 1) return { state, error: 'None in inventory.' };

  return {
    state: {
      ...state,
      inventory: { ...state.inventory, [resource]: state.inventory[resource] - 1 },
      knight: {
        ...state.knight,
        hunger: Math.min(100, Math.max(0, state.knight.hunger + meta.edible.hunger)),
        thirst: Math.min(100, Math.max(0, state.knight.thirst + meta.edible.thirst)),
        health: Math.min(state.knight.maxHealth, state.knight.health + meta.edible.health),
      },
    },
  };
}

export function stepWorldSimulation(state: WorldState, dtSeconds: number, nearFire = false): WorldState {
  // 1 day = 240 real seconds (~4 mins for cozy day/night cycle)
  const hoursDelta = (dtSeconds / 240) * 24;
  let timeOfDay = state.timeOfDay + hoursDelta;
  let day = state.day;
  let gold = state.knight.gold;
  let chronicle = state.chronicle;
  let kingdoms = state.kingdoms;

  if (timeOfDay >= 24) {
    timeOfDay -= 24;
    day += 1;
    const rank = getRankDef(state);
    const taxMult = hasSkill(state, 'stew_3') ? 1.4 : 1.0;
    const dailyTax = Math.round(rank.dailyTaxIncome * taxMult);
    gold += dailyTax;
    chronicle = [
      { id: `day_${day}`, day, text: `Day ${day} dawns. Collected ${dailyTax} silver in estate rents and tithes.` },
      ...chronicle.slice(0, 18),
    ];

    // Gentle living kingdom diplomacy drift each day
    kingdoms = state.kingdoms.map((k, idx) => {
      if ((day + idx) % 4 === 0 && k.id !== state.knight.pledgedKingdomId) {
        const drift = ((day * 7 + idx * 13) % 5) - 2;
        const relation = Math.max(-100, Math.min(100, k.relation + drift));
        return {
          ...k,
          relation,
          status: computeDiplomaticStatus(relation, k.status === 'At War', k.status === 'Allied'),
        };
      }
      return k;
    });
  }

  // Dynamic Weather cycling
  let weather: WeatherType = state.weather;
  let weatherTimer = state.weatherTimer - dtSeconds;
  if (weatherTimer <= 0) {
    const cycle: WeatherType[] = ['clear', 'overcast', 'rain', 'clear', 'storm', 'frost'];
    const nextIdx = (cycle.indexOf(weather) + 1 + (day % 2)) % cycle.length;
    weather = cycle[nextIdx];
    weatherTimer = 75 + ((day * 17) % 55);
  }

  // Crop growth (boosted by rain & stewardship skill)
  const isRaining = weather === 'rain' || weather === 'storm';
  const growthSkillMult = hasSkill(state, 'stew_1') ? 1.35 : 1.0;
  const farmPlots = state.farmPlots.map((p) => {
    if (!p.crop) return p;
    const def = CROP_DEFS[p.crop];
    const watered = p.watered || isRaining;
    const rate = (watered ? 1.45 : 0.8) * growthSkillMult;
    return {
      ...p,
      watered,
      progress: Math.min(1, p.progress + (dtSeconds / def.growSeconds) * rate),
    };
  });

  // Animal yields
  const yieldMult = hasSkill(state, 'stew_2') ? 1.85 : 1.0;
  const inventory = { ...state.inventory };
  const animals = state.animals.map((a) => {
    const spec = ANIMAL_CATALOG[a.kind];
    if (!spec.yieldResource) return a;
    const nextTimer = a.yieldTimer - dtSeconds * yieldMult;
    if (nextTimer <= 0) {
      inventory[spec.yieldResource] = (inventory[spec.yieldResource] || 0) + 1;
      return { ...a, yieldTimer: 36 };
    }
    return { ...a, yieldTimer: nextTimer };
  });

  // Gentle cozy survival needs decay (never punitive, easy to top off at hearth/well/larder)
  const hunger = Math.max(15, state.knight.hunger - dtSeconds * 0.14);
  const thirst = Math.max(15, state.knight.thirst - dtSeconds * 0.18);
  const coldFactor = weather === 'frost' ? 0.45 : weather === 'storm' ? 0.25 : 0.04;
  const armorWarmthShield = Math.min(0.8, state.knight.equippedArmor.warmth / 70);
  const warmthDelta = nearFire ? 3.5 : -coldFactor * (1 - armorWarmthShield) + (weather === 'clear' ? 0.35 : 0);
  const warmth = Math.max(25, Math.min(100, state.knight.warmth + warmthDelta * dtSeconds));

  // Passive gentle health recovery when well-fed & warm
  const healthRegen = hunger > 50 && warmth > 45 ? 0.8 * dtSeconds : 0;
  const health = Math.min(state.knight.maxHealth, state.knight.health + healthRegen);

  return {
    ...state,
    day,
    timeOfDay,
    weather,
    weatherTimer,
    inventory,
    kingdoms,
    farmPlots,
    animals,
    chronicle,
    knight: {
      ...state.knight,
      gold,
      hunger,
      thirst,
      warmth,
      health,
    },
  };
}
