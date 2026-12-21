// 純正状態の戦闘力（B18 の根拠）：node docs/audit/scripts/critic/rating.mjs
import { CARS } from '../../../../src/data/cars.js';
import { buildSpec } from '../../../../src/physics/spec.js';
for (const id of ['R34-GTR', '86-GR', 'R35-GTR']) console.log(id, buildSpec(id, { ...CARS[id].stock }).rating);
