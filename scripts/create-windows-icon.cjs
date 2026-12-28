const { app, BrowserWindow } = require('electron');
const fs = require('node:fs/promises');

app.whenReady().then(async () => {
  try {
    const window = new BrowserWindow({ show: false, width: 256, height: 256 });
    await window.loadURL('data:text/html,<html><body></body></html>');
    const dataUrl = await window.webContents.executeJavaScript(`(() => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 256;
      const context = canvas.getContext('2d');
      context.fillStyle = '#19795c';
      context.beginPath();
      context.roundRect(0, 0, 256, 256, 55);
      context.fill();
      context.fillStyle = '#ffffff';
      context.font = 'bold 180px "Segoe UI", Arial, sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText('D', 112, 120);
      context.fillStyle = '#c5ead3';
      context.beginPath();
      context.arc(204, 194, 12, 0, Math.PI * 2);
      context.fill();
      return canvas.toDataURL('image/png');
    })()`);
    const png = Buffer.from(dataUrl.split(',')[1], 'base64');
    const header = Buffer.alloc(22);
    header.writeUInt16LE(1, 2);
    header.writeUInt16LE(1, 4);
    header.writeUInt16LE(1, 10);
    header.writeUInt16LE(32, 12);
    header.writeUInt32LE(png.length, 14);
    header.writeUInt32LE(22, 18);
    await fs.writeFile(process.argv[2], Buffer.concat([header, png]), { flag: 'wx' });
    app.exit(0);
  } catch (error) {
    console.error(`Não foi possível gerar o ícone: ${error.message}`);
    app.exit(1);
  }
});
