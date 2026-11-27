# Playtesting Breachline

## One-time GitHub setting
Repo **Settings -> Pages -> Build and deployment -> Source: GitHub Actions**.
Without this the deploy workflow fails. Branch protection on `wave/*` is not needed, but if
the `github-pages` environment restricts branches, allow `main` and `wave/**`.

## URL
https://colinduke2-byte.github.io/Breachline/

Every push to `main` or `wave/*` redeploys (latest push wins). Watch the "Deploy playtest
build" run under the Actions tab; it takes about a minute.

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
