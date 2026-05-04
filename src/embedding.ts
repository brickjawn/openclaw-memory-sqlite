export interface EmbeddingConfig {
  url: string;
  model: string;
  dimensions: number;
}

export async function embed(text: string, config: EmbeddingConfig): Promise<Float32Array> {
  const response = await fetch(`${config.url}/api/embed`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: config.model, input: text }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Ollama embed request failed with status ${response.status}: ${body}`);
  }

  const json = (await response.json()) as { embeddings: number[][] };

  const raw = json?.embeddings?.[0];
  if (!raw || raw.length === 0) {
    throw new Error("Malformed response: embeddings[0] is missing or empty");
  }

  if (raw.length < config.dimensions) {
    throw new Error(
      `Embedding dimensions (${raw.length}) less than configured (${config.dimensions})`
    );
  }

  const values = raw.length > config.dimensions ? raw.slice(0, config.dimensions) : raw;

  let sumOfSquares = 0;
  for (const v of values) sumOfSquares += v * v;
  const magnitude = Math.sqrt(sumOfSquares);

  if (magnitude === 0) {
    throw new Error("Cannot normalize zero-magnitude vector");
  }

  return new Float32Array(values.map((v) => v / magnitude));
}
