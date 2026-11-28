'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const THREE = require('../vendor/three.min.js');

const source = fs.readFileSync(require.resolve('../game.js'), 'utf8');
function gameFunction(name) {
  const start = source.indexOf('  function ' + name + '(');
  const end = source.indexOf('\n  function ', start + 3);
  assert(start >= 0 && end > start, name);
  return source.slice(start, end);
}

const actors = new THREE.Group();
const shared = new THREE.BoxGeometry();
function actor(kind, type, team, x = 0) {
  const mesh = new THREE.Group();
  mesh.position.x = x;
  const unique = new THREE.BoxGeometry();
  const material = new THREE.MeshBasicMaterial();
  mesh.add(new THREE.Mesh(shared, material), new THREE.Mesh(unique, material));
  actors.add(mesh);
  return { kind, type, team, hp: 1, radius: 1, mesh, label: { remove() {} }, unique };
}

const attacker = actor('tank', 'unit', 'player');
const casualty = actor('tank', 'unit', 'enemy');
const obstacle = actor('turret', 'building', 'enemy');
const hq = actor('base', 'building', 'enemy');
const ally = actor('tank', 'unit', 'enemy');
const depot = actor('refinery', 'building', 'enemy');
let sharedDisposals = 0, uniqueDisposals = 0, blocks = 0;
shared.addEventListener('dispose', () => sharedDisposals++);
casualty.unique.addEventListener('dispose', () => uniqueDisposals++);

const ctx = {
  actors, sharedActorGeometries: new Set([shared]), selected: new Set([casualty]),
  units: [attacker, casualty, ally], buildings: [obstacle, hq, depot],
  navVersion: 1, wallVersion: -1, wallGrids: new Map(), net: { active: true },
  COLS: 2, ROWS: 2, CELL: 1.5, HALF_X: 1, HALF_Z: 1,
  blocked: () => { blocks++; return false; }, explode() {},
  isBuilding: e => e.type === 'building', localTeam: 'player',
  eliminated: [], matchTeams: ['player', 'enemy'], queueFor: () => [],
  showResult() {}, announce() {}
};
ctx.living = () => [...ctx.units, ...ctx.buildings].filter(entity => entity.hp > 0);
vm.createContext(ctx);
vm.runInContext(['routeWalls', 'releaseUnitDamage', 'disposeActorGeometry', 'removeActor', 'destroy'].map(gameFunction).join('\n'), ctx);

ctx.routeWalls(1);
casualty.hp = 0;
ctx.destroy(casualty);
ctx.routeWalls(1);
assert.equal(blocks, 4, 'mobile casualties must reuse the static navigation grid');
assert.equal(casualty.mesh.parent, null);
assert.equal(ctx.selected.size, 0);
assert.equal(uniqueDisposals, 1);
assert.equal(sharedDisposals, 0);

obstacle.hp = 0;
ctx.destroy(obstacle);
ctx.routeWalls(1);
assert.equal(blocks, 8, 'destroying a structure must invalidate the navigation grid');
assert.equal(obstacle.mesh.parent, null);
assert(!ctx.buildings.includes(obstacle));

hq.hp = 0;
ctx.destroy(hq);
assert.equal(ctx.outcome, 'victory');
assert.deepEqual(actors.children, [attacker.mesh], 'HQ elimination must detach the remaining defeated army');
assert.equal(ctx.units.length, 1);
assert.equal(ctx.buildings.length, 0);
console.log('PASS battle mesh disposal, navigation cache invalidation and HQ elimination.');
