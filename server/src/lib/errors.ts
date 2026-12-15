export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, message: string, code = "ERROR") {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export const badRequest = (message: string, code = "BAD_REQUEST") =>
  new ApiError(400, message, code);

export const unauthorized = (message = "Silakan login sebagai admin.", code = "UNAUTHORIZED") =>
  new ApiError(401, message, code);

export const forbidden = (message = "Akses ditolak.", code = "FORBIDDEN") =>
  new ApiError(403, message, code);

export const notFound = (message = "Data tidak ditemukan.", code = "NOT_FOUND") =>
  new ApiError(404, message, code);

export const conflict = (message: string, code = "CONFLICT") =>
  new ApiError(409, message, code);

export const tooMany = (message: string, code = "TOO_MANY_ATTEMPTS") =>
  new ApiError(429, message, code);

export const notImplemented = (message: string, code = "NOT_IMPLEMENTED") =>
  new ApiError(501, message, code);
