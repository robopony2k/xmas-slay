# LootLocker setup

The game includes optional LootLocker rankings. An empty `gameKey` in
`src/config/leaderboards.json` keeps online access disabled; personal scores
continue saving locally. The development Game API key is now configured and guest
login has been verified. Leaderboard creation is still pending.

## Connect the game

1. Sign in at <https://console.lootlocker.com/> and create or select **Xmas Slay**.
2. In **Game Settings → Platforms**, enable **Guest Login**.
3. In **Settings → API Keys**, copy a **Game API** key for the environment you
   want to use. Start with Stage for testing when the console offers Stage/Live.
   A Server or Admin key must never go into the game or its repository.
4. Set `gameKey` in `src/config/leaderboards.json`. Keep `gameVersion` at
   `1.0.0.0` (and configure that version in LootLocker if required).
   Use `developmentMode: true` for Stage or `false` for Live. Keys with an
   explicit environment must match that environment; the legacy flag does
   not change an environment-scoped key. Leave `boardPrefix` unchanged.

LootLocker permits browser origins by default. If a CORS allowlist is already
configured, include both your development host and your published GitHub Pages
host. Adding only the published host will block local browser testing. CORS
limits browser access; it does not verify scores.

The Game API key is included in the downloadable browser build. It cannot
provide secret-based score verification. Public submissions use the agreed
casual leaderboard model, with moderation rather than authoritative validation.

## Create matching boards

The quickest route creates all matching boards and schedules with one local
command. In **Settings → API Keys → Server API**, create a temporary **development
Server API key** for this same game/environment. Keep it private; do not paste it
into chat or `src/config/leaderboards.json`.

```powershell
node scripts/setup-lootlocker.mjs --apply
```

Run that from the project folder in your own terminal. Paste the Server API key
at the hidden prompt and press Enter. The script keeps it in memory, verifies it
matches the configured Game API key, and creates missing boards plus UTC reset
schedules. It checks every board through the Game API without submitting scores.
Existing matching boards are reused; conflicting settings stop setup rather
than overwrite them. If interrupted, run the same command again to resume.
After setup, revoke the temporary Server API key in the console.

Empty ranked boards can return `items: null` with `pagination.total: 0`.
Setup and gameplay use the same parser to treat this confirmed response as an
empty ranking, while retaining errors for invalid or inconsistent responses.

Browser requests bind native `fetch` to the global Window. An unbound function
stored on the leaderboard client throws `Illegal invocation` before any request
is sent, even though the same code can pass Node-only network tests.

For an offline preview without credentials or API calls:

```powershell
node scripts/setup-lootlocker.mjs
```

The script regenerates `.artifacts/leaderboard-plan.json` from the current
released instrument defaults, chart identity and all four difficulties. The
current release needs 180 boards and 144 reset schedules. Do not substitute
shorter hand-written keys or an older plan. Custom developer instrument setups
and Christmas Eve campaign scores remain local.

Hosted keys use underscores in place of hyphens because LootLocker accepts only
lowercase letters, digits, underscores and periods. The generator and game share
the same conversion. Local challenge IDs and personal bests are unchanged.

You can also run `node scripts/leaderboard-plan.mjs` to regenerate only the plan
and use the console manually:

Each plan item's `request` is the exact leaderboard definition. In the console's
Leaderboard section, use these settings:

| Console setting | Value |
| --- | --- |
| Name | The item's `request.name` |
| Key | The item's complete `request.key` |
| Type | Player |
| Direction | Descending / highest score wins |
| Enable Game API Writes | On |
| Overwrite Score on Submit | Off; retain the player's best |
| Metadata | Off |

Use **Bulk Create** to avoid entering every board separately. Its CSV template
comes from the console: download that template before converting the generated
JSON, since the plan itself is not a CSV import file. The local setup command
above also configures resets, avoiding manual schedule entry.

Apply the plan's `reset.cron` in each board's reset schedule, using UTC:

| Period | Cron expression |
| --- | --- |
| Today | `0 0 * * *` |
| This week (Monday start) | `0 0 * * 1` |
| This month | `0 0 1 * *` |
| This year | `0 0 1 1 *` |
| All time | No reset schedule |

## Test before publishing

1. Run `npm.cmd run dev`, then open the local URL printed by Vite.
2. Open **High Scores → Online top 10**, select a song and difficulty, and
   verify all five periods load. An empty board should say there are no scores.
3. Complete that song through **Single Song** with the released default setup,
   open the sharing option and submit a test display name and score.
4. Check all five boards in LootLocker and in the game. Submit a lower completed
   score from the same browser and confirm it does not lower the existing entry.
5. Reload and confirm the guest identity is retained. Personal saving should
   still work when online requests fail.

For release, provision the matching boards in Live, use its Game API key and
`developmentMode: false`, then rebuild and deploy with the existing Vite Pages
workflow. Stage test entries do not establish that Live is configured. When chart
or scoring identity changes, regenerate the plan before release.

References: [Guest authentication](https://docs.lootlocker.com/players/authentication/how-to/guest-login/),
[API keys](https://docs.lootlocker.com/admin/settings/api-keys/),
[CORS allowlist](https://docs.lootlocker.com/admin/settings/cors-allowlist/),
[Leaderboard configuration](https://docs.lootlocker.com/game-systems/leaderboards/how-to/configure-leaderboard-in-web-console/),
[Bulk Create](https://lootlocker.com/changelog/bulk-create-leaderboards/).
