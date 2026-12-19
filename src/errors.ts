/** Bad command line input. The CLI reports it and exits with code 2. */
export class UsageError extends Error {
  override name = "UsageError";
}

/** Unreadable or corrupt data on disk. The CLI reports it and exits with code 1. */
export class DataError extends Error {
  override name = "DataError";
}
