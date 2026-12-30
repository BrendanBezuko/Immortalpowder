// Grabs by direction held while grabbing (Space + A/D for side, W/S for nose/tail). Let go, and the same
// direction again in the same air is its harder one, from the second set.
//
// pose is what the board does, in its own frame (nose -z, toe edge +x): lift towards you, rx nose up, ry yaw, rz heel
// edge down. lead / rear say where each hand takes hold: [x across, z along].
const TOE = 0.14, HEEL = -0.14, TIP = 0.74
const G = (name, points, lift, rx, ry, rz, lead, rear) => ({ name, points, pose: { lift, rx, ry, rz }, lead, rear })
const SETS = [
  {
    '0,0': G('Indy', 50, 0.4, 0.05, 0, 0.3, null, [TOE, 0.03]),
    '-1,0': G('Melon', 60, 0.42, 0.08, 0.15, -0.35, [HEEL, -0.03], null),
    '1,0': G('Mute', 60, 0.42, 0.12, -0.3, 0.3, [TOE, -0.06], null),
    '0,1': G('Nose', 60, 0.34, 0.6, 0, 0, [0, -TIP], null),
    '0,-1': G('Tail', 60, 0.34, -0.6, 0, 0, null, [0, TIP]),
    '-1,1': G('Japan', 75, 0.55, 0.45, -0.75, 0.6, [TOE, -0.12], null),
    '1,1': G('Method', 90, 0.6, 0.15, 0.8, -0.85, [HEEL, -0.1], null),
    '-1,-1': G('Stalefish', 80, 0.42, -0.2, -0.3, -0.4, null, [HEEL, 0.05]),
    '1,-1': G('Roast Beef', 80, 0.48, -0.1, 0.35, -0.2, null, [HEEL, -0.02]),
  },
  {
    '0,0': G('Truck Driver', 100, 0.5, 0.05, 0, 0, [HEEL, -0.03], [TOE, 0.03]),
    '-1,0': G('Seatbelt', 90, 0.45, -0.4, 0.3, 0.2, [TOE, 0.52], null),
    '1,0': G('Crail', 90, 0.45, 0.45, 0.25, 0.3, null, [TOE, -0.52]),
    '0,1': G('Rocket Air', 100, 0.38, 0.95, 0, 0, [-0.08, -TIP], [0.08, -TIP]),
    '0,-1': G('Bloody Dracula', 100, 0.38, -0.85, 0, 0, [-0.08, TIP], [0.08, TIP]),
    '-1,1': G('Taipan', 95, 0.55, 0.3, -0.5, 0.45, [TOE, -0.38], null),
    '1,1': G('Nuclear', 95, 0.52, 0.35, 0.45, -0.5, null, [HEEL, -0.42]),
    '-1,-1': G('Chicken Salad', 95, 0.5, -0.15, -0.5, -0.35, null, [HEEL, -0.06]),
    '1,-1': G('Canadian Bacon', 95, 0.5, -0.3, 0.4, 0.35, null, [TOE, 0.1]),
  },
]
export const GRABS = Object.fromEntries(SETS.flatMap((s) => Object.values(s)).map((g) => [g.name, g]))
export const GRAB_POINTS = Object.fromEntries(Object.values(GRABS).map((g) => [g.name, g.points]))
export function grabName(gx, gy, set = 0) {
  return SETS[set][`${Math.sign(gx || 0)},${Math.sign(gy || 0)}`].name
}
// every direction with its grab from each set, for the lists
export const grabList = () => [[0, 0], [-1, 0], [1, 0], [0, 1], [0, -1], [-1, 1], [1, 1], [-1, -1], [1, -1]].map(([gx, gy]) => ({ gx, gy, sets: SETS.map((s) => s[`${gx},${gy}`]) }))
// where the hands go, in words
const spot = ([x, z]) => (z <= -0.7 ? 'nose' : z >= 0.7 ? 'tail' : (x > 0 ? 'toe edge' : 'heel edge') + (z < -0.3 ? ' near the nose' : z > 0.3 ? ' near the tail' : ''))
export function holdOf(g) {
  if (g.lead && g.rear && spot(g.lead) === spot(g.rear)) return `Both hands, ${spot(g.lead)}`
  return [g.lead && `Front hand, ${spot(g.lead)}`, g.rear && `${g.lead ? 'back' : 'Back'} hand, ${spot(g.rear)}`].filter(Boolean).join('; ')
}
