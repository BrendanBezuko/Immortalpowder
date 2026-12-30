// The training slope and the lessons ridden on it. Pure, so it can be tested.
//
// The slope never ends: park.js lays the same stretch of jumps, rails and boxes again and again down the hill, so
// whatever a lesson asks for comes round once more a few seconds after you miss it.
const TAU = Math.PI * 2

// what the slope needs the settings to be; the player's own come back on leaving
export const SCHOOL_CFG = {
  school: true, dem: null, place: null, resort: null, region: 'default', mountainName: '',
  features: 0, pillows: 0, cliffs: 0, park: 1, treeDensity: 0.45, conditions: 'packed', weatherMode: 'clear', timeOfDay: 10, dayLength: 0,
  crewCount: 3, crewStyle: 'retro',
}

const deg = (a) => Math.round((Math.abs(a) * 180) / Math.PI)
const landed = (e) => e.type === 'land' && e.clean
// A lesson: what to do (keys / thumb), and its steps, each a word for the checklist and a test. A test gets
// { ev } for something that happened or { p, input, dt, look } for a moment of riding; true for `hold` seconds of riding
// (or once, for an event) ticks it off.
const S = (text, on, hold = 0) => ({ text, on, hold })
const L = (id, title, keys, thumb, ...steps) => ({ id, title, keys, thumb, steps })
const riding = (f) => (q) => !!q.p && !q.p.walking && f(q.p, q.input, q)
const event = (f) => (q) => !!q.ev && f(q.ev)
const did = (name) => event((e) => e.type === 'did' && e.what === name)

export const LESSONS = [
  L('carve', 'Carve', 'Hold [A] to carve left and [D] to carve right.', 'Push your left thumb left and right to carve.',
    S('Left', riding((p) => p.grounded && p.edge < -0.5), 0.5), S('Right', riding((p) => p.grounded && p.edge > 0.5), 0.5)),
  L('fast', 'Go faster', 'Hold [W]. It drives you forward on the nose of the board.', 'Push the stick up. It drives you forward on the nose of the board.',
    S('Hold it', riding((p, i) => p.grounded && !!i.tuck && !i.jumpHeld), 1.2)),
  L('tail', 'Tail press', 'Hold [S] on its own to lean back on the tail.', 'Pull the stick straight down to lean back on the tail.',
    S('Hold it', riding((p) => p.grounded && p.press < -0.7), 1)),
  L('brake', 'Brake', 'Hold a side first, then add [W] or [S], or press both at once: [A] brakes on your heels, [D] on your toes.', 'Hold Brake and steer: left for heels, right for toes. Or push the stick to a side, then round to a corner.',
    S('Heels', riding((p) => p.grounded && p.stop < -0.7), 0.4), S('Toes', riding((p) => p.grounded && p.stop > 0.7), 0.4)),
  L('butter', 'Butter', 'Get some speed. Hold [W] for the nose or [S] for the tail first, then add [A] or [D] to swing the board round. Let go half way.', 'Get some speed. Push the stick up or down first, then round to a side to swing the board. Let go half way.',
    S('Half a turn', event((e) => e.type === 'butter' && e.half >= 1))),
  L('back', 'Look back', 'Hold [C] to look back at your line.', 'Hold Look back to see your line.',
    S('Look', (q) => !!q.p && !!q.look, 0.5)),
  L('ollie', 'Ollie', 'Hold [Space] to crouch, let go to pop. The longer you hold, the higher.', 'Hold Jump to crouch, let go to pop. The longer you hold, the higher.',
    S('Pop', event((e) => e.type === 'launch' && e.pop))),
  L('jump', 'Hit a jump', 'Ride straight up a ramp in the middle and let go of [Space] at the lip.', 'Ride straight up a ramp in the middle and let go of Jump at the lip.',
    S('Land it', event((e) => landed(e) && e.airTime > 0.9))),
  L('spin', 'Spin', 'Before a jump, hold [A] or [D] with [Space], then let go of both at the lip. A carve into the jump adds to it. You keep turning until you land.', 'Before a jump, hold Jump and push the stick to a side, then let go at the lip. A carve into the jump adds to it.',
    S('Land a 180 or more', event((e) => landed(e) && deg(e.spin) >= 170 && e.airTime > 0.45)), S('Land a 360 or more', event((e) => landed(e) && deg(e.spin) >= 340))),
  L('air', 'Work the spin', 'While you spin in the air, press [A] or [D] the way you are spinning to turn faster, and the other one to slow down. Not spinning? Either one starts a 180.', 'While you spin in the air, push the stick the way you are spinning to turn faster, and the other way to slow down.',
    S('Faster', riding((p) => !!p.throw && p.throw.lean > 1.2), 0.1), S('Slower', riding((p) => !!p.throw && p.throw.lean < 0.8), 0.1)),
  L('grab', 'Grab', 'In the air hold [Space], then press a direction. The grab locks in. Let go of [Space] before you land.', 'In the air hold Grab, then push the stick. The grab locks in. Let go before you land.',
    S('Lock one in', riding((p) => !p.grounded && !!p.grabLock), 0.1), S('Land it', event((e) => landed(e) && !!e.grab))),
  L('regrab', 'Grab again', 'Off a jump: grab, let go of [Space], then [Space] and the same direction again for one of nine more. Any other direction is its plain grab.', 'Off a jump: grab, let go, then hold and push the same way again for one of nine more.',
    S('Second grab', riding((p) => !p.grounded && p.grabSet === 1 && !!p.grabLock), 0.05)),
  L('front', 'Front flip', 'Before a jump, hold [W] with [Space] and let go at the lip.', 'Before a jump, hold Jump and push the stick up, then let go at the lip.',
    S('Land it', event((e) => landed(e) && e.flip > TAU * 0.85))),
  L('backflip', 'Back flip', 'The same with [S]: hold [S] and [Space] before the jump, let go at the lip.', 'The same with the stick pulled down.',
    S('Land it', event((e) => landed(e) && e.flip < -TAU * 0.85))),
  L('cork', 'Cork', 'Load the spin first: hold [A] or [D], then add [W], with [Space]. Let go at the lip.', 'Load the spin first: hold Jump, stick to a side, then round to the top corner. Let go at the lip.',
    S('Land it', event((e) => landed(e) && e.cork > TAU * 0.85 && !e.rodeo))),
  L('rodeo', 'Rodeo', 'Load the flip first: hold [W], then add [A] or [D], with [Space]. Let go at the lip.', 'Load the flip first: hold Jump, stick up, then round to a side corner. Let go at the lip.',
    S('Land it', event((e) => landed(e) && e.cork > TAU * 0.85 && !!e.rodeo))),
  L('rail', 'Rails and boxes', 'Ride onto a rail or box at either side: you lock on by yourself. Balance with [A] [D].', 'Ride onto a rail or box at either side: you lock on by yourself. Steer to balance.',
    S('Slide one', event((e) => e.type === 'grind' && e.time > 0.35))),
  L('railpress', 'Press a rail', 'Hold [W] going into a rail or box, or once you are on it, to press the nose. [S] presses the tail.', 'Push the stick up or down going into a rail or box, or once you are on it, to press.',
    S('Press', (q) => !!q.p?.grind && Math.abs(q.p.press) > 0.6, 0.15)),
  L('boardslide', 'Boardslide', 'Ride at a rail or box and press [A] or [D] just as you go into it. It locks in, and then you balance with [A] [D].', 'Ride at a rail or box and push the stick to a side just as you go into it. It locks in, and then you steer to balance.',
    S('Slide one', event((e) => e.type === 'grind' && e.time > 0.35 && /^Boardslide/.test(e.name)))),
  L('noseslide', 'Nose and tail slides', 'The same with an end as well: [W] + [A] or [D] going into it for a nose slide, [S] + [A] or [D] for a tail slide.', 'The same with a corner: up and to a side going into it for a nose slide, down and to a side for a tail slide.',
    S('Nose slide', event((e) => e.type === 'grind' && /^Noseslide/.test(e.name))), S('Tail slide', event((e) => e.type === 'grind' && /^Tailslide/.test(e.name)))),
  L('look', 'Look around', 'Drag with the mouse to turn your head.', 'Drag on the right side of the screen to turn your head.',
    S('Drag', did('look'))),
  L('foot', 'On foot', 'Brake to a stop and press [F]. Run with [W], click a spot to go straight there, then [F] to strap back in.', 'Brake to a stop and tap Walk. Run with the stick, then tap Walk again to strap back in.',
    S('Step off', event((e) => e.type === 'walk' && e.on)), S('Run', (q) => !!q.p?.walking && q.p.walkV > 4, 0.8), S('Strap in', event((e) => e.type === 'walk' && !e.on && !e.denied))),
  L('goto', 'Go anywhere', 'Press [T] to rise above the snow, look about, and click a spot to ride from there.', 'Tap Go to, look about, and tap a spot to ride from there.',
    S('Go to a spot', did('goto'))),
]

export class School {
  constructor(at = 0) {
    this.go(at)
  }
  get lesson() {
    return LESSONS[this.i] || null
  }
  go(i) {
    this.i = Math.max(0, Math.min(LESSONS.length, i))
    this.done = (this.lesson?.steps || []).map(() => false)
    this.t = this.done.map(() => 0)
  }
  // q: see S above. Returns 'step' or 'lesson' when one is finished.
  see(q) {
    const l = this.lesson
    if (!l) return null
    let hit = false
    l.steps.forEach((s, k) => {
      if (this.done[k] || !s.on(q)) return
      if (q.dt && (this.t[k] += q.dt) < s.hold) return
      this.done[k] = hit = true
    })
    if (!hit) return null
    if (!this.done.every(Boolean)) return 'step'
    this.go(this.i + 1)
    return 'lesson'
  }
}
