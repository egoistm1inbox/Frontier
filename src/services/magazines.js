// Magazine catalogue sold in the Marketplace and read in the Magazines app.
// Each issue is a self-contained document: masthead + cover line + articles (title, standfirst, byline, body paragraphs).
// Plain data so a C++ port can load the same content from JSON.
const photo = (n) => new URL(`../../assets/gallery/${n}.jpg`, import.meta.url).href;

export const TITLES = [
  { id: 'apex', name: 'APEX', about: 'Motorsport monthly', ink: '#ffffff', mast: '#ff3b4e', font: 'condensed' },
  { id: 'torque', name: 'Torque', about: 'Car culture & road tests', ink: '#ffffff', mast: '#ffd23f', font: 'serif' },
  { id: 'grid', name: 'GRID', about: 'Racing games & esports', ink: '#ffffff', mast: '#8f7cff', font: 'geometric' },
  { id: 'atlas', name: 'Atlas Drives', about: 'Road trips & travel', ink: '#ffffff', mast: '#3ddc84', font: 'serif' },
];

export const ISSUES = [
  {
    id: 'mg-apex-41', title: 'apex', issue: 'Issue 41 · December 2026', price: 450, cover: photo('02'), coverLine: 'Under the lights', coverSub: 'Inside the 24-hour race that never sleeps',
    articles: [
      { title: 'Under the lights', stand: 'Twenty-four hours, sixty cars, one circuit that changes character every time the sun goes down.', by: 'Marta Kowalski',
        body: [
          'At 2 a.m. the grandstands are mostly empty, but the circuit is at its loudest. The air is cold and dense, the engines make more power, and the lap times fall by almost a second. Teams that spent the afternoon nursing tyres suddenly have a car that wants to be driven.',
          'Night running is a different sport. Braking markers disappear, so drivers count bridges and floodlight towers instead. The best of them say they drive by sound: the echo off the pit wall tells you where the kink is long before your headlights do.',
          'For the engineers it is a test of trust. Telemetry shows everything except what the driver can see, and a calm radio voice at four in the morning is worth more than any setup change. "You stop talking about tenths," one race engineer told us. "You talk about getting the car to sunrise."',
          'Sunrise, when it comes, is brutal. The track temperature climbs, grip goes away, and tired drivers have to relearn every corner. More races are lost between six and eight in the morning than at any other time of day.',
        ] },
      { title: 'The quiet art of the pit stop', stand: 'Seven seconds, eleven people and a choreography rehearsed four hundred times a season.', by: 'Daniel Okafor',
        body: [
          'Watch a pit stop at full speed and it looks like chaos. Slow it down and every movement is planned: the front jack goes in before the car has stopped, the wheel guns spin up while the nuts are still in the air, and the lollipop never lifts until all four corners have signalled.',
          'Crews train on a dummy car in the garage every morning of a race weekend. They film each run and study the footage frame by frame, looking for a hand that hesitated or a foot that was placed a few centimetres too far from the line.',
          'The fastest stops are not about strength. They are about removing decisions. When the car arrives, nobody should have to think.',
        ] },
      { title: 'Five corners that define a champion', stand: 'Our pick of the bends that separate the quick from the great.', by: 'APEX staff',
        body: [
          'The fast left at the end of the back straight rewards commitment more than any other corner on the calendar. Lift for a fraction too long and you lose time all the way to the next braking zone.',
          'The hairpin at the bottom of the hill is the opposite: patience on entry, a late apex and a clean exit matter more than bravery. It is where most overtakes happen and where most races are thrown away.',
          'Then there are the esses, the off-camber double right, and the blind crest over the old railway bridge. Master all five and the championship usually follows.',
        ] },
    ],
  },
  {
    id: 'mg-apex-40', title: 'apex', issue: 'Issue 40 · November 2026', price: 450, cover: photo('08'), coverLine: 'The garage at midnight', coverSub: 'What really happens after the cars go quiet',
    articles: [
      { title: 'The garage at midnight', stand: 'When the fans go home, the real work starts.', by: 'Lena Fischer',
        body: [
          'The curfew is the most respected rule in the paddock. For six hours each night, nobody is allowed to touch the car. The hours before it are a sprint: gearboxes are swapped, floors are inspected for cracks, and the setup for tomorrow is locked in.',
          'Mechanics work in pairs, one turning the spanner and one checking the torque sheet. Every bolt that is removed is logged and every one that goes back is marked with a stripe of paint, so a single glance tells you it has been done.',
          'At midnight the garage door comes down. The silence afterwards, everyone agrees, is the best part of the day.',
        ] },
      { title: 'Reading the tyres', stand: 'A rubber engineer explains what a used tyre can tell you.', by: 'Tomás Herrera',
        body: [
          'Graining, blistering and marbles: each one is a symptom. Graining means the tyre is sliding before it is warm. Blistering means it is too hot inside. A shiny band on the shoulder points to too much camber.',
          'The best engineers read a set of tyres the way a doctor reads an X-ray. Three numbers from a pyrometer and a look at the tread often say more than an hour of telemetry.',
        ] },
      { title: 'Rookie diary: my first season', stand: 'Twelve races, two podiums and one very expensive gravel trap.', by: 'Noah Lindqvist',
        body: [
          'Nobody tells you how much of racing is waiting. Waiting for the session to start, waiting for the tyres to come in, waiting for a gap in traffic. I learned to use the waiting: visualising the lap, breathing, checking the steering wheel switches one more time.',
          'My worst moment was the gravel at the second round. My best was the last lap of the final race, when I finally stopped thinking and just drove.',
        ] },
    ],
  },
  {
    id: 'mg-torque-w26', title: 'torque', issue: 'Winter 2026', price: 380, cover: photo('01'), coverLine: 'Mountain roads, made for driving', coverSub: 'Ten passes worth the detour',
    articles: [
      { title: 'Mountain roads, made for driving', stand: 'Switchbacks, snow poles and the joy of a car that is exactly the right size.', by: 'Claire Dubois',
        body: [
          'The best driving roads are rarely the fastest. They are the ones where every corner asks a slightly different question, and the car answers through the steering wheel rather than the speedometer.',
          'We spent a week on ten mountain passes, from wide sweeping climbs to single-track hairpins with a drop on one side. The car we liked most was not the most powerful. It was the narrowest.',
          'Go early. By ten in the morning the camper vans are out. At six the road is yours, the air is cold, and the engine sounds better than it ever will in town.',
        ] },
      { title: 'Why light is right', stand: 'Every kilogram you remove makes a car better at everything.', by: 'Ben Hartley',
        body: [
          'A lighter car accelerates harder, brakes shorter and turns in more eagerly. It also wears its tyres and brakes more slowly. Weight is the one change that never has a downside on the road.',
          'The trick is where you take it from. Unsprung weight — wheels, brakes, hubs — counts several times over, because it is what the suspension has to control on every bump.',
        ] },
      { title: 'Long-term test: month six', stand: 'Our Controlled Integrator passes 12,000 km.', by: 'Torque road test team',
        body: [
          'Six months in, the Integrator has become the car everybody in the office asks to borrow for the weekend. It is comfortable on the motorway, quick on a back road and, with the seats folded, will carry two bikes.',
          'Niggles so far: a squeaking door seal, fixed under warranty, and an infotainment update that moved the radio volume. We got used to it.',
        ] },
    ],
  },
  {
    id: 'mg-torque-a26', title: 'torque', issue: 'Autumn 2026', price: 380, cover: photo('04'), coverLine: 'The coast road', coverSub: 'Sunrise, sea air and an open roof',
    articles: [
      { title: 'The coast road', stand: 'Three hundred kilometres of cliffs, fishing villages and empty bends.', by: 'Isabel Moreno',
        body: [
          'We left before dawn and reached the first headland as the sun came up out of the sea. For the next three hours we passed maybe a dozen cars.',
          'The road clings to the cliffs, climbing and dropping with the coastline. It is never truly fast, but it is never boring either, and every crest brings a new bay into view.',
          'Stop for breakfast in the second village. The harbour café opens at seven and the coffee is the best on the coast.',
        ] },
      { title: 'Paint that lasts', stand: 'Gloss, satin, matte or wrap? A detailer explains the trade-offs.', by: 'Owen Price',
        body: [
          'Gloss is the easiest to live with: scratches polish out and it hides dirt better than you think. Matte looks spectacular but cannot be polished, so every mark is permanent unless you respray the panel.',
          'A good wrap protects the paint underneath and can be removed when you change your mind. Just do not take it through an automatic car wash.',
        ] },
    ],
  },
  {
    id: 'mg-grid-12', title: 'grid', issue: 'Issue 12 · Winter 2026', price: 0, cover: photo('05'), coverLine: 'Neon nights', coverSub: 'The rise of arcade racing · free issue',
    articles: [
      { title: 'Neon nights', stand: 'Arcade racers are back, and they are faster, louder and brighter than ever.', by: 'Kenji Watanabe',
        body: [
          'For years racing games chased realism: laser-scanned tracks, tyre models with hundreds of parameters, cars that punished every mistake. Then a new wave of arcade racers reminded everyone that driving fast can simply be fun.',
          'Games like Neon Drift keep the physics honest enough to reward skill — braking points, drift angle, racing lines — but strip away everything that gets in the way of a great lap. Three laps, one ghost, one more try.',
          'The best part is the community. Leaderboards are full of drivers trading tenths at midnight, sharing replays and arguing about the fastest line through the last chicane.',
        ] },
      { title: 'How to beat your ghost', stand: 'Five habits of drivers at the top of the time-trial boards.', by: 'GRID staff',
        body: [
          'One: brake in a straight line, then turn. Two: look further ahead than feels natural. Three: a smooth drift is faster than a big one. Four: learn one corner at a time. Five: stop when you are tired — your best laps come fresh.',
        ] },
      { title: 'Puzzle break', stand: 'Why sliding-tile games are the perfect pit-stop distraction.', by: 'Ana Ribeiro',
        body: [
          'Simple rules, endless depth and a game that fits in the time it takes to charge. 2048-style puzzles reward planning: keep your biggest tile in a corner and build towards it.',
        ] },
    ],
  },
  {
    id: 'mg-atlas-n', title: 'atlas', issue: 'The Northern Issue', price: 520, cover: photo('06'), coverLine: 'Driving under the aurora', coverSub: 'A winter road trip to the edge of the map',
    articles: [
      { title: 'Driving under the aurora', stand: 'Fourteen days, 3,000 km and the night the sky turned green.', by: 'Erik Halvorsen',
        body: [
          'The forecast said the aurora would be strong after midnight. We pulled into a lay-by on an empty forest road, switched off the headlights and waited. At first it was a faint grey band. Then it moved.',
          'Winter driving in the far north is slower than you expect and more rewarding than you can imagine. Studded tyres, a full battery and a flask of coffee are all you need — plus the patience to stop whenever the sky asks you to.',
          'Charging stations are further apart than in the south, so plan each leg the night before. Most guesthouses will let you plug in overnight if you ask.',
        ] },
      { title: 'Salt and speed', stand: 'A day on the flats, where the horizon is the only limit.', by: 'Hannah Becker',
        body: [
          'The salt flat is so flat and so white that distance stops making sense. A mountain range that looks ten minutes away is a two-hour drive.',
          'Speed week draws cars from all over the world, from hand-built streamliners to family saloons with a number taped to the door. Everyone gets a run. Everyone gets a time.',
        ] },
      { title: 'Packing list: the winter road trip', stand: 'What we took, what we used, what we left behind.', by: 'Atlas team',
        body: [
          'Took and used: a snow brush, spare gloves, a tow strap, a paper map, a thermos. Took and never used: snow chains (the studs were enough), a second camera. Left behind and missed: a decent pair of sunglasses — snow glare is fierce.',
        ] },
    ],
  },
];

export const issue = (id) => ISSUES.find((i) => i.id === id);
export const titleOf = (iss) => TITLES.find((t) => t.id === iss.title);
