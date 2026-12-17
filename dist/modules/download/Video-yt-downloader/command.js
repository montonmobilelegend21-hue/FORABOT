import { randomUUID } from "node:crypto";
import { mkdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AttachmentBuilder, EmbedBuilder, InteractionContextType, MessageFlags, SlashCommandBuilder } from "discord.js";
import { isYouTubePlaylistUrl } from "../../music/audio-provider.js";
import { maxVideoDurationSeconds, YouTubeVideoProvider } from "./youtube-video-provider.js";
const provider = new YouTubeVideoProvider();
const configuredUploadLimitMb = Number(process.env.DISCORD_UPLOAD_LIMIT_MB ?? 25);
const uploadLimitBytes = Number.isFinite(configuredUploadLimitMb) && configuredUploadLimitMb > 0
    ? Math.floor(configuredUploadLimitMb * 1024 * 1024)
    : 25 * 1024 * 1024;
const reservedBytes = 512 * 1024;
const maxVideoBytes = Math.max(1, uploadLimitBytes - reservedBytes);
const downloadGuide = [
    "**🎬 Cara Download Video dari YouTube**",
    "Gunakan `/video-download`, lalu tempel tautan **satu video YouTube** untuk mengunduhnya sebagai MP4.",
    "• Tautan playlist tidak didukung.",
    "• Durasi video maksimal 30 menit.",
    `• Ukuran file harus di bawah ${Math.floor(uploadLimitBytes / 1024 / 1024)} MB dan mengikuti batas unggah Discord server.`,
    "• Tunggu panel menunjukkan **Unduhan video selesai** hingga file MP4 muncul.",
    "• Di ponsel, ketuk file MP4 yang terlampir untuk membuka atau menyimpannya.",
].join("\n");
function progressBar(percent) {
    const filled = Math.max(0, Math.min(20, Math.round(percent / 5)));
    return `${"#".repeat(filled)}${"-".repeat(20 - filled)} ${percent.toFixed(1)}%`;
}
function guidePanel() {
    return new EmbedBuilder().setColor(0x5865f2).setDescription(downloadGuide);
}
function videoEmbed(title, state, detail) {
    return new EmbedBuilder()
        .setColor(state === "success" ? 0x57f287 : state === "failed" ? 0xed4245 : 0x5865f2)
        .setTitle(state === "success" ? "Unduhan video selesai" : state === "failed" ? "Unduhan video gagal" : "Mengunduh video YouTube")
        .setDescription(`**${title}**\n\n${detail ?? "Menyiapkan unduhan dan menghubungi YouTube..."}`);
}
function safeFilename(title) {
    return title.slice(0, 100).replace(/[\\/:*?"<>|]/g, "_").trim() || "video-youtube";
}
export const videoDownloadCommand = {
    data: new SlashCommandBuilder()
        .setName("video-download")
        .setDescription("Unduh satu video YouTube sebagai MP4")
        .setContexts(InteractionContextType.Guild)
        .addStringOption((option) => option
        .setName("url")
        .setDescription("Tautan video YouTube HTTPS")
        .setMaxLength(2048)
        .setRequired(true)),
    execute: async (interaction) => {
        const url = interaction.options.getString("url", true).trim();
        if (!/^https:\/\/(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\//i.test(url)) {
            await interaction.reply({ content: "Masukkan tautan video YouTube HTTPS yang valid.", flags: MessageFlags.Ephemeral });
            return;
        }
        await interaction.reply({ embeds: [videoEmbed("Memeriksa tautan...", "processing"), guidePanel()] });
        if (isYouTubePlaylistUrl(url)) {
            await interaction.editReply({ embeds: [videoEmbed("Tautan playlist tidak didukung", "failed", "Kirim tautan ke satu video YouTube saja. Hapus parameter `list` dari tautan playlist, atau salin tautan video langsung."), guidePanel()] });
            return;
        }
        const tempDir = join(tmpdir(), "forabot-video-downloads");
        const filePath = join(tempDir, `${randomUUID()}.mp4`);
        let title = "Video YouTube";
        let sentAttachment = false;
        let acceptingProgress = true;
        let pendingProgressEdit = Promise.resolve();
        try {
            await mkdir(tempDir, { recursive: true });
            const metadata = await provider.inspect(url);
            title = metadata.title;
            if (metadata.durationSeconds !== null && metadata.durationSeconds > maxVideoDurationSeconds) {
                const minutes = Math.floor(metadata.durationSeconds / 60);
                const seconds = metadata.durationSeconds % 60;
                await interaction.editReply({ embeds: [videoEmbed(title, "failed", `Durasi video ${minutes} menit ${seconds} detik. Batas download adalah 30 menit. Kirim tautan video yang durasinya 30 menit atau kurang.`), guidePanel()] });
                return;
            }
            await provider.download(url, filePath, maxVideoBytes, (percent) => {
                if (!acceptingProgress || percent === null)
                    return;
                pendingProgressEdit = pendingProgressEdit.then(async () => {
                    if (!acceptingProgress)
                        return;
                    await interaction.editReply({ embeds: [videoEmbed("Video YouTube", "processing", `Mengunduh video ${progressBar(percent)}`), guidePanel()] });
                }).catch((error) => {
                    if (acceptingProgress)
                        console.warn("Could not update video download progress panel.", error);
                });
            });
            acceptingProgress = false;
            await pendingProgressEdit;
            const file = await stat(filePath);
            if (file.size > maxVideoBytes) {
                await interaction.editReply({ embeds: [videoEmbed(title, "failed", `File ${(file.size / 1024 / 1024).toFixed(1)} MB melewati batas unggah ${Math.floor(uploadLimitBytes / 1024 / 1024)} MB.`), guidePanel()] });
                return;
            }
            try {
                await interaction.editReply({
                    embeds: [videoEmbed(title, "success", `Unduhan berhasil. File MP4 terlampir. Di ponsel, ketuk file untuk membukanya atau tekan lama untuk menyimpannya.\nSumber: ${metadata.webpageUrl}`), guidePanel()],
                    files: [new AttachmentBuilder(filePath, { name: `${safeFilename(title)}.mp4` })],
                });
                sentAttachment = true;
            }
            catch (error) {
                const details = error instanceof Error ? error.message : "Kesalahan tidak diketahui.";
                console.error("Could not upload completed YouTube video to Discord.", error);
                await interaction.editReply({ embeds: [videoEmbed(title, "failed", `File gagal dikirim ke Discord. Silakan coba lagi.\n${details.slice(0, 500)}`), guidePanel()], files: [] }).catch(() => undefined);
                return;
            }
        }
        catch (error) {
            acceptingProgress = false;
            await pendingProgressEdit;
            const details = error instanceof Error ? error.message : "Kesalahan tidak diketahui.";
            console.error("YouTube video download failed.", error);
            await interaction.editReply({ embeds: [videoEmbed(title, "failed", details.slice(0, 1200)), guidePanel()], files: [] }).catch(() => undefined);
        }
        finally {
            acceptingProgress = false;
            await rm(filePath, { force: true }).catch((error) => {
                console.error("Could not remove temporary video download.", error);
                if (sentAttachment)
                    return;
            });
        }
    },
};
