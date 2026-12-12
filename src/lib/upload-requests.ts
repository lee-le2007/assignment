export interface UploadToken {
  readonly fileName: string;
  readonly id: number;
}

/**
 * Uploads are keyed by file name and finish in any order. Only the latest upload of a name may write its
 * result, and removing a file discards whatever is still in flight for it.
 */
export function createUploadTracker() {
  const latestByName = new Map<string, number>();
  let nextId = 0;

  return {
    start(fileName: string): UploadToken {
      nextId += 1;
      latestByName.set(fileName, nextId);
      return { fileName, id: nextId };
    },

    /** True when this upload is still the latest for its name; it then stops being pending. */
    finish(token: UploadToken): boolean {
      if (latestByName.get(token.fileName) !== token.id) return false;
      latestByName.delete(token.fileName);
      return true;
    },

    cancel(fileName: string): void {
      latestByName.delete(fileName);
    },

    isPending(fileName: string): boolean {
      return latestByName.has(fileName);
    },
  };
}

export type UploadTracker = ReturnType<typeof createUploadTracker>;
