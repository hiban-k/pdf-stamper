const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const { PDFDocument, cmyk } = require('pdf-lib');
const fontkit = require('@pdf-lib/fontkit');

const app = express();
const upload = multer({ storage: multer.memoryStorage() });
const FONTS_DIR = path.join(__dirname, 'fonts');

function drawCenteredField(page, text, font, cfg) {
    if (!text || !cfg) return;
  
    const { width, height } = page.getSize();
    const baseX = cfg.xPct != null ? width * cfg.xPct : cfg.x;
    const baseY = cfg.yPct != null ? height * cfg.yPct : cfg.y;
    const maxWidth = cfg.maxWidthPct != null ? width * cfg.maxWidthPct : (cfg.maxWidth || 300);
  
    let fontSize = cfg.baseSize || 18;
    const minSize = cfg.minSize || 8;
  
    while (font.widthOfTextAtSize(text, fontSize) > maxWidth && fontSize > minSize) {
      fontSize -= 0.5;
    }
  
    const textWidth = font.widthOfTextAtSize(text, fontSize);
    const x = cfg.align === 'left'
      ? baseX
      : cfg.align === 'right'
        ? baseX - textWidth
        : baseX - textWidth / 2;
  
    const [c, m, y, k] = cfg.cmyk || [0, 0, 0, 1];
  
    page.drawText(text, {
      x,
      y: baseY,
      size: fontSize,
      font,
      color: cmyk(c, m, y, k),
    });
  }

app.post('/stamp', upload.single('pdf'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Missing blank PDF file' });

    const { name_text = '', wish_text = '' } = req.body;
    const config = typeof req.body.config === 'string'
      ? JSON.parse(req.body.config)
      : req.body.config;

    const pdfDoc = await PDFDocument.load(req.file.buffer);
    pdfDoc.registerFontkit(fontkit);

    const page = pdfDoc.getPages()[0];

    // Load & embed requested fonts
    const fontCache = {};
    async function loadFont(filename) {
      if (!fontCache[filename]) {
        const fontBytes = fs.readFileSync(path.join(FONTS_DIR, filename));
        fontCache[filename] = await pdfDoc.embedFont(fontBytes);
      }
      return fontCache[filename];
    }

    if (wish_text && config.wish) {
      const wishFont = await loadFont(config.wish.font);
      drawCenteredField(page, wish_text, wishFont, config.wish);
    }

    if (name_text && config.name) {
      const nameFont = await loadFont(config.name.font);
      drawCenteredField(page, name_text, nameFont, config.name);
    }

    const pdfBytes = await pdfDoc.save();
    res.setHeader('Content-Type', 'application/pdf');
    res.send(Buffer.from(pdfBytes));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/health', (_, res) => res.json({ ok: true }));

const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => console.log(`PDF Stamper running on port ${PORT}`));