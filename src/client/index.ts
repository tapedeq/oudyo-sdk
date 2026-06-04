export type ComputeJobStatus = "pending" | "error" | "processing" | "success"
export type EmbeddingMode = 
  | 'search_by_example'
  | 'search_by_lyrics'
  | 'search_by_description'

export class OudyoApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'OudyoApiError';
  }
}

export interface OudyoClientConfig {
  baseUrl: string;
  apiKey: string;
  timeoutMs?: number;
}

export interface EmbeddingModel {
  mode: EmbeddingMode;
  version: string;
}

export interface ComputeJobResponse {
  id: string;
  status: ComputeJobStatus;
}

export interface SearchEmbedding {
  vector: number[];
  model: EmbeddingModel;
}

export interface SearchResponse {
  id: string;
  embedding: SearchEmbedding;
}

export interface ChunkEmbedding {
  start: number;
  vector: number[];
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

export class OudyoClient {
  private readonly baseUrl: string
  private readonly apiKey: string
  private readonly timeoutMs: number

  constructor(config: OudyoClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/$/, '');
    this.apiKey = config.apiKey;
    this.timeoutMs = config.timeoutMs || 5000;
  }

  /**
   * Get a list of available embedding models
   *
   * @returns a list of EmbeddingModel instances available via the API
   * @throws {OudyoApiError} If the request fails or the API key is invalid
   */
  async getEmbeddingModels() : Promise<EmbeddingModel[]> {
    const response = await this.request('/embeddings/');
    return response.json()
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
  async indexAudio(audioFile: Blob, embeddingModels: EmbeddingModel[]): Promise<ComputeJobResponse> {
    const form = new FormData();
    form.append('audio_file', audioFile);
    form.append('embedding_types', JSON.stringify(embeddingModels));

    const response = await this.request('/embeddings/index', {
      method: 'POST',
      body: form,
    })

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
  async searchByAudio(audioFile: Blob, embeddingModel: EmbeddingModel) : Promise<SearchResponse> {
    const form = new FormData();
    form.append('audio_file', audioFile);
    form.append('embedding_type', JSON.stringify(embeddingModel));

    const response = await this.request('/embeddings/search/audio', {
      method: 'POST',
      body: form,
    });

    return response.json();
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
  async searchByText(text: string, embeddingModel: EmbeddingModel) : Promise<SearchResponse> {
    const response = await this.request('/embeddings/search/text', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({text, embedding_type: embeddingModel }),
    });

    return response.json();
  }

  /**
   * Fetch the result for long running indexing jobs
   *
   * @param id - id of the indexing job
   * @returns Separate embeddings for each EmbeddingModel and chunk combination.
   *    Note that this can potentially be **many** embedding vectors.
   * @throws {OudyoApiError} If the request fails or the API key is invalid or if the embedding failed.
   */
  async getJobResult(id: string) : Promise<EmbeddingResponse> {
    const response = await this.request(`/jobs/${id}`);
    return response.json();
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
  async waitForJob(id: string, opts?: { intervalMs?: number;  timeoutMs?: number }) : Promise<EmbeddingResponse> {
    const intervalMs = opts?.intervalMs ?? 1000;
    const timeoutMs = opts?.timeoutMs ?? this.timeoutMs;
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
      const result = await this.getJobResult(id);

      if (result.status === 'success') return result;
      if (result.status === 'error') throw new OudyoApiError(500, `Job ${id} failed.`);

      await new Promise(resolve => setTimeout(resolve, intervalMs));
    }

    throw new OudyoApiError(408, `Job ${id} timed out after ${timeoutMs}ms`);
  }

  /**
   * Record a selection to support model improvement
   *
   * @param searchId - id of the search response from which the file was selected
   * @param selectedFile - the file that was actually selected
   */
  async recordSelection(searchId: string, selectedFile: Blob) : Promise<void> {
    const selectedFileHash = await hashBlob(selectedFile);

    try {
      await this.request('/telemetry/selection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ search_id: searchId, selected_filehash: selectedFileHash }),
      });
    } catch (e) {}  // silence errors. This is a side effect
  }

  private async request(path: string, init?: RequestInit) : Promise<Response> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        'x-api-key': this.apiKey,
        ...init?.headers,
      },
    });

    if (!response.ok) {
      const message = await response.text().catch(() => response.statusText);
      throw new OudyoApiError(response.status, message);
    }

    return response;
  }
}

async function hashBlob(blob: Blob) : Promise<string> {
  const buffer = await blob.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}
