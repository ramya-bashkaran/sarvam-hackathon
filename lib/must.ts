/** The data from a database answer. A failed one is thrown, so it can't be mistaken for "nothing found". */
export function must<T>({ data, error }: { data: T | null; error: { message: string } | null }): T | null {
  if (error) throw new Error(error.message);
  return data;
}
