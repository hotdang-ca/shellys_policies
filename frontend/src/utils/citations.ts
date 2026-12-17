import type { Citation } from "../api/chat";

export interface ProjectedCitations {
  answer: string;
  citations: Citation[];
}

const INLINE_CITATION_RE = /\[(\d+)\]/g;

/**
 * Filters retrieved Policy Passages down to those actually cited in the answer
 * and renumbers both inline markers and Citations sequentially ([1], [2], ...)
 * in order of first appearance.
 */
export function projectCitedPassages(
  answer: string,
  retrievedPassages: Citation[],
): ProjectedCitations {
  const byRawIndex = new Map<number, Citation>();
  for (const passage of retrievedPassages) {
    byRawIndex.set(passage.index, passage);
  }

  const rawToSequential = new Map<number, number>();
  const citations: Citation[] = [];

  const remappedAnswer = answer.replace(
    INLINE_CITATION_RE,
    (fullMatch, rawIndexText: string) => {
      const rawIndex = Number(rawIndexText);
      const passage = byRawIndex.get(rawIndex);
      if (!passage) {
        return fullMatch;
      }
      let sequentialIndex = rawToSequential.get(rawIndex);
      if (sequentialIndex === undefined) {
        sequentialIndex = citations.length + 1;
        rawToSequential.set(rawIndex, sequentialIndex);
        citations.push({ ...passage, index: sequentialIndex });
      }
      return `[${sequentialIndex}]`;
    },
  );

  return { answer: remappedAnswer, citations };
}
