// ----------------------------------------------------
// ייבוא מודולים נדרשים
// ----------------------------------------------------
import express from 'express';
import multer from 'multer';
import fs from 'fs/promises'; 
import path from 'path';
import dotenv from 'dotenv';
import cors from 'cors';
import { GoogleGenAI } from '@google/genai';
import { fileURLToPath } from 'url';

// ----------------------------------------------------
// הגדרות ראשוניות ו-Middleware
// ----------------------------------------------------
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();

const model = "gemini-2.5-pro"; 

// הגדרות CORS ו-JSON
app.use(cors());
app.use(express.json());

// הגשת קבצים סטטיים מהתיקייה Fronted
app.use(express.static(path.join(__dirname, 'Fronted')));

const PORT = process.env.PORT || 3000;
const MAX_FILE_SIZE = 20 * 1024 * 1024; // 20MB כנדרש

// ----------------------------------------------------
// הגדרת תיקיות נדרשות
// ----------------------------------------------------
const UPLOADS_DIR = path.join(process.cwd(), 'uploads');

// לוודא שתיקיית ה-uploads קיימת
try {
    await fs.mkdir(UPLOADS_DIR, { recursive: true });
} catch (error) {
    console.error("Failed to create UPLOADS_DIR:", error);
    // אין צורך לצאת, אך חשוב לוודא שהתיקייה קיימת
}

// ----------------------------------------------------
// פונקציית עזר לחישוב MimeType
// ----------------------------------------------------
function getMimeTypeByExtension(fileName) {
    const extension = path.extname(fileName).toLowerCase();
    if (extension === '.wav') return 'audio/wav';
    // M4A יכול להיות בעייתי. audio/m4a הוא לרוב הנכון ביותר.
    if (extension === '.m4a' || extension === '.mp4') return 'audio/m4a'; 
    // mp3/mpeg
    return 'audio/mp3'; 
}

// ----------------------------------------------------
// הגדרת Multer - אחסון קבצים ב-uploads/
// ----------------------------------------------------
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, UPLOADS_DIR);
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        const extension = path.extname(file.originalname);
        cb(null, 'audio_' + uniqueSuffix + extension);
    }
});

const upload = multer({
    storage: storage,
    limits: { fileSize: MAX_FILE_SIZE },
    fileFilter: (req, file, cb) => {
        const allowedMimes = ['audio/mpeg', 'audio/wav', 'audio/x-m4a', 'audio/m4a'];
        if (allowedMimes.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error('Unsupported file type. Only MP3, WAV, and M4A are allowed.'), false);
        }
    }
});


// ----------------------------------------------------
// אתחול Google Gemini
// ----------------------------------------------------
const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY
});

// ----------------------------------------------------
// Endpoint 1: POST /upload - העלאת קובץ אודיו
// ----------------------------------------------------
app.post('/upload', upload.single('audioFile'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: "No audio file uploaded." });
        }

        res.json({
            message: "File uploaded successfully.",
            fileName: req.file.filename,
            originalName: req.file.originalname,
            filePath: req.file.path 
        });
        
    } catch (err) {
        if (err instanceof multer.MulterError) {
            if (err.code === 'LIMIT_FILE_SIZE') {
                return res.status(400).json({ error: `File size limit exceeded. Max is ${MAX_FILE_SIZE / 1024 / 1024}MB.` });
            }
        }

        console.error("Upload error:", err.message);
        res.status(500).json({ error: err.message || "Server error during file upload." });
    }
});


// ----------------------------------------------------
// Endpoint 2: POST /analyze - ניתוח קובץ האודיו
// ----------------------------------------------------
app.post('/analyze', async (req, res) => {
    const { fileName } = req.body; 

    if (!fileName) {
        return res.status(400).json({ error: "Missing file name for analysis." });
    }

    const fullPath = path.join(UPLOADS_DIR, fileName);
    let uploadedFile = null;

    try {
        // ודא שהקובץ קיים מקומית
        await fs.access(fullPath);

        // חישוב MimeType באמצעות פונקציית העזר
        const mimeType = getMimeTypeByExtension(fileName);

        // 1. העלאת הקובץ ל-Gemini API
        uploadedFile = await ai.files.upload({
            file: fullPath,
            mimeType: mimeType, // שימוש ב-mimeType המחושב
            displayName: fileName
        });
        console.log(`Uploaded file URI: ${uploadedFile.uri}`);


        // 2. יצירת הפרומפט לניתוח
        const prompt = `
            Analyze this audio file and provide the requested information.
            Do not include any text outside of the JSON block.

            Format your response strictly as a JSON object with the following keys:
            {
              "topic": "Main topic/content (2-3 sentences)",
              "mood": "Mood (energetic, calm, melancholic, happy, or mixed)",
              "genre": "Genre (technology, business, entertainment, news, music, etc.)",
              "audience": "Target audience (young professionals, families, students, etc.)",
              "keywords": ["keyword 1", "keyword 2", "keyword 3", "keyword 4", "keyword 5"]
            }
        `;
       
        // 3. שליחת הבקשה לניתוח
        const response = await ai.models.generateContent({
            model: model, 
            contents: [
                // *** התיקון הקריטי: מעבירים את אובייקט הקובץ שהועלה ישירות כחלק מהתוכן ***
                uploadedFile, 
                { text: prompt }
            ]
        });

        // 4. ניתוח התשובה (מצפה ל-JSON)
        const text = response.text.trim();
        // ניקוי התשובה מ-markdown (כמו ```json...```)
        const cleanJsonText = text
            .replace(/^```json\s*/, '')
            .replace(/\s*```$/, '');


        const analysis = JSON.parse(cleanJsonText);


        // 5. מחיקת הקובץ שהועלה ל-Gemini API לאחר הניתוח
        await ai.files.delete({ name: uploadedFile.name });


        // 6. שליחת תוצאות הניתוח חזרה ללקוח
        res.json({
            message: "Analysis successful.",
            analysis: analysis
        });


    } catch (err) {
        console.error("Analysis error:", err);
        // ודא שמוחק את הקובץ מה-Gemini גם במקרה של שגיאה, אם הוא הועלה
        if (uploadedFile) {
            try {
                await ai.files.delete({ name: uploadedFile.name });
                console.log(`Successfully deleted Gemini file after error: ${uploadedFile.name}`);
            } catch (deleteErr) {
                console.error("Error cleaning up Gemini file:", deleteErr);
            }
        }
        res.status(500).json({ error: "Server error during audio analysis. Check the Gemini API Key, file path, and MIME type consistency." });
    } finally {
        // מחיקת הקובץ מהשרת המקומי לאחר השימוש בו
        try {
            if (fullPath) await fs.unlink(fullPath);
            console.log(`Successfully deleted local file: ${fullPath}`);
        } catch (cleanupErr) {
            // התעלמות משגיאות ניקוי קובץ מקומי
        }
    }
});


// ----------------------------------------------------
// Endpoint 3: POST /generate-covers - יצירת תמונות Cover
// ----------------------------------------------------
app.post('/generate-covers', async (req, res) => {
    const { analysis } = req.body;

    if (!analysis || !analysis.topic) {
        return res.status(400).json({ error: "Missing analysis data for cover generation." });
    }

    const { topic, mood, genre, keywords } = analysis;
    const keywordList = keywords.join(', ');

    const styles = [
        { name: "Minimalist", style: "Minimalist and professional design, high-end look." },
        { name: "Colorful", style: "Colorful, vibrant, and energetic, bold contrast." },
        { name: "Artistic", style: "Artistic, creative, abstract, graphic novel style." },
        { name: "Genre Specific", style: `Representing the core elements of the ${genre} genre.` }
    ];

    const imageGenerationPromises = styles.map(async (style) => {
        const prompt = `
            Create a professional podcast cover image for a podcast about:
            - Topic: ${topic}
            - Mood: ${mood}
            - Style: ${style.style}
            - Keywords: ${keywordList}

            Requirements:
            - **Strictly** Square aspect ratio (1:1).
            - Highly detailed and professional quality.
            - Suitable for high-resolution podcast platforms.
            - **Do not include any text, titles, or logos.**
            - The main color palette should reflect the mood.
        `;

        try {
            const response = await ai.models.generateImages({
                model: "imagen-3.0-generate-002", 
                prompt: prompt,
                config: {
                    numberOfImages: 1,
                    imageConfig: {
                        aspectRatio: '1:1',
                        imageSize: '2K' 
                    }
                }
            });

            // החזרת הנתונים (Base64) ואת שם הסגנון
            return {
                style: style.name,
                image: response.generatedImages[0].image.imageBytes, // Base64 encoded image
                mimeType: response.generatedImages[0].image.mimeType || 'image/jpeg'
            };
        } catch (err) {
            console.error(`Error generating image for style ${style.name}:`, err);
            return {
                style: style.name,
                error: "Image generation failed for this style."
            };
        }
    });

    // הרצת כל בקשות יצירת התמונה במקביל
    const generatedCovers = await Promise.all(imageGenerationPromises);

    res.json({
        message: "Cover images generated successfully.",
        covers: generatedCovers.filter(c => !c.error) // מחזיר רק תמונות שנוצרו בהצלחה
    });
});


// ----------------------------------------------------
// הפעלת השרת
// ----------------------------------------------------
app.listen(PORT, () => {
    console.log(`🚀 Server running on port ${PORT}`);
    console.log(`Access the application at http://localhost:${PORT}`);
});
