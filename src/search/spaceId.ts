import type { EmbeddingModel, EmbeddingMode } from "../client";

export function spaceId(model: EmbeddingModel): string {
  const v = model.version.startsWith("v") ? "" : "v";
  return `${model.mode}__${v}${model.version}`;
}

export function parseSpaceId(id: string): EmbeddingModel {
  const re =
    /^(?<mode>search_by_lyrics|search_by_example|search_by_description)__v(?<version>\d+(\.\d+)?(\.\d+)?)$/;
  const match = id.match(re);
  if (!match?.groups) {
    throw new Error(`Missing fields in id ${id}`);
  }
  return { mode: match.groups.mode as EmbeddingMode, version: match.groups.version };
}
