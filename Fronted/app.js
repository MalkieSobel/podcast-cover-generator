document.addEventListener('DOMContentLoaded', () => {
    // --- אלמנטים ---
    const uploadForm = document.getElementById('upload-form');
    const uploadBtn = document.getElementById('upload-btn');
    const uploadStatus = document.getElementById('upload-status');
    const fileNameDisplay = document.getElementById('file-name');
    const fileInfoDiv = document.getElementById('file-info');
    const analyzeBtn = document.getElementById('analyze-btn'); // הוספת כפתור ניתוח נפרד
    const analysisResultsDiv = document.getElementById('analysis-results');
    const generateBtn = document.getElementById('generate-btn');
    const analysisStatus = document.getElementById('analysis-status');
    const coversGrid = document.getElementById('covers-grid');
    const generationStatus = document.getElementById('generation-status');


    // אלמנטים של שלבים
    const step1 = document.getElementById('step-1');
    const step2 = document.getElementById('step-2');
    const step3 = document.getElementById('step-3');


    let analysisData = null; // ישמור את תוצאות הניתוח
    // *** שמירה של שם הקובץ שנוצר בשרת ***
    let uploadedFileName = null;


    // פונקציה למעבר בין שלבים
    const goToStep = (stepElement) => {
        [step1, step2, step3].forEach(step => step.classList.remove('active'));
        stepElement.classList.add('active');
    };
   
    // --- הצגת שם הקובץ הנבחר ---
    document.getElementById('audio-file').addEventListener('change', (event) => {
        if (event.target.files.length > 0) {
            fileNameDisplay.textContent = event.target.files[0].name;
            fileInfoDiv.style.display = 'block';
            analyzeBtn.disabled = false;
        } else {
            fileInfoDiv.style.display = 'none';
            analyzeBtn.disabled = true;
        }
    });


    /**
     * שלב 1: העלאת קובץ אודיו (POST /upload)
     */
    uploadForm.addEventListener('submit', async (e) => {
        e.preventDefault();
       
        const audioFile = document.getElementById('audio-file').files[0];
        if (!audioFile) {
            alert('Please select an audio file first.');
            return;
        }


        uploadStatus.className = 'status-message loading';
        uploadStatus.textContent = 'Uploading file...';
        uploadBtn.disabled = true;


        const formData = new FormData(uploadForm);
       
        try {
            // 1. POST /upload
            const response = await fetch('/upload', {
                method: 'POST',
                body: formData
            });


            const uploadResult = await response.json();


            if (!response.ok) {
                throw new Error(uploadResult.error || 'Upload failed');
            }


            // *** עדכון: שמירת השם הקובץ שהשרת יצר (כדי לשלוח ל-/analyze) ***
            uploadedFileName = uploadResult.fileName;


            uploadStatus.className = 'status-message success';
            uploadStatus.textContent = `File uploaded successfully: ${uploadResult.originalName}`;
           
            // מעבר אוטומטי לשלב 2
            goToStep(step2);
            analysisStatus.textContent = 'Click "Analyze" to proceed.';
            analyzeBtn.disabled = false;
           
        } catch (error) {
            console.error('Upload Error:', error);
            uploadStatus.className = 'status-message error';
            uploadStatus.textContent = `Error: ${error.message}`;
        } finally {
            uploadBtn.disabled = false;
        }
    });




    /**
     * שלב 2: ניתוח קובץ (POST /analyze)
     */
    analyzeBtn.addEventListener('click', async () => {
        if (!uploadedFileName) {
            alert('Please upload a file first.');
            return;
        }
       
        analysisStatus.className = 'status-message loading';
        analysisStatus.textContent = 'Analyzing content with Gemini 3 Pro... This may take a moment.';
        analyzeBtn.disabled = true;
        analysisResultsDiv.style.display = 'none';
       
        try {
            const response = await fetch('/analyze', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                // *** עדכון: שולחים את שם הקובץ שהשרת יצר ואת הנתיב המקומי ***
                body: JSON.stringify({ fileName: uploadedFileName, filePath: uploadedFileName })
            });


            const result = await response.json();


            if (!response.ok || result.error) {
                throw new Error(result.error || 'Analysis failed');
            }


            // שמירת הנתונים המנותחים
            analysisData = result.analysis;


            // הצגת תוצאות הניתוח
            document.getElementById('res-topic').textContent = analysisData.topic || 'N/A';
            document.getElementById('res-mood').textContent = analysisData.mood || 'N/A';
            document.getElementById('res-genre').textContent = analysisData.genre || 'N/A';
            document.getElementById('res-audience').textContent = analysisData.audience || 'N/A';
            document.getElementById('res-keywords').textContent = (Array.isArray(analysisData.keywords) ? analysisData.keywords.join(', ') : analysisData.keywords) || 'N/A';
           
            analysisStatus.className = 'status-message success';
            analysisStatus.textContent = 'Analysis complete. Ready to generate covers.';
            analysisResultsDiv.style.display = 'block';
            generateBtn.disabled = false;
           
        } catch (error) {
            console.error('Analysis Error:', error);
            analysisStatus.className = 'status-message error';
            analysisStatus.textContent = `Analysis Error: ${error.message}`;
        } finally {
            analyzeBtn.disabled = false;
        }
    });
   


    /**
     * שלב 3: יצירת תמונות Cover (POST /generate-covers)
     */
    generateBtn.addEventListener('click', async () => {
        if (!analysisData) {
            alert('Please complete the analysis step first.');
            return;
        }
       
        coversGrid.innerHTML = ''; // ניקוי תמונות קודמות
        generationStatus.className = 'status-message loading';
        generationStatus.textContent = 'Generating 4 professional covers with Gemini 3 Pro Image... This may take a moment.';
        generateBtn.disabled = true;
        goToStep(step3);


        try {
            const response = await fetch('/generate-covers', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ analysis: analysisData }) // שולחים את אובייקט הניתוח כנדרש בשרת
            });


            const result = await response.json();


            if (!response.ok || result.error) {
                throw new Error(result.error || 'Cover generation failed');
            }
           
            const covers = result.covers; // השרת מחזיר מערך של covers.


            // הצגת התמונות
            covers.forEach(cover => {
                const card = document.createElement('div');
                card.className = 'cover-card';
               
                // השרת מחזיר את התמונה כ-Base64, ולכן בונים ממנה data URL
                const imageUrl = `data:${cover.mimeType};base64,${cover.image}`;
                const extension = cover.mimeType === 'image/png' ? 'png' : 'jpg';
                const downloadName = `podcast-cover-${cover.style.toLowerCase().replace(/\s+/g, '-')}.${extension}`;

                card.innerHTML = `
                    <h4>${cover.style}</h4>
                    <img src="${imageUrl}" alt="${cover.style} Cover">
                    <a href="${imageUrl}" download="${downloadName}">
                        <button class="download-single-btn">⬇️ הורד קובץ</button>
                    </a>
                    <button class="select-btn">⭐ בחר כמועדף</button>
                `;


                // לוגיקת בחירת מועדף
                card.querySelector('.select-btn').addEventListener('click', (e) => {
                    document.querySelectorAll('.cover-card').forEach(c => c.classList.remove('preferred'));
                    document.querySelectorAll('.select-btn').forEach(b => {
                        b.classList.remove('selected');
                        b.textContent = '⭐ בחר כמועדף';
                    });
                   
                    card.classList.add('preferred');
                    e.target.classList.add('selected');
                    e.target.textContent = '✅ נבחר';
                });


                coversGrid.appendChild(card);
            });


            generationStatus.className = 'status-message success';
            generationStatus.textContent = 'Generation complete! Choose your favorite cover.';


        } catch (error) {
            console.error('Generation Error:', error);
            generationStatus.className = 'status-message error';
            generationStatus.textContent = `Error generating covers: ${error.message}`;
        } finally {
            generateBtn.disabled = false;
        }
    });
   
    // *** הערה: כפתור "הורד הכל" ***
    // מימוש הורדה של ZIP דורש לוגיקת שרת נוספת (לדחוס את הקבצים לפני השליחה).
    // כרגע הלחצן נשאר ויזואלי/מקום ריק.
});
