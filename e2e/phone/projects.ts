// When the phone-webkit project exists (playwright.config.ts). Playwright's WebKit for macOS 14 is
// a frozen build that crashes at launch on some Macs (spec Risk 1: "Bus error: 10" on Michal's
// machine, 2026-11-30), so a plain `npx playwright test` leaves it out. It is in when asked for.

/** `PHONE_WEBKIT=1` puts the phone-webkit project in. */
export const PHONE_WEBKIT_ENV = 'PHONE_WEBKIT';

/** Asked for: `PHONE_WEBKIT=1`, or `--project=phone-webkit` / `--project phone-webkit` / `-p …` named. */
export function phoneWebkitWanted(env: Record<string, string | undefined>, argv: readonly string[]): boolean {
  if (env[PHONE_WEBKIT_ENV] === '1') return true;
  return argv.some((arg, i) => {
    const named = (v: string | undefined): boolean => v !== undefined && v.split(',').includes('phone-webkit');
    if (arg.startsWith('--project=')) return named(arg.slice('--project='.length));
    if (arg === '--project' || arg === '-p') return named(argv[i + 1]);
    return false;
  });
}
