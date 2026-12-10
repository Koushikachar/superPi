/** Runs `make` (which reads the highest number and saves number + 1). If two saves picked the same number at the same moment,
 *  the database refuses the second one (P2002) and it simply tries again, reading the new highest number. */
export async function nextNumbered<T>(make: () => Promise<T>, tries = 3): Promise<T> {
  for (let i = 1; ; i++) { try { return await make(); } catch (e: any) { if (e?.code !== "P2002" || i >= tries) throw e; } }
}
