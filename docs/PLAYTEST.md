# Playtesting Breachline

## One-time GitHub setting
Repo **Settings -> Pages -> Build and deployment -> Source: GitHub Actions**.
Without this the deploy workflow fails. Branch protection on `wave/*` is not needed, but if
the `github-pages` environment restricts branches, allow `main` and `wave/**`.

## URL
https://colinduke2-byte.github.io/Breachline/

Every push to `main` or `wave/*` redeploys (latest push wins). Watch the "Deploy playtest
build" run under the Actions tab; it takes about a minute.

## First-run tutorial
The first Easy Dustfall game shows five guided tips (build, start, upgrade, targeting, fast-forward). Skip it any time; replay it from Menu -> Credits -> Replay tutorial. The flag is stored in this browser only (localStorage `breachline.tutorial.v1`), so it is not part of save codes. `?tutorial=1` forces it for testing.

## Add to Home Screen (iPhone)
1. Open the URL in **Safari**.
2. Tap Share, then **Add to Home Screen**, then Add.
3. Launch from the new icon: it runs fullscreen, landscape, and works offline after the first load.
4. After a new deploy, close and reopen the app once or twice; the service worker updates itself.

## LAN testing from the MacBook
```
npm run dev -- --host
```
Open the printed `Network:` URL (for example `http://192.168.x.x:5173/`) in iPhone Safari on the
same Wi-Fi. The service worker is only active in production builds, so use the Pages URL to test
install/offline behavior.

## Save codes: "Merge" is generous (by design)
Importing a save code with **Merge** keeps the best of both profiles field by field (XP, Shards, tower XP, Support Drops, stats, medals: the higher value; unlocks: both). It is not a sum, so importing the same code twice changes nothing, but it is generous: export a code, spend Shards on drops, then merge the old code back and you get the Shards back and keep the drops. That is accepted for a friends-only game (G3 F4 decision). Use **Replace** to make a device match a code exactly.

## Saves on iPhone / private browsing
Progress lives in IndexedDB with a copy of the profile in localStorage. If the browser can't store anything (some private modes), the menu says "Progress can't be saved in this browser mode". If the saved progress can't be read on a boot, the game says so, plays on without overwriting it and merges it back in once it can be read.
