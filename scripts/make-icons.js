// Tạo tất cả biểu tượng PNG từ assets/icon.svg (chạy tự động sau "npm install")
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const root = path.join(__dirname, '..');
const svg = fs.readFileSync(path.join(root, 'assets', 'icon.svg'), 'utf8');
// Bản tràn viền (iPhone tự bo góc): nền phủ kín, hình thu nhỏ vào giữa
const full = svg
  .replace(/<rect id="tile"[^>]*\/>/, '<rect width="256" height="256" fill="url(#bg)"/>')
  .replace('<g id="art">', '<g id="art" transform="translate(17.9 17.9) scale(.86)">');

const out = [
  ['build/icon.png', svg, 1024],
  ['build/tray.png', svg, 64],
  ['www/icon-192.png', svg, 192],
  ['www/icon-512.png', svg, 512],
  ['www/icon-maskable-512.png', full, 512],
  ['www/apple-touch-icon.png', full, 180],
  ['assets/icon-only.png', full, 1024]
];

(async () => {
  for (const [file, src, size] of out) {
    const dest = path.join(root, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    await sharp(Buffer.from(src), { density: Math.ceil((72 * size) / 256) })
      .resize(size, size)
      .png()
      .toFile(dest);
    console.log('icon', file, size);
  }
})().catch(err => { console.error(err); process.exit(1); });
