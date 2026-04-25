const express = require('express');
const ytdl = require('yt-dlp-exec');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const { exec } = require('child_process');

const app = express();
const PORT = 3000;

// Yüklenen dosyaların geçici olarak duracağı klasör
const upload = multer({ dest: 'uploads/' });

app.use(express.json());
app.use(express.static('public'));

// --- 1. İNDİRİCİ API'LERİ (Eski Kodlarımız) ---
app.post('/api/analyze', async (req, res) => {
    const { url } = req.body;
    try {
        const info = await ytdl(url, { dumpSingleJson: true, noCheckCertificates: true });
        res.json({ title: info.title, thumbnail: info.thumbnail, platform: info.extractor_key, duration: info.duration_string });
    } catch (error) {
        res.status(500).json({ error: "Analiz başarısız: " + error.message });
    }
});

app.get('/api/download', async (req, res) => {
    const { url, quality } = req.query;
    const downloadPath = path.join(__dirname, 'downloads');
    if (!fs.existsSync(downloadPath)) fs.mkdirSync(downloadPath);

    const isAudio = quality === 'audio';
    const fileName = `${Date.now()}.${isAudio ? 'mp3' : 'mp4'}`;
    const filePath = path.join(downloadPath, fileName);

    const options = { output: filePath, noCheckCertificates: true };
    if (isAudio) {
        options.extractAudio = true;
        options.audioFormat = 'mp3';
    } else {
        options.format = `bestvideo[height<=${quality}]+bestaudio[ext=m4a]/best[height<=${quality}]/best`;
        options.mergeOutputFormat = 'mp4';
    }

    try {
        await ytdl(url, options);
        res.download(filePath, fileName, () => {
            if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
        });
    } catch (error) {
        res.status(500).send("Hata: " + error.message);
    }
});

// --- 2. YENİ: DÖNÜŞTÜRÜCÜ API'Sİ ---
app.post('/api/convert', upload.single('file'), (req, res) => {
    if (!req.file) return res.status(400).send("Dosya yüklenmedi.");

    const targetFormat = req.body.format; // 'mp3' veya 'mp4'
    const inputPath = req.file.path;
    const downloadPath = path.join(__dirname, 'downloads');
    if (!fs.existsSync(downloadPath)) fs.mkdirSync(downloadPath);

    const fileName = `converted_${Date.now()}.${targetFormat}`;
    const outputPath = path.join(downloadPath, fileName);

    let ffmpegCommand = '';

    if (targetFormat === 'mp3') {
        // MP4'ten MP3'e: Sadece sesi çıkar
        ffmpegCommand = `ffmpeg -i "${inputPath}" -q:a 0 -map a "${outputPath}"`;
    } else if (targetFormat === 'mp4') {
        // MP3'ten MP4'e: Siyah bir video ekranı oluştur ve sesi içine koy
        ffmpegCommand = `ffmpeg -f lavfi -i color=c=black:s=1280x720:r=5 -i "${inputPath}" -c:v libx264 -c:a aac -shortest "${outputPath}"`;
    }

    // FFmpeg komutunu çalıştır
    exec(ffmpegCommand, (error) => {
        // İşlem bitince yüklenen orijinal dosyayı sil (Temizlik)
        if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath);

        if (error) {
            return res.status(500).send("Dönüştürme hatası: " + error.message);
        }

        // Dönüşen dosyayı gönder ve sonra sil
        res.download(outputPath, fileName, () => {
            if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
        });
    });
});

app.listen(PORT, () => console.log(`Sunucu http://localhost:${PORT} üzerinde hazır!`));