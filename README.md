# Podcast Cover Generator

Upload a podcast episode and get cover art that matches what the episode is about. The app listens to the audio with Google Gemini, extracts the topic, mood, genre and audience, and then generates four cover images in different styles.

## How it works

The interface walks through three steps:

1. **Upload** an audio file (MP3, WAV or M4A, up to 20 MB).
2. **Analyze**: the server uploads the audio to the Gemini Files API and asks `gemini-2.5-pro` for a structured JSON analysis: topic, mood, genre, target audience and five keywords.
3. **Generate**: the server builds four prompts from the analysis (Minimalist, Colorful, Artistic, Genre Specific) and sends them to `imagen-3.0-generate-002` in parallel. The covers are shown in a grid, where each one can be downloaded or marked as the favorite.

The uploaded audio is deleted from both the server and the Gemini Files API after the analysis, whether it succeeds or fails.

## Tech stack

- **Server:** Node.js, Express 5, `multer` for uploads
- **AI:** Google Gemini and Imagen via `@google/genai`
- **Client:** plain HTML, CSS and JavaScript, served by the same Express server (the interface is in Hebrew)

## API

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/upload` | Multipart form with `audioFile`. Validates type and size and stores the file. |
| `POST` | `/analyze` | Body: `{ "fileName": "..." }`. Returns the JSON analysis of the audio. |
| `POST` | `/generate-covers` | Body: `{ "analysis": { ... } }`. Returns the generated covers as Base64 images. |

## Running locally

You need Node.js 18 or later and a [Gemini API key](https://aistudio.google.com/apikey) with access to image generation.

```bash
npm install
cp .env.example .env    # then put your key in .env
npm start
```

Then open http://localhost:3000.
