// Hand-drawn scenes for the homepage sample card (800 x 1000 each).
// `npm run sample` replaces them with real AI pictures.

export const SAMPLE_VISIONS = [
  { title: 'Career', detail: 'Grow into a leadership role and run my own team meetings in a sunlit office.' },
  { title: 'Health', detail: 'Build a fitness routine with morning runs along the river path in my running gear.' },
  { title: 'Money', detail: 'Save for a little house with a blue door and a garden full of roses.' },
  { title: 'Travel', detail: 'See Kyoto in cherry blossom season, with temples and paper lanterns.' },
  { title: 'Learning', detail: 'Learn Italian with a stack of books and an espresso at a café table.' },
  { title: 'Relationships', detail: 'Sunday picnics with my family under a big oak tree.' },
  { title: 'Personal Growth', detail: 'Become more confident, like a sunflower turning to the sun.' },
  { title: 'Lifestyle', detail: 'A calm living room with plants, soft light and a cosy armchair.' },
  { title: 'Passion', detail: 'Set up an easel by the window and paint landscapes in watercolour.' },
];

let n = 0;
const sky = (...stops) => {
  const id = `s${n++}`;
  return `<defs><linearGradient id="${id}" x2="0" y2="1">${stops.map((c, i) => `<stop offset="${i / (stops.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient></defs><rect width="800" height="1000" fill="url(#${id})"/>`;
};
const glow = (x, y, r, color, opacity = 0.9) => {
  const id = `g${n++}`;
  return `<defs><radialGradient id="${id}"><stop stop-color="${color}" stop-opacity="${opacity}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient></defs><circle cx="${x}" cy="${y}" r="${r}" fill="url(#${id})"/>`;
};
const person = (x, y, s, coat, hair = '#3A2E4F') => `<g transform="translate(${x} ${y}) scale(${s})">
  <path d="M-15 0 L-12 -62 H12 L15 0 H4 L0 -44 L-4 0Z" fill="#3A2E4F"/><path d="M-21 -54 Q-25 -118 0 -120 Q25 -118 21 -54Z" fill="${coat}"/>
  <circle cy="-138" r="17" fill="${hair}"/></g>`;
const leaf = (x, y, r, s, fill) => `<path transform="translate(${x} ${y}) rotate(${r}) scale(${s})" d="M0 0 C-26 -34 -22 -84 0 -112 C22 -84 26 -34 0 0Z" fill="${fill}"/>`;
const blossom = (x, y, s, fill) => `<g transform="translate(${x} ${y}) scale(${s})" fill="${fill}">${[0, 72, 144, 216, 288].map((a) => `<ellipse cy="-10" rx="8" ry="11" transform="rotate(${a})"/>`).join('')}<circle r="4" fill="#E9B65C"/></g>`;
// Small repeatable scatter, so the art is identical on every start.
const scatter = (count, seed, fn) => {
  let v = seed;
  const rnd = () => (v = (v * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: count }, () => fn(rnd(), rnd(), rnd())).join('');
};

const scenes = [
  // Lead a team: one figure ahead, three following, up a ridge to sunrise
  () => sky('#8E7DB5', '#E9B7B4', '#FBDDAF') + glow(560, 350, 380, '#FFF3CF') + `<circle cx="560" cy="350" r="76" fill="#FFF6DC"/>
    <path d="M0 560 L170 400 L300 510 L470 330 L640 500 L800 390 V1000 H0Z" fill="#B59BC6" opacity=".75"/>
    <path d="M0 690 L220 560 L420 660 L620 520 L800 620 V1000 H0Z" fill="#82699F"/>
    <path d="M0 900 C180 860 330 770 480 680 C560 632 620 612 690 606 L800 640 V1000 H0Z" fill="#4A3963"/>
    ${person(655, 612, 1.05, '#E9B65C')}${person(488, 684, 0.92, '#E8A7A0')}${person(384, 746, 0.92, '#C8B9E4')}${person(276, 806, 0.92, '#A9C3A6')}`,
  // Feel strong: runner's path beside the water at dawn
  () => sky('#B9C9E6', '#F4CFC6', '#FCE6BE') + glow(400, 450, 360, '#FFF4D6') + `<circle cx="400" cy="452" r="66" fill="#FFF8E4"/>
    <path d="M0 470 Q140 400 290 460 T560 440 T800 470 V620 H0Z" fill="#A5A3CB"/><rect y="560" width="800" height="440" fill="#9CB79A"/>
    <path d="M0 560 H800 V600 Q400 640 0 600Z" fill="#B9CDAE"/>
    <path d="M382 570 H424 C470 690 610 800 760 1000 H120 C260 820 350 700 382 570Z" fill="#F3E2CB"/><path d="M402 590 C402 720 420 860 440 1000" stroke="#fff" stroke-width="7" stroke-dasharray="26 24" fill="none" opacity=".8"/>
    <g transform="translate(404 800) scale(1.65)" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M2 -70 L-12 -38 L-38 -24" stroke="#3A2E4F" stroke-width="15"/><path d="M4 -70 L24 -42 L12 0" stroke="#4E3F69" stroke-width="15"/><path d="M4 -76 L10 -122" stroke="#D97E77" stroke-width="29"/><path d="M10 -122 L-14 -102 L-28 -120" stroke="#D97E77" stroke-width="10"/><path d="M14 -120 L34 -98 L52 -112" stroke="#D97E77" stroke-width="10"/><circle cx="17" cy="-155" r="16" fill="#3A2E4F"/><path d="M4 -160 Q-14 -160 -20 -146" stroke="#3A2E4F" stroke-width="9"/></g>
    <g fill="#6E8F72">${[[70, 600, 1.5], [165, 590, 1], [650, 592, 1.1], [745, 606, 1.6]].map(([x, y, s]) => `<g transform="translate(${x} ${y}) scale(${s})"><rect x="-4" y="-10" width="8" height="34" fill="#5A4A6B"/><ellipse cy="-46" rx="30" ry="46"/></g>`).join('')}</g>`,
  // Our dream home: lit cottage at dusk
  () => sky('#4F4274', '#A684B4', '#F3BFAE') + scatter(38, 91, (a, b, c) => `<circle cx="${a * 800}" cy="${b * 340}" r="${1 + c * 2.4}" fill="#FFF4D6"/>`) + `
    <path d="M0 640 Q200 540 420 620 T800 590 V1000 H0Z" fill="#6F6391"/>${glow(400, 650, 380, '#FFD98F', 0.75)}
    <path d="M0 770 Q400 700 800 770 V1000 H0Z" fill="#54705F"/>
    <rect x="215" y="520" width="370" height="260" fill="#FBF1E0"/><path d="M175 530 L400 350 L625 530Z" fill="#8C4F5E"/><rect x="500" y="380" width="44" height="96" fill="#743F4D"/>
    <path d="M362 780 V650 Q400 606 438 650 V780Z" fill="#A86A44"/><circle cx="426" cy="714" r="5" fill="#F7DFA0"/>
    ${[[250, 580], [474, 580]].map(([x, y]) => `<rect x="${x}" y="${y}" width="78" height="92" rx="6" fill="#FFD27A"/><path d="M${x + 39} ${y} v92 M${x} ${y + 46} h78" stroke="#FBF1E0" stroke-width="7"/>`).join('')}<circle cx="400" cy="472" r="28" fill="#FFD27A"/>
    <path d="M366 780 H434 C450 860 520 920 560 1000 H240 C290 920 350 860 366 780Z" fill="#EBD5B4"/>
    ${[[130, 790, 72], [198, 806, 48], [655, 796, 76], [590, 812, 46]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#3F5A4D"/>`).join('')}
    ${scatter(30, 12, (a, b, c) => `<circle cx="${a < 0.5 ? a * 420 : 590 + (a - 0.5) * 420}" cy="${850 + b * 140}" r="${5 + c * 6}" fill="${c > 0.5 ? '#F1B5B8' : '#F7DFA0'}"/>`)}`,
  // Visit Japan: Fuji, torii gate and blossom
  () => sky('#B7C3E8', '#F3D3DE', '#FCEBD6') + `<circle cx="590" cy="250" r="82" fill="#F0958C" opacity=".9"/>
    <path d="M10 640 C190 560 280 380 352 300 H452 C530 390 620 560 800 640Z" fill="#7C7FB0"/><path d="M352 300 H452 C478 330 500 362 524 398 L478 384 L448 424 L404 380 L366 428 L334 382 L284 398 C310 360 332 326 352 300Z" fill="#fff"/>
    <rect y="636" width="800" height="364" fill="#A9BFDC"/><path d="M0 636 H800 V664 Q400 690 0 664Z" fill="#8CA58F"/>
    ${scatter(16, 44, (a, b, c) => `<rect x="${a * 720}" y="${700 + b * 270}" width="${50 + c * 110}" height="4" rx="2" fill="#fff" opacity=".5"/>`)}
    <g fill="#C8463F"><path d="M196 520 Q400 560 604 520 L612 560 Q400 596 188 560Z"/><rect x="226" y="616" width="348" height="26"/><path d="M262 570 H300 L292 890 H250Z"/><path d="M500 570 H538 L550 890 H508Z"/><rect x="386" y="572" width="28" height="50"/></g><path d="M186 508 Q400 548 614 508 L606 530 Q400 566 194 530Z" fill="#3A2E4F"/>
    <path d="M800 60 C680 80 590 130 500 118 M0 90 C80 96 140 140 210 140" stroke="#5A4250" stroke-width="13" fill="none" stroke-linecap="round"/>
    ${scatter(46, 7, (a, b, c) => blossom(470 + a * 340, 40 + b * 170 * (0.4 + a * 0.6), 1 + c * 1.2, c > 0.5 ? '#F7B9C8' : '#FBD5DE'))}${scatter(22, 23, (a, b, c) => blossom(a * 220, 60 + b * 110, 1 + c, c > 0.5 ? '#F7B9C8' : '#FBD5DE'))}
    ${scatter(18, 5, (a, b, c) => `<ellipse cx="${a * 800}" cy="${300 + b * 640}" rx="8" ry="5" transform="rotate(${c * 180} ${a * 800} ${300 + b * 640})" fill="#F9C6D2"/>`)}`,
  // Learn a language: books, tea and two conversation bubbles
  () => sky('#F6E6D3', '#EED9DF', '#D9CBEA') + glow(400, 320, 400, '#FFF8E6') + `
    <path d="M150 190 h230 a44 44 0 0 1 44 44 v84 a44 44 0 0 1 -44 44 h-120 l-62 56 v-56 h-48 a44 44 0 0 1 -44 -44 v-84 a44 44 0 0 1 44 -44Z" fill="#fff"/><path d="M152 250 h216 M152 302 h138" stroke="#C8B9E4" stroke-width="16" stroke-linecap="round"/>
    <path d="M470 330 h180 a40 40 0 0 1 40 40 v66 a40 40 0 0 1 -40 40 h-18 v48 l-54 -48 h-108 a40 40 0 0 1 -40 -40 v-66 a40 40 0 0 1 40 -40Z" fill="#8873AE"/><circle cx="494" cy="404" r="13" fill="#fff"/><circle cx="560" cy="404" r="13" fill="#fff"/><circle cx="626" cy="404" r="13" fill="#fff"/>
    <rect y="850" width="800" height="150" fill="#B98B6C"/><rect y="850" width="800" height="14" fill="#CFA585"/>
    <rect x="150" y="778" width="430" height="72" rx="9" fill="#5B4A7C"/><rect x="180" y="790" width="400" height="48" fill="#FBF4E6"/><rect x="178" y="708" width="380" height="70" rx="9" fill="#DD9A8F"/><rect x="178" y="720" width="352" height="46" fill="#FBF4E6"/><rect x="200" y="644" width="350" height="64" rx="9" fill="#E2B25C"/><rect x="226" y="655" width="324" height="42" fill="#FBF4E6"/>
    <path d="M374 640 C320 600 250 600 196 624 V548 C250 524 320 526 374 562 C428 526 498 524 552 548 V624 C498 600 428 600 374 640Z" fill="#FFFDF8"/><path d="M374 562 V640" stroke="#D8C6B4" stroke-width="5"/><path d="M226 570 Q290 556 344 586 M226 594 Q290 580 344 608 M404 586 Q460 556 522 570 M404 608 Q460 580 522 594" stroke="#C9B9D8" stroke-width="5" fill="none"/>
    <path d="M622 758 H722 V810 Q722 850 672 850 Q622 850 622 810Z" fill="#8FA68E"/><path d="M722 774 q34 2 28 30 q-6 22 -32 20" stroke="#8FA68E" stroke-width="11" fill="none"/><path d="M652 738 q-12 -24 4 -44 M688 738 q-12 -24 4 -44" stroke="#fff" stroke-width="8" fill="none" stroke-linecap="round"/>`,
  // Family time: picnic under a big tree
  () => sky('#CFE0EA', '#F8E7CC', '#FBD9B5') + glow(180, 250, 320, '#FFF5D2') + `<circle cx="180" cy="250" r="62" fill="#FFF9E6"/>
    <path d="M0 600 Q220 500 460 590 T800 560 V1000 H0Z" fill="#B7CBA4"/><path d="M0 730 Q380 640 800 720 V1000 H0Z" fill="#90B088"/>
    <path d="M566 730 C590 600 576 500 560 420 H626 C620 510 628 610 660 730Z" fill="#6E5060"/>
    ${[[590, 330, 170], [470, 390, 104], [712, 372, 124], [520, 250, 112], [670, 236, 120]].map(([x, y, r], i) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${['#6C9474', '#7DA582', '#5E8668', '#88AF8A', '#74A07C'][i]}"/>`).join('')}
    <path d="M150 850 L560 850 L650 950 L70 950Z" fill="#FBF1E6"/><path d="M232 850 L180 950 M314 850 L290 950 M396 850 L404 950 M478 850 L524 950 M110 900 H606" stroke="#E6A09A" stroke-width="13"/>
    ${[[190, 862, '#8873AE', 1.4], [300, 846, '#E8A7A0', 1], [410, 846, '#E9B65C', 1.02], [520, 864, '#5F88A0', 1.45]].map(([x, y, c, s], i) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-46 22 Q-40 -6 0 -8 Q40 -6 46 22Z" fill="#3A2E4F"/><path d="M-27 4 Q-32 -70 0 -72 Q32 -70 27 4Z" fill="${c}"/><circle cy="-92" r="20" fill="${['#3A2E4F', '#6B4638', '#3A2E4F', '#4B3440'][i]}"/></g>`).join('')}
    <path d="M318 878 h76 l-8 46 h-60Z" fill="#B98B5C"/><path d="M328 878 Q356 832 384 878" stroke="#B98B5C" stroke-width="7" fill="none"/>`,
  // Grow in confidence: a flower opening to the sun
  () => sky('#F9DDB5', '#F2C2BC', '#B7A3D3') + glow(400, 350, 430, '#FFF6D8') + `${Array.from({ length: 24 }, (_, i) => `<path d="M394 350 L400 -330 L406 350Z" transform="rotate(${i * 15} 400 350)" fill="#fff" opacity=".24"/>`).join('')}
    <path d="M400 1000 C396 830 414 660 400 420" stroke="#5F8467" stroke-width="20" fill="none"/>${leaf(402, 800, -62, 1.9, '#6F9775')}${leaf(404, 730, 60, 1.8, '#83AA86')}${leaf(400, 900, 66, 1.7, '#5F8467')}
    ${Array.from({ length: 12 }, (_, i) => leaf(400, 380, i * 30 + 15, 2.1, '#8E76B8')).join('')}${Array.from({ length: 12 }, (_, i) => leaf(400, 380, i * 30, 1.75, '#B7A0DC')).join('')}${Array.from({ length: 10 }, (_, i) => leaf(400, 380, i * 36, 1.15, '#E3D6F5')).join('')}
    <circle cx="400" cy="380" r="54" fill="#E9B65C"/><circle cx="400" cy="380" r="34" fill="#C98E3C"/>
    <path d="M0 950 Q400 880 800 950 V1000 H0Z" fill="#5A4A78"/>
    ${[[150, 560, 1, -18], [640, 660, 0.8, 22]].map(([x, y, s, r]) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})"><path d="M0 0 C-60 -70 -96 -20 -62 12 C-82 50 -32 66 0 8 C32 66 82 50 62 12 C96 -20 60 -70 0 0Z" fill="#fff" opacity=".92"/><rect x="-4" y="-18" width="8" height="54" rx="4" fill="#5A4A78"/></g>`).join('')}`,
  // A peaceful home: arched window, chair, plants
  () => `<rect width="800" height="1000" fill="#F3E8DC"/><path d="M190 640 V300 Q190 110 400 110 Q610 110 610 300 V640Z" fill="#fff"/><svg x="214" y="134" width="372" height="482" viewBox="0 0 372 482"><defs><clipPath id="win"><path d="M0 482 V166 Q0 0 186 0 Q372 0 372 166 V482Z"/></clipPath><linearGradient id="wsky" x2="0" y2="1"><stop stop-color="#BFD0EA"/><stop offset="1" stop-color="#FCE6CB"/></linearGradient></defs><g clip-path="url(#win)"><rect width="372" height="482" fill="url(#wsky)"/><circle cx="254" cy="190" r="42" fill="#FFF7E0"/><path d="M0 360 Q110 290 220 350 T372 330 V482 H0Z" fill="#A9BFA0"/><path d="M0 420 Q180 360 372 420 V482 H0Z" fill="#86A585"/></g></svg>
    <path d="M400 120 V630 M204 380 H596" stroke="#fff" stroke-width="13"/><path d="M214 616 L586 616 L740 1000 H60Z" fill="#FFF8E6" opacity=".55"/><rect y="780" width="800" height="220" fill="#D9B99B"/><path d="M230 780 H570 L690 1000 H110Z" fill="#F7E5C8" opacity=".75"/>
    <ellipse cx="450" cy="922" rx="290" ry="48" fill="#CFC0E6"/><path d="M356 720 Q350 560 450 552 Q552 560 546 720Z" fill="#9A86C2"/><rect x="336" y="704" width="230" height="84" rx="30" fill="#B3A1D6"/><rect x="310" y="660" width="54" height="150" rx="27" fill="#8873AE"/><rect x="538" y="660" width="54" height="150" rx="27" fill="#8873AE"/><path d="M344 806 L330 900 M558 806 L572 900" stroke="#7A5744" stroke-width="13" stroke-linecap="round"/><rect x="398" y="626" width="104" height="84" rx="18" fill="#F1CF8E" transform="rotate(-7 450 668)"/>
    ${[-62, -38, -14, 12, 36, 60].map((r, i) => leaf(150, 800, r, 2 + (i % 2) * 0.5, ['#5F8467', '#7FA583', '#6F9775'][i % 3])).join('')}<path d="M96 792 H204 L190 910 H110Z" fill="#D18F76"/>
    <rect x="648" y="768" width="96" height="14" rx="7" fill="#7A5744"/><path d="M664 782 L654 900 M728 782 L738 900" stroke="#7A5744" stroke-width="9"/><rect x="674" y="712" width="42" height="56" rx="6" fill="#fff"/><path d="M695 710 q-14 -20 0 -42 q14 22 0 42Z" fill="#E9A94C"/>${glow(695, 690, 80, '#FFE3A3', 0.7)}`,
  // Paint again: easel, canvas and brushes
  () => `<rect width="800" height="1000" fill="#E9E0F1"/><path d="M0 0 H420 L160 1000 H0Z" fill="#FFF6E2" opacity=".6"/><rect y="830" width="800" height="170" fill="#C9A58A"/>
    <path d="M400 120 V860 M270 320 L170 940 M530 320 L630 940" stroke="#9A6B4B" stroke-width="22" stroke-linecap="round"/><rect x="150" y="666" width="500" height="28" rx="8" fill="#85583C"/>
    <rect x="172" y="200" width="456" height="466" fill="#4B3F66" opacity=".16"/><rect x="160" y="186" width="460" height="480" fill="#FFFDF8"/>
    <svg x="184" y="210" width="412" height="432" viewBox="0 0 412 432"><rect width="412" height="432" fill="#F9D9C0"/><path d="M0 0 H412 V150 Q300 210 200 150 T0 170Z" fill="#C9B6E6"/><path d="M0 60 Q140 110 250 60 T412 80 V0 H0Z" fill="#A58FCC"/><circle cx="288" cy="180" r="46" fill="#F7C768"/><path d="M0 260 Q110 190 210 250 T412 230 V432 H0Z" fill="#DE8F8A"/><path d="M0 320 Q150 250 270 320 T412 300 V432 H0Z" fill="#7F9FA8"/><path d="M0 380 Q140 330 260 380 T412 370 V432 H0Z" fill="#4F6F73"/><path d="M30 290 q60 -34 120 -6 M250 350 q60 -24 120 -4 M40 110 q70 26 130 4" stroke="#fff" stroke-width="7" opacity=".5" fill="none" stroke-linecap="round"/></svg>
    <g transform="translate(560 850)"><path d="M-130 30 C-140 -50 -20 -84 70 -64 C160 -44 170 40 96 58 C50 68 60 26 20 34 C-20 42 -10 84 -60 78 C-104 74 -126 60 -130 30Z" fill="#8F5F42"/>${[[-82, 10, '#A58FCC'], [-40, -28, '#DE8F8A'], [20, -38, '#F7C768'], [78, -20, '#7F9FA8'], [100, 20, '#FFFDF8']].map(([x, y, c]) => `<ellipse cx="${x}" cy="${y}" rx="23" ry="17" fill="${c}"/>`).join('')}</g>
    ${[[-16, '#DE8F8A'], [0, '#8873AE'], [15, '#E2A94C']].map(([r, c]) => `<g transform="translate(190 850) rotate(${r})"><rect x="-6" y="-200" width="12" height="200" fill="#C08A5A"/><rect x="-8" y="-222" width="16" height="30" fill="#D9D3DE"/><path d="M-9 -222 Q-12 -258 0 -276 Q12 -258 9 -222Z" fill="${c}"/></g>`).join('')}<path d="M136 806 H244 L232 930 H148Z" fill="#8FA68E"/><ellipse cx="190" cy="806" rx="54" ry="13" fill="#789078"/>`,
];

export const sampleScene = (i) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000" viewBox="0 0 800 1000">${scenes[i]()}</svg>`);
