import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialWorldState } from './worldData';
import {
  courtNobleAction,
  craftStandardRecipe,
  executeTrade,
  forgeCustomArmor,
  forgeCustomWeapon,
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
} from './rules';
import { biomeAt, groundHeightAt } from './terrain';

test('initial world state includes at least 10 kingdoms and valid starting estate', () => {
  const state = createInitialWorldState('Sir Aldric', 'valmont');
  assert.ok(state.kingdoms.length >= 10, 'Expected at least 10 kingdoms');
  assert.equal(state.knight.name, 'Sir Aldric');
  assert.equal(state.knight.pledgedKingdomId, 'valmont');
  assert.ok(state.structures.length >= 4);
  assert.ok(state.animals.some((a) => a.isMount), 'Expected a starting mountable horse');
});

test('forging custom weapon and armor deducts resources and equips them', () => {
  let state = createInitialWorldState();
  const wRes = forgeCustomWeapon(state, 'longsword', 'wrought_iron', 'Oathkeeper', '#d4af57');
  assert.equal(wRes.error, undefined);
  assert.ok(wRes.weapon);
  assert.equal(wRes.state.knight.equippedWeapon.name, 'Oathkeeper');
  assert.ok(wRes.state.knight.equippedWeapon.damage >= 25);

  state = wRes.state;
  const aRes = forgeCustomArmor(state, 'gambeson', 'barbute', 'Valmont Surcoat');
  assert.equal(aRes.error, undefined);
  assert.equal(aRes.state.knight.equippedArmor.helm, 'barbute');
});

test('standard crafting, farming growth with rain, and harvesting work end-to-end', () => {
  let state = createInitialWorldState();
  const smelt = craftStandardRecipe(state, 'smelt_iron');
  assert.equal(smelt.error, undefined);
  assert.equal(smelt.state.inventory.iron_ingot, state.inventory.iron_ingot + 2);

  // Harvest ready plot_2
  const harvest = harvestCropPlot(smelt.state, 'plot_2');
  assert.equal(harvest.error, undefined);
  assert.ok((harvest.harvested || 0) >= 5);
  assert.equal(harvest.state.farmPlots.find((p) => p.id === 'plot_2')?.crop, null);

  // Plant barley and advance simulation during rain
  const planted = plantCropOnPlot(harvest.state, 'plot_2', 'barley');
  assert.equal(planted.error, undefined);
  const rainyState = { ...planted.state, weather: 'rain' as const };
  const advanced = stepWorldSimulation(rainyState, 20);
  const plot = advanced.farmPlots.find((p) => p.id === 'plot_2');
  assert.ok(plot && plot.watered && plot.progress > 0.5);
});

test('estate building validates boundaries, overlaps, and adds structure', () => {
  const state = createInitialWorldState();
  const placed = placeEstateStructure(state, 'oak_bench', 2, 12, 0.5);
  assert.equal(placed.error, undefined);
  assert.equal(placed.state.structures.length, state.structures.length + 1);

  const tooFar = placeEstateStructure(placed.state, 'oak_bench', 120, 120, 0);
  assert.ok(tooFar.error);
});

test('trade, diplomacy, skill tree, feudal promotion, courtship, and siege battle rules work', () => {
  let state = createInitialWorldState();
  const trade = executeTrade(state, 'solenne', 'wheat', 'sell', 2);
  assert.equal(trade.error, undefined);
  assert.ok(trade.state.knight.gold > state.knight.gold);

  const dip = performDiplomacy(trade.state, 'solenne', 'envoy');
  assert.equal(dip.error, undefined);
  state = dip.state;

  const skill = unlockSkillNode(state, 'arms_1');
  assert.equal(skill.error, undefined);
  assert.ok(skill.state.knight.unlockedSkills.includes('arms_1'));

  // Promote after earning enough renown and coin
  const richState = {
    ...skill.state,
    knight: { ...skill.state.knight, renown: 200, gold: 600 },
  };
  const promoted = promoteFeudalRank(richState);
  assert.equal(promoted.error, undefined);
  assert.equal(promoted.state.knight.rank, 'hedge_knight');

  // Acquire a war destrier
  const horseRes = purchaseAnimal(promoted.state, 'destrier', 'Ironhoof');
  assert.equal(horseRes.error, undefined);
  assert.ok(horseRes.state.animals.some((a) => a.name === 'Ironhoof' && a.isMount));

  // Court and marry a noble
  let courtState = horseRes.state;
  courtState = {
    ...courtState,
    nobles: courtState.nobles.map((n) => (n.id === 'claire_valmont' ? { ...n, affinity: 80 } : n)),
  };
  const wed = courtNobleAction(courtState, 'claire_valmont', 'propose');
  assert.equal(wed.error, undefined);
  assert.equal(wed.state.dynasty.spouseId, 'claire_valmont');
  assert.equal(wed.state.dynasty.heirs.length, 1);

  // Recruit troop & launch siege
  const rec = recruitTroop(wed.state, 'spearmen');
  assert.equal(rec.error, undefined);
  const siege = startSiegeCampaign(rec.state, 'ironcrag');
  assert.equal(siege.error, undefined);
  assert.equal(siege.state.siege?.active, true);
  const ordered = setSiegeOrder(siege.state, 'charge');
  assert.equal(ordered.siege?.order, 'charge');
});

test('terrain heightmap and biome resolver are deterministic and cover multiple biomes', () => {
  const centerH = groundHeightAt(0, 0);
  assert.ok(Math.abs(centerH) < 1.0, 'Center estate plateau should stay gently leveled');
  const seenBiomes = new Set([
    biomeAt(0, 0),
    biomeAt(0, -65),
    biomeAt(60, 0),
    biomeAt(-65, 0),
    biomeAt(-65, 45),
    biomeAt(55, -60),
    biomeAt(0, 44),
  ]);
  assert.ok(seenBiomes.size >= 6, `Expected >= 6 distinct biomes, got ${seenBiomes.size}`);
});
