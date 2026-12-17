import { spawn } from "node:child_process";
export const maxVideoDurationSeconds = 30 * 60;
function validateYouTubeUrl(value) {
    let url;
    try {
        url = new URL(value);
    }
    catch {
        throw new Error("Masukkan tautan video YouTube HTTPS yang valid.");
    }
    const hosts = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"]);
    if (url.protocol !== "https:" || !hosts.has(url.hostname.toLowerCase()) || url.port || url.username || url.password) {
        throw new Error("Masukkan tautan video YouTube HTTPS yang valid.");
    }
    if (url.hostname.toLowerCase() === "youtu.be" && !url.pathname.slice(1)) {
        throw new Error("Tautan YouTube tidak berisi ID video.");
    }
    const isYouTubePath = url.hostname.toLowerCase() === "youtu.be"
        || url.pathname === "/watch"
        || /^\/(?:shorts|live|embed)\/[^/]+$/.test(url.pathname);
    if (!isYouTubePath) {
        throw new Error("Gunakan tautan ke satu video YouTube.");
    }
    if (url.searchParams.has("list")) {
        throw new Error("Tautan playlist tidak didukung. Kirim tautan satu video tanpa parameter playlist.");
    }
    return url;
}
function ytDlpPath() {
    return process.env.YT_DLP_PATH?.trim() || "yt-dlp";
}
function commonArguments() {
    const args = ["--no-warnings", "--no-playlist", "--retries", "5", "--extractor-retries", "3", "--socket-timeout", "30"];
    const cookiesPath = process.env.YT_DLP_COOKIES?.trim();
    if (cookiesPath)
        args.push("--cookies", cookiesPath);
    const proxy = process.env.YT_DLP_PROXY?.trim();
    if (proxy)
        args.push(`--proxy=${proxy}`);
    const ffmpegPath = process.env.FFMPEG_PATH?.trim();
    if (ffmpegPath)
        args.push("--ffmpeg-location", ffmpegPath);
    return args;
}
function runJson(args) {
    return new Promise((resolve, reject) => {
        const child = spawn(ytDlpPath(), [...commonArguments(), ...args], { stdio: ["ignore", "pipe", "pipe"] });
        let stdout = "";
        let stderr = "";
        child.stdout.setEncoding("utf8");
        child.stdout.on("data", (chunk) => { stdout += chunk; });
        child.stderr.setEncoding("utf8");
        child.stderr.on("data", (chunk) => { stderr = `${stderr}${chunk}`.slice(-4000); });
        child.once("error", (error) => reject(new Error(`Tidak dapat menjalankan yt-dlp (${error.message}). Periksa YT_DLP_PATH.`)));
        child.once("close", (code) => {
            if (code === 0)
                resolve(stdout);
            else
                reject(new Error(`yt-dlp gagal mengambil metadata (exit ${String(code)}): ${stderr.trim().slice(-1000) || "tanpa detail"}`));
        });
    });
}
export class YouTubeVideoProvider {
    async inspect(urlValue) {
        const url = validateYouTubeUrl(urlValue);
        const output = await runJson(["--dump-single-json", url.toString()]);
        const info = JSON.parse(output);
        return {
            title: (info.title?.replace(/\s+/g, " ").trim() || "Video YouTube").slice(0, 300),
            webpageUrl: info.webpage_url || url.toString(),
            durationSeconds: Number.isFinite(info.duration) ? Math.floor(info.duration) : null,
        };
    }
    async download(urlValue, outputPath, maxBytes, onProgress) {
        const url = validateYouTubeUrl(urlValue);
        await new Promise((resolve, reject) => {
            const args = [
                ...commonArguments(),
                "--newline",
                "--progress",
                "--progress-template",
                "download:FORABOT_VIDEO:%(progress.downloaded_bytes)s|%(progress._percent_str)s",
                "--max-filesize",
                String(maxBytes),
                "-f",
                "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best",
                "--merge-output-format",
                "mp4",
                "--remux-video",
                "mp4",
                "-o",
                outputPath,
                url.toString(),
            ];
            const child = spawn(ytDlpPath(), args, { stdio: ["ignore", "ignore", "pipe"] });
            let stderr = "";
            let lineBuffer = "";
            let settled = false;
            let failureReason = null;
            let timeout;
            const finish = (error) => {
                if (settled)
                    return;
                settled = true;
                clearTimeout(timeout);
                error ? reject(error) : resolve();
            };
            timeout = setTimeout(() => {
                failureReason = new Error("Unduhan melewati batas waktu 10 menit.");
                child.kill();
            }, 10 * 60 * 1000);
            child.stderr.setEncoding("utf8");
            child.stderr.on("data", (chunk) => {
                stderr = `${stderr}${chunk}`.slice(-4000);
                lineBuffer = `${lineBuffer}${chunk}`.slice(-8000);
                const lines = lineBuffer.split(/\r?\n/);
                lineBuffer = lines.pop() ?? "";
                for (const line of lines) {
                    const match = /FORABOT_VIDEO:([0-9]+)\|\s*([0-9]+(?:\.[0-9]+)?)%/.exec(line);
                    if (!match)
                        continue;
                    if (Number(match[1]) > maxBytes) {
                        failureReason = new Error("Ukuran video melampaui batas unggah Discord.");
                        child.kill();
                        return;
                    }
                    onProgress?.(Number(match[2]));
                }
            });
            child.once("error", (error) => finish(new Error(`Tidak dapat menjalankan yt-dlp (${error.message}). Periksa YT_DLP_PATH.`)));
            child.once("close", (code) => {
                if (settled)
                    return;
                if (failureReason)
                    finish(failureReason);
                else if (code === 0)
                    finish();
                else
                    finish(new Error(`yt-dlp gagal mengunduh video (exit ${String(code)}): ${stderr.trim().slice(-1000) || "tanpa detail"}`));
            });
        });
    }
}
