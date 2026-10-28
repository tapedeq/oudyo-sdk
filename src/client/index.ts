export type ComputeJobStatus = "pending" | "error" | "processing" | "success";
export type EmbeddingMode = "search_by_example" | "search_by_lyrics" | "search_by_description";

export class OudyoApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "OudyoApiError";
  }
}

export interface OudyoClientConfig {
  baseUrl: string;
  apiKey: string;
  jobTimeoutMs?: number;
}

export interface EmbeddingModel {
  mode: EmbeddingMode;
  version: string;
}

export interface ComputeJobResponse {
  id: string;
  status: ComputeJobStatus;
}

/**
 * Per-chunk token data (graphemes, phonemes, phoneme n-grams) returned for
 * `search_by_lyrics` mode embeddings.
 */
export interface TokenChunk {
  graphemes: string[];
  phonemes: string[];
  phonemeNGrams: string[][];
}

export interface SearchEmbedding {
  vector: number[];
  model: EmbeddingModel;
  /**
   * populated when `model.mode === 'search_by_lyrics'` *and* there are lyrics at all,
   * always `null` otherwise.
   */
  tokens: TokenChunk | null;
}

export interface SearchResponse {
  id: string;
  embedding: SearchEmbedding;
}

export interface ChunkEmbedding {
  start: number;
  vector: number[];
  /**
   * Always populated when the embedding model's `mode` is
   * `search_by_lyrics`, and always `null` otherwise.
   */
  tokens: TokenChunk | null;
}

export interface EmbeddingsWithModel {
  model: EmbeddingModel;
  chunks: ChunkEmbedding[];
}

export interface EmbeddingResponse {
  status: ComputeJobStatus;
  totalMinutes: number;
  chunkDuration: number;
  embeddings: EmbeddingsWithModel[];
}

export interface UsageLimit {
  current: number;
  limit: number;
  nextReset: Date;
}

/** Raw wire shape of a `TokenChunk` as returned by the API, prior to mapping. */
interface RawTokenChunk {
  graphemes: string[];
  phonemes: string[];
  phoneme_ngrams: string[][];
}

/** Raw wire shape of `searchByAudio`/`searchByText` responses, prior to mapping. */
type RawSearchResponse = Omit<SearchResponse, "embedding"> & {
  embedding: Omit<SearchEmbedding, "tokens"> & { tokens?: RawTokenChunk | null };
};

/** Raw wire shape of `getJobResult` responses, prior to mapping. */
type RawEmbeddingResponse = Omit<EmbeddingResponse, "embeddings"> & {
  embeddings: (Omit<EmbeddingsWithModel, "chunks"> & {
    chunks: (Omit<ChunkEmbedding, "tokens"> & { tokens?: RawTokenChunk | null })[];
  })[];
};

/** Raw usage limit with all possible values. Currently only monthy is really supported */
type RawUsageLimit = Omit<UsageLimit, "nextReset"> & {
  next_reset: Date;
  frequency: "monthly" | "weekly" | "every_5_hours";
};

/**
 * Convert the API's raw `tokens` wire object (or `null`/`undefined`) into a
 * `TokenChunk`, renaming `phoneme_ngrams` to `phonemeNGrams`.
 */
function mapTokenChunk(raw: RawTokenChunk | null | undefined): TokenChunk | null {
  if (!raw) return null;

  return {
    graphemes: raw.graphemes,
    phonemes: raw.phonemes,
    phonemeNGrams: raw.phoneme_ngrams,
  };
}

/** Map a raw `searchByAudio`/`searchByText` response, mapping its embedding's `tokens`. */
function mapSearchResponse(raw: RawSearchResponse): SearchResponse {
  return {
    ...raw,
    embedding: {
      ...raw.embedding,
      tokens: mapTokenChunk(raw.embedding.tokens),
    },
  };
}

/** Map a raw `getJobResult` response, mapping each chunk's `tokens`. */
function mapEmbeddingResponse(raw: RawEmbeddingResponse): EmbeddingResponse {
  return {
    ...raw,
    embeddings: raw.embeddings.map((embedding) => ({
      ...embedding,
      chunks: embedding.chunks.map((chunk) => ({
        ...chunk,
        tokens: mapTokenChunk(chunk.tokens),
      })),
    })),
  };
}

export class OudyoClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly jobTimeoutMs: number;

  constructor(config: OudyoClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/$/, "");
    this.apiKey = config.apiKey;
    this.jobTimeoutMs = config.jobTimeoutMs || 5000;
  }

  /**
   * Get a list of available embedding models
   *
   * @returns a list of EmbeddingModel instances available via the API
   * @throws {OudyoApiError} If the request fails or the API key is invalid
   */
  async getEmbeddingModels(): Promise<EmbeddingModel[]> {
    const response = await this.request("/embeddings/");
    return response.json();
  }

  /**
   * Get current usage limits
   *
   * @returns UsageLimit object for the authenticated user
   * @throws {OudyoApiError} if the request fails or the API key is invalid
   */
  async getUsageLimit(): Promise<UsageLimit> {
    const response = await this.request("/limits/");
    const payload: RawUsageLimit[] = await response.json();

    for (let candidate of payload) {
      if (candidate.frequency === "monthly") {
        return {
          current: candidate.current,
          limit: candidate.limit,
          nextReset: candidate.next_reset,
        };
      }
    }
    throw new OudyoApiError(500, "No limit received");
  }

  /**
   * Return chunk-wise embeddings for a list of embedding models for detailed indexing
   *
   * Note that the oudyo API's billing is by indexed minute.
   *
   * @param audioFile - The audio file to embed
   * @param embeddingModels - A list list of EmbeddingModel instances to
   *    specify the models to use. You typically want exactly one version
   *    for each mode here
   * @returns A compute job containing information about the scheduled indexing job and it's status.
   * @throws {OudyoApiError} If the request fails or the API key is invalid
   */
  async indexAudio(
    audioFile: Blob,
    embeddingModels: EmbeddingModel[],
  ): Promise<ComputeJobResponse> {
    const form = new FormData();
    form.append("audio_file", audioFile);
    form.append("embedding_types", JSON.stringify(embeddingModels));

    const response = await this.request("/embeddings/index", {
      method: "POST",
      body: form,
    });

    return response.json();
  }

  /**
   * Derive a single embedding vector for searching in a set of embedding vectors from an audio snippet.
   *
   * @param audioFile - The query audio file to search by.
   * @param embeddingModel - The EmbeddingModel to use. Note that this will
   *     typically have "search by example" mode. Make sure the version matches
   *     your local indexed collection.
   * @returns A seach response containing a single embedding vector and an id.
   * @throws {OudyoApiError} If the request fails or the API key is invalid
   */
  async searchByAudio(audioFile: Blob, embeddingModel: EmbeddingModel): Promise<SearchResponse> {
    const form = new FormData();
    form.append("audio_file", audioFile);
    form.append("embedding_type", JSON.stringify(embeddingModel));

    const response = await this.request("/embeddings/search/audio", {
      method: "POST",
      body: form,
    });

    const data: RawSearchResponse = await response.json();
    return mapSearchResponse(data);
  }

  /**
   * Derive a single embedding vector for searching in a set of embedding vectors from a text query
   *
   * @param text - The query text to search by.
   * @param embeddingModel - The EmbeddingModel to use. Note that this will
   *     typically have "search by lyrics" or "search by description" mode. Make
   *     sure the version matches your local indexed collection.
   * @returns A seach response containing a single embedding vector and an id.
   * @throws {OudyoApiError} If the request fails or the API key is invalid
   */
  async searchByText(text: string, embeddingModel: EmbeddingModel): Promise<SearchResponse> {
    const response = await this.request("/embeddings/search/text", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, embedding_type: embeddingModel }),
    });

    const data: RawSearchResponse = await response.json();
    return mapSearchResponse(data);
  }

  /**
   * Fetch the result for long running indexing jobs
   *
   * @param id - id of the indexing job
   * @returns Separate embeddings for each EmbeddingModel and chunk combination.
   *    Note that this can potentially be **many** embedding vectors.
   * @throws {OudyoApiError} If the request fails or the API key is invalid or if the embedding failed.
   */
  async getJobResult(id: string): Promise<EmbeddingResponse> {
    const response = await this.request(`/jobs/${id}`);
    const data: RawEmbeddingResponse = await response.json();
    return mapEmbeddingResponse(data);
  }

  /**
   * Wait for a long running indexing job to finish
   *
   * @param id - id of the indexing job to query
   * @param opts.intervalMs - interval between subsequent attempts
   * @param opts.timeoutMs - after how much time should the request time out.
   *    Falls back to constructor argument
   * @returns Separate embeddings for each EmbeddingModel and chunk combination.
   *    Note that this can potentially be **many** embedding vectors.
   * @throws {OudyoApiError} If the request fails or the API key is invalid or if the embedding wasn't successful within the timeout.
   */
  async waitForJob(
    id: string,
    opts?: { intervalMs?: number; timeoutMs?: number; maxIntervalMs?: number },
  ): Promise<EmbeddingResponse> {
    let intervalMs = opts?.intervalMs ?? 3000;
    const maxIntervalMs = opts?.maxIntervalMs ?? 10000;
    const timeoutMs = opts?.timeoutMs ?? this.jobTimeoutMs;
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
      const result = await this.getJobResult(id);

      if (result.status === "success") return result;
      if (result.status === "error") throw new OudyoApiError(500, `Job ${id} failed.`);

      await new Promise((resolve) => setTimeout(resolve, intervalMs));
      intervalMs = Math.min(1.1 * intervalMs, maxIntervalMs);
    }

    throw new OudyoApiError(408, `Job ${id} timed out after ${timeoutMs}ms`);
  }

  /**
   * Record a selection to support model improvement
   *
   * @param searchId - id of the search response from which the file was selected
   * @param selectedFile - the file that was actually selected
   */
  async recordSelection(searchId: string, selectedFile: Blob): Promise<void> {
    const selectedFileHash = await hashBlob(selectedFile);

    try {
      await this.request("/telemetry/selection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ search_id: searchId, selected_filehash: selectedFileHash }),
      });
    } catch {} // silence errors. This is a side effect
  }

  private async request(path: string, init?: RequestInit): Promise<Response> {
    const headers = new Headers(init?.headers);
    headers.set("x-api-key", this.apiKey);
    const response = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers,
    });

    if (!response.ok) {
      const message = await response.text().catch(() => response.statusText);
      throw new OudyoApiError(response.status, message);
    }

    return response;
  }
}

async function hashBlob(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}
