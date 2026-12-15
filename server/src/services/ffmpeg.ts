import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import { config } from "../config.js";
import { ApiError } from "../lib/errors.js";

export interface AudioProbe {
  durationMs: number;
  bitrateKbps: number;
  codec: string | null;
  channels: number | null;
}

function run(binary: string, args: string[], timeoutMs = 120_000): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new ApiError(504, `${binary} timeout.`, "FFMPEG_TIMEOUT"));
    }, timeoutMs);

    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(new ApiError(500, `${binary} gagal dijalankan: ${error.message}`, "FFMPEG_SPAWN"));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve({ stdout, stderr });
      else reject(new ApiError(500, `${binary} keluar dengan kode ${code}: ${stderr.slice(-300)}`, "FFMPEG_FAILED"));
    });
  });
}

export async function probeAudio(filePath: string): Promise<AudioProbe> {
  const { stdout } = await run(config.ffmpegPath.replace(/ffmpeg$/, "ffprobe"), [
    "-v",
    "error",
    "-show_entries",
    "format=duration,bit_rate:stream=codec_name,channels",
    "-of",
    "json",
    filePath,
  ]);

  let parsed: {
    format?: { duration?: string; bit_rate?: string };
    streams?: Array<{ codec_name?: string; channels?: number }>;
  };
  try {
    parsed = JSON.parse(stdout);
  } catch {
    throw new ApiError(500, "Output ffprobe tidak bisa dibaca.", "FFPROBE_PARSE");
  }

  const durationSec = Number(parsed.format?.duration ?? 0);
  const bitrateBps = Number(parsed.format?.bit_rate ?? 0);
  const stream = parsed.streams?.[0];

  return {
    durationMs: Math.round(durationSec * 1000),
    bitrateKbps: Math.round(bitrateBps / 1000),
    codec: stream?.codec_name ?? null,
    channels: stream?.channels ?? null,
  };
}

/** Decodes to raw PCM and keeps the loudest sample per bin (fast, no extra deps). */
export async function computePeaks(filePath: string, bins = 800): Promise<number[]> {
  const peaks: number[] = [];
  await new Promise<void>((resolve, reject) => {
    const child = spawn(config.ffmpegPath, [
      "-v",
      "error",
      "-i",
      filePath,
      "-f",
      "s16le",
      "-ac",
      "1",
      "-ar",
      "8000",
      "-",
    ]);

    let carry = Buffer.alloc(0);
    const chunks: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => {
      chunks.push(chunk);
    });
    child.on("error", (error) => reject(new ApiError(500, `ffmpeg peaks gagal: ${error.message}`, "PEAKS_FAILED")));
    child.stderr.on("data", () => {
      // keep stderr drained
    });
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new ApiError(500, "ffmpeg gagal menghitung peaks.", "PEAKS_FAILED"));
        return;
      }
      const buffers = chunks.length > 0 ? chunks : [carry];
      carry = Buffer.alloc(0);
      const totalSamples = Math.floor(
        buffers.reduce((sum, buf) => sum + buf.length, 0) / 2,
      );
      if (totalSamples === 0) {
        resolve();
        return;
      }
      const perBin = Math.max(1, Math.floor(totalSamples / bins));
      const maxAbs = new Array<number>(bins).fill(0);
      let sampleIndex = 0;
      let binIndex = 0;
      for (const buf of buffers) {
        for (let offset = 0; offset + 1 < buf.length; offset += 2) {
          const value = buf.readInt16LE(offset);
          const abs = Math.abs(value) / 32768;
          binIndex = Math.min(bins - 1, Math.floor(sampleIndex / perBin));
          if (abs > maxAbs[binIndex]) maxAbs[binIndex] = abs;
          sampleIndex += 1;
        }
      }
      for (let i = 0; i < bins; i += 1) peaks.push(Number(maxAbs[i].toFixed(3)));
      resolve();
    });
  });

  return peaks;
}

export async function makeCoverJpg(sourcePath: string, destPath: string): Promise<void> {
  await run(config.ffmpegPath, [
    "-y",
    "-v",
    "error",
    "-i",
    sourcePath,
    "-vf",
    "scale=400:-2",
    "-q:v",
    "3",
    destPath,
  ]);
}

export async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}
