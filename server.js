const express = require("express");
const cors = require("cors");
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

// ✅ Cross-platform FFmpeg
const FFMPEG_PATH = "C:\\ffmpeg\\bin\\ffmpeg.exe";

app.use(cors());
app.use(express.json());

function detectPlatform(url) {
  if (url.includes("youtube.com") || url.includes("youtu.be")) return "YouTube";
  if (url.includes("instagram.com")) return "Instagram";
  if (url.includes("facebook.com") || url.includes("fb.watch")) return "Facebook";
  if (url.includes("twitter.com") || url.includes("x.com")) return "X (Twitter)";
  if (url.includes("tiktok.com")) return "TikTok";
  if (url.includes("vimeo.com")) return "Vimeo";
  if (url.includes("dailymotion.com")) return "Dailymotion";
  if (url.includes("twitch.tv")) return "Twitch";
  if (url.includes("reddit.com")) return "Reddit";
  if (url.includes("linkedin.com")) return "LinkedIn";
  return "Unknown";
}

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return "Unknown";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDuration(seconds) {
  if (!seconds) return "";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

// ✅ Improved args
function getPlatformArgs(url) {
  const args = [
    "--ffmpeg-location", FFMPEG_PATH,
    "--js-runtimes", "node",
    "--no-playlist"
  ];

  // ⚠️ Cookies can break → keep optional
  // if (url.includes("instagram.com") || url.includes("facebook.com")) {
  //   args.push("--cookies-from-browser", "chrome");
  // }

  return args;
}

function getFormatSelector(formatId) {
  if (formatId && formatId !== "best") return formatId;

  // ✅ safer default
  return "bestvideo+bestaudio/best";
}

// ✅ Health
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", message: "VidDrop API is running" });
});

// ✅ INFO API (fixed: no exec, use spawn)
app.post("/api/info", (req, res) => {
  const { url } = req.body;
  if (!url) return res.status(400).json({ message: "URL is required" });

  const args = ["--dump-json", ...getPlatformArgs(url), url];
  const ytdlp = spawn("yt-dlp", args);

  let data = "";
  let errorData = "";

  ytdlp.stdout.on("data", chunk => data += chunk);
  ytdlp.stderr.on("data", chunk => errorData += chunk);

  ytdlp.on("close", () => {
    if (!data) {
      console.error(errorData);
      return res.status(400).json({ message: "Failed to fetch info" });
    }

    try {
      const info = JSON.parse(data);

      res.json({
        title: info.title || "Unknown",
        thumbnail: info.thumbnail || "",
        duration: formatDuration(info.duration),
        platform: detectPlatform(url),
        url,
        formats: [
          { format_id: "best", quality: "Best", ext: "mp4", size: "Auto", is_audio: false }
        ]
      });

    } catch (e) {
      res.status(500).json({ message: "Parsing failed" });
    }
  });
});

// ✅ DOWNLOAD API (clean)
app.get("/api/download", (req, res) => {
  const { url, format } = req.query;
  if (!url) return res.status(400).json({ message: "URL is required" });

  const tmpFile = path.join(os.tmpdir(), `viddrop_${Date.now()}.mp4`);

  const args = [
    "-f", getFormatSelector(format),
    "--merge-output-format", "mp4",
    ...getPlatformArgs(url),
    "-o", tmpFile,
    url
  ];

  console.log("Running:", args.join(" "));

  const ytdlp = spawn("yt-dlp", args);

  ytdlp.stderr.on("data", data => {
    console.log(data.toString());
  });

  ytdlp.on("close", (code) => {
    if (code !== 0 || !fs.existsSync(tmpFile)) {
      return res.status(500).json({ message: "Download failed" });
    }

    res.download(tmpFile, "video.mp4", () => {
      fs.unlink(tmpFile, () => {});
    });
  });

  ytdlp.on("error", () => {
    res.status(500).json({ message: "yt-dlp not found" });
  });

  req.on("close", () => ytdlp.kill());
});

// ✅ Start server
app.listen(PORT, () => {
  console.log(`\n🚀 Server running: http://localhost:${PORT}`);
});