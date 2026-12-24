// The icons shown before a search, by theme. All of them are Lucide names.
export const PICKS = Object.fromEntries(Object.entries({
  Work: 'briefcase building presentation target handshake stamp signature clipboard-list list-checks calendar mail phone message-circle users contact megaphone newspaper trophy flag archive',
  Computers: 'laptop monitor smartphone terminal code braces git-branch bug bot brain cpu server database cloud network router hard-drive keyboard shield key-round',
  Science: 'atom flask-conical microscope telescope satellite satellite-dish radar orbit earth sun moon dna magnet test-tube radio antenna rocket chart-line chart-pie sigma',
  Knowledge: 'book-open book-bookmark library graduation-cap school pencil pen-tool notebook-pen file-text folder bookmark lightbulb puzzle languages quote scroll compass ruler calculator layers',
  Home: 'house bed sofa lamp key hammer wrench paint-roller drill washing-machine sprout flower-2 trees leaf paw-print cat dog baby heart stethoscope',
  Money: 'wallet banknote credit-card piggy-bank landmark coins receipt scale shopping-cart shopping-bag store gift package truck tag percent hand-coins badge-percent ticket gem',
  Life: 'utensils coffee cooking-pot wine beer pizza apple cake chef-hat croissant person-cycling dumbbell volleyball footprints mountain tent fish medal timer star',
  Travel: 'plane train-front car bus ship map map-pin globe luggage umbrella tree-palm hotel fuel sailboat route signpost waves-horizontal binoculars sunset camera',
  Fun: 'eighth-notes headphones guitar mic film clapperboard tv gamepad-2 dice-5 joystick palette brush image sparkles party-popper drama popcorn swords printer lock',
}).map(([k, v]) => [k, v.split(' ')]));

/** Icons for a search: names that start with it first, then other names, then search words. */
export function findIcons(set, query) {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const rank = ([name, [, words]]) => (name.startsWith(terms[0]) ? 0 : name.includes(terms[0]) ? 1 : words.split(' ').includes(terms[0]) ? 2 : 3);
  return Object.entries(set).filter(([, [, words]]) => terms.every((t) => words.includes(t)))
    .map((e) => [rank(e), e[0]]).sort((a, b) => a[0] - b[0] || a[1].length - b[1].length).map((e) => e[1]);
}
