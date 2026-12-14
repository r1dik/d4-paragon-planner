"""Turn the planner page into the installable web app files for GitHub Pages.

Usage: python3 -I scripts/make_site.py <page_dir> <site_dir>
Copies index.html (with the app tags added), engine.js and data/ into the site folder.
"""
import os, shutil, sys, re, time
src, dst = sys.argv[1], sys.argv[2]
html = open(os.path.join(src, 'index.html')).read()
head = ('<link rel="manifest" href="manifest.webmanifest">\n'
        '<meta name="theme-color" content="#120d0c">\n'
        '<link rel="icon" href="icons/icon.svg" type="image/svg+xml">\n'
        '<link rel="apple-touch-icon" href="icons/icon-192.png">\n')
if 'manifest.webmanifest' not in html:
    html = html.replace('</head>', head + '</head>', 1)
reg = ("<script>if ('serviceWorker' in navigator) addEventListener('load', () => "
       "navigator.serviceWorker.register('sw.js').catch(() => {}));</script>\n")
if "serviceWorker" not in html:
    html = html.replace('</body>', reg + '</body>', 1)
open(os.path.join(dst, 'index.html'), 'w').write(html)
shutil.copy(os.path.join(src, 'engine.js'), os.path.join(dst, 'engine.js'))
os.makedirs(os.path.join(dst, 'data'), exist_ok=True)
for f in os.listdir(os.path.join(src, 'data')):
    shutil.copy(os.path.join(src, 'data', f), os.path.join(dst, 'data', f))
sw = open(os.path.join(dst, 'sw.js')).read()
sw = re.sub(r"const VERSION = '[^']*';", "const VERSION = '%d';" % int(time.time()), sw)
open(os.path.join(dst, 'sw.js'), 'w').write(sw)
