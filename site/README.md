# RMS promo site

Plain HTML, CSS and JavaScript. No build step, no libraries: upload the folder and it works.

```
site/
  index.html     the page
  styles.css     look, 3D scenes
  script.js      download cards, OS detection, 3D tilt, the working cook screen
  assets/        fonts, icons, app screenshots (assets/shots)
  qr/            phone.svg and browser.svg: the two QR codes
  downloads/     put the installers here
```

## Put it on the server

Any static host works. With nginx, add a site for the domain you choose (here `www.example.com`):

```nginx
server {
    server_name www.example.com;
    root /var/www/rms-site;
    index index.html;
    location /downloads/ { add_header Content-Disposition attachment; }
    location / { try_files $uri $uri/ =404; }
}
```

```bash
rsync -av site/ ubuntu@SERVER:/var/www/rms-site/
```

Then add an A record for the domain and get a certificate with `sudo certbot --nginx -d www.example.com`.

## Download buttons

`script.js` lists the installers at the top (`DOWNLOADS`). Drop the files into `downloads/` using these names, or change the names in the list:

| Computer | File |
|---|---|
| Windows | `downloads/RMS-Admin-Setup.exe` |
| macOS | `downloads/RMS-Admin-mac-arm64.dmg` and `downloads/RMS-Admin-mac-x64.dmg` |
| Linux | `downloads/RMS-Admin.AppImage` (and optionally `RMS-Admin.deb`) |

A file that isn't on the server yet shows **Coming soon** instead of a broken link. The button for the visitor's own computer is highlighted, and the hero button names it ("Download for macOS").

## QR codes

Both are static images in `qr/`:

- **Get the phone app** points to `https://worker.rms.makeyourb.com` (waiters, cooks, packing).
- **View in browser** points to `https://admin.rms.makeyourb.com` (billing, tables, reports).

If those addresses change, update the two links in `index.html` and make new codes:

```bash
npx qrcode -t svg -o qr/phone.svg "https://worker.example.com"
npx qrcode -t svg -o qr/browser.svg "https://app.example.com"
```

## Screenshots

`assets/shots/` holds real screens of the app, taken from the local demo restaurant. Replace them with shots of your own restaurant if you like; keep the file names and the shapes (1800 px wide for desktop, about 780 px wide for phones).
