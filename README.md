# Diablo 4 Paragon Planner

Plans Paragon boards, glyphs and the point-by-point pick order for every Diablo 4 class, scored for damage and toughness.

Open it in a browser. On a phone or in Chrome or Edge you can also install it as an app (Add to Home Screen, or the install button in the address bar).

## How it stays up to date
- Every visit loads the newest version when online, and the last copy still opens offline.
- Once a week a GitHub Action rebuilds the game data from DiabloTools/d4data. If the game files changed (a new patch or season), it commits the new data and GitHub Pages republishes the site.
- You can run the refresh by hand from the Actions tab ("Refresh game data", Run workflow).

## Files
- index.html, engine.js: the planner.
- data/: Paragon boards, nodes and glyphs per class, built by scripts/extract.py.
- sw.js, manifest.webmanifest, icons/: what makes it an installable app.
- scripts/make_site.py: copies a new version of the page into this folder.

Diablo IV is a trademark of Blizzard Entertainment. This planner is unofficial.
