import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { readOperationalDocument, readOperationalDocuments, upsertOperationalDocument } from "@/lib/operational-store";
const filename = (id: string) => {
  if (!/^JUG\d{4}$/.test(id)) throw new Error("Jugador no válido");
  return path.join(process.cwd(), "data", "staging", "player-nicknames", `${id}.json`);
};
export async function readPlayerNickname(id: string): Promise<string | null> {
  const remote = await readOperationalDocument<unknown>("player-nickname", id).catch(() => null);
  if (remote?.payload && typeof remote.payload === "object" && !Array.isArray(remote.payload)) {
    const nickname = (remote.payload as { nickname?: unknown }).nickname;
    return typeof nickname === "string" ? nickname : null;
  }
  try {
    const data = JSON.parse(await readFile(filename(id), "utf8"));
    return typeof data.nickname === "string" ? data.nickname : null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function readPlayerNicknames(ids: string[]): Promise<Map<string, string | null>> {
  const validIds = [...new Set(ids.filter((id) => /^JUG\d{4}$/.test(id)))];
  const result = new Map<string, string | null>();
  if (!validIds.length) return result;
  const readLocal = async (id: string) => {
    try {
      const data = JSON.parse(await readFile(filename(id), "utf8"));
      return typeof data.nickname === "string" ? data.nickname : null;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  };
  try {
    const remote = await readOperationalDocuments<unknown>("player-nickname", validIds);
    for (const id of validIds) {
      const document = remote.get(id);
      if (document?.payload && typeof document.payload === "object" && !Array.isArray(document.payload)) {
        const nickname = (document.payload as { nickname?: unknown }).nickname;
        result.set(id, typeof nickname === "string" ? nickname : null);
      } else if (document) {
        result.set(id, null);
      }
    }
    const missingIds = validIds.filter((id) => !remote.has(id));
    const localValues = await Promise.all(missingIds.map(async (id) => [id, await readLocal(id)] as const));
    for (const [id, nickname] of localValues) result.set(id, nickname);
  } catch {
    const localValues = await Promise.all(validIds.map(async (id) => [id, await readLocal(id)] as const));
    for (const [id, nickname] of localValues) result.set(id, nickname);
  }
  return result;
}
export async function savePlayerNickname(id: string, nickname: string | null) {
  await upsertOperationalDocument("player-nickname", id, { nickname });
  const target = filename(id);
  await mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.${randomUUID()}.tmp`;
  await writeFile(temporary, JSON.stringify({ nickname }, null, 2) + "\n", "utf8");
  await rename(temporary, target);
}
