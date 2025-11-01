# WalkyTaky — Fixed Build (Autoplay + WebRTC m-line)
This build fixes:
- No remote audio due to **autoplay blocking** → adds **Enable Sound** button and auto-play attempts.
- Potential double m-line (transceiver + addTrack) → **removed extra transceiver**, now only `addTrack` is used.
- Global **Spacebar** push-to-talk hotkey.
- Keeps OPUS, echo cancellation, noise suppression.

## Run
### Server
```
cd server
npm i
npm run start
```
### Client
```
cd client
npm i
npm run dev
```
Open on two different browsers/devices, create a room in one, join in the other, click **Enable Sound** if prompted, hold the mic button (or press Space) to talk.
---

## Push to GitHub

```bash
cd walkytaky_github   # or your folder name
git init
git add .
git commit -m "Initial commit: WalkyTaky (WebRTC walkie-talkie)"
# Create a new empty repo on GitHub first: https://github.com/new
git remote add origin https://github.com/<YOUR_USERNAME>/walkytaky.git
git branch -M main
git push -u origin main
```

> Optional: add your TURN credentials for maximum connectivity by setting these at build time (in the client):
```
VITE_SIGNALING_URL=https://your-signaling-host
VITE_TURN_URL=turns:YOUR_TURN_HOST:5349
VITE_TURN_USER=yourUser
VITE_TURN_PASS=yourPass
```
