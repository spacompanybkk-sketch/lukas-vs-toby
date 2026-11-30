import type { PixelArt } from './hud/PixelIcon';
import { PALETTE, art } from './screens/boardPictures';
import { outlined } from './screens/pictures';

/**
 * The iPhone install guide's pictures (spec §5.3), as pixel grids (see PixelIcon) in the board's
 * palette: hard edges, ink outlines, no words. 1 the share square, 2 "Add to Home Screen", 3 the
 * Home Screen with the game's icon glowing, plus a players' card with a key (log in again).
 */

/** Safari's share button: a white key with the blue square and its up arrow. */
export const SHARE: PixelArt = art([
  'oooooooooooooooo',
  'owwwwwwwwwwwwwwo',
  'owwwwwwKKwwwwwwo',
  'owwwwwKKKKwwwwwo',
  'owwwwKKKKKKwwwwo',
  'owwwKKwKKwKKwwwo',
  'owwwwwwKKwwwwwwo',
  'owwKKKwKKwKKKwwo',
  'owwKwwwKKwwwKwwo',
  'owwKwwwKKwwwKwwo',
  'owwKwwwwwwwwKwwo',
  'owwKwwwwwwwwKwwo',
  'owwKwwwwwwwwKwwo',
  'owwKKKKKKKKKKwwo',
  'owwwwwwwwwwwwwwo',
  'oooooooooooooooo',
]);

/** "Add to Home Screen": a white key with a grey square and an ink plus in it. */
export const ADD_HOME: PixelArt = art([
  'oooooooooooooooo',
  'owwwwwwwwwwwwwwo',
  'owSSSSSSSSSSSSwo',
  'owSwwwwwwwwwwSwo',
  'owSwwwwwwwwwwSwo',
  'owSwwwwoowwwwSwo',
  'owSwwwwoowwwwSwo',
  'owSwwoooooowwSwo',
  'owSwwoooooowwSwo',
  'owSwwwwoowwwwSwo',
  'owSwwwwoowwwwSwo',
  'owSwwwwwwwwwwSwo',
  'owSwwwwwwwwwwSwo',
  'owSSSSSSSSSSSSwo',
  'owwwwwwwwwwwwwwo',
  'oooooooooooooooo',
]);

/**
 * A phone on its side showing the Home Screen: two rows of app squares on sky, and the game's own
 * square in a yellow glow, in the real app icon's colours (tools/app-icons.mjs): a green plant top
 * left and a grey-green zombie bottom right, split corner to corner by sky.
 */
export const HOME_GRID: PixelArt = Object.freeze({ palette: Object.freeze({ ...PALETTE, z: '#9DB08E' }), rows: art([
  'oooooooooooooooooooooooo',
  'oSSSSSSSSSSSSSSSSSSSSSSo',
  'oSkkkkkkkkkkkkkkkkkkkkSo',
  'oSkrrrkkpppkknnnkkbbbkSo',
  'oSkrrrkkpppkknnnkkbbbkSo',
  'oSkrrrkkpppkknnnkkbbbkSo',
  'oSkkkkkkkkkkkkkkkkkkkkSo',
  'oSkkkkkkkkkkkkkkkkkkkkSo',
  'oSkkkkkkkkkkyyyyykkkkkSo',
  'oSkKKKkkhhhkyggkykmmmkSo',
  'oSkKKKkkhhhkygkzykmmmkSo',
  'oSkKKKkkhhhkykzzykmmmkSo',
  'oSkkkkkkkkkkyyyyykkkkkSo',
  'oSkkkkkkkkkkkkkkkkkkkkSo',
  'oSSSSSSSSSSSSSSSSSSSSSSo',
  'oooooooooooooooooooooooo',
]).rows });

/** A players' card (a face on cream) with a gold key under it: log in again in the new app. */
export const KEY_CARD: PixelArt = art([
  'oooooooooooo',
  'oeeeeeeeeeeo',
  'oeeqqqqqqeeo',
  'oeeqoqqoqeeo',
  'oeeqqqqqqeeo',
  'oeeqqooqqeeo',
  'oeeKKKKKKeeo',
  'oeeeeeeeeeeo',
  'oyyyeeeeeeeo',
  'oyeyyyyyyyeo',
  'oyyyeeeeyyeo',
  'oooooooooooo',
]);

/** The step numbers 1, 2 and 3, drawn in gold with an ink edge: pictures, not text. */
export const DIGITS: readonly PixelArt[] = Object.freeze([
  [
    '.......',
    '...y...',
    '..yy...',
    '...y...',
    '...y...',
    '...y...',
    '...y...',
    '..yyy..',
    '.......',
  ],
  [
    '.......',
    '..yyy..',
    '.y...y.',
    '.....y.',
    '....y..',
    '...y...',
    '..y....',
    '.yyyyy.',
    '.......',
  ],
  [
    '.......',
    '.yyyy..',
    '.....y.',
    '.....y.',
    '..yyy..',
    '.....y.',
    '.....y.',
    '.yyyy..',
    '.......',
  ],
].map((rows) => art(outlined(rows))));

/** The fat gold arrow between the steps: "then". */
export const NEXT_ARROW: PixelArt = art(outlined([
  '.........',
  '....y....',
  '....yy...',
  '.yyyyyy..',
  '.yyyyyyy.',
  '.yyyyyy..',
  '....yy...',
  '....y....',
  '.........',
]));

/**
 * The Title's way back to the guide (an iPhone tab only): "full screen", four white corners
 * pointing out of a small game screen (sky over grass).
 */
export const FULL_SCREEN: PixelArt = art(outlined([
  '................',
  '.wwww......wwww.',
  '.www........www.',
  '.ww.w......w.ww.',
  '.w...w....w...w.',
  '................',
  '................',
  '......kkkk......',
  '......gggg......',
  '................',
  '................',
  '.w...w....w...w.',
  '.ww.w......w.ww.',
  '.www........www.',
  '.wwww......wwww.',
  '................',
]));
