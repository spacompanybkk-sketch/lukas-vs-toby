import { browserSessionStorage, loadChunk, showChunkFallback, type ChunkLoadDeps } from './app/chunkLoad';
import { installDebug } from './app/debug';
import { applyDeviceClass } from './app/device';
import { readDeviceFacts } from './app/phone';
// The base stylesheet (tokens, fonts, .btn, .px, palettes) loads with the entry, as a <link> in the
// page head, so it comes BEFORE the game chunk's own stylesheet, as it did when there was one
// bundle. Imported only from the lazy chunks, it became a shared chunk that Vite inserted after the
// game's sheet, so its base rules beat the screens' rules of equal specificity (Home's door and
// Play tile, the Grown-ups lock over GUEST, the Marketplace grid).
import './ui/theme.css';

// The test hooks object exists at once (tests read `__lvt.ready` right after load); it is tiny.
installDebug();

// A chunk that cannot be fetched reloads the page once, or shows a reload button (see chunkLoad).
const reload = (): void => location.reload();
const chunkDeps: ChunkLoadDeps = {
  session: browserSessionStorage(),
  online: () => navigator.onLine !== false,
  reload,
  showFallback: () => showChunkFallback(document, reload),
};

// Decided once, before any chunk loads: a phone gets `<html data-device="phone">`, and every phone
// difference (CSS under `:root[data-device='phone']`, JS through `isPhoneDevice`) hangs off it.
// Every device gets the game.
applyDeviceClass(readDeviceFacts(), document);

void loadChunk(() => import('./app/startGame'), ({ startGame }) => startGame(), chunkDeps, window);
