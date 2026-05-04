import { describe, it, expect, vi, beforeEach } from "vitest";
import { embed, type EmbeddingConfig } from "./embedding.js";

function mockFetch(response: unknown, ok = true, status = 200) {
  global.fetch = vi.fn().mockResolvedValue({
    ok,
    status,
    json: async () => response,
    text: async () => JSON.stringify(response),
  }) as unknown as typeof fetch;
}

function make768dVec(): number[] {
  const v = Array.from({ length: 768 }, (_, i) => (i % 7) + 0.5);
  return v;
}

function make256dVec(): number[] {
  return Array.from({ length: 256 }, (_, i) => (i % 7) + 0.5);
}

const cfg768: EmbeddingConfig = { url: "http://10.0.0.2:11434", model: "nomic-embed-text-v2-moe", dimensions: 768 };
const cfg256: EmbeddingConfig = { url: "http://10.0.0.2:11434", model: "nomic-embed-text-v2-moe", dimensions: 256 };

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("embed", () => {
  it("embeds and returns a normalized Float32Array", async () => {
    const raw = make768dVec();
    mockFetch({ embeddings: [raw] });

    const result = await embed("hello world", cfg768);

    expect(result).toBeInstanceOf(Float32Array);
    expect(result.length).toBe(768);

    let mag = 0;
    for (const v of result) mag += v * v;
    expect(Math.sqrt(mag)).toBeCloseTo(1, 5);
  });

  it("truncates to configured dimensions before normalizing", async () => {
    const raw = make768dVec();
    mockFetch({ embeddings: [raw] });

    const result = await embed("truncate me", cfg256);

    expect(result.length).toBe(256);

    let mag = 0;
    for (const v of result) mag += v * v;
    expect(Math.sqrt(mag)).toBeCloseTo(1, 5);
  });

  it("throws if response embedding is shorter than configured dimensions", async () => {
    mockFetch({ embeddings: [make256dVec()] });

    await expect(embed("short vec", cfg768)).rejects.toThrow(
      "Embedding dimensions (256) less than configured (768)"
    );
  });

  it("throws on non-2xx response", async () => {
    mockFetch({ error: "model not found" }, false, 500);

    await expect(embed("fail", cfg768)).rejects.toThrow("status 500");
  });

  it("throws on zero-magnitude vector", async () => {
    const zeros = new Array(768).fill(0);
    mockFetch({ embeddings: [zeros] });

    await expect(embed("zero", cfg768)).rejects.toThrow(
      "Cannot normalize zero-magnitude vector"
    );
  });

  it("calls correct endpoint with correct body", async () => {
    const raw = make768dVec();
    mockFetch({ embeddings: [raw] });

    await embed("test input", cfg768);

    expect(global.fetch).toHaveBeenCalledWith(
      "http://10.0.0.2:11434/api/embed",
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: "nomic-embed-text-v2-moe", input: "test input" }),
      })
    );
  });
});
