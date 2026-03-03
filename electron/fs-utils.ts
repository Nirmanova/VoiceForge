import * as fs from "fs";
import * as path from "path";
import { app } from "electron";

export async function saveAudioFile(
  buffer: Buffer,
  filename: string
): Promise<string> {
  const dir = path.join(app.getPath("userData"), "recordings");
  await fs.promises.mkdir(dir, { recursive: true });
  const filePath = path.join(dir, filename);
  await fs.promises.writeFile(filePath, buffer);
  return filePath;
}
